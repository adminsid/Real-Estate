import { expect, it } from 'vitest'
import { listingImageURL } from './ListingImage'

it('keeps share authorization on bounded image variants and leaves external images alone', () => {
  expect(listingImageURL('https://workspace.example/api/media/id/photo.jpg?share=p%2Falias', 640))
    .toBe('https://workspace.example/api/media/id/photo.jpg?share=p%2Falias&w=640')
  expect(listingImageURL('/api/media/id/photo.jpg?accessMode=invite&accessToken=token', 320))
    .toBe('/api/media/id/photo.jpg?accessMode=invite&accessToken=token&w=320')
  expect(listingImageURL('https://vendor.example/photo.jpg', 640)).toBe('https://vendor.example/photo.jpg')
})
