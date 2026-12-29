import { describe, it, expect } from 'vitest'
import {
  addSubstitution,
  removeSubstitution,
  getSubstitutionWeightPrompt,
  getRemovalWeightPrompt,
  getAvailableSubstitutes,
  getAvailableAdditionalT3s,
} from './exerciseProgression'
import { applyWorkoutProgression } from './progression'
import type { ExerciseLog, ProgramState, UserSettings, Workout } from './types'

function makeState(): ProgramState {
  return {
    t1: {
      squat: { liftId: 'squat', tier: 'T1', weight: 100, stage: 1 },
      bench: { liftId: 'bench', tier: 'T1', weight: 60, stage: 1 },
      deadlift: { liftId: 'deadlift', tier: 'T1', weight: 120, stage: 1 },
      ohp: { liftId: 'ohp', tier: 'T1', weight: 40, stage: 2 },
    },
    t2: {
      squat: { liftId: 'squat', tier: 'T2', weight: 60, stage: 1 },
      bench: { liftId: 'bench', tier: 'T2', weight: 36, stage: 1 },
      deadlift: { liftId: 'deadlift', tier: 'T2', weight: 72, stage: 1 },
      ohp: { liftId: 'ohp', tier: 'T2', weight: 24, stage: 1 },
    },
    t3: { 'lat-pulldown': { weight: 50 }, 'dumbbell-row': { weight: 20 } },
    nextWorkoutType: 'A2',
    workoutCount: 0,
  }
}

type Settings = Pick<UserSettings, 'liftSubstitutions' | 'maintenanceOverrides'>
const noSubs: Settings = { liftSubstitutions: [] }

function successfulT1(exerciseId: string, weight: number): Workout {
  const exercise: ExerciseLog = {
    liftId: 'ohp', exerciseId, tier: 'T1', weight, targetSets: 5, targetReps: 3,
    sets: [3, 3, 3, 3, 5].map((reps, i) => ({ setNumber: i + 1, reps, completed: true, isAmrap: i === 4 })),
  }
  return { id: 'w', date: '2025-01-01', type: 'A2', completed: true, exercises: [exercise] }
}

function progress(state: ProgramState, settings: Settings, workout: Workout) {
  return applyWorkoutProgression(workout, state, {
    unit: 'kg', plateInventory: {}, liftSubstitutions: settings.liftSubstitutions, getSmallestPlate: () => 1.25,
  })
}

describe('adding a substitute', () => {
  it('gives a never-used stage-ladder substitute its own progression and leaves the lift untouched', () => {
    const { state, settings } = addSubstitution(makeState(), noSubs, {
      originalLiftId: 'ohp', substituteId: 'push-press', startingWeight: 50,
    })

    expect(settings.liftSubstitutions).toEqual([{ originalLiftId: 'ohp', substituteId: 'push-press' }])
    expect(state.t1['push-press']).toMatchObject({ weight: 50, stage: 1 })
    expect(state.t2['push-press']).toMatchObject({ weight: 30, stage: 1 })
    expect(state.t1.ohp).toEqual(makeState().t1.ohp)
    expect(state.t2.ohp).toEqual(makeState().t2.ohp)
  })

  it("falls back to the exercise library's starting weight when none is given", () => {
    const base = { ...makeState(), t3: { ...makeState().t3, 'face-pulls': { weight: 12.5 } } }
    expect(getSubstitutionWeightPrompt(base, 'lat-pulldown', 'face-pulls', false)).toEqual({ prefill: 12.5, required: false })

    const { state } = addSubstitution(base, noSubs, { originalLiftId: 'lat-pulldown', substituteId: 'face-pulls' })
    expect(state.t3['face-pulls'].weight).toBe(12.5)
    expect(state.t3['lat-pulldown'].weight).toBe(50)
  })

  it('requires a starting weight for a substitute with no progression at all', () => {
    expect(getSubstitutionWeightPrompt(makeState(), 'ohp', 'push-press', false)).toEqual({ prefill: undefined, required: true })
  })

  it('clears the pinned maintenance override of the lift it replaces', () => {
    const withOverride: Settings = { ...noSubs, maintenanceOverrides: { bench: { weight: 50, autoAtSet: 48 }, squat: { weight: 80, autoAtSet: 80 } } }
    const { settings } = addSubstitution(makeState(), withOverride, {
      originalLiftId: 'bench', substituteId: 'db-bench', startingWeight: 20,
    })
    expect(settings.maintenanceOverrides).toEqual({ squat: { weight: 80, autoAtSet: 80 } })
  })
})

