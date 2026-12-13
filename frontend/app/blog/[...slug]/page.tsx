import { compileMDX } from 'next-mdx-remote/rsc'
import { notFound } from 'next/navigation'
import Link from '@/components/common/Link'
import Image from '@/components/common/Image'
import TableWrapper from '@/features/blog/components/TableWrapper'
import Pre from '@/features/blog/components/Pre'
import MermaidBlock from '@/features/blog/components/MermaidBlock'
import rehypeMermaid from '@/features/blog/lib/rehype-mermaid'
import {
  getBlogBySlugCached as getBlogBySlug,
  getBlogsCached as getBlogs,
} from '@/lib/db/cached-queries'
import PostLayoutAPI from '@/features/blog/components/PostLayoutAPI'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeSlug from 'rehype-slug'
import rehypeAutolinkHeadings from 'rehype-autolink-headings'
import rehypeKatex from 'rehype-katex'
import rehypePrettyCode from 'rehype-pretty-code'
import siteMetadata from '@/data/siteMetadata'
import { getBlogThumbnailUrl } from '@/lib/blog-thumbnail-url'
import { genPageMetadata, serializeJsonLd } from 'app/seo'
import type { Metadata } from 'next'
import 'katex/dist/katex.min.css'

const prettyCodeOptions = {
  theme: 'github-dark',
  keepBackground: true,
}

const mdxComponents = {
  Image,
  a: ({ href, children, ...props }: any) => {
    const isExternal = href?.startsWith('http')
    return (
      <Link
        href={href || '#'}
        className="text-primary-500 font-medium no-underline hover:underline"
        {...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        {...props}
      >
        {children}
      </Link>
    )
  },
  table: TableWrapper,
  pre: Pre,
  'mermaid-block': MermaidBlock,
}

interface PageProps {
  params: Promise<{ slug: string[] }>
}

export async function generateStaticParams() {
  try {
    const posts = await getBlogs()
    return posts.map((post) => ({
      slug: [post.slug || String(post.id)],
    }))
  } catch {
    return []
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug: slugParts } = await params
  const slug = slugParts?.join('/') || ''
  try {
    const post = await getBlogBySlug(slug)
    if (!post) {
      return genPageMetadata({
        title: 'Bài viết không tồn tại',
        path: `/blog/${slug}`,
        noIndex: true,
      })
    }
    const authorNames = post.authors?.map((author) => author.name)
    const keywordList = post.keywords?.map((keyword) => keyword.keyword_name)
    const socialImage = post.image_url || getBlogThumbnailUrl(siteMetadata.siteUrl, slug)
    const socialImageMetadata = {
      url: socialImage,
      secureUrl: socialImage,
      alt: post.title,
      type: 'image/png',
      width: 1200,
      height: 630,
    }
    const baseMetadata = genPageMetadata({
      title: post.title,
      description: post.summary,
      image: socialImage,
      path: `/blog/${slug}`,
    })

    return {
      ...baseMetadata,
      openGraph: {
        ...baseMetadata.openGraph,
        title: post.title,
        description: post.summary,
        type: 'article',
        url: `${siteMetadata.siteUrl}/blog/${slug}`,
        siteName: siteMetadata.title,
        locale: 'vi_VN',
        publishedTime: post.created_at,
        modifiedTime: post.updated_at || post.created_at,
        authors: authorNames,
        images: [socialImageMetadata],
      },
      twitter: {
        card: 'summary_large_image',
        title: post.title,
        description: post.summary,
        images: [
          {
            url: socialImage,
            width: 1200,
            height: 630,
            alt: post.title,
          },
        ],
      },
      authors: authorNames?.map((name: string) => ({ name })),
    }
  } catch {
    return genPageMetadata({
      title: 'Bài viết không tồn tại',
      path: `/blog/${slug}`,
      noIndex: true,
    })
  }
}

export default async function BlogDetailPage({ params }: PageProps) {
  const { slug: slugParts } = await params
  const slug = slugParts?.join('/') || ''

  let post
  try {
    post = await getBlogBySlug(slug)
  } catch {
    notFound()
  }

  if (!post) notFound()

  // Native Markdown content with graceful placeholder fallback
  const markdownSource = post.content?.trim() || '*Nội dung bài viết đang được cập nhật...*'

  const { content } = await compileMDX({
    source: markdownSource,
    options: {
      mdxOptions: {
        remarkPlugins: [remarkGfm, remarkMath],
        rehypePlugins: [
          rehypeSlug,
          [rehypeAutolinkHeadings],
          [rehypeKatex, { strict: false }],
          rehypeMermaid,
          [rehypePrettyCode as any, prettyCodeOptions],
        ],
      },
    },
    components: mdxComponents,
  })

  const articleLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BlogPosting',
        headline: post.title,
        description: post.summary,
        image: post.image_url || getBlogThumbnailUrl(siteMetadata.siteUrl, slug),
        mainEntityOfPage: `${siteMetadata.siteUrl}/blog/${slug}`,
        datePublished: post.created_at,
        dateModified: post.updated_at || post.created_at,
        author: post.authors?.map((author) => ({
          '@type': 'Person',
          name: author.name,
        })),
        publisher: { '@id': `${siteMetadata.siteUrl}/#organization` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Trang chủ',
            item: siteMetadata.siteUrl,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Blog',
            item: `${siteMetadata.siteUrl}/blog`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: post.title,
            item: `${siteMetadata.siteUrl}/blog/${slug}`,
          },
        ],
      },
    ],
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(articleLd) }}
      />
      <PostLayoutAPI post={post}>{content}</PostLayoutAPI>
    </>
  )
}
