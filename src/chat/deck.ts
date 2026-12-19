/**
 * The slide runtime for `kind: 'slides'`: the agent writes only `<section class="slide">` elements and its own
 * `<style>`; this adds the fixed 1920x1080 box, scaling, one-slide-at-a-time display, keys, click and a counter.
 * Plain strings: they are written into the locked frame (or a downloaded file) ahead of the slides.
 */
import { docHtml, docStandalone } from './doc'
import { deckHtml } from './slide-deck'

/** `translate` and `scale` rather than `transform`, so a slide's own transform animations still work. */
const DECK_STYLE = `html,body{margin:0;height:100%;overflow:hidden}
section.slide{position:fixed!important;left:50%!important;top:50%!important;width:1920px!important;height:1080px!important;margin:0!important;box-sizing:border-box!important;overflow:hidden!important;translate:-50% -50%;scale:var(--deck-scale,1)}
section.slide:not(.active){display:none!important}
#deck-counter{position:fixed;right:8px;bottom:8px;z-index:2147483647;padding:2px 8px;border-radius:999px;background:rgba(0,0,0,.55);color:#fff;font:12px/1.5 system-ui,sans-serif;pointer-events:none}
#deck-counter:empty{display:none}`

const DECK_SCRIPT = `(function () {
  var live = __LIVE__
  var index = 0
  var moved = false
  var counter = document.createElement('div')
  counter.id = 'deck-counter'
  function slides() { return document.querySelectorAll('section.slide') }
  function show() {
    var all = slides()
    if (live && !moved) index = all.length - 1
    index = Math.max(0, Math.min(index, all.length - 1))
    for (var i = 0; i < all.length; i++) all[i].classList.toggle('active', i === index)
    if (!counter.isConnected) document.documentElement.appendChild(counter)
    var text = all.length ? (index + 1) + ' / ' + all.length : ''
    if (counter.textContent !== text) counter.textContent = text
  }
  function go(next) { moved = true; index = next; show() }
  function fit() { document.documentElement.style.setProperty('--deck-scale', String(Math.min(window.innerWidth / 1920, window.innerHeight / 1080))) }
  var CONTROLS = 'a,button,input,select,textarea,label,summary,video,audio,[onclick],[contenteditable]'
  window.addEventListener('keydown', function (e) {
    if (e.target && e.target.closest && e.target.closest('input,select,textarea,[contenteditable]')) return
    var key = e.key
    if (key === 'ArrowRight' || key === 'ArrowDown' || key === 'PageDown' || key === ' ') go(index + 1)
    else if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp') go(index - 1)
    else if (key === 'Home') go(0)
    else if (key === 'End') go(slides().length - 1)
    else return
    e.preventDefault()
  })
  window.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest(CONTROLS)) return
    go(index + 1)
  })
  window.addEventListener('resize', fit)
  new MutationObserver(show).observe(document, { childList: true, subtree: true })
  fit()
  show()
})()`

/** What goes ahead of the slides. While `live` the last slide shows (the one being written), otherwise the first. */
export function deckPrefix(live: boolean): string {
  return `<style>${DECK_STYLE}</style><script>${DECK_SCRIPT.replace('__LIVE__', String(live))}</script>`
}

/** The app as a file that opens by itself in a browser. */
export function standaloneHtml(app: { html: string; kind: string; title?: string }): string {
  if (app.kind === 'deck') return standaloneHtml({ ...app, kind: 'slides', html: deckHtml(app.html) })
  if (app.kind === 'doc') return docStandalone(docHtml(app.html), app.title ?? 'Document')
  if (app.kind !== 'slides') return app.html
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--app-bg:#fff;--app-fg:#111;--app-muted:#666;--app-border:#ddd;--app-accent:#333}body{background:var(--app-bg);color:var(--app-fg);font-family:system-ui,sans-serif}</style>${deckPrefix(false)}</head><body>${app.html}</body></html>`
}

/** Ahead of an app in edit mode: its animations and transitions sit at their end (so the text is where it will be) and the editable text shows it. */
export const EDIT_STYLE = `<style>*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;animation-fill-mode:forwards!important;transition:none!important}[contenteditable]{cursor:text;outline-offset:2px}[contenteditable]:hover{outline:1px dashed var(--app-accent,currentColor)}[contenteditable]:focus{outline:2px solid var(--app-accent,currentColor)}</style>`
