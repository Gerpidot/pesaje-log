'use client'

import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import type { Entry } from '@/lib/profile-storage'
import { toKilograms } from '@/lib/weight-statistics'

type WeightTrendChartProps = {
  entries: Entry[]
  targetWeight: number | null
}

const chartConfig = {
  weight: { label: 'Peso', color: 'var(--primary)' },
  target: { label: 'Objetivo', color: 'var(--accent)' },
} satisfies ChartConfig

const shortDate = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' })
const fullDate = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' })

export function WeightTrendChart({ entries, targetWeight }: WeightTrendChartProps) {
  const points = useMemo(() => entries
    .map((entry) => ({
      id: entry.id,
      timestamp: Date.parse(entry.createdAt),
      weight: toKilograms(entry.weight, entry.unit),
    }))
    .filter((point) => Number.isFinite(point.timestamp) && Number.isFinite(point.weight))
    .sort((first, second) => first.timestamp - second.timestamp)
    .slice(-30), [entries])

  const values = points.map((point) => point.weight)
  if (targetWeight !== null && targetWeight > 0) values.push(targetWeight)
  const spread = values.length ? Math.max(...values) - Math.min(...values) : 0
  const padding = Math.max(1, spread * 0.15)
  const domain: [number, number] = values.length
    ? [Math.max(0, Math.min(...values) - padding), Math.max(...values) + padding]
    : [0, 100]

  if (!points.length) {
    return (
      <div className="metrics-chart-empty">
        <p>Aún no hay pesadas para graficar.</p>
        <span>Registra una medición para empezar a ver tu evolución.</span>
      </div>
    )
  }

  return (
    <div className="metrics-chart-wrap">
      <ChartContainer
        config={chartConfig}
        className="h-64 w-full"
        role="img"
        aria-label={`Gráfica de las últimas ${points.length} pesadas${targetWeight ? ` y el objetivo de ${targetWeight.toFixed(1)} kilogramos` : ''}`}
      >
        <LineChart data={points} accessibilityLayer margin={{ top: 14, right: 16, left: 6, bottom: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 5" />
          <XAxis
            dataKey="timestamp"
            tickLine={false}
            axisLine={false}
            tickMargin={10}
            minTickGap={28}
            tickFormatter={(value: number) => shortDate.format(new Date(value))}
          />
          <YAxis
            domain={domain}
            tickLine={false}
            axisLine={false}
            width={44}
            tickFormatter={(value: number) => `${value.toFixed(0)} kg`}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(value, payload) => {
                  const pointTimestamp = Array.isArray(payload) ? payload[0]?.payload?.timestamp : undefined
                  const rawTimestamp = pointTimestamp ?? value
                  const timestamp = typeof rawTimestamp === 'number' ? rawTimestamp : Number(rawTimestamp)
                  return Number.isFinite(timestamp) ? fullDate.format(new Date(timestamp)) : 'Fecha de pesada'
                }}
                formatter={(value) => `${Number(value).toFixed(1)} kg`}
              />
            }
          />
          {targetWeight !== null && targetWeight > 0 && (
            <ReferenceLine
              y={targetWeight}
              stroke="var(--color-target)"
              strokeDasharray="5 5"
              ifOverflow="extendDomain"
              label={{ value: 'Objetivo', position: 'insideTopRight', fill: 'var(--color-target)', fontSize: 11 }}
            />
          )}
          <Line
            type="monotone"
            dataKey="weight"
            name="Peso"
            stroke="var(--color-weight)"
            strokeWidth={2.5}
            dot={{ r: 3, fill: 'var(--color-weight)', strokeWidth: 0 }}
            activeDot={{ r: 5, fill: 'var(--color-weight)' }}
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
      <div className="metrics-chart-legend" aria-hidden="true">
        <span><i className="legend-weight" /> Peso</span>
        {targetWeight !== null && targetWeight > 0 && <span><i className="legend-target" /> Objetivo</span>}
        <small>Últimas {points.length} {points.length === 1 ? 'pesada' : 'pesadas'} · kg</small>
      </div>
    </div>
  )
}
