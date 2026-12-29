const seal = new URL('./artwork/prime-america-logo.png', import.meta.url).href

export function ConnectBrand({ inverse = false }: { inverse?: boolean }) {
  return <div className={'connect-brand' + (inverse ? ' inverse' : '')}>
    <img src={seal} width="41" height="41" alt="" />
    <span>Connect</span>
  </div>
}
