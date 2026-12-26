'use client'

/**
 * The Charts view of a spreadsheet: the sheet's charts as a column of cards (title, remove, the chart). The drawing code
 * (`ChartPlot`, Recharts) is loaded here on first use, so a sheet that never opens Charts never loads it.
 */
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { VStack } from '@astryxdesign/core/VStack'
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline'
import * as stylex from '@stylexjs/stylex'
import { lazy, Suspense } from 'react'
import { chartData, type ComputedValues, type Workbook } from '@/chat/sheet'

const ChartPlot = lazy(() => import('./ChartPlot').then((m) => ({ default: m.ChartPlot })))
const MAX_SERIES = 7

const styles = stylex.create({
  scroll: { position: 'absolute', inset: 0, overflowY: 'auto', paddingBlock: 12 },
  column: { maxInlineSize: 760, marginInline: 'auto' },
  title: { flexGrow: 1, flexShrink: 1, minInlineSize: 0 },
})

export function SheetCharts({ workbook, values, onRemove, onAdd, canEdit }: {
  workbook: Workbook
  values: ComputedValues
  onRemove: (sheet: string, index: number) => void
  onAdd: () => void
  canEdit: boolean
}) {
  const items = workbook.sheets.flatMap((sheet) => (sheet.charts ?? []).map((chart, index) => ({ sheet, chart, index })))
  const named = workbook.sheets.length > 1
  return (
    <div {...stylex.props(styles.scroll)} data-testid="sheet-charts">
      {items.length === 0 ? (
        <EmptyState title="No charts" headingLevel={2} actions={canEdit ? <Button label="Add chart" icon={<Icon icon={PlusIcon} size="sm" />} size="sm" onClick={onAdd} /> : undefined} />
      ) : (
        <VStack gap={3} xstyle={styles.column}>
          {items.map(({ sheet, chart, index }) => {
            const data = chartData(sheet, values, chart)
            const label = chart.title === '' ? `${chart.type} chart of ${chart.range}` : chart.title
            return (
              <Card key={`${sheet.name}:${String(index)}`} padding={4} data-testid="sheet-chart">
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center" wrap="nowrap">
                    <Text weight="medium" maxLines={1} xstyle={styles.title}>{label}</Text>
                    {named && <Text type="supporting" color="secondary" maxLines={1}>{sheet.name}</Text>}
                    {canEdit && <IconButton label={`Remove ${label}`} tooltip="Remove" size="sm" variant="ghost" icon={<Icon icon={TrashIcon} size="sm" />} onClick={() => onRemove(sheet.name, index)} />}
                  </HStack>
                  {data.series.length === 0 || data.labels.length === 0 ? (
                    <Text type="supporting" color="secondary">{`Nothing to draw in ${chart.range}.`}</Text>
                  ) : (
                    <Suspense fallback={<Skeleton height={240} />}>
                      <ChartPlot type={chart.type} data={data} />
                    </Suspense>
                  )}
                  {data.series.length > MAX_SERIES && chart.type !== 'pie' && <Text type="supporting" color="secondary">{`The first ${String(MAX_SERIES)} of ${String(data.series.length)} series are shown.`}</Text>}
                </VStack>
              </Card>
            )
          })}
        </VStack>
      )}
    </div>
  )
}
