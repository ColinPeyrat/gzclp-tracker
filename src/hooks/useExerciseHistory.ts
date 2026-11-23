import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { buildExerciseHistory, type ExerciseHistory } from '../lib/liftProgressions'
import type { Tier } from '../lib/types'

export function useExerciseHistory(liftId: string, tier: Tier): ExerciseHistory | undefined {
  return useLiveQuery(
    async () => buildExerciseHistory(await db.workouts.toArray(), liftId, tier),
    [liftId, tier]
  )
}
