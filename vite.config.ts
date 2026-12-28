import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// base './', damit die App auch unter einem Unterpfad läuft.
// mode "demo": alles in eine Datei, ohne Service Worker, mit Beispieldaten.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __BUILT__: JSON.stringify(new Date().toISOString()) },
  build: mode === 'demo' ? { outDir: 'dist-demo', assetsInlineLimit: 1_000_000, cssCodeSplit: false } : {},
  plugins: [
    react(),
    mode !== 'demo' && VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'LA Trainingsplan',
        short_name: 'LA Trainingsplan',
        description: 'Trainingspläne und Ergebnisse für den Kraftraum',
        lang: 'de',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#FFFFFF',
        theme_color: '#0C447C',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { importScripts: ['push-sw.js'], navigateFallback: 'index.html', globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
    }),
  ],
}))
