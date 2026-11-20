export const LATENESS_STAGES = [120, 180, 240, 300, 360, 420, 840] as const;

export function reachedLatenessStage(minutes: number): number {
  return [...LATENESS_STAGES].reverse().find(stage => minutes >= stage) ?? 0;
}

export function pendingLatenessStage(minutes: number, completedStage: number): number {
  const reached = reachedLatenessStage(minutes);
  return reached > completedStage ? reached : 0;
}

export type LatenessFollowupRow = {
  teacher_id: string;
  name: string;
  minutes: number;
  stage: number;
  completed_stage: number;
};