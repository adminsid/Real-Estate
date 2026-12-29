export interface StateLicense {
  name: string
  businessName: string
  address: string
  licenseNumber: string
  licenseType: string
  expirationDate: string
}

export type OutlineLicenseTarget =
  | 'sellingAgent'
  | 'coSellingAgent'
  | 'listingAgent'
  | 'coListingAgent'
  | 'sellingAgency'
  | 'listingAgency'

export function licenseOutlineFields(
  target: OutlineLicenseTarget,
  license: StateLicense
): Record<string, string> {
  return {
    [`${target}Name`]: target.endsWith('Agent')
      ? licenseAgentDisplayName(license.name)
      : license.name,
    ...(target.endsWith('Agent') ? { [`${target}LicenseName`]: license.name } : {}),
    [`${target}License`]: license.licenseNumber,
    [`${target}Address`]: license.address,
  }
}

export function licenseAgentDisplayName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ')
  const title = (value: string) =>
    value
      .toLocaleLowerCase('en-US')
      .replace(/(^|[\s'’-])\p{L}/gu, (part) => part.toLocaleUpperCase('en-US'))
  if (name.includes(',')) {
    const [last, given] = name.split(',').map((part) => part.trim())
    return given && last ? `${title(given.split(' ')[0])} ${title(last)}` : name
  }
  // The registry's individual records use surname first. Compound
  // names without a delimiter are ambiguous; preserve their order for editing.
  const parts = name.split(' ')
  if (parts.length === 2 || (parts.length === 3 && /^\p{L}\.?$/u.test(parts[2])))
    return `${title(parts[1])} ${title(parts[0])}`
  if (name === name.toLocaleUpperCase('en-US')) return title(name)
  return name
}
