import { useState } from 'react'
import type { ImgHTMLAttributes } from 'react'
import { listingImageURL } from '@/domain/listingImage'
export { listingImageURL } from '@/domain/listingImage'

/** Retry the original once when a derivative fails; never remove the photo from the listing. */
export function ListingImage({ src, width = 1280, onError, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'width'> & { src: string; width?: number }) {
  const [original, setOriginal] = useState(false)
  const variant = listingImageURL(src, width)
  return <img {...props} src={original ? src : variant} decoding="async" onError={(event) => {
    if (!original && variant !== src) setOriginal(true)
    else onError?.(event)
  }} />
}
