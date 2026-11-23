import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { nanoid } from 'nanoid'
import { useRestTimerStore } from './restTimerStore'
import type { Workout, ExerciseLog, UserSettings, ProgramState, CompletedWarmupSet } from '../lib/types'
import { WORKOUTS, MAINTENANCE_LIFTS, MAINTENANCE_SETS, MAINTENANCE_REPS } from '../lib/types'
import { getStageConfig, getMaintenancePrescription } from '../lib/progression'
import { getEffectiveStageConfig, getT3IdsForWorkout, createSetLogs, dumbbellFlag } from '../lib/exercises'
import { getActiveExercise, getActiveT1State, getSlotPrescription } from '../lib/exerciseProgression'

interface WorkoutSessionState {
  workout: Workout | null
  currentExerciseIndex: number
}

interface WorkoutSessionStore extends WorkoutSessionState {
  // Selectors (computed from state)
  hasActiveSession: () => boolean
  currentExercise: () => ExerciseLog | null
  isLastExercise: () => boolean
  isWorkoutComplete: () => boolean

  // Actions
  startWorkout: (programState: ProgramState, settings: UserSettings) => void
  startMaintenanceWorkout: (programState: ProgramState, settings: UserSettings) => void
  completeSet: (setIndex: number, reps: number) => void
  failSet: (setIndex: number) => void
  failRemainingCurrentExerciseSets: () => void
  updateCurrentExerciseWeight: (newWeight: number) => void
  nextExercise: () => void
  prevExercise: () => void
  finishWorkout: () => Workout | null
  setWarmupSets: (exerciseIndex: number, warmupSets: CompletedWarmupSet[]) => void
  addT3Exercise: (t3Id: string, weight: number) => void
  abandonWorkout: () => void
}

function createExerciseLogs(
  programState: ProgramState,
  settings: UserSettings
): ExerciseLog[] {
  const workoutDef = WORKOUTS[programState.nextWorkoutType]
  const exercises: ExerciseLog[] = []

  for (const [tier, liftId] of [['T1', workoutDef.t1], ['T2', workoutDef.t2]] as const) {
    const prescription = getSlotPrescription(programState, liftId, tier, settings)
    const config = getEffectiveStageConfig(tier, prescription.stage, liftId, settings.liftSubstitutions)
    exercises.push({
      liftId,
      exerciseId: prescription.exerciseId,
      tier,
      weight: prescription.weight,
      originalWeight: prescription.weight,
      targetSets: config.sets,
      targetReps: config.reps,
      sets: createSetLogs(config.sets, config.hasAmrap),
      ...dumbbellFlag(liftId, settings),
    })
  }

  // T3s
  const t3Config = getStageConfig('T3', 1)
  for (const t3Id of getT3IdsForWorkout(programState.nextWorkoutType, settings.additionalT3s)) {
    const { exerciseId } = getActiveExercise(t3Id, settings)
    exercises.push({
      liftId: t3Id,
      exerciseId,
      tier: 'T3',
      weight: programState.t3[exerciseId]?.weight ?? 50,
      targetSets: t3Config.sets,
      targetReps: t3Config.reps,
      sets: createSetLogs(t3Config.sets, true),
      ...dumbbellFlag(t3Id, settings),
    })
  }

  return exercises
}

