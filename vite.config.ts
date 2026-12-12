import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createApiMiddleware } from './server.mjs'

// La même API de persistance que le serveur standalone : la forêt vit dans data/arbor.json,
// quel que soit le port de dev ou le navigateur.
const api = createApiMiddleware()

const stateApiPlugin = (): Plugin => ({
  name: 'arbor-state-api',
  configureServer(server) { server.middlewares.use(api) },
  configurePreviewServer(server) { server.middlewares.use(api) },
})

export default defineConfig({
  plugins: [react(), stateApiPlugin()],
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
})
