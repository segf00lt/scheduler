import { isDeadlineMode, isPriorityMode } from './metrics.js';
import type { GlobalMetrics, ProcessSummary, SchedulerMode } from './scheduler.js';

export function formatSummaryReport(
  processes: ProcessSummary[],
  metrics: GlobalMetrics,
  mode?: SchedulerMode,
): string {
  const showDeadline = mode === undefined ? true : isDeadlineMode(mode);
  const showPriority = mode === undefined ? true : isPriorityMode(mode);
  const headers = [
    'ID',
    'Chegada',
    'Execução',
    ...(showDeadline ? ['Deadline'] : []),
    ...(showPriority ? ['Prioridade'] : []),
    'Início(s)',
    'Término',
    'Espera',
    'Turnaround',
    ...(showDeadline ? ['Deadline OK?'] : []),
  ];

  const rows = processes.map((s) => [
    s.label ?? `P${s.id}`,
    String(s.arrivalTime ?? 0),
    String(s.executionTime ?? 0),
    ...(showDeadline ? [s.deadline !== null ? String(s.deadline) : '-'] : []),
    ...(showPriority ? [String(s.priority)] : []),
    s.startTimes && s.startTimes.length > 0 ? s.startTimes.join(', ') : '-',
    s.completionTime !== null && s.completionTime !== undefined ? String(s.completionTime) : '-',
    s.waitingTime !== null && s.waitingTime !== undefined ? String(s.waitingTime) : '-',
    s.turnaroundTime !== null ? String(s.turnaroundTime) : '-',
    ...(showDeadline
      ? [s.deadline === null || s.deadlineOk === null || s.deadlineOk === undefined ? '-' : s.deadlineOk ? 'SIM' : 'NAO']
      : []),
  ]);

  const widths = headers.map((h, col) => Math.max(h.length, ...rows.map((row) => row[col]!.length)));
  const fmtRow = (cols: string[]) => cols.map((cell, col) => cell.padEnd(widths[col]!)).join(' | ');
  const separator = widths.map((w) => '-'.repeat(w)).join('-+-');

  const lines: string[] = [
    '',
    '=== Tabela Final ===',
    fmtRow(headers),
    separator,
    ...rows.map(fmtRow),
    '',
    '=== Resumo Quantitativo ===',
    `Tempo total: ${metrics.totalTime} u.t.`,
    `Turnaround médio: ${metrics.averageTurnaround.toFixed(2)} u.t.`,
    `Espera média: ${metrics.averageWaitingTime.toFixed(2)} u.t.`,
    `Throughput: ${metrics.throughput.toFixed(4)} proc/u.t.`,
    `% CPU ociosa: ${metrics.cpuIdlePercent.toFixed(2)}% (idle: ${metrics.idleTicks}, sobrecarga: ${metrics.overheadTicks})`,
    `Total de preempções / trocas de contexto: ${metrics.totalPreemptions} (overheadTicks: ${metrics.overheadTicks})`,
    '',
  ];

  return lines.join('\n');
}
