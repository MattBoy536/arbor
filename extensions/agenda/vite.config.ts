import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createApiMiddleware } from './server.mjs'

const api = createApiMiddleware()

const stateApiPlugin = (): Plugin => ({
  name: 'agenda-state-api',
  configureServer(server) { server.middlewares.use(api) },
  configurePreviewServer(server) { server.middlewares.use(api) },
})

export default defineConfig({
  plugins: [react(), stateApiPlugin()],
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
})
