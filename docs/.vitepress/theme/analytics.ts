import { inject, track } from '@vercel/analytics'

/**
 * Vercel Web Analytics for the docs site: page views plus a small set of custom events.
 * Every event has at most two properties, which keeps it within the Pro plan's limits.
 *
 * - `CTA Click`     { cta, location }  landing page buttons (Btn with `trackAs`)
 * - `Nav Click`     { link }           landing page header navigation
 * - `Code Copy`     { snippet, page }  copy buttons on the landing page and in docs code blocks
 * - `Demo Video`    { action }         demo video in the landing page modal: `play`, `complete`
 * - `Outbound Link` { href, page }     any link to another site, on every page
 */
export type AnalyticsEvent = 'CTA Click' | 'Nav Click' | 'Code Copy' | 'Demo Video' | 'Outbound Link'

export function trackEvent(name: AnalyticsEvent, props: Record<string, string>) {
  track(name, props)
}

/** Browser only. Loads the analytics script and registers the site-wide click tracking. */
export function setupAnalytics() {
  inject({ framework: 'vitepress' })
  // Bubbling phase, so clicks a component handled itself (e.g. the demo link opening the
  // modal) arrive with `defaultPrevented` set. Only external links are tracked here, and the
  // VitePress router ignores those, so the browser navigates after this handler has run.
  document.addEventListener('click', onDocumentClick)
}

function onDocumentClick(event: MouseEvent) {
  const target = event.target
  if (!(target instanceof Element)) return
  const page = location.pathname

  // The copy button VitePress adds to every code block in the docs.
  if (target.closest('.vp-doc button.copy')) {
    trackEvent('Code Copy', { snippet: 'docs-code-block', page })
    return
  }

  const link = target.closest('a[href]')
  if (event.defaultPrevented || !(link instanceof HTMLAnchorElement)) return
  let url: URL
  try {
    url = new URL(link.href)
  } catch {
    return
  }
  if (!url.protocol.startsWith('http') || url.host === location.host) return
  trackEvent('Outbound Link', { href: url.origin + url.pathname, page })
}
