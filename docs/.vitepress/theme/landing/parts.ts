import { withBase } from 'vitepress'

export const GITHUB = 'https://github.com/derweili/payload-visual-editing'

/** Product demo on YouTube (embedded in a modal on the landing page). */
export const DEMO_VIDEO_ID = 'BKFKNKQ2iKs'
export const DEMO_VIDEO_URL = `https://www.youtube.com/watch?v=${DEMO_VIDEO_ID}`

/** Internal docs link, respecting VitePress `base`. */
export const docs = (path: string) => withBase(path)
