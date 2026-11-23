import { useState, useEffect } from 'react'
import { ArrowLeft, TrendingUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageSkeleton } from '@/components/layout/PageSkeleton'
import { useProgressionData } from '../hooks/useProgressionData'
import { useSettingsStore } from '../stores/settingsStore'
import { LiftCard } from '../components/progress/LiftCard'
import { LiftDetail } from '../components/progress/LiftDetail'
import { TestDaySummary } from '../components/progress/TestDaySummary'
import { BottomNav } from '../components/ui/BottomNav'
import type { LiftName } from '../lib/types'

const LIFT_ORDER: LiftName[] = ['squat', 'bench', 'deadlift', 'ohp']

export function Progress() {
  const { lifts, loading } = useProgressionData()
  const { settings, loaded: settingsLoaded, load: loadSettings } = useSettingsStore()
  const [selectedLift, setSelectedLift] = useState<LiftName | null>(null)

  useEffect(() => {
    if (!settingsLoaded) loadSettings()
  }, [settingsLoaded, loadSettings])

  const unit = settings.weightUnit

  if (selectedLift) {
    const lift = lifts[selectedLift]

    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col pb-[calc(var(--nav-height)+1rem)]">
        <header className="flex items-center gap-2 px-3 pt-5 pb-4">
          <Button variant="ghost" size="icon" onClick={() => setSelectedLift(null)} aria-label="Back">
            <ArrowLeft />
          </Button>
          <h1 className="text-xl font-semibold tracking-tight">{lift.liftName}</h1>
        </header>

        <main className="flex-1 px-4">
          <LiftDetail history={lift} unit={unit} />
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
                onClick={() => setSelectedLift(liftId)}
              />
            ))}
          </div>
        </section>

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
