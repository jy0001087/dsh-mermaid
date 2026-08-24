import '../vendor/wasm_exec.js'
import { readFile } from 'node:fs/promises'
const go = new globalThis.Go()
const bytes = await readFile(new URL('../d2.wasm', import.meta.url))
const { instance } = await WebAssembly.instantiate(bytes, go.importObject)
go.run(instance).catch(() => {})
for (let i = 0; i < 100 && typeof globalThis.d2RenderSVG !== 'function'; i++) await new Promise(r => setTimeout(r, 100))
const out = globalThis.d2RenderSVG({ dsl: 'a: {style.fill: red}\nb', dark: false, sketch: false, center: true, padding: 8, scale: 1 })
const p = JSON.parse(out)
const svg = p.svg || ''
console.log('len', svg.length, 'err', p.error || p.userError || p.d2Error)
const styles = svg.match(/<style[\s\S]{0,600}?<\/style>/)
console.log(styles ? styles[0].slice(0, 500) : '(no style block)')
console.log(svg.slice(200, 600))
process.exit(0)
