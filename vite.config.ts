import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { get } from 'node:http'
import { defineConfig } from 'vite'
import { startServer } from './src/server/server.ts'

const backendPort = Number(process.env.ARGUS_PORT ?? 4321)

function backendIsAvailable() {
  return new Promise<boolean>((resolve) => {
    const request = get(`http://127.0.0.1:${backendPort}/api/health`, (response) => {
      response.resume()
      resolve(response.statusCode === 200)
    })
    request.setTimeout(500, () => request.destroy())
    request.on('error', () => resolve(false))
  })
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    {
      name: 'argus-local-backend',
      async configureServer(viteServer) {
        let backend: ReturnType<typeof startServer> | undefined
        if (!(await backendIsAvailable())) {
          backend = startServer({ demo: true, open: false })
          await new Promise<void>((resolve, reject) => {
            backend?.once('listening', resolve)
            backend?.once('error', reject)
          })
        }
        viteServer.httpServer?.once('close', () => backend?.close())
      },
    },
  ],
  server: {
    proxy: {
      '/api': `http://127.0.0.1:${backendPort}`,
    },
  },
})