describe('add → progress → remove → re-add', () => {
  it('keeps each exercise on its own weights throughout', () => {
    let { state, settings } = addSubstitution(makeState(), noSubs, {
      originalLiftId: 'ohp', substituteId: 'push-press', startingWeight: 50,
    })
    state = progress(state, settings, successfulT1('push-press', 50))
    expect(state.t1['push-press'].weight).toBe(52.5)

    expect(getRemovalWeightPrompt(state, 'ohp')).toEqual({ prefill: 40, required: false })
    ;({ state, settings } = removeSubstitution(state, settings, 'ohp', 40))
    expect(settings.liftSubstitutions).toEqual([])
    expect(state.t1.ohp).toEqual(makeState().t1.ohp)

    expect(getSubstitutionWeightPrompt(state, 'ohp', 'push-press', false)).toEqual({ prefill: 52.5, required: false })
    ;({ state, settings } = addSubstitution(state, settings, {
      originalLiftId: 'ohp', substituteId: 'push-press', startingWeight: 52.5,
    }))
    expect(state.t1['push-press']).toMatchObject({ weight: 52.5, stage: 1 })
    expect(state.t1.ohp).toEqual(makeState().t1.ohp)
  })

  it('resumes a re-added substitute as-is, stage included, when its weight is kept', () => {
    const base = makeState()
    base.t1['push-press'] = { liftId: 'push-press', tier: 'T1', weight: 55, stage: 3 }
    base.t2['push-press'] = { liftId: 'push-press', tier: 'T2', weight: 35, stage: 2 }

    const { state } = addSubstitution(base, noSubs, { originalLiftId: 'ohp', substituteId: 'push-press', startingWeight: 55 })

    expect(state.t1['push-press']).toEqual(base.t1['push-press'])
    expect(state.t2['push-press']).toEqual(base.t2['push-press'])
  })

  it('replaces the weight and resets the stage to 1 when the weight is edited', () => {
    const base = makeState()
    base.t1['push-press'] = { liftId: 'push-press', tier: 'T1', weight: 55, stage: 3 }
    base.t2['push-press'] = { liftId: 'push-press', tier: 'T2', weight: 35, stage: 2 }

    const { state } = addSubstitution(base, noSubs, { originalLiftId: 'ohp', substituteId: 'push-press', startingWeight: 45 })

    expect(state.t1['push-press']).toMatchObject({ weight: 45, stage: 1 })
    expect(state.t2['push-press']).toMatchObject({ weight: 27, stage: 1 })
  })
})

describe('swapping one substitute for another', () => {
  it('keeps the old substitute dormant and the lift untouched', () => {
    let { state, settings } = addSubstitution(makeState(), noSubs, {
      originalLiftId: 'ohp', substituteId: 'push-press', startingWeight: 50,
    })
    ;({ state, settings } = addSubstitution(state, settings, {
      originalLiftId: 'ohp', substituteId: 'landmine-press', forceT3Progression: true, startingWeight: 16,
    }))

    expect(settings.liftSubstitutions).toEqual([{ originalLiftId: 'ohp', substituteId: 'landmine-press', forceT3Progression: true }])
    expect(state.t3['landmine-press'].weight).toBe(16)
    expect(state.t1['push-press'].weight).toBe(50)
    expect(state.t1.ohp).toEqual(makeState().t1.ohp)
  })
})

describe('re-adding with "progress like a T3" flipped', () => {
  it('converts a stage-ladder progression to a T3-style weight from its T2 weight', () => {
    const base = makeState()
    base.t1['push-press'] = { liftId: 'push-press', tier: 'T1', weight: 55, stage: 1 }
    base.t2['push-press'] = { liftId: 'push-press', tier: 'T2', weight: 35, stage: 1 }

    expect(getSubstitutionWeightPrompt(base, 'ohp', 'push-press', true)).toEqual({ prefill: 35, required: true })
    const { state } = addSubstitution(base, noSubs, {
      originalLiftId: 'ohp', substituteId: 'push-press', forceT3Progression: true, startingWeight: 35,
    })
    expect(state.t3['push-press'].weight).toBe(35)
  })

  it('converts a T3-style weight to a stage-ladder progression at T1 = weight, T2 = 60%', () => {
    const base = { ...makeState(), t3: { ...makeState().t3, 'landmine-press': { weight: 20 } } }

    expect(getSubstitutionWeightPrompt(base, 'ohp', 'landmine-press', false)).toEqual({ prefill: 20, required: true })
    const { state } = addSubstitution(base, noSubs, { originalLiftId: 'ohp', substituteId: 'landmine-press', startingWeight: 20 })
    expect(state.t1['landmine-press']).toMatchObject({ weight: 20, stage: 1 })
    expect(state.t2['landmine-press']).toMatchObject({ weight: 12, stage: 1 })
  })
})

