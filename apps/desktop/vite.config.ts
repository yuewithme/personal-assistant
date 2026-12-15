import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig(({mode}) => ({
  plugins: [react(), tailwind(), mode === 'web' && {
    name: 'web-workbench',
    transformIndexHtml: { order: 'pre' as const, handler: (html:string) =>
      html.replace('/src/ui/main.tsx', '/src/web/entry.ts').replace('media-src vault-media:', "media-src 'self' blob:") },
  }, {
    name: 'offline-sheet-css',
    enforce: 'pre',
    transform(css, id) {
      if (id.endsWith('/preset-sheets-core/lib/index.css')) {
        return css.replace('url("https://example.com/a-b.svg")', 'none')
      }
    },
  }],
  base: './',
  build: {
    outDir: mode === 'web' ? 'dist/web' : 'dist/ui',
    rolldownOptions: { input: mode === 'web' ? ['index.html'] : ['index.html', 'capture.html'] },
  },
}))
