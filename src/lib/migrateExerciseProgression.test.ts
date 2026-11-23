import { describe, it, expect } from 'vitest'
import { migrateToExerciseProgression } from './migrateExerciseProgression'
import { getRemovalWeightPrompt } from './exerciseProgression'
import type { ExerciseLog, ProgramState, UserSettings, Workout } from './types'

// Shaped like a real backup: OHP substituted by a T3-style landmine press since day one
function legacyBackup(): { state: ProgramState; settings: Pick<UserSettings, 'liftSubstitutions'>; workouts: Workout[] } {
  const log = (liftId: string, tier: ExerciseLog['tier'], weight: number, targetReps: number): ExerciseLog => ({
    liftId, tier, weight, targetSets: 3, targetReps,
    sets: [1, 2, 3].map((n) => ({ setNumber: n, reps: targetReps, completed: true, isAmrap: n === 3 })),
  })
  return {
    settings: {
      liftSubstitutions: [
        { originalLiftId: 'ohp', substituteId: 'landmine-press', forceT3Progression: true },
        { originalLiftId: 'squat', substituteId: 'front-squat' },
        { originalLiftId: 'lat-pulldown', substituteId: 'face-pulls' },
      ],
    },
    state: {
      t1: {
        squat: { liftId: 'squat', tier: 'T1', weight: 70, stage: 2, lastSuccessWeight: 67.5 },
        bench: { liftId: 'bench', tier: 'T1', weight: 50, stage: 1 },
        deadlift: { liftId: 'deadlift', tier: 'T1', weight: 100, stage: 1 },
        ohp: { liftId: 'ohp', tier: 'T1', weight: 16, stage: 1, lastSuccessWeight: 15 },
      },
      t2: {
        squat: { liftId: 'squat', tier: 'T2', weight: 45, stage: 1, lastStage1Weight: 42.5 },
        bench: { liftId: 'bench', tier: 'T2', weight: 30, stage: 1 },
        deadlift: { liftId: 'deadlift', tier: 'T2', weight: 60, stage: 1 },
        ohp: { liftId: 'ohp', tier: 'T2', weight: 16, stage: 1 },
      },
      t3: {
        'lat-pulldown': { weight: 25 },
        'dumbbell-row': { weight: 20 },
        'landmine-press': { weight: 10 }, // stale library starting weight
      },
      nextWorkoutType: 'B1',
      workoutCount: 2,
      lastSuccessWeightBackfilled: true,
    },
    workouts: [
      {
        id: 'a1', date: '2026-01-01', type: 'A1', completed: true,
        exercises: [log('squat', 'T1', 67.5, 3), log('bench', 'T2', 30, 10), log('lat-pulldown', 'T3', 25, 15)],
        medals: [{ type: 'weight-pr', liftId: 'squat', tier: 'T1', value: 67.5 }],
      },
      {
        id: 'a2', date: '2026-01-03', type: 'A2', completed: true,
        exercises: [log('ohp', 'T1', 15, 15), log('deadlift', 'T2', 60, 10), log('dumbbell-row', 'T3', 20, 15)],
      },
    ],
  }
}

describe('migrateToExerciseProgression', () => {
  it('credits every past log of a substituted lift to the active substitute', () => {
    const { state, settings, workouts } = legacyBackup()
    const result = migrateToExerciseProgression(state, settings, workouts)

    const performed = result.workouts.flatMap((w) => w.exercises.map((e) => [e.liftId, e.exerciseId]))
    expect(performed).toEqual([
      ['squat', 'front-squat'], ['bench', 'bench'], ['lat-pulldown', 'face-pulls'],
      ['ohp', 'landmine-press'], ['deadlift', 'deadlift'], ['dumbbell-row', 'dumbbell-row'],
    ])
    expect(result.workouts[0].medals?.[0].liftId).toBe('front-squat')
  })

  it('hands the substitute the progression stored on the replaced lift, leaving the lift with none', () => {
    const { state, settings, workouts } = legacyBackup()
    const { state: next } = migrateToExerciseProgression(state, settings, workouts)

    expect(next.t3['landmine-press']).toEqual({ weight: 16 })
    expect(next.t1.ohp).toBeUndefined()
    expect(next.t2.ohp).toBeUndefined()

    expect(next.t1['front-squat']).toEqual({ liftId: 'front-squat', tier: 'T1', weight: 70, stage: 2, lastSuccessWeight: 67.5 })
    expect(next.t2['front-squat']).toEqual({ liftId: 'front-squat', tier: 'T2', weight: 45, stage: 1, lastStage1Weight: 42.5 })
    expect(next.t1.squat).toBeUndefined()

    expect(next.t3['face-pulls']).toEqual({ weight: 25 })
    expect(next.t3['lat-pulldown']).toBeUndefined()
    expect(next.t1.bench).toEqual(state.t1.bench)
  })

  it('prompts for an OHP weight once the landmine press is removed', () => {
    const { state, settings, workouts } = legacyBackup()
    const { state: next } = migrateToExerciseProgression(state, settings, workouts)
    expect(getRemovalWeightPrompt(next, 'ohp')).toEqual({ prefill: undefined, required: true })
  })

  it('is idempotent', () => {
    const { state, settings, workouts } = legacyBackup()
    const once = migrateToExerciseProgression(state, settings, workouts)
    const twice = migrateToExerciseProgression(once.state, settings, once.workouts)
    expect(twice.state).toEqual(once.state)
    expect(twice.workouts).toEqual(once.workouts)
    expect(twice.changed).toEqual({ state: false, workouts: [] })
  })

  it("leaves migrated progressions alone even when a log is missing its Performed Exercise", () => {
    const { settings } = legacyBackup()
    const migrated = migrateToExerciseProgression(legacyBackup().state, settings, []).state
    migrated.t1.ohp = { liftId: 'ohp', tier: 'T1', weight: 40, stage: 1 }
    migrated.t2.ohp = { liftId: 'ohp', tier: 'T2', weight: 24, stage: 1 }
    const strayLog = legacyBackup().workouts[1]

    const result = migrateToExerciseProgression(migrated, settings, [strayLog])

    expect(result.state).toEqual(migrated)
    expect(result.workouts[0].exercises[0].exerciseId).toBe('landmine-press')
    expect(result.changed.workouts).toEqual(['a2'])
  })
})
