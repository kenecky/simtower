import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// "single" baut alles in eine HTML-Datei, z. B. zum Testen als private Seite.
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    publicDir: single ? false : 'public',
    build: { outDir: single ? 'dist-single' : 'dist', chunkSizeWarningLimit: 1500 },
    plugins: single
      ? [viteSingleFile(), { name: 'no-icon', transformIndexHtml: (h: string) => h.replace(/<link rel="apple-touch-icon"[^>]*>\n?/, '') }]
      : [VitePWA({
          registerType: 'autoUpdate',
          manifest: {
            name: 'Mein Turm', short_name: 'Mein Turm', lang: 'de', display: 'standalone', orientation: 'portrait',
            background_color: '#0c0b2b', theme_color: '#0c0b2b', start_url: './',
            icons: [
              { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          },
          workbox: { globPatterns: ['**/*.{js,css,html,png,woff2}'], maximumFileSizeToCacheInBytes: 4_000_000 },
        })],
  };
});
