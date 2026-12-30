import { describe, it, expect } from 'vitest'
import { buildDormantExerciseHistories, buildExerciseHistory, buildLiftProgressions } from './liftProgressions'
import type { Workout } from './types'

function session(date: string, weight: number, reps = [3, 3, 3, 3, 5]): Workout {
  return {
    id: `s-${date}`,
    date: `${date}T18:00:00.000Z`,
    type: 'A1',
    completed: true,
    exercises: [
      {
        liftId: 'squat',
        tier: 'T1',
        weight,
        targetSets: 5,
        targetReps: 3,
        sets: reps.map((r, i) => ({ setNumber: i + 1, reps: r, completed: true, isAmrap: i === reps.length - 1 })),
      },
    ],
  }
}

function testDay(date: string, fiveRepMax: number | undefined): Workout {
  return {
    id: `td-${date}`,
    date: `${date}T18:00:00.000Z`,
    type: 'TD',
    completed: true,
    exercises: [
      {
        liftId: 'squat',
        tier: 'T1',
        weight: fiveRepMax ?? 100,
        targetSets: 1,
        targetReps: 5,
        sets: [{ setNumber: 1, reps: 5, completed: true, isAmrap: false }],
        fiveRepMax,
      },
    ],
  }
}

const NOW = new Date('2026-06-01T00:00:00Z')

describe('buildLiftProgressions', () => {
  it('keeps test days out of the working-weight series', () => {
    const { squat } = buildLiftProgressions([session('2026-03-01', 80), testDay('2026-03-10', 100), session('2026-03-12', 85)], {}, NOW)
    expect(squat.dataPoints.map((p) => p.weight)).toEqual([80, 85])
  })

  it('collects tested 5RMs in date order with last and previous', () => {
    const { squat } = buildLiftProgressions(
      [testDay('2026-05-01', 110), session('2026-03-01', 80), testDay('2026-02-01', 95)],
      {},
      NOW
    )
    expect(squat.tests.map((t) => t.weight)).toEqual([95, 110])
    expect(squat.lastTest?.weight).toBe(110)
    expect(squat.previousTest?.weight).toBe(95)
  })

  it('ignores abandoned tests without a 5RM', () => {
    const { squat } = buildLiftProgressions([testDay('2026-03-01', 100), testDay('2026-04-01', undefined)], {}, NOW)
    expect(squat.tests).toHaveLength(1)
    expect(squat.lastTest?.weight).toBe(100)
  })

  it('measures since-reset gain from the first session after the last test', () => {
    const { squat } = buildLiftProgressions(
      [
        session('2026-02-01', 70),
        testDay('2026-03-01', 100),
        session('2026-03-03', 85),
        session('2026-03-10', 90),
        session('2026-03-17', 95),
      ],
      {},
      NOW
    )
    expect(squat.sinceResetGain).toBe(10)
    expect(squat.currentWeight).toBe(95)
  })

  it('uses the program weight as working weight, with no gain before the first session after the test', () => {
    const { squat } = buildLiftProgressions([session('2026-02-01', 70), testDay('2026-03-01', 100)], { squat: 85 }, NOW)
    expect(squat.workingWeight).toBe(85)
    expect(squat.sinceResetGain).toBe(0)
  })

  it('ignores maintenance sessions when finding the reset weight', () => {
    const maintenance = { ...session('2026-03-05', 60, [5]), type: 'MN' as const }
    const { squat } = buildLiftProgressions(
      [testDay('2026-03-01', 100), maintenance, session('2026-03-08', 85), session('2026-03-15', 90)],
      { squat: 95 },
      NOW
    )
    expect(squat.sinceResetGain).toBe(10)
  })

  it('has no since-reset gain without a test', () => {
    const { squat } = buildLiftProgressions([session('2026-02-01', 70)], { squat: 75 }, NOW)
    expect(squat.sinceResetGain).toBeUndefined()
  })

  it('skips incomplete workouts', () => {
    const { squat } = buildLiftProgressions([{ ...testDay('2026-03-01', 100), completed: false }], {}, NOW)
    expect(squat.tests).toHaveLength(0)
  })
})

function exercise(liftId: string, tier: 'T1' | 'T2' | 'T3', weight: number, targetSets: number, targetReps: number, reps: number[]) {
  return {
    liftId,
    tier,
    weight,
    targetSets,
    targetReps,
    sets: reps.map((r, i) => ({ setNumber: i + 1, reps: r, completed: true, isAmrap: false })),
  }
}

function workoutWith(date: string, exercises: Workout['exercises'], type: Workout['type'] = 'A1'): Workout {
  return { id: `w-${date}`, date: `${date}T18:00:00.000Z`, type, completed: true, exercises }
}

