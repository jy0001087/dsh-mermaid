// Node smoke test: boot d2.wasm and render a sample diagram.
import '../vendor/wasm_exec.js'
import { readFile } from 'node:fs/promises'

const go = new globalThis.Go()
const bytes = await readFile(new URL('../d2.wasm', import.meta.url))
const { instance } = await WebAssembly.instantiate(bytes, go.importObject)
go.run(instance).catch((e) => console.error('go exit err', e))

// wait for main() to register the binding
for (let i = 0; i < 100 && typeof globalThis.d2RenderSVG !== 'function'; i++) {
  await new Promise(r => setTimeout(r, 100))
}
if (typeof globalThis.d2RenderSVG !== 'function') {
  console.error('FAIL: d2RenderSVG never registered')
  process.exit(1)
}

const t0 = Date.now()
const res = globalThis.d2RenderSVG({
  dsl: `users: shape: person
api: API
db: Database

users -> api -> db`,
  dark: false,
  sketch: false,
  center: true,
  padding: 5,
  scale: 1.0,
})
console.log('render ms:', Date.now() - t0)
const parsed = typeof res === 'string' ? JSON.parse(res) : res
if (parsed.error || parsed.userError || parsed.d2Error) {
  console.error('RENDER ERROR:', parsed.error, parsed.userError, parsed.d2Error)
  process.exit(1)
}
console.log('svg length:', parsed.svg.length)
console.log(parsed.svg.slice(0, 300))
console.log('SMOKE_OK')
process.exit(0)
