import type { LiftName, Tier, UserSettings, Workout } from './types'
import { getActiveExercise, performedExerciseId } from './exerciseProgression'
import { getExerciseDisplayName } from './exercises'
import { calculateProjection, getLiftDisplayName, type LiftDataPoint } from './projections'

export interface TestPoint {
  date: string
  weight: number
}

export interface SessionEntry {
  date: string
  weight: number
  targetSets: number
  targetReps: number
  reps: number[]
  success: boolean
}

export interface ExerciseHistory {
  dataPoints: LiftDataPoint[]
  sessions: SessionEntry[] // newest first
  startWeight: number
  currentWeight: number
  projectedWeight: number
}

export interface LiftProgression extends ExerciseHistory {
  liftId: LiftName
  liftName: string
  tests: TestPoint[]
  lastTest?: TestPoint
  previousTest?: TestPoint
  workingWeight: number // what the program has queued next, falling back to the last logged weight
  sinceResetGain?: number // working weight added since the 85% reset that followed the last test
  totalGain: number
  percentGain: number
  recentGain: number // gain in last 3 months
}

export const T1_LIFTS: LiftName[] = ['squat', 'bench', 'deadlift', 'ohp']

function extractLiftData(workouts: Workout[], exerciseId: string, tier: Tier) {
  const dataPoints: LiftDataPoint[] = []
  const sessions: SessionEntry[] = []
  const tests: TestPoint[] = []
  const rotating: { date: string; weight: number }[] = []

  for (const workout of workouts) {
    const exercise = workout.exercises.find((ex) => performedExerciseId(ex) === exerciseId && ex.tier === tier)
    if (!exercise) continue

    if (workout.type === 'TD') {
      if (exercise.fiveRepMax !== undefined) tests.push({ date: workout.date, weight: exercise.fiveRepMax })
      continue
    }

    const reps = exercise.sets.map((set) => (set.completed ? set.reps : 0))
    const totalReps = reps.reduce((sum, r) => sum + r, 0)
    const success = totalReps >= exercise.targetSets * exercise.targetReps
    dataPoints.push({ date: workout.date, weight: exercise.weight, success })
    sessions.unshift({
      date: workout.date,
      weight: exercise.weight,
      targetSets: exercise.targetSets,
      targetReps: exercise.targetReps,
      reps,
      success,
    })
    if (workout.type !== 'MN') rotating.push({ date: workout.date, weight: exercise.weight })
  }

  return { dataPoints, sessions, tests, rotating }
}

function completedInOrder(workouts: Workout[]) {
  return workouts.filter((w) => w.completed).sort((a, b) => a.date.localeCompare(b.date))
}

export function buildExerciseHistory(workouts: Workout[], exerciseId: string, tier: Tier): ExerciseHistory {
  const { dataPoints, sessions } = extractLiftData(completedInOrder(workouts), exerciseId, tier)
  return {
    dataPoints,
    sessions,
    startWeight: dataPoints[0]?.weight ?? 0,
    currentWeight: dataPoints[dataPoints.length - 1]?.weight ?? 0,
    projectedWeight: calculateProjection(dataPoints),
  }
}

export function emptyLiftProgression(liftId: LiftName): LiftProgression {
  return {
    liftId,
    liftName: getLiftDisplayName(liftId),
    dataPoints: [],
    sessions: [],
    tests: [],
    workingWeight: 0,
    startWeight: 0,
    currentWeight: 0,
    totalGain: 0,
    percentGain: 0,
    recentGain: 0,
    projectedWeight: 0,
  }
}

export function buildLiftProgressions(
  workouts: Workout[],
  programWeights: Partial<Record<LiftName, number>> = {},
  now = new Date(),
  settings: Pick<UserSettings, 'liftSubstitutions' | 'exerciseLibrary'> = {}
): Record<LiftName, LiftProgression> {
  const completed = completedInOrder(workouts)

  const threeMonthsAgo = new Date(now)
  threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3)
  const threeMonthsAgoStr = threeMonthsAgo.toISOString().split('T')[0]

  const lifts = {} as Record<LiftName, LiftProgression>
  for (const liftId of T1_LIFTS) {
    // Each card follows the exercise filling the slot; dormant exercises' history isn't shown
    const { exerciseId } = getActiveExercise(liftId, settings)
    const { dataPoints, sessions, tests, rotating } = extractLiftData(completed, exerciseId, 'T1')
    const startWeight = dataPoints[0]?.weight ?? 0
    const currentWeight = dataPoints[dataPoints.length - 1]?.weight ?? 0
    const totalGain = currentWeight - startWeight

    const recentPoints = dataPoints.filter((p) => p.date >= threeMonthsAgoStr)
    const recentGain = currentWeight - (recentPoints[0]?.weight ?? currentWeight)

    const workingWeight = programWeights[liftId] ?? currentWeight
    const lastTest = tests[tests.length - 1]
    // Maintenance sessions run their own lighter weights, so they don't mark the reset
    const resetWeight = lastTest && (rotating.find((p) => p.date > lastTest.date)?.weight ?? workingWeight)

    lifts[liftId] = {
      liftId,
      liftName: exerciseId === liftId ? getLiftDisplayName(liftId) : getExerciseDisplayName(exerciseId, settings.exerciseLibrary),
      dataPoints,
      sessions,
      tests,
      lastTest,
      previousTest: tests[tests.length - 2],
      workingWeight,
      sinceResetGain: resetWeight !== undefined ? workingWeight - resetWeight : undefined,
      startWeight,
      currentWeight,
      totalGain,
      percentGain: startWeight > 0 ? (totalGain / startWeight) * 100 : 0,
      recentGain,
      projectedWeight: calculateProjection(dataPoints),
    }
  }

  return lifts
}
