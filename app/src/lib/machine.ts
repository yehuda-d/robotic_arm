import type { MachinePhase, MachineStatus } from '@shared/protocol';

const PHASE: Record<MachinePhase, string> = {
  offline: 'הזרוע לא מחוברת',
  needsHome: 'מיקום הזרוע לא ידוע',
  ready: 'מוכנה לפעולה',
  moving: 'הזרוע בתנועה',
  running: 'מבצעת משימה',
  stopping: 'עוצרת…',
  stopped: 'המשימה נעצרה',
  fault: 'תקלה',
};

export const phaseText = (m: MachineStatus): string => PHASE[m.phase];
export const isTaskActive = (m: MachineStatus): boolean => m.phase === 'running' || m.phase === 'stopping';
/** Stopped or failed: nothing moves until the operator confirms. */
export const isLatched = (m: MachineStatus): boolean => m.phase === 'stopped' || m.phase === 'fault';
