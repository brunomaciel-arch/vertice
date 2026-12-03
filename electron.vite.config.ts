import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

// Content-Security-Policy is only injected in production builds,
// because the Vite dev server needs inline scripts for Fast Refresh.
const csp: Plugin = {
  name: 'inject-csp',
  apply: 'build',
  transformIndexHtml(html) {
    const policy = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: vault-asset:",
      "media-src 'self' blob: vault-asset:",
      "frame-src vault-asset:",
      "object-src 'none'",
      "font-src 'self' data:",
      "connect-src 'self' vault-asset:",
      "base-uri 'none'",
      "form-action 'none'"
    ].join('; ')
    return html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${policy}" />`)
  }
}

export default defineConfig({
  main: {
    // archiver and yauzl are bundled into out/main: the installed app then needs no node_modules at all
    // (electron-builder's dependency collector dropped transitive packages such as archiver-utils).
    plugins: [externalizeDepsPlugin({ exclude: ['archiver', 'yauzl'] })],
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    plugins: [react(), csp]
  }
})
