import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { companyInitials } from '@/domain/network-companies'

interface CompanyLogoProps {
  name: string
  logoUrl?: string | null
  size?: 'xs' | 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_MAP = {
  xs: 'h-5 w-5 rounded text-[9px]',
  sm: 'h-8 w-8 rounded-lg text-[11px]',
  md: 'h-11 w-11 rounded-xl text-xs',
  lg: 'h-16 w-16 rounded-2xl text-lg',
}

export function CompanyLogo({ name, logoUrl, size = 'md', className }: CompanyLogoProps) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [logoUrl])

  const dims = SIZE_MAP[size]

  if (logoUrl && !failed) {
    return (
      <div
        className={clsx(
          'flex flex-shrink-0 items-center justify-center overflow-hidden border border-ws-border bg-white p-1 shadow-2xs',
          dims,
          className,
        )}
      >
        <img
          src={logoUrl}
          alt={name}
          loading="lazy"
          className="h-full w-full object-contain"
          onError={() => setFailed(true)}
        />
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className={clsx(
        'flex flex-shrink-0 items-center justify-center border border-ws-border bg-ws-primary-soft font-bold tracking-tight text-ws-primary',
        dims,
        className,
      )}
    >
      {companyInitials(name)}
    </div>
  )
}
