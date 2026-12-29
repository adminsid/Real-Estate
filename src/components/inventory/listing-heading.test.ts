import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ListingHeading } from './ListingContent'

test('Workspace and public listing heading prefer the saved neighborhood without changing the municipality', () => {
  const listing = { id: 'listing', address: '5943 58th Avenue', city: 'New York', neighborhood: 'Maspeth', state: 'NY', zip: '11378' };
  const html = renderToStaticMarkup(createElement(ListingHeading, { listing }));
  expect(html).toContain('Maspeth, NY 11378');
  expect(html).not.toContain('New York, NY 11378');
  expect(listing.city).toBe('New York');
});
test('a listing without a neighborhood keeps its saved city', () => {
  const listing = { id: 'listing', address: '10 Main Street', city: 'Albany', state: 'NY', zip: '12207' };
  expect(renderToStaticMarkup(createElement(ListingHeading, { listing }))).toContain('Albany, NY 12207');
});
