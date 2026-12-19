/**
 * The page of the editable-slides frame (`public/slides-editor/`). The app posts it a deck
 * (`agentry:deck`, a Univer slide snapshot) and it posts back the deck whenever the person changed it
 * (`agentry:deck-change`). Same origin only.
 */
import { LocaleType, Univer, UniverInstanceType, mergeLocales } from '@univerjs/core'
import { UniverRenderEnginePlugin } from '@univerjs/engine-render'
import { UniverFormulaEnginePlugin } from '@univerjs/engine-formula'
import { UniverUIPlugin } from '@univerjs/ui'
import { UniverDocsPlugin } from '@univerjs/docs'
import { UniverDocsUIPlugin } from '@univerjs/docs-ui'
import { UniverDrawingPlugin } from '@univerjs/drawing'
import { UniverSlidesPlugin } from '@univerjs/slides'
import { UniverSlidesUIPlugin } from '@univerjs/slides-ui'
import D from '@univerjs/design/locale/en-US'
import U from '@univerjs/ui/locale/en-US'
import DU from '@univerjs/docs-ui/locale/en-US'
import S from '@univerjs/slides-ui/locale/en-US'
import '@univerjs/design/lib/index.css'
import '@univerjs/ui/lib/index.css'
import '@univerjs/docs-ui/lib/index.css'
import '@univerjs/slides-ui/lib/index.css'

let univer = null
let unit = null
let last = ''
const read = () => JSON.stringify(unit.getSnapshot())

function open(deck) {
  univer?.dispose()
  document.getElementById('app').replaceChildren()
  univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: mergeLocales(D, U, DU, S) } })
  univer.registerPlugin(UniverRenderEnginePlugin)
  univer.registerPlugin(UniverFormulaEnginePlugin)
  univer.registerPlugin(UniverUIPlugin, { container: 'app' })
  univer.registerPlugin(UniverDocsPlugin)
  univer.registerPlugin(UniverDocsUIPlugin)
  univer.registerPlugin(UniverDrawingPlugin)
  univer.registerPlugin(UniverSlidesPlugin)
  univer.registerPlugin(UniverSlidesUIPlugin)
  unit = univer.createUnit(UniverInstanceType.UNIVER_SLIDE, deck)
  last = read()
}

addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.data?.type !== 'agentry:deck') return
  try {
    open(JSON.parse(event.data.deck))
  } catch (error) {
    parent.postMessage({ type: 'agentry:deck-failed', message: String(error) }, location.origin)
  }
})
setInterval(() => {
  if (!unit) return
  const now = read()
  if (now === last) return
  last = now
  parent.postMessage({ type: 'agentry:deck-change', deck: now }, location.origin)
}, 400)
parent.postMessage({ type: 'agentry:deck-ready' }, location.origin)
