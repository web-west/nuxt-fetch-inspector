import { defineNuxtModule, addPlugin, createResolver } from '@nuxt/kit'
import type { ModuleOptions } from './runtime/types'

export type { ModuleOptions }

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: 'nuxt-fetch-inspector',
    configKey: 'fetchInspector',
    compatibility: {
      nuxt: '>=3.0.0',
    },
  },

  defaults: {
    enabled: true,
    logBody: true,
    logHeaders: true,
    maxLogs: 100,
    filterUrls: [],
  },

  setup(options, nuxt) {
    // Якщо вимкнено — нічого не додаємо, нуль впливу на бандл
    if (!options.enabled) {
      return
    }

    const resolver = createResolver(import.meta.url)

    // Передаємо налаштування в runtime через runtimeConfig
    nuxt.options.runtimeConfig.public.fetchInspector = {
      logBody: options.logBody,
      logHeaders: options.logHeaders,
      maxLogs: options.maxLogs,
      filterUrls: options.filterUrls ?? [],
    }

    // Реєструємо один плагін для server і client
    addPlugin({
      src: resolver.resolve('./runtime/plugin'),
      mode: 'all',
    })
  },
})