describe('removing a substitute', () => {
  const subbed: Settings = { ...noSubs, liftSubstitutions: [{ originalLiftId: 'ohp', substituteId: 'landmine-press', forceT3Progression: true }] }

  it('requires a resume weight when the lift never had a progression of its own', () => {
    const base = makeState()
    delete base.t1.ohp
    delete base.t2.ohp
    expect(getRemovalWeightPrompt(base, 'ohp')).toEqual({ prefill: undefined, required: true })

    const { state } = removeSubstitution(base, subbed, 'ohp', 30)
    expect(state.t1.ohp).toMatchObject({ weight: 30, stage: 1 })
    expect(state.t2.ohp).toMatchObject({ weight: 18, stage: 1 })
  })

  it("resumes a T3's own weight, or the edited one", () => {
    const t3Subbed: Settings = { ...noSubs, liftSubstitutions: [{ originalLiftId: 'lat-pulldown', substituteId: 'face-pulls' }] }
    expect(getRemovalWeightPrompt(makeState(), 'lat-pulldown')).toEqual({ prefill: 50, required: false })
    expect(removeSubstitution(makeState(), t3Subbed, 'lat-pulldown', 45).state.t3['lat-pulldown'].weight).toBe(45)
  })

  it('clears the pinned maintenance override', () => {
    const { settings } = removeSubstitution(makeState(), { ...subbed, maintenanceOverrides: { ohp: { weight: 30, autoAtSet: 30 } } }, 'ohp', 40)
    expect(settings.maintenanceOverrides).toEqual({})
  })
})

describe('getAvailableSubstitutes', () => {
  const library = [{ id: 'push-press', name: 'Push Press' }, { id: 'landmine-press', name: 'Landmine Press' }]

  it('hides exercises already substituting for another lift', () => {
    const liftSubstitutions = [{ originalLiftId: 'bench', substituteId: 'push-press' }]
    expect(getAvailableSubstitutes(library, { liftSubstitutions }, 'ohp').map((e) => e.id)).toEqual(['landmine-press'])
  })

  it("still offers the lift's own current substitute", () => {
    const liftSubstitutions = [{ originalLiftId: 'ohp', substituteId: 'push-press' }]
    expect(getAvailableSubstitutes(library, { liftSubstitutions }, 'ohp').map((e) => e.id)).toEqual(['push-press', 'landmine-press'])
  })

  // Sharing an exercise id would share its T3 weight with the accessory
  it('hides T3 accessories performed in the program', () => {
    const withAccessories = [...library, { id: 'lat-pulldown', name: 'Lat Pulldown' }, { id: 'dumbbell-row', name: 'Dumbbell Row' }]
    expect(getAvailableSubstitutes(withAccessories, {}, 'squat').map((e) => e.id)).toEqual(['push-press', 'landmine-press'])
  })

  it('hides additional T3s', () => {
    const additionalT3s = [{ workoutType: 'A1' as const, exerciseIds: ['push-press'] }]
    expect(getAvailableSubstitutes(library, { additionalT3s }, 'ohp').map((e) => e.id)).toEqual(['landmine-press'])
  })

  it('offers a T3 accessory once a substitute has replaced it', () => {
    const withAccessory = [...library, { id: 'lat-pulldown', name: 'Lat Pulldown' }]
    const liftSubstitutions = [{ originalLiftId: 'lat-pulldown', substituteId: 'push-press' }]
    expect(getAvailableSubstitutes(withAccessory, { liftSubstitutions }, 'ohp').map((e) => e.id)).toEqual(['landmine-press', 'lat-pulldown'])
  })
})

describe('getAvailableAdditionalT3s', () => {
  const library = [
    { id: 'lat-pulldown', name: 'Lat Pulldown' },
    { id: 'dumbbell-row', name: 'Dumbbell Row' },
    { id: 'landmine-press', name: 'Landmine Press' },
    { id: 'pullups', name: 'Pullups' },
    { id: 'curls', name: 'Curls' },
  ]
  const ids = (exercises: { id: string }[]) => exercises.map((e) => e.id)

  it("hides the workout's own T3 and exercises already added to it", () => {
    const additionalT3s = [{ workoutType: 'A1' as const, exerciseIds: ['curls'] }]
    expect(ids(getAvailableAdditionalT3s(library, { additionalT3s }, 'A1'))).toEqual(['dumbbell-row', 'landmine-press', 'pullups'])
  })

  // A substitute in the same slot as an extra T3 would share its weight and progress twice
  it('hides exercises filling a slot as a substitute', () => {
    const liftSubstitutions = [
      { originalLiftId: 'ohp', substituteId: 'landmine-press', forceT3Progression: true },
      { originalLiftId: 'lat-pulldown', substituteId: 'pullups' },
    ]
    expect(ids(getAvailableAdditionalT3s(library, { liftSubstitutions }, 'A2'))).toEqual(['lat-pulldown', 'curls'])
  })

  it('still offers an accessory that is another workout\'s T3 or extra T3', () => {
    const additionalT3s = [{ workoutType: 'B1' as const, exerciseIds: ['curls'] }]
    expect(ids(getAvailableAdditionalT3s(library, { additionalT3s }, 'A1'))).toEqual(['dumbbell-row', 'landmine-press', 'pullups', 'curls'])
  })
})
