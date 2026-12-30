import { Mail, MessageSquare, Phone } from 'lucide-react'
import { deviceChannels, deviceLink, type DeviceChannel } from '@/domain/contact-links'
import type { Contact } from './crm-types'

const icons = { call: Phone, sms: MessageSquare, email: Mail }
const channels = Object.keys(deviceChannels) as DeviceChannel[]
export type ContactLaunch = { id: string; channel: DeviceChannel }
export type OnLaunch = (launch: ContactLaunch) => void

export function CRMContactLinks({
  contact,
  compact = false,
  onLaunch,
}: {
  contact: Contact
  compact?: boolean
  onLaunch?: OnLaunch
}) {
  const name = [contact.first_name, contact.last_name].filter(Boolean).join(' ')
  const links = channels
    .map((channel) => ({ channel, href: deviceLink(contact, channel) }))
    .filter((link) => link.href)
  if (!links.length) return null
  return (
    <span className={compact ? 'crm-channel-icons' : 'crm-channel-links'}>
      {links.map(({ channel, href }) => {
        const Icon = icons[channel]
        const description = deviceChannels[channel] + ' ' + name
        return (
          <a
            key={channel}
            href={href}
            className={compact ? 'crm-icon' : 'crm-button'}
            title={description}
            aria-label={description}
            onClick={() => onLaunch?.({ id: contact.id, channel })}
          >
            <Icon size={16} aria-hidden="true" />
            {!compact && deviceChannels[channel]}
          </a>
        )
      })}
    </span>
  )
}
