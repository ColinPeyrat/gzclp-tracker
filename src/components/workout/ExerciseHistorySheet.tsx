import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { TierBadge } from '@/components/ui/tier-badge'
import { useExerciseHistory } from '../../hooks/useExerciseHistory'
import { LiftDetail } from '../progress/LiftDetail'
import type { Tier, WeightUnit } from '../../lib/types'

interface ExerciseHistorySheetProps {
  exerciseId: string // the Performed Exercise, so a substitute shows its own sessions
  tier: Tier
  exerciseName: string
  unit: WeightUnit
  onClose: () => void
}

export function ExerciseHistorySheet({ exerciseId, tier, exerciseName, unit, onClose }: ExerciseHistorySheetProps) {
  const history = useExerciseHistory(exerciseId, tier)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <TierBadge tier={tier} />
            {exerciseName}
          </DialogTitle>
        </DialogHeader>
        {history && <LiftDetail history={history} unit={unit} showProgress={false} />}
      </DialogContent>
    </Dialog>
  )
}
