import { defineConfig } from 'vite'

// The static demo shares the API's pure analytics functions.
export default defineConfig({
  build: { commonjsOptions: { include: [/node_modules/, /business\.cjs$/] } }
})
