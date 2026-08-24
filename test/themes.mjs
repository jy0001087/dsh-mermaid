import '../vendor/wasm_exec.js'
import { readFile } from 'node:fs/promises'
const go = new globalThis.Go()
const bytes = await readFile(new URL('../d2.wasm', import.meta.url))
const { instance } = await WebAssembly.instantiate(bytes, go.importObject)
go.run(instance).catch(() => {})
for (let i = 0; i < 100 && typeof globalThis.d2RenderSVG !== 'function'; i++) await new Promise(r => setTimeout(r, 100))

function paletteOf(dsl) {
  const out = globalThis.d2RenderSVG({ dsl, dark: false, sketch: false, center: true, padding: 8, scale: 1 })
  const p = JSON.parse(out)
  if (p.error || p.userError || p.d2Error) return ['ERR ' + (p.d2Error || '').slice(0, 80)]
  // colors live in .fill-* CSS classes spread across ALL <style> blocks
  const css = [...p.svg.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)].map(m => m[1]).join('\n')
  return [...new Set([...css.matchAll(/\.fill-(\w+)\s*\{\s*fill:\s*([^;]+);/g)].map(m => `${m[1]}=${m[2].trim()}`))]
}

const variants = [
  ['plain', 'a; b; c'],
  ['theme4-flagship', 'vars: { d2-config: { theme-id: 4 } }\na; b; c'],
  ['theme5-aubergine', 'vars: { d2-config: { theme-id: 5 } }\na; b; c'],
]
for (const [name, dsl] of variants) {
  console.log(name.padEnd(18), '->', paletteOf(dsl).join(' '))
}
process.exit(0)
