import type { ProcessState } from './scheduler.js';

export const CUSTOM_PRIORITY_WEIGHT = 10;
export const CFS_EPSILON = 1e-9;

export function cfsWeight(priority: number): number {
  return 1.25 ** (priority - 1);
}

export function compareCustom(a: ProcessState, b: ProcessState, currentTick: number): number {
  const leftA = a.deadline - currentTick;
  const leftB = b.deadline - currentTick;
  const overdueA = leftA <= 0;
  const overdueB = leftB <= 0;

  // Regime de emergência: prazo zerado ou negativo tem prioridade absoluta
  if (overdueA !== overdueB) return overdueA ? -1 : 1;
  // Desempate entre atrasados: menor valor negativo primeiro (mais tempo atrasado)
  if (overdueA && overdueB) return leftA === leftB ? 0 : leftA - leftB;

  // Processos sem deadline (Infinity) ficam no fim da fila normal ordenados por prioridade
  const infA = !Number.isFinite(leftA);
  const infB = !Number.isFinite(leftB);
  if (infA && infB) return a.priority - b.priority;
  if (infA !== infB) return infA ? 1 : -1;

  // Regime normal: score = timeLeft + (W * prioridade)
  const scoreA = leftA + CUSTOM_PRIORITY_WEIGHT * a.priority;
  const scoreB = leftB + CUSTOM_PRIORITY_WEIGHT * b.priority;
  if (scoreA !== scoreB) return scoreA - scoreB;
  return leftA - leftB;
}

export function comparePriority(a: ProcessState, b: ProcessState): number {
  return a.priority - b.priority || a.arrivalTime - b.arrivalTime || a.id - b.id;
}

export function compareEdf(a: ProcessState, b: ProcessState): number {
  return (a.deadline === b.deadline ? 0 : a.deadline - b.deadline) || a.arrivalTime - b.arrivalTime || a.id - b.id;
}

export function compareCfs(a: ProcessState, b: ProcessState): number {
  return (
    (Math.abs(a.vruntime - b.vruntime) <= CFS_EPSILON ? 0 : a.vruntime - b.vruntime) ||
    a.arrivalTime - b.arrivalTime ||
    a.id - b.id
  );
}

export function shouldPreemptDiscrete(
  mode: 'priority' | 'edf' | 'cfs',
  running: ProcessState,
  candidate: ProcessState,
): boolean {
  if (candidate.status === 'exit') return false;
  if (mode === 'priority') return candidate.priority < running.priority;
  if (mode === 'edf') return candidate.deadline < running.deadline;
  return candidate.vruntime < running.vruntime - CFS_EPSILON;
}
