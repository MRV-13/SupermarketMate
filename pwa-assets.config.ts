import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Randlose Icons: iOS und Android runden die Ecken selbst ab.
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    apple: { ...minimal2023Preset.apple, padding: 0 },
    maskable: { ...minimal2023Preset.maskable, padding: 0 },
  },
  images: ['public/icon.svg'],
})
