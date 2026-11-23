import type { ProgramState, UserSettings, Workout } from './types'
import { getActiveExercise, isMainLift } from './exerciseProgression'

// One-time move from slot-keyed to exercise-keyed progression. Legacy logs carry no record
// of earlier substitutions, so every past log of a currently-substituted lift is credited to
// the active substitute. See docs/adr/0004-substitutes-own-their-progression.md

type Settings = Pick<UserSettings, 'liftSubstitutions'>

export interface ExerciseProgressionMigration {
  state: ProgramState
  workouts: Workout[]
  changed: { state: boolean; workouts: string[] }
}

function handOverProgressions(state: ProgramState, settings: Settings): ProgramState {
  const t1 = { ...state.t1 }
  const t2 = { ...state.t2 }
  const t3 = { ...state.t3 }

  for (const { originalLiftId: liftId, substituteId, forceT3Progression } of settings.liftSubstitutions ?? []) {
    if (isMainLift(liftId)) {
      const liftT1 = t1[liftId]
      const liftT2 = t2[liftId]
      if (!liftT1 || !liftT2) continue
      if (forceT3Progression) {
        // Legacy T3-style substitutes kept both tiers in sync and were prescribed the heavier one
        t3[substituteId] = { weight: Math.max(liftT1.weight, liftT2.weight) }
      } else {
        t1[substituteId] = { ...liftT1, liftId: substituteId }
        t2[substituteId] = { ...liftT2, liftId: substituteId }
      }
      delete t1[liftId]
      delete t2[liftId]
    } else if (t3[liftId]) {
      t3[substituteId] = t3[liftId]
      delete t3[liftId]
    }
  }

  return { ...state, t1, t2, t3, progressionByExercise: true }
}

function creditPerformedExercises(workout: Workout, settings: Settings): Workout {
  const exerciseFor = (liftId: string) => getActiveExercise(liftId, settings).exerciseId
  return {
    ...workout,
    exercises: workout.exercises.map((ex) => (ex.exerciseId ? ex : { ...ex, exerciseId: exerciseFor(ex.liftId) })),
    ...(workout.medals && {
      medals: workout.medals.map((m) => (m.liftId ? { ...m, liftId: exerciseFor(m.liftId) } : m)),
    }),
  }
}

export function migrateToExerciseProgression(
  state: ProgramState,
  settings: Settings,
  workouts: Workout[]
): ExerciseProgressionMigration {
  const stateIsLegacy = !state.progressionByExercise
  const changedWorkouts: string[] = []

  const migratedWorkouts = workouts.map((w) => {
    if (w.exercises.every((ex) => ex.exerciseId)) return w
    changedWorkouts.push(w.id)
    return creditPerformedExercises(w, settings)
  })

  return {
    state: stateIsLegacy ? handOverProgressions(state, settings) : state,
    workouts: migratedWorkouts,
    changed: { state: stateIsLegacy, workouts: changedWorkouts },
  }
}
