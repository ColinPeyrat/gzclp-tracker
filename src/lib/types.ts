export type LiftName = 'squat' | 'bench' | 'deadlift' | 'ohp'
export type Tier = 'T1' | 'T2' | 'T3'
export type RotatingWorkoutType = 'A1' | 'A2' | 'B1' | 'B2'
export type WorkoutType = RotatingWorkoutType | 'MN' | 'TD'
export type WeightUnit = 'lbs' | 'kg'

export interface Lift {
  id: LiftName
  name: string
  isLower: boolean // true for squat/deadlift, false for bench/ohp
}

export interface T3Exercise {
  id: string
  name: string
}

// Unified exercise definition for all custom/additional exercises
export interface ExerciseDefinition {
  id: string              // 'face-pulls'
  name: string            // 'Face Pulls'
  isDumbbell?: boolean    // Uses dumbbell plates
}

// Replace a default lift (T1/T2/T3) with one from the exercise library
export interface LiftSubstitution {
  originalLiftId: string        // 'lat-pulldown', 'squat', etc.
  substituteId: string          // ID from exercise library
  forceT3Progression?: boolean  // Use 3×15+ instead of normal stages
}

// Additional T3 exercises per workout (on top of default T3s from WORKOUTS)
export interface AdditionalT3Assignment {
  workoutType: RotatingWorkoutType
  exerciseIds: string[]   // IDs from exercise library
}

// One tier of a stage-ladder Exercise Progression, keyed by exercise (see ADR 0004)
export interface LiftState {
  liftId: string
  tier: Tier
  weight: number
  stage: 1 | 2 | 3
  lastStage1Weight?: number // For T2 reset calculation
  lastSuccessWeight?: number // Last weight successfully completed (used by maintenance)
  pending5RMTest?: boolean // T1 only: true when awaiting 5RM input after stage 3 fail
  bestSetReps?: number // Best set reps from failed stage 3 for 5RM estimation
  bestSetWeight?: number // Weight of best set
}

export interface SetLog {
  setNumber: number
  reps: number
  completed: boolean
  isAmrap: boolean
  weight?: number // Per-set weight, for sessions whose sets vary (Test Day ramps)
}

export interface CompletedWarmupSet {
  weight: number
  reps: number
}

export interface ExerciseLog {
  liftId: string // the program lift whose slot this fills
  exerciseId?: string // the Performed Exercise; absent only on legacy logs
  tier: Tier
  weight: number
  originalWeight?: number // Set at workout start for trial lift detection
  targetSets: number
  targetReps: number
  sets: SetLog[]
  completedWarmupSets?: CompletedWarmupSet[]
  fiveRepMax?: number // Test Day: the concluded 5RM, absent if the test was abandoned
  isDumbbell?: boolean // Weight is per dumbbell; recorded so history survives equipment changes
}

export type MedalType = 'weight-pr' | 'volume-pr' | 'streak' | 'amrap-record' | 'stage-clear' | '5rm-pr' | 'rep-pr'

export interface Medal {
  type: MedalType
  liftId?: string
  tier?: Tier
  value: number
  previousValue?: number
}

export interface Workout {
  id: string
  date: string // ISO date
  type: WorkoutType
  exercises: ExerciseLog[]
  completed: boolean
  notes?: string
  medals?: Medal[]
}

export interface UserSettings {
  barWeight: number
  dumbbellHandleWeight: number // Weight of empty dumbbell handle (default 5 lbs / 2.5 kg)
  plateInventory: Record<string, number> // plate weight -> quantity (total, both sides)
  restTimers: {
    t1Seconds: number
    t2Seconds: number
    t3Seconds: number
  }
  weightUnit: WeightUnit
  exerciseLibrary?: ExerciseDefinition[]        // Unified library of custom exercises
  liftSubstitutions?: LiftSubstitution[]        // Replaces default lifts
  dumbbellLifts?: LiftName[]                    // Main lifts done with dumbbells, weights per dumbbell
  additionalT3s?: AdditionalT3Assignment[]      // Extra T3s per workout (on top of defaults)
  maintenanceOverrides?: Partial<Record<LiftName, MaintenanceOverride>>
}

// Manual maintenance weight, with the computed value at the time it was set so
// drift can be detected later
export interface MaintenanceOverride {
  weight: number
  autoAtSet: number
}

// Exercise Progressions keyed by exercise id. A main lift replaced by a substitute keeps its
// own entry dormant, or has none at all. See docs/adr/0004-substitutes-own-their-progression.md
export interface ProgramState {
  t1: Record<string, LiftState>
  t2: Record<string, LiftState>
  t3: Record<string, { weight: number }>
  progressionByExercise?: true // set once legacy slot-keyed progression has been migrated
  nextWorkoutType: RotatingWorkoutType
  workoutCount: number
  lastSuccessWeightBackfilled?: boolean // One-time migration marker
  returnToProgression?: ReturnToProgression
}

// Present while a Return to Progression is underway; program weights are untouched
// until the restart is confirmed, so cancelling is just deleting this.
// See docs/adr/0003-return-to-progression.md
export interface ReturnToProgression {
  startedAt: string
  results: Partial<Record<LiftName, number>> // tested 5RMs
}

// Workout definitions
export const MAINTENANCE_LIFTS: LiftName[] = ['deadlift', 'squat', 'bench']
export const MAINTENANCE_SETS = 1
export const MAINTENANCE_REPS = 5

export const WORKOUTS: Record<RotatingWorkoutType, { t1: LiftName; t2: LiftName; t3: string }> = {
  A1: { t1: 'squat', t2: 'bench', t3: 'lat-pulldown' },
  A2: { t1: 'ohp', t2: 'deadlift', t3: 'dumbbell-row' },
  B1: { t1: 'bench', t2: 'squat', t3: 'lat-pulldown' },
  B2: { t1: 'deadlift', t2: 'ohp', t3: 'dumbbell-row' },
}

export const LIFTS: Record<LiftName, Lift> = {
  squat: { id: 'squat', name: 'Squat', isLower: true },
  bench: { id: 'bench', name: 'Bench Press', isLower: false },
  deadlift: { id: 'deadlift', name: 'Deadlift', isLower: true },
  ohp: { id: 'ohp', name: 'Overhead Press', isLower: false },
}

export const T3_EXERCISES: Record<string, T3Exercise> = {
  'lat-pulldown': { id: 'lat-pulldown', name: 'Lat Pulldown' },
  'dumbbell-row': { id: 'dumbbell-row', name: 'Dumbbell Row' },
}

export const LIFT_CODES: Record<LiftName, string> = { squat: 'SQ', bench: 'BP', deadlift: 'DL', ohp: 'OHP' }

export function getWorkoutLabel(type: WorkoutType): string {
  if (type === 'MN') return 'Maintenance'
  if (type === 'TD') return 'Test Day'
  return type
}

export const WORKOUT_ORDER: RotatingWorkoutType[] = ['A1', 'A2', 'B1', 'B2']

export function getUpcomingWorkoutTypes(current: RotatingWorkoutType): RotatingWorkoutType[] {
  const idx = WORKOUT_ORDER.indexOf(current)
  return WORKOUT_ORDER.map((_, i) => WORKOUT_ORDER[(idx + i) % WORKOUT_ORDER.length])
}
