export default defineNuxtConfig({
  modules: [
    '../src/module',
  ],

  fetchInspector: {
    enabled: process.env.NUXT_APP_MODE !== 'production',
    logBody: true,
    logHeaders: false,
    maxLogs: 50,
    // filterUrls: ['/health', '/_nuxt/'],
  },
})