export const useWorkoutSessionStore = create<WorkoutSessionStore>()(
  persist(
    (set, get) => ({
      workout: null,
      currentExerciseIndex: 0,

      hasActiveSession: () => get().workout !== null,

      currentExercise: () => {
        const { workout, currentExerciseIndex } = get()
        return workout?.exercises[currentExerciseIndex] ?? null
      },

      isLastExercise: () => {
        const { workout, currentExerciseIndex } = get()
        if (!workout) return false
        return currentExerciseIndex === workout.exercises.length - 1
      },

      isWorkoutComplete: () => {
        const { workout } = get()
        if (!workout) return false
        return workout.exercises.every((ex) =>
          ex.sets.every((s) => s.completed)
        )
      },

      startWorkout: (programState, settings) => {
        // Don't start a new workout if one is already in progress
        if (get().workout) return

        const exercises = createExerciseLogs(programState, settings)
        set({
          workout: {
            id: nanoid(),
            date: new Date().toISOString(),
            type: programState.nextWorkoutType,
            exercises,
            completed: false,
          },
          currentExerciseIndex: 0,
        })
      },

      startMaintenanceWorkout: (programState, settings) => {
        if (get().workout) return

        const exercises: ExerciseLog[] = MAINTENANCE_LIFTS.map((liftId) => {
          const { weight } = getMaintenancePrescription(
            getActiveT1State(programState, liftId, settings),
            settings.weightUnit,
            settings.maintenanceOverrides?.[liftId]
          )
          return {
            liftId,
            exerciseId: getActiveExercise(liftId, settings).exerciseId,
            tier: 'T1' as const,
            weight,
            originalWeight: weight,
            targetSets: MAINTENANCE_SETS,
            targetReps: MAINTENANCE_REPS,
            sets: [{ setNumber: 1, reps: 0, completed: false, isAmrap: false }],
            ...dumbbellFlag(liftId, settings),
          }
        })

        set({
          workout: {
            id: nanoid(),
            date: new Date().toISOString(),
            type: 'MN',
            exercises,
            completed: false,
          },
          currentExerciseIndex: 0,
        })
      },

      completeSet: (setIndex, reps) => {
        const { workout, currentExerciseIndex } = get()
        if (!workout) return

        const exercises = [...workout.exercises]
        const exercise = { ...exercises[currentExerciseIndex] }
        exercise.sets = exercise.sets.map((s, i) =>
          i === setIndex ? { ...s, reps, completed: true } : s
        )
        exercises[currentExerciseIndex] = exercise

        set({ workout: { ...workout, exercises } })
      },

      failSet: (setIndex) => {
        const { workout, currentExerciseIndex } = get()
        if (!workout) return

        const exercises = [...workout.exercises]
        const exercise = { ...exercises[currentExerciseIndex] }
        exercise.sets = exercise.sets.map((s, i) =>
          i === setIndex ? { ...s, reps: 0, completed: true } : s
        )
        exercises[currentExerciseIndex] = exercise

        set({ workout: { ...workout, exercises } })
      },

      failRemainingCurrentExerciseSets: () => {
        const { workout, currentExerciseIndex } = get()
        if (!workout) return

        const exercises = [...workout.exercises]
        const exercise = { ...exercises[currentExerciseIndex] }
        exercise.sets = exercise.sets.map((s) =>
          s.completed ? s : { ...s, reps: 0, completed: true }
        )
        exercises[currentExerciseIndex] = exercise

        set({ workout: { ...workout, exercises } })
      },

      updateCurrentExerciseWeight: (newWeight) => {
        const { workout, currentExerciseIndex } = get()
        if (!workout) return

        const exercises = [...workout.exercises]
        exercises[currentExerciseIndex] = {
          ...exercises[currentExerciseIndex],
          weight: newWeight,
        }

        set({ workout: { ...workout, exercises } })
      },

      nextExercise: () => {
        const { workout, currentExerciseIndex } = get()
        if (!workout) return
        if (currentExerciseIndex < workout.exercises.length - 1) {
          set({ currentExerciseIndex: currentExerciseIndex + 1 })
        }
      },

      prevExercise: () => {
        const { currentExerciseIndex } = get()
        if (currentExerciseIndex > 0) {
          set({ currentExerciseIndex: currentExerciseIndex - 1 })
        }
      },

      finishWorkout: () => {
        const { workout } = get()
        if (!workout) return null

        const completedWorkout = { ...workout, completed: true }
        set({ workout: null, currentExerciseIndex: 0 })
        useRestTimerStore.getState().skip()
        return completedWorkout
      },

      setWarmupSets: (exerciseIndex, warmupSets) => {
        const { workout } = get()
        if (!workout) return

        const exercises = [...workout.exercises]
        exercises[exerciseIndex] = {
          ...exercises[exerciseIndex],
          completedWarmupSets: warmupSets,
        }
        set({ workout: { ...workout, exercises } })
      },

      addT3Exercise: (t3Id, weight) => {
        const { workout } = get()
        if (!workout) return

        const t3Config = getStageConfig('T3', 1)
        const newExercise: ExerciseLog = {
          liftId: t3Id,
          exerciseId: t3Id,
          tier: 'T3',
          weight,
          targetSets: t3Config.sets,
          targetReps: t3Config.reps,
          sets: createSetLogs(t3Config.sets, true),
        }

        set({
          workout: {
            ...workout,
            exercises: [...workout.exercises, newExercise],
          },
        })
      },

      abandonWorkout: () => {
        set({ workout: null, currentExerciseIndex: 0 })
        useRestTimerStore.getState().skip()
      },
    }),
    {
      name: 'workout-session',
      partialize: (state) => ({
        workout: state.workout,
        currentExerciseIndex: state.currentExerciseIndex,
      }),
    }
  )
)
