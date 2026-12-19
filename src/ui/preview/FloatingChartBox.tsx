'use client'

/** One chart floating over the cells of a sheet: its title and the plot, filling the box the grid gives it. */
import { Text } from '@astryxdesign/core/Text'
import * as stylex from '@stylexjs/stylex'
import { lazy, Suspense } from 'react'
import type { ChartData, ChartType } from '@/chat/sheet'

const ChartPlot = lazy(() => import('./ChartPlot').then((m) => ({ default: m.ChartPlot })))

const styles = stylex.create({
  box: {
    display: 'flex', flexDirection: 'column', gap: 4, blockSize: '100%', inlineSize: '100%', boxSizing: 'border-box', padding: 12, overflow: 'hidden',
    backgroundColor: 'var(--color-background-card)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 8,
  },
  plot: { flexGrow: 1, flexShrink: 1, minBlockSize: 0 },
})

export function FloatingChartBox({ title, type, data }: { title: string; type: ChartType; data: ChartData }) {
  return (
    <div {...stylex.props(styles.box)} data-testid="floating-chart">
      <Text weight="medium" maxLines={1}>{title === '' ? `${type} chart` : title}</Text>
      <div {...stylex.props(styles.plot)}>
        {data.series.length > 0 && data.labels.length > 0 && (
          <Suspense fallback={null}>
            <ChartPlot type={type} data={data} height="100%" />
          </Suspense>
        )}
      </div>
    </div>
  )
}
