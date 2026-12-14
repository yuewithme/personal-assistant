import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwind(), {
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
    outDir: 'dist/ui',
    rolldownOptions: { input: ['index.html', 'capture.html'] },
  },
})
