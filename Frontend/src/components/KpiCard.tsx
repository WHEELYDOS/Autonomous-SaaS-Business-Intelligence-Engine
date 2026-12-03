import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowDownRight, ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react'
import { Sparkline } from './charts'
import { Card, HowCalculated, Skeleton, cx } from './ui'

export default function KpiCard({
  label,
  value,
  sub,
  delta,
  good,
  series,
  how,
  tone,
  to,
  loading,
  className,
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  delta?: string
  good?: boolean
  series?: number[]
  how: ReactNode
  tone?: 'decision'
  to?: string
  loading?: boolean
  className?: string
}) {
  const up = delta?.startsWith('+')
  const isDecision = tone === 'decision'

  return (
    <Card
      as="div"
      className={cx(
        'group relative flex flex-col p-5 rounded-xl border border-line bg-surface/80 hover:bg-surface transition-all duration-200 shadow-xs hover:shadow-md hover:border-line-strong',
        isDecision && 'border-amber-500/40 bg-amber-500/[0.03] hover:border-amber-500/60',
        className
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <p className={cx('text-xs font-semibold tracking-wide uppercase', isDecision ? 'text-amber-400' : 'text-fg-2')}>
            {label}
          </p>
          <HowCalculated label={label}>{how}</HowCalculated>
        </div>
        {isDecision && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
            <span className="size-1.5 rounded-full bg-amber-400" />
            Decision
          </span>
        )}
      </div>

      {loading ? (
        <>
          <Skeleton className="mt-3.5 h-8 w-24" />
          <Skeleton className="mt-3 h-4 w-32" />
        </>
      ) : (
        <>
          <div className="mt-3 flex items-end justify-between gap-2">
            <p className={cx('num text-2xl font-bold tracking-tight', isDecision ? 'text-amber-300' : 'text-fg')}>
              {value}
            </p>
            {series && (
              <div className="pb-0.5 opacity-85 transition-opacity group-hover:opacity-100">
                <Sparkline
                  data={series}
                  width={76}
                  height={28}
                  color={good === undefined ? 'var(--text-2)' : good ? 'var(--risk-low)' : 'var(--risk-high)'}
                  label={`${label} trend over 12 weeks`}
                />
              </div>
            )}
          </div>

          <div className="mt-3 pt-2 border-t border-line/60 flex items-center justify-between text-xs text-fg-2">
            <div>
              {delta ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={cx(
                      'num inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
                      good
                        ? 'bg-risk-low/10 text-risk-low'
                        : 'bg-risk-high/10 text-risk-high'
                    )}
                  >
                    {up ? <ArrowUpRight size={12} strokeWidth={2.5} aria-hidden /> : <ArrowDownRight size={12} strokeWidth={2.5} aria-hidden />}
                    {delta}
                  </span>
                  <span className="text-[11px] text-fg-2">vs last 30d</span>
                </span>
              ) : (
                sub
              )}
            </div>

            {to && (
              <Link
                to={to}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:text-accent-strong hover:underline transition-colors"
              >
                Review <ArrowRight size={12} aria-hidden />
              </Link>
            )}
          </div>
        </>
      )}
    </Card>
  )
}
