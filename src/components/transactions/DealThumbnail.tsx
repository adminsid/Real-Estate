import { useEffect, useState } from 'react'
import { Building2, Home, KeyRound } from 'lucide-react'
import clsx from 'clsx'
import { ListingImage } from '@/components/inventory/ListingImage'

interface DealThumbnailProps {
  photoUrl?: string | null
  alt: string
  dealType?: string | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; icon: string }> = {
  sm: { box: 'h-8 w-8 rounded-lg', icon: 'h-3.5 w-3.5' },
  md: { box: 'h-10 w-10 rounded-xl', icon: 'h-4 w-4' },
  lg: { box: 'h-12 w-12 rounded-xl', icon: 'h-5 w-5' },
}

export function DealThumbnail({
  photoUrl,
  alt,
  dealType,
  size = 'md',
  className,
}: DealThumbnailProps) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [photoUrl])

  const dims = SIZE_CLASSES[size]
  const normalizedType = String(dealType || '').toLowerCase()
  const FallbackIcon = normalizedType.includes('lease')
    ? KeyRound
    : normalizedType.includes('commercial')
      ? Building2
      : Home

  if (photoUrl && !failed) {
    return (
      <div
        className={clsx(
          'relative flex-shrink-0 overflow-hidden border border-gray-200 bg-gray-100 shadow-2xs',
          dims.box,
          className,
        )}
      >
        <ListingImage
          src={photoUrl}
          width={320}
          alt={alt}
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className={clsx(
        'flex flex-shrink-0 items-center justify-center border border-slate-200/80 bg-slate-100/90 text-slate-400',
        dims.box,
        className,
      )}
    >
      <FallbackIcon className={dims.icon} />
    </div>
  )
}
