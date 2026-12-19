'use client'

import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import { useEffect, useState } from 'react'
import { fileUrl } from '@/preview/use-file-bytes'
import { parseRef, type Workbook } from '@/chat/sheet'

interface SheetData {
  name: string
  rows: string[][]
  totalRows: number
  totalCols: number
}

interface WorkbookData {
  sheets: SheetData[]
  truncatedRows: boolean
  truncatedCols: boolean
}

type State =
  | { status: 'loading' }
  | { status: 'ok'; data: WorkbookData }
  | { status: 'missing' }
  | { status: 'error' }

function toData(workbook: Workbook, locked: string | null): WorkbookData {
  const sheets: SheetData[] = workbook.sheets.map((sheet, i) => {
    let maxRow = -1
    let maxCol = -1
    for (const ref of Object.keys(sheet.cells)) {
      const at = parseRef(ref)
      if (at === null) continue
      if (at.row > maxRow) maxRow = at.row
      if (at.col > maxCol) maxCol = at.col
    }
    const totalRows = maxRow + 1
    const totalCols = maxCol + 1
    const rows: string[][] = Array.from({ length: totalRows }, () => Array.from({ length: totalCols }, () => ''))
    for (const [ref, value] of Object.entries(sheet.cells)) {
      const at = parseRef(ref)
      if (at === null) continue
      const row = rows[at.row]
      if (!row) continue
      row[at.col] = String(value)
    }
    return { name: sheet.name || `Sheet ${i + 1}`, rows, totalRows, totalCols }
  })
  if (sheets.length === 0) sheets.push({ name: 'Sheet 1', rows: [], totalRows: 0, totalCols: 0 })
  return { sheets, truncatedRows: locked !== null, truncatedCols: false }
}

export function SheetView({ sessionId, path, reloadKey, onMissing, onRetry }: {
  sessionId: string; path: string; reloadKey: number; onMissing?: () => void; onRetry?: () => void
}) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [sheetIndex, setSheetIndex] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setState({ status: 'loading' })
    setSheetIndex(0)
    ;(async () => {
      const url = `/api/agentry/agents/sessions/${encodeURIComponent(sessionId)}/sheet?${new URLSearchParams({ path }).toString()}`
      const res = await fetch(url, { signal: controller.signal, credentials: 'same-origin' })
      if (res.status === 404) return setState({ status: 'missing' })
      if (!res.ok) throw new Error(String(res.status))
      const data = await res.json() as { workbook: Workbook; locked: string | null }
      if (!controller.signal.aborted) setState({ status: 'ok', data: toData(data.workbook, data.locked ?? null) })
    })().catch(() => {
      if (!controller.signal.aborted) setState({ status: 'error' })
    })
    return () => controller.abort()
  }, [sessionId, path, reloadKey])

  useEffect(() => { if (state.status === 'missing') onMissing?.() }, [state.status, onMissing])

  if (state.status === 'loading') return <Skeleton height={160} />
  if (state.status === 'missing') return <Banner status="warning" title="File no longer exists." />
  if (state.status === 'error') {
    return (
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Banner status="error" title="Could not read this spreadsheet." endContent={onRetry ? <Button label="Retry" onClick={onRetry} /> : undefined} />
        <div><Button label="Download" variant="secondary" href={fileUrl(sessionId, path, true)} /></div>
      </div>
    )
  }

  const { sheets, truncatedRows, truncatedCols } = state.data
  const sheet = sheets[Math.min(sheetIndex, sheets.length - 1)]!
  const truncation = truncatedRows || truncatedCols
    ? 'Showing the first rows of this spreadsheet. Download for the full workbook.'
    : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16 }}>
      {truncation && <Banner status="info" title={truncation} />}
      {sheets.length > 1 && (
        <div role="tablist" aria-label="Sheets" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {sheets.map((s, i) => (
            <button
              key={s.name + String(i)}
              type="button"
              role="tab"
              aria-selected={i === sheetIndex}
              onClick={() => setSheetIndex(i)}
              style={{
                border: `1px solid ${colorVars['--color-border']}`,
                borderRadius: 6,
                padding: '4px 10px',
                background: i === sheetIndex ? colorVars['--color-background-muted'] : 'transparent',
                color: colorVars['--color-text-primary'],
                cursor: 'pointer',
                font: 'inherit',
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      {sheet.rows.length === 0 ? (
        <Text type="supporting" color="secondary">This sheet is empty.</Text>
      ) : (
        <div style={{ overflow: 'auto', fontSize: 13 }}>
          <table style={{ borderCollapse: 'collapse', width: 'max-content', minWidth: '100%' }}>
            <tbody>
              {sheet.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => {
                    const Tag = r === 0 ? 'th' : 'td'
                    return (
                      <Tag
                        key={c}
                        style={{
                          textAlign: 'left',
                          padding: '4px 8px',
                          borderBottom: `1px solid ${colorVars['--color-border']}`,
                          whiteSpace: 'nowrap',
                          fontWeight: r === 0 ? 600 : 400,
                        }}
                      >
                        {cell}
                      </Tag>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
