import { defineBuildConfig } from 'unbuild'

export default defineBuildConfig({
  externals: ['nuxt', '@nuxt/kit', '@nuxt/schema'],
})
