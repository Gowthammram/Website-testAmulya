import { useEffect, useState } from 'react'

export type Route =
  | 'home'
  | 'chat'
  | 'video'
  | 'contacts'
  | 'plan'
  | 'emergency'
  | 'settings'
  | 'welcome'
  | 'account'
  | 'track'

const ROUTES: Route[] = ['home', 'chat', 'video', 'contacts', 'plan', 'emergency', 'settings', 'welcome', 'account']

export function parseRoute(hash: string): Route {
  const name = hash.replace(/^#\/?/, '')
  if (name.startsWith('track/')) return 'track'
  return (ROUTES as string[]).includes(name) ? (name as Route) : 'home'
}

export function parseTrackToken(hash: string): string | null {
  const match = hash.match(/^#\/?track\/([A-Za-z0-9_-]{8,64})/)
  return match ? match[1] : null
}

/** A tiny router: the page is chosen from the part of the address after '#'. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parseRoute(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

export function go(route: Route): void {
  window.location.hash = `#/${route}`
}
