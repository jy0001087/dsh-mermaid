// dsh-mermaid browser half: render diagram code blocks in the chat flow as
// inline SVG. Two engines:
//   ```d2      → D2 engine (Go WASM, self-hosted at /dsh-renderer/*) — primary
//   ```mermaid → mermaid@11 from CDN — kept for legacy blocks
// Plain DOM approach (same style as dsh-synapse): a MutationObserver watches
// the conversation; finalized code blocks are identified by their language
// banner text (CSS module classes are hashed), replaced by a figure, and the
// source <pre> is hidden. Clicking toggles figure/source. Light/dark themes
// are probed from the page and figures re-render on flips.
window.__ModuleLoader__.load({
  id: 'dsh-mermaid',
  factory: () => {
    const module = { exports: {} }

    const MERMAID_CDN = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js'
    const MERMAID_CDN_FALLBACK = 'https://unpkg.com/mermaid@11/dist/mermaid.min.js'
    const D2_GLUE_URL = '/dsh-renderer/wasm_exec.js'
    const D2_WASM_URL = '/dsh-renderer/d2.wasm.br'
    // Debounce for DOM mutation bursts (streaming chunks land many mutations).
    const SCAN_DEBOUNCE_MS = 300
    // Poll cadence for theme flips; DSH exposes no theme-change event here.
    const THEME_POLL_MS = 2000

    module.exports.inject = []
    module.exports.apply = () => {
      if (typeof document === 'undefined') return

      const style = document.createElement('style')
      style.textContent = [
        '.dsh-mermaid-figure{padding:10px 6px;overflow-x:auto;text-align:center;cursor:pointer;}',
        '.dsh-mermaid-figure svg{max-width:100%;height:auto;}',
        '.dsh-mermaid-err{color:#e06c75;font-size:12px;padding:4px 8px;font-family:monospace;white-space:pre-wrap;}',
        '.dsh-mermaid-block[data-dsh-mode="svg"] pre{display:none;}',
      ].join('\n')
      document.head.append(style)

      // ---------- theme probe ----------
      const isDark = () => {
        try {
          const doc = document.documentElement
          const attr = (doc.getAttribute('data-theme') || '').toLowerCase()
          if (attr.includes('dark')) return true
          if (attr.includes('light')) return false
          if (doc.classList.contains('dark')) return true
          const bg = getComputedStyle(document.body).backgroundColor
          const m = bg.match(/(\d+)[,\s]+(\d+)[,\s]+(\d+)/)
          if (m) {
            const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])
            return lum < 128
          }
        } catch { /* theme probe is best-effort; default to light */ }
        return false
      }

      // ---------- mermaid engine ----------
      let libPromise = null
      const loadScript = src => new Promise((resolve, reject) => {
        const s = document.createElement('script')
        s.src = src
        s.onload = () => resolve()
        s.onerror = () => { s.remove(); reject(new Error(`load failed: ${src}`)) }
        document.head.append(s)
      })
      const loadMermaid = () => {
        if (window.mermaid) return Promise.resolve(window.mermaid)
        if (libPromise) return libPromise
        libPromise = loadScript(MERMAID_CDN)
          .catch(() => loadScript(MERMAID_CDN_FALLBACK))
          .catch((err) => { libPromise = null; throw err })
          .then(() => window.mermaid)
        return libPromise
      }
      let initedDark = null
      const ensureMermaidInit = (mermaid) => {
        const dark = isDark()
        if (initedDark === dark) return
        initedDark = dark
        mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'default' })
      }

      // ---------- D2 engine (self-hosted Go WASM) ----------
      let d2BootPromise = null
      const bootD2 = () => {
        if (typeof globalThis.d2RenderSVG === 'function') return Promise.resolve()
        if (d2BootPromise) return d2BootPromise
        d2BootPromise = new Promise((resolve, reject) => {
          loadScript(D2_GLUE_URL).then(() => {
            const go = new globalThis.Go()
            const run = WebAssembly.instantiateStreaming(fetch(D2_WASM_URL), go.importObject)
              .catch(() => fetch(D2_WASM_URL)
                .then(r => r.arrayBuffer())
                .then(bytes => WebAssembly.instantiate(bytes, go.importObject)))
              .then(({ instance }) => go.run(instance))
            run.catch((err) => { d2BootPromise = null; reject(err) })
            // main() registers globalThis.d2RenderSVG then parks on select{}
            const t0 = Date.now()
            const poll = window.setInterval(() => {
              if (typeof globalThis.d2RenderSVG === 'function') {
                window.clearInterval(poll)
                resolve()
              } else if (Date.now() - t0 > 30000) {
                window.clearInterval(poll)
                d2BootPromise = null
                reject(new Error('D2 engine boot timeout'))
              }
            }, 100)
          }).catch((err) => { d2BootPromise = null; reject(err) })
        })
        return d2BootPromise
      }
      const renderD2Svg = (code, dark, sketch) => {
        // All fields are required by the wasm ABI (missing keys panic).
        const raw = globalThis.d2RenderSVG({
          dsl: code, dark, sketch, center: true, padding: 8, scale: 1,
        })
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
        const errText = parsed.d2Error || parsed.userError || parsed.error
        if (errText) throw new Error(errText)
        return recolor(parsed.svg, dark ? DARK_PALETTE : LIGHT_PALETTE)
      }

      // The wasm hardcodes its themes (NeutralGrey / DarkFlagship), but every
      // color flows through semantic CSS classes (N1..N7 neutrals, B1..B6
      // accents, AA/AB container shades) inside the embedded stylesheet.
      // Rewriting those class values re-themes any render without touching
      // the wasm. Keyed by class name, so it works over either built-in theme.
      const LIGHT_PALETTE = {
        N1: '#1a2233', N2: '#4c566a', N3: '#8b93a7', N4: '#c8cfdd',
        N5: '#dde3ee', N6: '#eef2f9', N7: '#ffffff',
        B1: '#2563eb', B2: '#3b82f6', B3: '#60a5fa', B4: '#93c5fd',
        B5: '#bfdbfe', B6: '#dbeafe',
        AA2: '#dbeafe', AA4: '#eef2f9', AA5: '#f6f8fc',
        AB4: '#e3eaf6', AB5: '#f1f5fb',
      }
      const DARK_PALETTE = {
        N1: '#e6ebf5', N2: '#b8c0d4', N3: '#8892ab', N4: '#4a5470',
        N5: '#39415c', N6: '#2b3350', N7: '#161c30',
        B1: '#7aa2f7', B2: '#89b4fa', B3: '#a5c2ff', B4: '#5d76b3',
        B5: '#414e78', B6: '#303a5c',
        AA2: '#414e78', AA4: '#303a5c', AA5: '#262e49',
        AB4: '#333d61', AB5: '#242b45',
      }
      function recolor(svg, target) {
        try {
          const css = [...svg.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)]
            .map(m => m[1]).join('\n')
          const map = {}
          for (const m of css.matchAll(/\.(?:fill|stroke|color)-(\w+)\s*\{([^}]*)\}/g)) {
            const cls = m[1]
            if (!(cls in target)) continue
            const cur = m[2].match(/(?:fill|stroke|color):\s*(#[0-9A-Fa-f]{3,8})/)
            if (cur) map[cur[1].toUpperCase()] = target[cls]
          }
          let out = svg
          for (const [from, to] of Object.entries(map)) out = out.split(from).join(to)
          return out
        } catch { /* recolor is cosmetic only */ return svg }
      }

      // ---------- block rendering ----------
      const handled = new WeakSet()

      const paint = async (block, lang, sketch) => {
        const pre = block.querySelector('pre')
        if (pre === null || typeof pre.textContent !== 'string') return
        const code = pre.textContent
        block.querySelector('.dsh-mermaid-figure')?.remove()
        block.querySelector('.dsh-mermaid-err')?.remove()
        try {
          let svg
          if (lang === 'd2') {
            await bootD2()
            svg = renderD2Svg(code, isDark(), sketch)
          } else {
            const mermaid = await loadMermaid()
            ensureMermaidInit(mermaid)
            const id = `dsh-mmd-${Math.random().toString(36).slice(2)}`
            const out = await mermaid.render(id, code)
            document.getElementById(`d${id}`)?.remove() // sweep mermaid's measuring node
            svg = out.svg
          }
          const fig = document.createElement('div')
          fig.className = 'dsh-mermaid-figure'
          fig.title = '点击切换 图 / 源码 · 双击切换手绘风格'
          fig.innerHTML = svg
          fig.addEventListener('click', () => {
            block.setAttribute('data-dsh-mode',
              block.getAttribute('data-dsh-mode') === 'svg' ? 'code' : 'svg')
          })
          fig.addEventListener('dblclick', (ev) => {
            ev.preventDefault()
            if (lang !== 'd2') return
            const next = block.dataset.dshSketch === '1' ? '' : '1'
            block.dataset.dshSketch = next
            void paint(block, lang, next === '1')
          })
          block.classList.add('dsh-mermaid-block')
          block.appendChild(fig)
          block.setAttribute('data-dsh-mode', 'svg')
        } catch (err) {
          const errEl = document.createElement('div')
          errEl.className = 'dsh-mermaid-err'
          errEl.textContent = `${lang} 渲染失败: ${err instanceof Error ? err.message : String(err)}`
          block.appendChild(errEl)
        }
      }

      const renderBlock = async (block, lang) => {
        if (handled.has(block)) return
        handled.add(block)
        await paint(block, lang, false)
      }

      // The banner div's class is CSS-module hashed; identify diagram blocks
      // by their leaf banner text ("d2" / "mermaid"), which only appears
      // after the message finalizes — free streaming protection.
      const LANGS = ['d2', 'mermaid']
      const bannerLang = (block) => {
        const divs = block.querySelectorAll('div')
        for (const d of divs) {
          if (d.childElementCount !== 0 || d.textContent === null) continue
          const text = d.textContent.trim()
          if (LANGS.includes(text)) return text
        }
        return null
      }

      const scan = () => {
        document.querySelectorAll('.md-code-block').forEach((b) => {
          if (handled.has(b)) return
          const lang = bannerLang(b)
          if (lang !== null) void renderBlock(b, lang)
          else handled.add(b)
        })
      }

      const rerenderAllForTheme = () => {
        document.querySelectorAll('.dsh-mermaid-block').forEach((b) => {
          b.querySelector('.dsh-mermaid-figure')?.remove()
          b.querySelector('.dsh-mermaid-err')?.remove()
          b.classList.remove('dsh-mermaid-block')
          b.removeAttribute('data-dsh-mode')
          handled.delete(b)
        })
        scan()
      }

      let scanTimer = null
      const scheduleScan = () => {
        if (scanTimer !== null) return
        scanTimer = window.setTimeout(() => { scanTimer = null; scan() }, SCAN_DEBOUNCE_MS)
      }

      const observer = new MutationObserver(scheduleScan)
      observer.observe(document.body, { childList: true, subtree: true })

      let lastDark = isDark()
      const themePoll = window.setInterval(() => {
        const dark = isDark()
        if (dark !== lastDark) {
          lastDark = dark
          initedDark = null
          rerenderAllForTheme()
        }
      }, THEME_POLL_MS)

      scan()
    }
    return module.exports
  },
})
