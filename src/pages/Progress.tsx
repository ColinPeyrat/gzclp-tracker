import { useState, useEffect } from 'react'
import { ArrowLeft, ChevronRight, TrendingUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageSkeleton } from '@/components/layout/PageSkeleton'
import { useProgressionData } from '../hooks/useProgressionData'
import { useSettingsStore } from '../stores/settingsStore'
import { LiftCard } from '../components/progress/LiftCard'
import { LiftDetail } from '../components/progress/LiftDetail'
import { TestDaySummary } from '../components/progress/TestDaySummary'
import { BottomNav } from '../components/ui/BottomNav'
import type { LiftName } from '../lib/types'
import type { ExerciseHistory } from '../lib/liftProgressions'

const LIFT_ORDER: LiftName[] = ['squat', 'bench', 'deadlift', 'ohp']

type Selection = { kind: 'lift'; liftId: LiftName } | { kind: 'dormant'; exerciseId: string }

function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function Progress() {
  const { lifts, dormant, loading } = useProgressionData()
  const { settings, loaded: settingsLoaded, load: loadSettings } = useSettingsStore()
  const [selected, setSelected] = useState<Selection | null>(null)

  useEffect(() => {
    if (!settingsLoaded) loadSettings()
  }, [settingsLoaded, loadSettings])

  const unit = settings.weightUnit

  const detail: { name: string; history: ExerciseHistory } | undefined =
    selected?.kind === 'lift'
      ? { name: lifts[selected.liftId].liftName, history: lifts[selected.liftId] }
      : dormant.find((d) => selected?.kind === 'dormant' && d.exerciseId === selected.exerciseId)

  if (detail) {

    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col pb-[calc(var(--nav-height)+1rem)]">
        <header className="flex items-center gap-2 px-3 pt-5 pb-4">
          <Button variant="ghost" size="icon" onClick={() => setSelected(null)} aria-label="Back">
            <ArrowLeft />
          </Button>
          <h1 className="text-xl font-semibold tracking-tight">{detail.name}</h1>
        </header>

        <main className="flex-1 px-4">
          <LiftDetail history={detail.history} unit={unit} />
        </main>

        <BottomNav active="progress" />
      </div>
    )
  }

  if (loading) {
    return (
      <>
        <PageSkeleton />
        <BottomNav active="progress" />
      </>
    )
  }

  const isEmpty = LIFT_ORDER.every((id) => lifts[id].dataPoints.length === 0)

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col pb-[calc(var(--nav-height)+1rem)]">
      <header className="px-5 pt-6 pb-4">
        <h1 className="text-xl font-semibold tracking-tight">Progress</h1>
      </header>

      <main className="flex-1 space-y-5 px-4">
        <TestDaySummary lifts={lifts} order={LIFT_ORDER} unit={unit} />

        <section className="space-y-3">
          <h2 className="px-1 text-sm text-muted-foreground">T1 lifts</h2>
          <div className="grid grid-cols-2 gap-3">
            {LIFT_ORDER.map((liftId) => (
              <LiftCard
                key={liftId}
                lift={lifts[liftId]}
                unit={unit}
                onClick={() => setSelected({ kind: 'lift', liftId })}
              />
            ))}
          </div>
        </section>

        {dormant.length > 0 && (
          <section className="space-y-3">
            <h2 className="px-1 text-sm text-muted-foreground">Past exercises</h2>
            <ul className="divide-y divide-border rounded-lg bg-card">
              {dormant.map(({ exerciseId, name, history }) => (
                <li key={exerciseId}>
                  <button
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
                    onClick={() => setSelected({ kind: 'dormant', exerciseId })}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{name}</p>
                      <p className="text-sm text-muted-foreground tabular-nums">
                        Last {formatDate(history.sessions[0].date)} · {history.currentWeight} {unit}
                      </p>
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {isEmpty && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <TrendingUp className="size-10 text-muted-foreground" />
            <div className="space-y-1">
              <p className="font-medium">No progress data yet</p>
              <p className="text-sm text-muted-foreground">Complete workouts to track your T1 lifts</p>
            </div>
          </div>
        )}
      </main>

      <BottomNav active="progress" />
    </div>
  )
}
