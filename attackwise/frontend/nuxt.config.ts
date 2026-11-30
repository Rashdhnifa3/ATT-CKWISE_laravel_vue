// ATT&CKWISE frontend. A client-side app (no SSR) built to static files with `nuxt generate`
// and served by the Laravel backend on the same origin as /api.
export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  ssr: false,
  devtools: { enabled: false },
  telemetry: false,

  app: {
    head: {
      title: 'ATT&CKWISE',
      htmlAttrs: { lang: 'ar', dir: 'rtl' },
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'Threat-informed defense planning with MITRE ATT&CK and MITRE D3FEND.' },
      ],
      link: [{ rel: 'icon', href: '/favicon.ico' }],
    },
  },

  css: [
    '@fontsource/plus-jakarta-sans/400.css',
    '@fontsource/plus-jakarta-sans/600.css',
    '@fontsource/plus-jakarta-sans/700.css',
    '@fontsource/noto-kufi-arabic/400.css',
    '@fontsource/noto-kufi-arabic/600.css',
    '@fontsource/jetbrains-mono/400.css',
    '~/assets/css/base.css',
    '~/assets/css/tokens.css',
    '~/assets/css/shell.css',
    '~/assets/css/planning.css',
  ],

  runtimeConfig: {
    public: {
      // Relative: the app is served by Laravel next to the API. Override with NUXT_PUBLIC_API_BASE.
      apiBase: '/api/v1',
    },
  },

  nitro: {
    // `npm run dev` forwards API calls to the Laravel server (php artisan serve).
    devProxy: {
      '/api': { target: 'http://127.0.0.1:8000/api', changeOrigin: true },
    },
  },
})
