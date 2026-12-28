import { defineConfig, type Plugin } from 'vitest/config'
import react from '@vitejs/plugin-react'

/**
 * Browsers refuse module scripts and `crossorigin` assets on pages opened straight from a folder
 * (file://). The build therefore emits one classic script, and this rewrites the tags to match,
 * so double-clicking dist/index.html works.
 *
 * It also moves the app's stylesheet from <head> to just after the loading screen in <body>, so that screen
 * (which carries its own few rules) is drawn at once. The scripts are `defer` and still wait for the
 * stylesheet, so the app itself never shows unstyled.
 */
function openFromFolder(): Plugin {
  return {
    name: 'open-from-folder',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      let sheet = ''
      html = html
        .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>')
        .replace(/[ \t]*<link rel="stylesheet" crossorigin href="([^"]+)">\r?\n?/g, (_, href: string) => {
          sheet += `<link rel="stylesheet" href="${href}">`
          return ''
        })
      if (!sheet) throw new Error('open-from-folder: the build did not link a stylesheet from index.html')
      if (/type="module"|crossorigin/.test(html)) throw new Error('open-from-folder: a module or crossorigin tag is left, which file:// refuses')
      if (!html.includes('<div id="root">')) throw new Error('open-from-folder: index.html has no <div id="root">')
      return html.replace('<div id="root">', sheet + '\n    <div id="root">')
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), openFromFolder()],
  // the Prelims PYQ app uses 5173
  server: { port: 5183 },
  // one classic script so the app opens by double-click (file://): it cannot be split into chunks,
  // so the default 500 kB size warning does not apply
  build: { rollupOptions: { output: { format: 'iife' } }, cssCodeSplit: false, chunkSizeWarningLimit: 900 },
  // some tests build the whole data or play 150 days: on a busy machine that takes longer than the usual 5 seconds
  test: { include: ['src/**/*.test.ts'], testTimeout: 30_000 },
})
