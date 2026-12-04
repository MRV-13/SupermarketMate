/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // GitHub Pages liefert unter https://mrv-13.github.io/SupermarketMate/ aus; lokal bleibt es bei /.
  base: command === 'build' ? '/SupermarketMate/' : '/',
  // Sichtbare Version, um auf dem iPhone zu prüfen, ob das Update angekommen ist.
  define: { __BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev') },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Icons und <link>-Tags werden beim Build aus public/icon.svg erzeugt (pwa-assets.config.ts).
      pwaAssets: { config: true, overrideManifestIcons: true },
      manifest: {
        name: 'SupermarketMate',
        short_name: 'Einkauf',
        description: 'Einkaufsliste, die sich nach deinem Supermarkt sortiert',
        lang: 'de',
        theme_color: '#1f7a4d',
        background_color: '#ffffff',
        display: 'standalone',
      },
    }),
  ],
  test: {
    passWithNoTests: true,
  },
}))
