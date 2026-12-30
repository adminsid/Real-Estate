import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'connect',
  base: '/connect/',
  publicDir: false,
  plugins: [react()],
  build: { outDir: '../dist/connect', emptyOutDir: true, assetsInlineLimit: 0 },
})
