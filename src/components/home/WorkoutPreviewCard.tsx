import type { RotatingWorkoutType, ProgramState, UserSettings } from '@/lib/types'
import { WORKOUTS } from '@/lib/types'
import { getExerciseName, getEffectiveStageConfig, getT3IdsForWorkout, isDumbbellLift } from '@/lib/exercises'
import { getActiveExercise, getSlotPrescription } from '@/lib/exerciseProgression'
import { TierBadge } from '@/components/ui/tier-badge'

interface WorkoutPreviewCardProps {
  workoutType: RotatingWorkoutType
  state: ProgramState
  settings: UserSettings
  isNext: boolean
}

interface ExerciseRow {
  tier: 'T1' | 'T2' | 'T3'
  name: string
  scheme: string
  weight: number
  isDumbbell: boolean
}

function getExerciseRows(workoutType: RotatingWorkoutType, state: ProgramState, settings: UserSettings): ExerciseRow[] {
  const workout = WORKOUTS[workoutType]
  const rows: ExerciseRow[] = []

  for (const [tier, liftId] of [['T1', workout.t1], ['T2', workout.t2]] as const) {
    const prescription = getSlotPrescription(state, liftId, tier, settings)
    const config = getEffectiveStageConfig(tier, prescription.stage, liftId, settings.liftSubstitutions)
    rows.push({
      tier,
      name: getExerciseName(liftId, tier, settings.liftSubstitutions, settings.exerciseLibrary),
      scheme: `${config.sets}×${config.reps}${config.hasAmrap ? '+' : ''}`,
      weight: prescription.weight,
      isDumbbell: isDumbbellLift(liftId, settings),
    })
  }

  // T3s
  for (const t3Id of getT3IdsForWorkout(workoutType, settings.additionalT3s)) {
    rows.push({
      tier: 'T3',
      name: getExerciseName(t3Id, 'T3', settings.liftSubstitutions, settings.exerciseLibrary),
      scheme: '3×15+',
      weight: state.t3[getActiveExercise(t3Id, settings).exerciseId]?.weight ?? 50,
      isDumbbell: isDumbbellLift(t3Id, settings),
    })
  }

  return rows
}

export function WorkoutPreviewCard({ workoutType, state, settings, isNext }: WorkoutPreviewCardProps) {
  const rows = getExerciseRows(workoutType, state, settings)
  const unit = settings.weightUnit

  if (isNext) {
    return (
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={`${row.tier}-${row.name}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
            <TierBadge tier={row.tier} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{row.name}</div>
              <div className="text-xs text-muted-foreground">
                <span className="font-mono">{row.scheme}</span>
                {row.isDumbbell && ' · per dumbbell'}
              </div>
            </div>
            <div className="text-right tabular-nums">
              <span className="text-lg font-semibold">{row.weight}</span>
              <span className="ml-1 text-xs text-muted-foreground">{unit}</span>
            </div>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="w-60 shrink-0 snap-start rounded-lg bg-card p-4">
      <div className="mb-3 text-xl font-semibold">{workoutType}</div>
      <ul className="space-y-1.5">
        {rows.slice(0, 2).map((row) => (
          <li key={`${row.tier}-${row.name}`} className="flex items-center gap-2 text-sm">
            <TierBadge tier={row.tier} />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{row.name}</span>
            <span className="shrink-0 font-medium tabular-nums">
              {row.weight}
              <span className="ml-0.5 text-xs text-muted-foreground">{unit}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
