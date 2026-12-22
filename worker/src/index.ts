import { handle } from './api'

interface Env { LEDGER: DurableObjectNamespace }

export class Ledger {
  constructor(private state: DurableObjectState) {}
  async fetch(request: Request) {
    return this.state.blockConcurrencyWhile(() => handle(request, this.state.storage))
  }
}

export default {
  async fetch(request: Request, env: Env) {
    // Buffer bounded JSON before entering the demo ledger's critical section.
    const chunks: Uint8Array[] = []
    let bytes = 0
    if (request.body) {
      for await (const chunk of request.body) {
        bytes += chunk.length
        if (bytes > 16384) return new Response('Payload too large', { status: 413 })
        chunks.push(chunk)
      }
    }
    const ledger = env.LEDGER.get(env.LEDGER.idFromName('pawspark-demo'))
    return ledger.fetch(request.url, { method: request.method, headers: request.headers,
      body: bytes ? new Blob(chunks) : undefined })
  },
} satisfies ExportedHandler<Env>
