import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: process.env.BACKEND_URL ?? 'http://127.0.0.1:8000',
        rewrite: (url) => url.replace(/^\/api/, ''),
      },
    },
  },
  resolve: {
      alias: {
          "@": path.resolve(fileURLToPath(new URL(".", import.meta.url)), "src"), 
      },
  },
})
