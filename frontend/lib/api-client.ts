/**
 * Client-safe Typed API Client for DUT AI Web.
 * Re-exports domain types using "export type" so TypeScript erases them completely at build time.
 * Safe to import in both Client Components ('use client') and Server Components.
 */

// ── Re-export Domain Types (100% Single Source of Truth from Features) ────

export type { Member } from '@/features/users/db/types'
export type {
  Project,
  ProjectMember,
  ProjectMemberDetail,
  CreateProjectInput,
} from '@/features/projects/db/types'
export type { BlogKeyword } from '@/features/blog/keywords/types'
export type { Blog, BlogAuthor, AuthorStats } from '@/features/blog/db/types'
export type { PublicEvent, Post, PastEvent } from '@/features/events/db/types'
export type { Introduction } from '@/features/about/db/types'
export type { HomePageData } from '@/lib/db/features/homepage/types'

import type { Member } from '@/features/users/db/types'
import type { Project } from '@/features/projects/db/types'
import type { BlogKeyword } from '@/features/blog/keywords/types'
import type { Blog, AuthorStats } from '@/features/blog/db/types'
import type { PublicEvent, Post } from '@/features/events/db/types'
import type { Introduction } from '@/features/about/db/types'
import type { HomePageData } from '@/lib/db/features/homepage/types'

// ── Client Fetch Helper ────────────────────────────────────────────────────

import { ERROR_MESSAGES } from '@/lib/errors/catalog'
import {
  createDiagnosticErrorRecord,
  httpStatusToCategory,
  logDiagnosticError,
  SafeUserError,
} from '@/lib/errors/sanitizer'

const BASE =
  typeof window !== 'undefined' ? '' : process.env.INTERNAL_API_URL || 'http://localhost:3000'

async function apiFetch<T>(
  path: string,
  options?: RequestInit & { revalidate?: number }
): Promise<T> {
  const { revalidate = 300, ...fetchOptions } = options ?? {}
  const layer = typeof window === 'undefined' ? 'nextjs-ssr' : 'nextjs-api'

  let res: Response
  try {
    res = await fetch(`${BASE}/api${path}`, {
      ...fetchOptions,
      next: { revalidate },
    })
  } catch (error) {
    logDiagnosticError(
      createDiagnosticErrorRecord({
        layer,
        actionOrRoute: `apiFetch(${path})`,
        category: 'SERVICE_UNAVAILABLE',
        error,
      })
    )
    throw new SafeUserError({
      category: 'SERVICE_UNAVAILABLE',
      message: ERROR_MESSAGES.SERVICE_UNAVAILABLE,
      originalError: error,
    })
  }

  if (!res.ok) {
    const category = httpStatusToCategory(res.status)
    const rawError = new Error(`API ${path} failed: ${res.status} ${res.statusText}`)
    logDiagnosticError(
      createDiagnosticErrorRecord({
        layer,
        actionOrRoute: `apiFetch(${path})`,
        category,
        error: rawError,
      })
    )
    throw new SafeUserError({
      category,
      message: ERROR_MESSAGES[category],
      originalError: rawError,
    })
  }
  return res.json() as Promise<T>
}

// ── Projects ──────────────────────────────────────────────────────────────

export async function getProjects(): Promise<Project[]> {
  return apiFetch<Project[]>('/projects', { revalidate: 600 })
}

export async function getProject(id: number): Promise<Project | null> {
  try {
    return await apiFetch<Project>(`/projects/${id}`, { revalidate: 600 })
  } catch {
    return null
  }
}

// ── Introductions ─────────────────────────────────────────────────────────

export async function getIntroductions(): Promise<Introduction[]> {
  return apiFetch<Introduction[]>('/introductions', { revalidate: 600 })
}

export async function getIntroduction(id: number): Promise<Introduction | null> {
  try {
    return await apiFetch<Introduction>(`/introductions/${id}`, { revalidate: 600 })
  } catch {
    return null
  }
}

// ── Members ───────────────────────────────────────────────────────────────

export async function getMembers(): Promise<Member[]> {
  return apiFetch<Member[]>('/members', { revalidate: 300 })
}

// ── Public Events ─────────────────────────────────────────────────────────

export async function getPublicEvents(): Promise<PublicEvent[]> {
  return apiFetch<PublicEvent[]>('/public-events', { revalidate: 300 })
}

// ── Posts ─────────────────────────────────────────────────────────────────

export async function getPosts(): Promise<Post[]> {
  return apiFetch<Post[]>('/posts', { revalidate: 300 })
}

// ── Blogs & Keywords ──────────────────────────────────────────────────────

export async function getBlogs(params?: { title?: string; keyword?: string }): Promise<Blog[]> {
  const searchParams = new URLSearchParams()
  if (params?.title) searchParams.set('title', params.title)
  if (params?.keyword) searchParams.set('keyword', params.keyword)
  const qs = searchParams.toString()
  return apiFetch<Blog[]>(`/blogs${qs ? `?${qs}` : ''}`, { revalidate: 300 })
}

export async function getFeaturedBlogs(limit = 5): Promise<Blog[]> {
  return apiFetch<Blog[]>(`/blogs/top-viewed?limit=${limit}`, { revalidate: 300 })
}

export async function getTopAuthors(limit = 50): Promise<AuthorStats[]> {
  return apiFetch<AuthorStats[]>(`/blogs/top-authors?limit=${limit}`, { revalidate: 300 })
}

export async function getAuthorStats(authorName: string): Promise<AuthorStats | null> {
  try {
    const authors = await getTopAuthors()
    return authors.find((a) => a.name === authorName) ?? null
  } catch {
    return null
  }
}

export async function getBlogKeywords(): Promise<BlogKeyword[]> {
  return apiFetch<BlogKeyword[]>('/keywords', { revalidate: 600 })
}

export async function getBlogBySlug(slug: string): Promise<Blog | null> {
  try {
    return await apiFetch<Blog>(`/blogs/by-slug/${encodeURIComponent(slug)}`, { revalidate: 60 })
  } catch {
    return null
  }
}

// ── Homepage ───────────────────────────────────────────────────────────────

export async function getHomePageData(): Promise<HomePageData> {
  return apiFetch<HomePageData>('/homepage', { revalidate: 300 })
}
