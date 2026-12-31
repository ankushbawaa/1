import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        manifestFilename: 'manifest.webmanifest',
        includeAssets: [
          'favicon.svg',
          'favicon.ico',
          'favicon-16x16.png',
          'favicon-32x32.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'offline.html',
        ],
        manifest: {
          id: '/',
          name: 'BAWA & CO. — MAISON AURELLE',
          short_name: 'BAWA & CO.',
          description:
            'Elegance in Every Detail. Handcrafted Indian jhumkas by Bawa & Co. — Maison Aurelle with insured Pan-India delivery.',
          lang: 'en-IN',
          dir: 'ltr',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'portrait-primary',
          background_color: '#F8F2E7',
          theme_color: '#141311',
          categories: ['shopping', 'lifestyle'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          // Precache app shell and brand icons only (never user uploads or large temp assets)
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/uploads/**', '**/assets/aistudio/**'],
          navigateFallback: null,
          runtimeCaching: [
            // Never cache backend APIs, payments, invoices, auth, or webhooks
            {
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/api/') ||
                url.pathname.endsWith('.pdf') ||
                url.pathname.startsWith('/uploads/'),
              handler: 'NetworkOnly',
            },
            // Never cache Firebase, Firestore, Auth, Razorpay, or Google Workspace API calls
            {
              urlPattern: ({ url }) =>
                /(?:firestore|identitytoolkit|securetoken|firebase|googleapis|razorpay|gstatic\.com\/firebasejs|chat\.googleapis)/i.test(
                  url.hostname
                ) &&
                !url.hostname.includes('fonts.googleapis.com') &&
                !url.hostname.includes('fonts.gstatic.com'),
              handler: 'NetworkOnly',
            },
            // Always prefer fresh HTML documents so releases and live prices update promptly;
            // fall back to /offline.html only when network is unavailable.
            {
              urlPattern: ({ request, url }) =>
                request.mode === 'navigate' &&
                !url.pathname.startsWith('/api/') &&
                !url.pathname.startsWith('/uploads/') &&
                !url.pathname.endsWith('.pdf'),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'bawa-pages-v1',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [200],
                },
                plugins: [
                  {
                    handlerDidError: async () => {
                      const cachedOffline = await caches.match('/offline.html');
                      return cachedOffline || Response.error();
                    },
                  },
                ],
              },
            },
            // Cache Google Fonts stylesheets and font files for fast repeat loads
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'bawa-google-fonts-css',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'bawa-google-fonts-files',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            // Static bundled campaign imagery (safe to revalidate in background)
            {
              urlPattern: ({ url, request }) =>
                request.destination === 'image' &&
                url.origin === self.location.origin &&
                url.pathname.startsWith('/assets/') &&
                !url.pathname.startsWith('/assets/aistudio/'),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'bawa-static-images-v1',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 14,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'classic',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
