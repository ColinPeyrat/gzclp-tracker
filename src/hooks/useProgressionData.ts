import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { useEffect } from 'react'
import type { LiftName } from '../lib/types'
import { useProgramStore } from '../stores/programStore'
import { useSettingsStore } from '../stores/settingsStore'
import { getSlotPrescription } from '../lib/exerciseProgression'
import {
  buildDormantExerciseHistories,
  buildLiftProgressions,
  emptyLiftProgression,
  T1_LIFTS,
  type DormantExerciseHistory,
  type LiftProgression,
} from '../lib/liftProgressions'

export type { LiftProgression } from '../lib/liftProgressions'

export function useProgressionData(): {
  lifts: Record<LiftName, LiftProgression>
  dormant: DormantExerciseHistory[]
  loading: boolean
} {
  const workouts = useLiveQuery(() => db.workouts.orderBy('date').toArray(), [])
  const { state: program, loaded: programLoaded, load: loadProgram } = useProgramStore()
  const { settings, loaded: settingsLoaded, load: loadSettings } = useSettingsStore()

  useEffect(() => {
    if (!programLoaded) loadProgram()
    if (!settingsLoaded) loadSettings()
  }, [programLoaded, loadProgram, settingsLoaded, loadSettings])

  if (workouts === undefined || !programLoaded || !settingsLoaded) {
    const emptyLifts = {} as Record<LiftName, LiftProgression>
    for (const liftId of T1_LIFTS) emptyLifts[liftId] = emptyLiftProgression(liftId)
    return { lifts: emptyLifts, dormant: [], loading: true }
  }

  const programWeights: Partial<Record<LiftName, number>> = {}
  for (const liftId of T1_LIFTS) {
    const prescription = program && getSlotPrescription(program, liftId, 'T1', settings)
    if (prescription) programWeights[liftId] = prescription.weight
  }

  return {
    lifts: buildLiftProgressions(workouts, programWeights, new Date(), settings),
    dormant: buildDormantExerciseHistories(workouts, settings),
    loading: false,
  }
}
