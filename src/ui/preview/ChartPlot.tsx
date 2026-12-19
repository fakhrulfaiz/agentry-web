'use client'

/**
 * One chart of a sheet drawn with Recharts (MIT). Only `SheetCharts` imports this file, through a dynamic import, so the
 * library loads with the Charts view and nowhere else. Series 1 wears the app accent, the rest the validated categorical
 * order of the dataviz palette (own steps for dark); one measure, one axis, no gradients, light horizontal grid only.
 */
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell as PieCell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ChartData, ChartType } from '@/chat/sheet'
import { useIsDark } from '@/ui/shared/use-is-dark'

/** Slot 1 is the theme accent; slots 2 to 7 are orange, aqua, yellow, magenta, green, violet (light, dark). */
const SERIES: Array<[light: string, dark: string]> = [
  ['var(--color-accent)', 'var(--color-accent)'],
  ['#f47230', '#e76624'],
  ['#00b894', '#00a888'],
  ['#f2a600', '#d28e05'],
  ['#ee7fac', '#e24d8b'],
  ['#008a17', '#0aac23'],
  ['#6a4ce2', '#9887ef'],
]
export const MAX_SERIES = SERIES.length

const TEXT = 'var(--color-text-secondary)'
const GRID = 'var(--color-border)'
const SURFACE = 'var(--color-background-card)'
const tick = { fontSize: 12, fill: TEXT, style: { fontVariantNumeric: 'tabular-nums' } } as const
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const full = new Intl.NumberFormat('en', { maximumFractionDigits: 6 })
const tooltipStyle = { background: 'var(--color-background-popover)', border: '1px solid var(--color-border)', borderRadius: 8, fontSize: 12, color: 'var(--color-text-primary)', boxShadow: 'none' }
const legendText = (value: string) => <span style={{ color: TEXT, fontSize: 12 }}>{value}</span>

export function ChartPlot({ type, data, height = 240 }: { type: ChartType; data: ChartData; height?: number | `${number}%` }) {
  const dark = useIsDark()
  const color = (i: number) => SERIES[Math.min(i, MAX_SERIES - 1)]![dark ? 1 : 0]
  const series = data.series.slice(0, MAX_SERIES)
  const many = series.length > 1
  const grid = <CartesianGrid vertical={false} stroke={GRID} />
  const axes = (
    <>
      <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={12} />
      <YAxis tick={tick} tickLine={false} axisLine={false} width={44} tickFormatter={(v: number) => compact.format(v)} />
      <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: GRID, fill: 'var(--color-background-muted)', fillOpacity: 0.5 }} formatter={(v) => (typeof v === 'number' ? full.format(v) : String(v ?? ''))} />
      {many && <Legend itemSorter={null} verticalAlign="top" align="left" iconType="circle" iconSize={8} formatter={legendText} wrapperStyle={{ paddingBottom: 8 }} />}
    </>
  )
  const margin = { top: 4, right: 8, bottom: 0, left: 0 }
  const rows = data.labels.map((label, r) => {
    const row: Record<string, string | number | null> = { label }
    series.forEach((s, i) => { row[`s${String(i)}`] = s.values[r] ?? null })
    return row
  })
  const dots = data.labels.length <= 12

  let body
  if (type === 'pie') {
    const first = data.series[0]
    // Slices past the palette fold into Other.
    const slices = (first?.values ?? []).map((v, i) => ({ name: data.labels[i] ?? '', value: v !== null && v > 0 ? v : 0 })).filter((s) => s.value > 0)
    const kept = slices.slice(0, MAX_SERIES)
    const rest = slices.slice(MAX_SERIES).reduce((a, s) => a + s.value, 0)
    if (rest > 0) kept[MAX_SERIES - 1] = { name: 'Other', value: kept[MAX_SERIES - 1]!.value + rest }
    body = (
      <PieChart>
        <Pie data={kept} dataKey="value" nameKey="name" innerRadius="52%" outerRadius="82%" stroke={SURFACE} strokeWidth={2} isAnimationActive={false}>
          {kept.map((s, i) => <PieCell key={s.name + String(i)} fill={color(i)} />)}
        </Pie>
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === 'number' ? full.format(v) : String(v ?? ''))} />
        <Legend itemSorter={null} verticalAlign="middle" align="right" layout="vertical" iconType="circle" iconSize={8} formatter={legendText} />
      </PieChart>
    )
  } else if (type === 'bar') {
    body = (
      <BarChart data={rows} margin={margin} barCategoryGap="16%" barGap={2}>
        {grid}{axes}
        {series.map((s, i) => <Bar key={s.name + String(i)} dataKey={`s${String(i)}`} name={s.name} fill={color(i)} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />)}
      </BarChart>
    )
  } else if (type === 'line') {
    body = (
      <LineChart data={rows} margin={margin}>
        {grid}{axes}
        {series.map((s, i) => <Line key={s.name + String(i)} type="monotone" dataKey={`s${String(i)}`} name={s.name} stroke={color(i)} strokeWidth={2} dot={dots ? { r: 4, stroke: SURFACE, strokeWidth: 2, fill: color(i) } : false} activeDot={{ r: 5, stroke: SURFACE, strokeWidth: 2 }} isAnimationActive={false} />)}
      </LineChart>
    )
  } else {
    body = (
      <AreaChart data={rows} margin={margin}>
        {grid}{axes}
        {series.map((s, i) => <Area key={s.name + String(i)} type="monotone" dataKey={`s${String(i)}`} name={s.name} stroke={color(i)} fill={color(i)} fillOpacity={0.16} strokeWidth={2} isAnimationActive={false} />)}
      </AreaChart>
    )
  }
  return <ResponsiveContainer width="100%" height={height}>{body}</ResponsiveContainer>
}

