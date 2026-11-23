import type { ExerciseDefinition, ExerciseLog, LiftName, LiftState, LiftSubstitution, ProgramState, UserSettings } from './types'
import { LIFTS } from './types'
import { getLiftSubstitution } from './exercises'

// See docs/adr/0004-substitutes-own-their-progression.md

export type ProgressionStyle = 'stage-ladder' | 't3'

export interface ActiveExercise {
  exerciseId: string
  style: ProgressionStyle
}

type SubstitutionSettings = Pick<UserSettings, 'liftSubstitutions'>

export function isMainLift(id: string): id is LiftName {
  return id in LIFTS
}

// The exercise currently filling a program lift's slot, and how it progresses
export function getActiveExercise(liftId: string, settings: SubstitutionSettings): ActiveExercise {
  const sub = getLiftSubstitution(liftId, settings.liftSubstitutions)
  const exerciseId = sub?.substituteId ?? liftId
  const style: ProgressionStyle = isMainLift(liftId) && !sub?.forceT3Progression ? 'stage-ladder' : 't3'
  return { exerciseId, style }
}

export function performedExerciseId(log: Pick<ExerciseLog, 'liftId' | 'exerciseId'>): string {
  return log.exerciseId ?? log.liftId
}

export interface SlotPrescription extends ActiveExercise {
  weight: number
  stage: 1 | 2 | 3
}

export function getSlotPrescription(
  state: ProgramState,
  liftId: LiftName,
  tier: 'T1' | 'T2',
  settings: SubstitutionSettings
): SlotPrescription {
  const active = getActiveExercise(liftId, settings)
  if (active.style === 't3') {
    return { ...active, weight: state.t3[active.exerciseId]?.weight ?? 0, stage: 1 }
  }
  const liftState = (tier === 'T1' ? state.t1 : state.t2)[active.exerciseId]
  return { ...active, weight: liftState?.weight ?? 0, stage: liftState?.stage ?? 1 }
}

// The T1 progression a lift's Maintenance Weight and 5RM Test derive from. A T3-style
// substitute has a single weight, which stands in as a stage-1 T1 weight.
export function getActiveT1State(state: ProgramState, liftId: LiftName, settings: SubstitutionSettings): LiftState {
  const { exerciseId, style } = getActiveExercise(liftId, settings)
  if (style === 't3') {
    return { liftId: exerciseId, tier: 'T1', weight: state.t3[exerciseId]?.weight ?? 0, stage: 1 }
  }
  return state.t1[exerciseId] ?? { liftId: exerciseId, tier: 'T1', weight: 0, stage: 1 }
}

// --- Adding, swapping and removing Lift Substitutions ---

type SubstitutionChangeSettings = Pick<UserSettings, 'liftSubstitutions' | 'maintenanceOverrides'>

export interface SubstitutionChange {
  state: ProgramState
  settings: SubstitutionChangeSettings
}

export interface WeightPrompt {
  prefill?: number
  required: boolean // a blank answer is only allowed when it resumes a saved progression
}

const T2_STARTING_RATIO = 0.6

function styleFor(liftId: string, forceT3Progression?: boolean): ProgressionStyle {
  return isMainLift(liftId) && !forceT3Progression ? 'stage-ladder' : 't3'
}

// The weight a progression of `style` would resume at, or undefined if it has none
function savedWeight(state: ProgramState, exerciseId: string, style: ProgressionStyle): number | undefined {
  if (style === 't3') return state.t3[exerciseId]?.weight
  return state.t1[exerciseId] && state.t2[exerciseId] ? state.t1[exerciseId].weight : undefined
}

function convertedWeight(state: ProgramState, exerciseId: string, to: ProgressionStyle): number | undefined {
  if (to === 't3') return savedWeight(state, exerciseId, 'stage-ladder') !== undefined ? state.t2[exerciseId].weight : undefined
  return state.t3[exerciseId]?.weight
}

function weightPrompt(state: ProgramState, exerciseId: string, style: ProgressionStyle): WeightPrompt {
  const saved = savedWeight(state, exerciseId, style)
  if (saved !== undefined) return { prefill: saved, required: false }
  return { prefill: convertedWeight(state, exerciseId, style), required: true }
}

// Keeping the saved weight resumes the progression as-is; any other weight starts it over at stage 1
function startOrResume(
  state: ProgramState,
  exerciseId: string,
  style: ProgressionStyle,
  weight: number | undefined
): ProgramState {
  const saved = savedWeight(state, exerciseId, style)
  const target = weight ?? saved ?? convertedWeight(state, exerciseId, style)
  if (target === undefined || target === saved) return state

  if (style === 't3') return { ...state, t3: { ...state.t3, [exerciseId]: { weight: target } } }
  return {
    ...state,
    t1: { ...state.t1, [exerciseId]: { liftId: exerciseId, tier: 'T1', weight: target, stage: 1 } },
    t2: { ...state.t2, [exerciseId]: { liftId: exerciseId, tier: 'T2', weight: Math.round(target * T2_STARTING_RATIO), stage: 1 } },
  }
}

function withoutMaintenanceOverride(settings: SubstitutionChangeSettings, liftId: string) {
  if (!isMainLift(liftId) || !settings.maintenanceOverrides) return settings.maintenanceOverrides
  const overrides = { ...settings.maintenanceOverrides }
  delete overrides[liftId]
  return overrides
}

export function getSubstitutionWeightPrompt(
  state: ProgramState,
  originalLiftId: string,
  substituteId: string,
  forceT3Progression: boolean
): WeightPrompt {
  return weightPrompt(state, substituteId, styleFor(originalLiftId, forceT3Progression))
}

// Also handles swapping: the previous substitute is simply deactivated, its progression kept
export function addSubstitution(
  state: ProgramState,
  settings: SubstitutionChangeSettings,
  change: { originalLiftId: string; substituteId: string; forceT3Progression?: boolean; startingWeight?: number }
): SubstitutionChange {
  const { originalLiftId, substituteId, forceT3Progression, startingWeight } = change
  const substitution: LiftSubstitution = { originalLiftId, substituteId }
  if (forceT3Progression) substitution.forceT3Progression = true

  return {
    state: startOrResume(state, substituteId, styleFor(originalLiftId, forceT3Progression), startingWeight),
    settings: {
      liftSubstitutions: [
        ...(settings.liftSubstitutions ?? []).filter((s) => s.originalLiftId !== originalLiftId),
        substitution,
      ],
      maintenanceOverrides: withoutMaintenanceOverride(settings, originalLiftId),
    },
  }
}

export function getRemovalWeightPrompt(state: ProgramState, liftId: string): WeightPrompt {
  return weightPrompt(state, liftId, styleFor(liftId))
}

export function removeSubstitution(
  state: ProgramState,
  settings: SubstitutionChangeSettings,
  liftId: string,
  resumeWeight?: number
): SubstitutionChange {
  return {
    state: startOrResume(state, liftId, styleFor(liftId), resumeWeight),
    settings: {
      liftSubstitutions: (settings.liftSubstitutions ?? []).filter((s) => s.originalLiftId !== liftId),
      maintenanceOverrides: withoutMaintenanceOverride(settings, liftId),
    },
  }
}

// One exercise substitutes for at most one lift at a time
export function getAvailableSubstitutes(
  library: ExerciseDefinition[],
  substitutions: LiftSubstitution[] | undefined,
  liftId: string
): ExerciseDefinition[] {
  const taken = new Set((substitutions ?? []).filter((s) => s.originalLiftId !== liftId).map((s) => s.substituteId))
  return library.filter((ex) => ex.id !== liftId && !taken.has(ex.id))
}
