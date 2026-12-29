import {
  Link as RouterLink, NavLink as RouterNavLink, Navigate as RouterNavigate,
  type LinkProps, type NavLinkProps, type NavigateProps, type To,
} from 'react-router-dom'
import { portalPath } from './portal-path'

function destination(to: To): To {
  return typeof to === 'string' ? portalPath(to) : { ...to, pathname: to.pathname ? portalPath(to.pathname) : to.pathname }
}

export function Link(props: LinkProps) {
  return <RouterLink {...props} to={destination(props.to)} />
}

export function NavLink(props: NavLinkProps) {
  return <RouterNavLink {...props} to={destination(props.to)} />
}

export function Navigate(props: NavigateProps) {
  return <RouterNavigate {...props} to={destination(props.to)} />
}
