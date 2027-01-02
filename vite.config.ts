/// <reference types="vitest/config" />
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { derivedFingerprints } from './scripts/derivedFingerprint.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string
}
const mediapipe = JSON.parse(
  readFileSync(new URL('./node_modules/@mediapipe/tasks-vision/package.json', import.meta.url), 'utf-8'),
) as { version: string }

/** Kode build (commit) agar pengguna bisa memastikan versi yang terpasang di HP. */
function buildId(): string {
  const ref = process.env.COMMIT_REF // disediakan Netlify / workflow GitHub Pages
  if (ref) return ref.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'lokal'
  }
}

/**
 * Lokasi aplikasi di server. Netlify: '/'. GitHub Pages: '/running-analysis-studio/' (diset workflow).
 * Semua URL di aplikasi relatif terhadap base ini.
 */
const BASE = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base: BASE,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_ID__: JSON.stringify(buildId()),
    __MEDIAPIPE_VERSION__: JSON.stringify(mediapipe.version),
    // 0.11.20: sidik jari kode pengolah GPX → cache hasil olahan bertahan antar-update selama rumusnya sama
    __DERIVED_FP__: JSON.stringify(derivedFingerprints()),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Pengguna menyetujui setiap pembaruan; tidak ada reload diam-diam di tengah analisis.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: BASE,
        name: 'Running Analysis Studio',
        short_name: 'Run Studio',
        description: 'Laboratorium analisis biomekanika lari pribadi. Offline, tanpa akun, tanpa server.',
        lang: 'id',
        dir: 'ltr',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0a0d12',
        theme_color: '#0a0d12',
        categories: ['sports', 'health', 'fitness'],
        // 0.11.40: muncul di menu Bagikan Android untuk file lari; ditangani public/share-target.js
        share_target: {
          action: `${BASE}share-target`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            files: [
              {
                name: 'files',
                accept: [
                  'application/gpx+xml', 'application/gpx', 'application/vnd.garmin.tcx+xml', 'application/vnd.ant.fit', 'application/fit', 'application/xml', 'text/xml',
                  'application/zip', 'application/x-zip-compressed', 'application/gzip', 'application/x-gzip', 'text/csv', 'application/octet-stream',
                  '.gpx', '.fit', '.tcx', '.zip', '.gz', '.csv',
                ],
              },
            ],
          },
        },
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell saja. Model AI & WASM MediaPipe (±21 MB) TIDAK di-precache:
        // dipasang atas persetujuan pengguna ke cache tersendiri (src/modules/pose/assets.ts).
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        globIgnores: ['ai/**', 'share-target.js'],
        importScripts: ['share-target.js'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Instalasi pertama: SW langsung mengontrol halaman agar status offline akurat tanpa reload.
        // Pembaruan berikutnya tetap menunggu persetujuan pengguna (tanpa skipWaiting).
        clientsClaim: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  build: {
    target: 'es2022',
    rolldownOptions: {
      output: {
        // nama kelompok `bersama` berisi daftar halaman pemakainya (sampai 100 huruf) → cukup hash
        chunkFileNames: (c) => (c.name.startsWith('bersama') ? 'assets/bersama-[hash].js' : 'assets/[name]-[hash].js'),
        // 12C+: pustaka yang jarang berubah dipisah → tetap ter-cache saat aplikasi diperbarui; chunk utama lebih kecil.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'dexie', test: /node_modules[\\/](dexie|dexie-react-hooks)[\\/]/ },
            // 0.11.60: kode yang dipakai bersama dikelompokkan per halaman pemakainya; potongan < 10 kB digabung (73 → 32 file saat dibuka)
            { name: 'bersama', test: /[\\/](src|lucide-react)[\\/]/, minShareCount: 2, entriesAware: true, entriesAwareMergeThreshold: 10_000 },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
  },
})
