import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwind()],
  base: './',
  build: {
    outDir: 'dist/ui',
    rolldownOptions: { input: ['index.html', 'capture.html'] },
  },
})
