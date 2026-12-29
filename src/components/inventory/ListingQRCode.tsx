import { useEffect, useState } from 'react'

export function ListingQRCode({ url, address }: { url: string; address: string }) {
  const [image, setImage] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    setImage('')
    setError(false)
    void import('qrcode-generator')
      .then(({ default: qrcode }) => {
        const qr = qrcode(0, 'M')
        qr.addData(url)
        qr.make()
        if (active) setImage(qr.createDataURL(12, 48))
      })
      .catch(() => {
        if (active) setError(true)
      })
    return () => {
      active = false
    }
  }, [url])
  if (error) return <p role="alert">Unable to generate QR code. Copy the link from the Link tab.</p>
  if (!image) return <p role="status">Generating QR code…</p>
  return (
    <>
      <img className="listing-qr" src={image} alt={`QR code for ${address}`} />
      <a className="listing-text-button" download="listing-qr.gif" href={image}>
        Download QR code
      </a>
    </>
  )
}
