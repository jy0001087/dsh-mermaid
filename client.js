// dsh-mermaid browser half: render ```mermaid code blocks in the chat flow
// as inline SVG. Plain DOM approach (same style as dsh-synapse): a
// MutationObserver watches the conversation, finalized code blocks whose
// language banner reads "mermaid" are replaced by a mermaid-rendered figure;
// clicking the figure toggles back to source. Light/dark themes are probed
// from the page and figures re-render on flips.
window.__ModuleLoader__.load({
  id: 'dsh-mermaid',
  factory: () => {
    const module = { exports: {} }

    const CDN = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js'
    const CDN_FALLBACK = 'https://unpkg.com/mermaid@11/dist/mermaid.min.js'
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

      let libPromise = null
      const loadScript = src => new Promise((resolve, reject) => {
        const s = document.createElement('script')
        s.src = src
        s.onload = () => resolve(window.mermaid)
        s.onerror = () => { s.remove(); reject(new Error(`load failed: ${src}`)) }
        document.head.append(s)
      })
      const loadMermaid = () => {
        if (window.mermaid) return Promise.resolve(window.mermaid)
        if (libPromise) return libPromise
        libPromise = loadScript(CDN)
          .catch(() => loadScript(CDN_FALLBACK))
          .catch((err) => { libPromise = null; throw err })
        return libPromise
      }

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

      let initedDark = null
      const ensureInit = (mermaid) => {
        const dark = isDark()
        if (initedDark === dark) return
        initedDark = dark
        mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'default' })
      }

      const handled = new WeakSet()
      let seq = 0

      const renderBlock = async (block) => {
        if (handled.has(block)) return
        handled.add(block)
        const pre = block.querySelector('pre')
        if (pre === null || typeof pre.textContent !== 'string') return
        const code = pre.textContent
        const id = `dsh-mmd-${++seq}`
        try {
          const mermaid = await loadMermaid()
          ensureInit(mermaid)
          const out = await mermaid.render(id, code)
          // mermaid parks a measuring node at #d<id>; sweep it either way.
          document.getElementById(`d${id}`)?.remove()
          const fig = document.createElement('div')
          fig.className = 'dsh-mermaid-figure'
          fig.title = '点击切换 图 / 源码'
          fig.innerHTML = out.svg
          fig.addEventListener('click', () => {
            block.setAttribute('data-dsh-mode',
              block.getAttribute('data-dsh-mode') === 'svg' ? 'code' : 'svg')
          })
          block.classList.add('dsh-mermaid-block')
          block.appendChild(fig)
          block.setAttribute('data-dsh-mode', 'svg')
        } catch (err) {
          document.getElementById(`d${id}`)?.remove()
          block.querySelector('.dsh-mermaid-err')?.remove()
          const errEl = document.createElement('div')
          errEl.className = 'dsh-mermaid-err'
          errEl.textContent = `mermaid 渲染失败: ${err instanceof Error ? err.message : String(err)}`
          block.appendChild(errEl)
        }
      }

      // The banner div's class is CSS-module hashed; identify mermaid blocks
      // by their leaf banner text instead ("mermaid"), which only appears
      // after the message finalizes — free streaming protection.
      const isMermaidBanner = (block) => {
        const divs = block.querySelectorAll('div')
        for (const d of divs) {
          if (d.childElementCount === 0 && d.textContent?.trim() === 'mermaid') return true
        }
        return false
      }

      const scan = () => {
        document.querySelectorAll('.md-code-block').forEach((b) => {
          if (handled.has(b)) return
          if (isMermaidBanner(b)) void renderBlock(b)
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
