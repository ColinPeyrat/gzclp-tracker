import { History } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ExerciseHistory } from '../../lib/liftProgressions'
import type { WeightUnit } from '../../lib/types'
import { LiftDetailChart } from './LiftDetailChart'

interface LiftDetailProps {
  history: ExerciseHistory
  unit: WeightUnit
  showProgress?: boolean
}

function formatSessionDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function LiftDetail({ history, unit, showProgress = true }: LiftDetailProps) {
  if (history.sessions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg bg-card px-6 py-12 text-center">
        <History className="size-10 text-muted-foreground" />
        <div className="space-y-1">
          <p className="font-medium">No history yet</p>
          <p className="text-sm text-muted-foreground">Complete a workout with this lift to see it here</p>
        </div>
      </div>
    )
  }

  const stats = [
    { label: 'Start', value: history.startWeight },
    { label: 'Current', value: history.currentWeight },
    { label: '8-week', value: history.projectedWeight > 0 ? history.projectedWeight : null },
  ]

  return (
    <div className="space-y-5">
      {showProgress && (
        <>
        <LiftDetailChart lift={history} />

        <div className="grid grid-cols-3 divide-x divide-border rounded-lg bg-card py-3">
          {stats.map((stat) => (
            <div key={stat.label} className="px-4">
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <p className="mt-0.5 tabular-nums">
                {stat.value !== null ? (
                  <>
                    <span className="text-lg font-semibold">{stat.value}</span>
                    <span className="ml-1 text-xs text-muted-foreground">{unit}</span>
                  </>
                ) : (
                  <span className="text-lg font-semibold text-muted-foreground">—</span>
                )}
              </p>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-4 px-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-success" />
            Hit target
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-destructive" />
            Missed target
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-4 border-t border-dashed border-primary/60" />
            Projection
          </span>
        </div>
        </>
      )}

      <section className="space-y-2">
        <h2 className="px-1 text-sm text-muted-foreground">Sessions</h2>
        <ul className="divide-y divide-border rounded-lg bg-card">
          {history.sessions.map((session, i) => (
            <li key={`${session.date}-${i}`} className="flex items-center gap-3 px-4 py-3">
              <span
                className={cn('size-2 shrink-0 rounded-full', session.success ? 'bg-success' : 'bg-destructive')}
                aria-label={session.success ? 'Hit target' : 'Missed target'}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-muted-foreground">{formatSessionDate(session.date)}</p>
                <p className="text-sm tabular-nums">{session.reps.join(' · ')}</p>
              </div>
              <div className="text-right">
                <p className="tabular-nums">
                  <span className="font-semibold">{session.weight}</span>
                  <span className="ml-1 text-xs text-muted-foreground">{unit}</span>
                </p>
                <p className="font-mono text-xs text-muted-foreground">
                  {session.targetSets}×{session.targetReps}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
