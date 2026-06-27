// State Machine — FSM genérica para missões e etapas.

import type { MissionStatus, StepStatus } from "./types";

export const MISSION_TRANSITIONS: Record<MissionStatus, MissionStatus[]> = {
  pending: ["planning", "cancelled"],
  planning: ["running", "failed", "cancelled"],
  running: ["recovering", "completed", "failed", "cancelled"],
  recovering: ["running", "failed", "cancelled"],
  completed: [],
  failed: ["planning"],
  cancelled: [],
};

export const STEP_TRANSITIONS: Record<StepStatus, StepStatus[]> = {
  pending: ["running", "skipped"],
  running: ["completed", "failed"],
  completed: [],
  failed: ["pending"],
  skipped: [],
};

export function canTransitionMission(from: MissionStatus, to: MissionStatus): boolean {
  return MISSION_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionStep(from: StepStatus, to: StepStatus): boolean {
  return STEP_TRANSITIONS[from]?.includes(to) ?? false;
}
