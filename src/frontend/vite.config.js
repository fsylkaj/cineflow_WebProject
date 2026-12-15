import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    strictPort: true,
    // The browser only ever talks to its own origin, so the session cookie
    // can be SameSite=Strict. /api is passed on to the API Gateway.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
})
