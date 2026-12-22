import NextImage, { ImageProps } from 'next/image'

const basePath = process.env.BASE_PATH

const Image = ({ src, unoptimized, ...rest }: ImageProps) => {
  const managed = typeof src === 'string' && src.startsWith('/api/storage/')
  return (
    <NextImage
      src={typeof src === 'string' ? `${basePath || ''}${src}` : src}
      unoptimized={managed || unoptimized}
      {...rest}
    />
  )
}

export default Image
