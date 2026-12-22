import { defineConfig, type Connect } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { handle, type Store } from '../worker/src/api'
import { artifactUrl, vision } from './src/core/contract'

// The dev/preview adapter shares all scoring, validation and response logic with
// the deployed Worker. Only its storage lifetime and IP source differ.
function mount(server: { middlewares: Connect.Server; config: { publicDir: string } }) {
  const visionUrl = artifactUrl(vision.artifact_path)
  const data = new Map()
  const db: Store = { async get(key) { return data.get(key) }, async put(key, value) { data.set(key, value) } }
  let queue = Promise.resolve()
  server.middlewares.use(async (req, res, next) => {
    if (req.url === visionUrl && !existsSync(resolve(server.config.publicDir, '.' + visionUrl))) {
      res.writeHead(204).end()
      return
    }
    if (!req.url?.startsWith('/api/')) return next()
    try {
      let body = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        body += part
        if (Buffer.byteLength(body) > 16384) { res.writeHead(413).end(); return }
      }
      const headers = new Headers(req.headers as Record<string, string>)
      headers.set('CF-Connecting-IP', req.socket.remoteAddress ?? 'local')
      const request = new Request('http://localhost' + req.url, { method: req.method, headers, body: body || undefined })
      const job = queue.then(() => handle(request, db))
      queue = job.then(() => {}, () => {})
      const result = await job
      res.writeHead(result.status, Object.fromEntries(result.headers))
      res.end(await result.text())
    } catch (e) { next(e) }
  })
}

export default defineConfig({
  plugins: [react(), { name: 'demo-api', configureServer: mount, configurePreviewServer: mount }],
  server: { fs: { allow: [resolve('.'), resolve('../contracts')] } },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { target: 'es2022', license: { fileName: 'licenses.md' } },
})
