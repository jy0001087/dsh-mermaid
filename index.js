// dsh-mermaid host half: serve the D2 WebAssembly engine to the browser from
// local routes so diagram rendering has zero CDN dependency at runtime.
//   GET /dsh-renderer/wasm_exec.js  — Go WASM glue (defines globalThis.Go)
//   GET /dsh-renderer/d2.wasm.br    — d2 engine, brotli-compressed; the
//     Content-Encoding header makes the browser decompress transparently.
import { readFile } from 'node:fs/promises'

export const name = 'mermaid-render'
export const inject = ['webServer']

const VENDOR_FILES = [
  {
    path: '/dsh-renderer/wasm_exec.js',
    file: './vendor/wasm_exec.js',
    type: 'text/javascript; charset=utf-8',
  },
  {
    path: '/dsh-renderer/d2.wasm.br',
    file: './vendor/d2.wasm.br',
    type: 'application/wasm',
    // 6.6MB brotli instead of 37MB raw; browsers decompress on receipt.
    headers: { 'content-encoding': 'br' },
  },
]

export function apply(ctx) {
  if (ctx.webServer === undefined) return
  for (const entry of VENDOR_FILES) {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: entry.path,
      handler: async (_req, res) => {
        try {
          const body = await readFile(new URL(entry.file, import.meta.url))
          res.writeHead(200, { 'content-type': entry.type, ...entry.headers })
          res.end(body)
        } catch {
          res.writeHead(404)
          res.end('not found')
        }
      },
    }), `dsh-renderer: ${entry.path}`)
  }
}
