'use client'

/** A workspace file filling the canvas: a spreadsheet in the sheet editor, anything else in its usual preview. */
import * as stylex from '@stylexjs/stylex'
import { useContext, useState } from 'react'
import { useOpenFile } from '@/chat/open-file'
import { isSheetFile } from '@/chat/sheet-file'
import { renderersFor } from '@/preview/renderers'
import { useFileWatch } from '@/preview/use-file-watch'
import { PanelConversationContext } from '@/chat/panel-data'
import { FileCanvas } from './FileCanvas'
import { RendererBody } from './renderers'

const styles = stylex.create({
  root: { position: 'relative', flexGrow: 1, minBlockSize: 0, overflow: 'auto' },
})

export function FileFocus({ sessionId, path }: { sessionId: string; path: string }) {
  useOpenFile(path)
  const { isWorking } = useContext(PanelConversationContext)
  const [changed, setChanged] = useState(0)
  const sheet = isSheetFile(path)
  useFileWatch(sessionId, !sheet, (paths) => {
    if (paths === 'reset' || paths.includes(path)) setChanged((n) => n + 1)
  })
  return (
    <div {...stylex.props(styles.root)}>
      {sheet
        ? <FileCanvas sessionId={sessionId} path={path} />
        : <RendererBody id={renderersFor(path.slice(path.lastIndexOf('/') + 1)).default} sessionId={sessionId} path={path} reloadKey={changed + (isWorking ? 0 : 1)} wrap runScripts={false} />}
    </div>
  )
}
