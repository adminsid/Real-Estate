import type { PresentationSection } from './listingPresentation'
/** Public-safe, source-curated field groups; never pass an unfiltered Inventory data object. */
export function propertyDetails(value: unknown): PresentationSection[] {
  if (!Array.isArray(value)) return []
  return value.slice(0,40).flatMap(section => {
    if (!section || typeof section.title !== 'string' || !Array.isArray(section.facts)) return []
    const facts = section.facts.slice(0,320).flatMap((fact: Record<string,unknown>) =>
      fact && typeof fact.id === 'string' && typeof fact.label === 'string' && typeof fact.value === 'string'
        ? [{ id:fact.id.slice(0,120), label:fact.label.slice(0,160), value:fact.value.slice(0,5000) }] : [])
    return facts.length ? [{ title:section.title.slice(0,160), facts }] : []
  })
}
