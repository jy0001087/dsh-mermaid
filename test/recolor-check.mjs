import '../vendor/wasm_exec.js'
import { readFile } from 'node:fs/promises'
const go = new globalThis.Go()
const bytes = await readFile(new URL('../d2.wasm', import.meta.url))
const { instance } = await WebAssembly.instantiate(bytes, go.importObject)
go.run(instance).catch(() => {})
for (let i = 0; i < 100 && typeof globalThis.d2RenderSVG !== 'function'; i++) await new Promise(r => setTimeout(r, 100))

// mirror of client.js recolor + palettes
const LIGHT_PALETTE = { N1:'#1a2233',N2:'#4c566a',N3:'#8b93a7',N4:'#c8cfdd',N5:'#dde3ee',N6:'#eef2f9',N7:'#ffffff',B1:'#2563eb',B2:'#3b82f6',B3:'#60a5fa',B4:'#93c5fd',B5:'#bfdbfe',B6:'#dbeafe',AA2:'#dbeafe',AA4:'#eef2f9',AA5:'#f6f8fc',AB4:'#e3eaf6',AB5:'#f1f5fb' }
function recolor(svg, target) {
  const css = [...svg.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)].map(m => m[1]).join('\n')
  const map = {}
  for (const m of css.matchAll(/\.(?:fill|stroke|color)-(\w+)\s*\{([^}]*)\}/g)) {
    const cls = m[1]
    if (!(cls in target)) continue
    const cur = m[2].match(/(?:fill|stroke|color):\s*(#[0-9A-Fa-f]{3,8})/)
    if (cur) map[cur[1].toUpperCase()] = target[cls]
  }
  let out = svg
  for (const [from, to] of Object.entries(map)) out = out.split(from).join(to)
  return { out, replaced: Object.keys(map).length }
}
const dsl = 'a: Hello {style.fill: honeydew}\na -> b: edge\nx: {\n  y\n  z\n}\nc.d -> x'
const p = JSON.parse(globalThis.d2RenderSVG({ dsl, dark:false, sketch:false, center:true, padding:8, scale:1 }))
if (p.error || p.userError || p.d2Error) { console.log('RENDER ERR', p.d2Error); process.exit(1) }
const { out, replaced } = recolor(p.svg, LIGHT_PALETTE)
console.log('classes remapped:', replaced)
console.log('old B1 #0A0F25 gone:', !out.includes('#0A0F25'))
console.log('new blue present:', out.includes('#2563EB') || out.includes('#2563eb'))
console.log('inline style.fill preserved:', /fill:\s*honeydew/i.test(out))
process.exit(0)
