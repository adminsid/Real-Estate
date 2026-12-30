import { randomUUID } from 'node:crypto'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'

const release = { id: randomUUID(), builtAt: new Date().toISOString() }

export default defineConfig({
  define: { __APP_RELEASE_ID__: JSON.stringify(release.id) },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [
    react(),
    {
      name: 'workspace-release',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'app-release.json',
          source: JSON.stringify(release),
        })
      },
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.ico', 'icons/*.png', 'robots.txt'],
      manifest: {
        name: 'RE Workspace',
        short_name: 'REWorkspace',
        description: 'Your Real Estate Command Center — Globally Available',
        theme_color: '#0F2040',
        background_color: '#0F2040',
        display: 'standalone',
        orientation: 'portrait-primary',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Activate fresh files without navigating tabs; AppRefresh alone controls page reloads.
        skipWaiting: true,
        importScripts: ['release-assets-sw.js'],
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        navigateFallbackDenylist: [/^\/api/],
        // Business data is stored only through the explicitly scoped offline vault.
        runtimeCaching: [],
      },
      devOptions: { enabled: true },
    }),
  ],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8123',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          icons: ['lucide-react'],
        },
      },
    },
  },
})