describe('buildExerciseHistory', () => {
  it('lists past sessions for the lift and tier, newest first, with sets and outcome', () => {
    const history = buildExerciseHistory(
      [
        workoutWith('2026-03-01', [exercise('squat', 'T1', 100, 5, 3, [3, 3, 3, 3, 5]), exercise('bench', 'T2', 60, 3, 10, [10, 10, 10])]),
        workoutWith('2026-03-08', [exercise('bench', 'T1', 80, 5, 3, [3, 3, 3, 3, 3]), exercise('squat', 'T2', 70, 3, 10, [10, 10, 10])]),
        workoutWith('2026-03-15', [exercise('bench', 'T2', 62.5, 3, 10, [10, 9, 8])]),
      ],
      'bench',
      'T2'
    )
    expect(history.sessions).toEqual([
      { date: '2026-03-15T18:00:00.000Z', weight: 62.5, targetSets: 3, targetReps: 10, reps: [10, 9, 8], success: false },
      { date: '2026-03-01T18:00:00.000Z', weight: 60, targetSets: 3, targetReps: 10, reps: [10, 10, 10], success: true },
    ])
  })

  it('tracks T3 accessories by exercise id, counting AMRAP reps toward the target', () => {
    const history = buildExerciseHistory(
      [
        workoutWith('2026-03-01', [exercise('lat-pulldown', 'T3', 40, 3, 15, [15, 15, 25])]),
        workoutWith('2026-03-03', [exercise('dumbbell-row', 'T3', 20, 3, 15, [15, 15, 15])]),
        workoutWith('2026-03-05', [exercise('lat-pulldown', 'T3', 45, 3, 15, [15, 12, 10])]),
      ],
      'lat-pulldown',
      'T3'
    )
    expect(history.sessions.map((s) => [s.weight, s.success])).toEqual([
      [45, false],
      [40, true],
    ])
    expect(history.startWeight).toBe(40)
    expect(history.currentWeight).toBe(45)
  })

  it('follows the Performed Exercise, not the slot it filled', () => {
    const ownOhp = exercise('ohp', 'T1', 40, 5, 3, [3, 3, 3, 3, 3])
    const landmine = { ...exercise('ohp', 'T1', 20, 3, 15, [15, 15, 15]), exerciseId: 'landmine-press' }
    const workouts = [workoutWith('2026-03-01', [ownOhp]), workoutWith('2026-03-08', [landmine])]
    expect(buildExerciseHistory(workouts, 'landmine-press', 'T1').sessions.map((s) => s.weight)).toEqual([20])
    expect(buildExerciseHistory(workouts, 'ohp', 'T1').sessions.map((s) => s.weight)).toEqual([40])
  })

  it('is empty when the lift has never been logged in that tier', () => {
    const history = buildExerciseHistory(
      [workoutWith('2026-03-01', [exercise('ohp', 'T1', 40, 5, 3, [3, 3, 3, 3, 3])])],
      'ohp',
      'T2'
    )
    expect(history.sessions).toEqual([])
    expect(history.dataPoints).toEqual([])
  })
})

describe('buildLiftProgressions with a Lift Substitution', () => {
  it("shows the exercise filling the slot, with that exercise's own history", () => {
    const ownSquat = session('2026-02-01', 100)
    const frontSquat = session('2026-03-01', 70)
    frontSquat.exercises[0].exerciseId = 'front-squat'
    const settings = {
      liftSubstitutions: [{ originalLiftId: 'squat', substituteId: 'front-squat' }],
      exerciseLibrary: [{ id: 'front-squat', name: 'Front Squat' }],
    }

    const { squat } = buildLiftProgressions([ownSquat, frontSquat], { squat: 72.5 }, NOW, settings)

    expect(squat.liftName).toBe('Front Squat')
    expect(squat.dataPoints.map((p) => p.weight)).toEqual([70])
    expect(squat.workingWeight).toBe(72.5)
  })
})

describe('buildDormantExerciseHistories', () => {
  const library = [
    { id: 'front-squat', name: 'Front Squat' },
    { id: 'landmine-press', name: 'Landmine Press' },
  ]
  const performed = (date: string, weight: number, exerciseId?: string) => {
    const w = session(date, weight)
    if (exerciseId) w.exercises[0].exerciseId = exerciseId
    return w
  }

  it('lists a substitute that no longer fills its slot, with its own history', () => {
    const workouts = [performed('2026-02-01', 70, 'front-squat'), performed('2026-03-01', 100)]

    const dormant = buildDormantExerciseHistories(workouts, { exerciseLibrary: library })

    expect(dormant.map((d) => d.name)).toEqual(['Front Squat'])
    expect(dormant[0].history.sessions.map((s) => s.weight)).toEqual([70])
  })

  it('lists a main lift while a substitute fills its slot', () => {
    const workouts = [performed('2026-02-01', 100), performed('2026-03-01', 70, 'front-squat')]
    const settings = {
      liftSubstitutions: [{ originalLiftId: 'squat', substituteId: 'front-squat' }],
      exerciseLibrary: library,
    }

    const dormant = buildDormantExerciseHistories(workouts, settings)

    expect(dormant.map((d) => [d.exerciseId, d.name])).toEqual([['squat', 'Squat']])
  })

  it('lists the most recently performed first', () => {
    const workouts = [
      performed('2026-01-01', 70, 'front-squat'),
      performed('2026-02-01', 30, 'landmine-press'),
      performed('2026-03-01', 100),
    ]
    const dormant = buildDormantExerciseHistories(workouts, { exerciseLibrary: library })
    expect(dormant.map((d) => d.exerciseId)).toEqual(['landmine-press', 'front-squat'])
  })

  it('is empty when every exercise with history fills a slot', () => {
    expect(buildDormantExerciseHistories([performed('2026-03-01', 100)], {})).toEqual([])
  })

  it("ignores T3 accessories and Test Day-only lifts", () => {
    const accessory = performed('2026-03-01', 40, 'pullups')
    accessory.exercises[0] = { ...accessory.exercises[0], liftId: 'lat-pulldown', tier: 'T3' }
    const tested = testDay('2026-03-10', 110)
    tested.exercises[0].exerciseId = 'front-squat'
    expect(buildDormantExerciseHistories([accessory, tested], { exerciseLibrary: library })).toEqual([])
  })
})
