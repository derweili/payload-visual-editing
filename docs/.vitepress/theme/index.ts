import '@fontsource/inter-tight/400.css'
import '@fontsource/inter-tight/500.css'
import '@fontsource/inter-tight/600.css'
import '@fontsource/inter-tight/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import { inject as injectVercelAnalytics } from '@vercel/analytics'
import { inBrowser, type Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import Layout from './Layout.vue'
import LandingPage from './landing/LandingPage.vue'
import './landing.css'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    app.component('LandingPage', LandingPage)

    // Vercel Web Analytics for every page (landing page and docs). The script
    // tracks client-side navigations itself. `@vercel/analytics/vue` is not used
    // because it requires vue-router, which VitePress does not ship.
    if (inBrowser) injectVercelAnalytics({ framework: 'vitepress' })
  },
} satisfies Theme
