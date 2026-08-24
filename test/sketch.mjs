import '../vendor/wasm_exec.js'
import { readFile } from 'node:fs/promises'
const go = new globalThis.Go()
const bytes = await readFile(new URL('../d2.wasm', import.meta.url))
const { instance } = await WebAssembly.instantiate(bytes, go.importObject)
go.run(instance).catch(() => {})
for (let i = 0; i < 100 && typeof globalThis.d2RenderSVG !== 'function'; i++) await new Promise(r => setTimeout(r, 100))
const out = globalThis.d2RenderSVG({ dsl: 'a -> b -> c', dark: false, sketch: true, center: true, padding: 8, scale: 1 })
const p = JSON.parse(out)
console.log('err:', p.error || p.userError || p.d2Error || 'none')
console.log('has rough paths:', /stroke-linecap|sketch|x-pointer|rough/.test(p.svg), '| len:', (p.svg||'').length)
// count path elements as roughness proxy
console.log('path count:', ((p.svg||'').match(/<path/g)||[]).length)
process.exit(0)
