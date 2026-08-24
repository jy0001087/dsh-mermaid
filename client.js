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
      const renderD2Svg = (code, dark) => {
        // All fields are required by the wasm ABI (missing keys panic).
        const out = globalThis.d2RenderSVG({
          dsl: code, dark, sketch: false, center: true, padding: 8, scale: 1,
        })
        const parsed = typeof out === 'string' ? JSON.parse(out) : out
        const errText = parsed.d2Error || parsed.userError || parsed.error
        if (errText) throw new Error(errText)
        return parsed.svg
      }

      // ---------- block rendering ----------
      const handled = new WeakSet()

      const renderBlock = async (block, lang) => {
        if (handled.has(block)) return
        handled.add(block)
        const pre = block.querySelector('pre')
        if (pre === null || typeof pre.textContent !== 'string') return
        const code = pre.textContent
        try {
          let svg
          if (lang === 'd2') {
            await bootD2()
            svg = renderD2Svg(code, isDark())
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
          fig.title = '点击切换 图 / 源码'
          fig.innerHTML = svg
          fig.addEventListener('click', () => {
            block.setAttribute('data-dsh-mode',
              block.getAttribute('data-dsh-mode') === 'svg' ? 'code' : 'svg')
          })
          block.classList.add('dsh-mermaid-block')
          block.appendChild(fig)
          block.setAttribute('data-dsh-mode', 'svg')
        } catch (err) {
          block.querySelector('.dsh-mermaid-err')?.remove()
          const errEl = document.createElement('div')
          errEl.className = 'dsh-mermaid-err'
          errEl.textContent = `${lang} 渲染失败: ${err instanceof Error ? err.message : String(err)}`
          block.appendChild(errEl)
        }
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
