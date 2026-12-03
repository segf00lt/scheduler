import type { GlobalMetrics, ProcessState, ProcessSummary, SchedulerEvent, SchedulerMode, TickInfo } from './scheduler.js';

export function isDeadlineMode(mode?: SchedulerMode): boolean {
  return mode === 'edf' || mode === 'custom';
}

export function isPriorityMode(mode?: SchedulerMode): boolean {
  return mode === 'priority' || mode === 'cfs' || mode === 'custom';
}

export function buildRunSummary(
  processes: ProcessState[],
  ticks: TickInfo[],
  events: SchedulerEvent[],
  mode?: SchedulerMode,
): { processes: ProcessSummary[]; metrics: GlobalMetrics } {
  const deadlineEnabled = mode === undefined ? true : isDeadlineMode(mode);
  const exits = events.filter((event) => event.kind === 'exit');
  const completedOrder = processes.filter((p) => p.completionTime !== null);
  const sorted = [...processes].sort((a, b) => a.id - b.id);

  const summaries: ProcessSummary[] = sorted.map((p) => {
    const processEvents = events.filter((event) => event.process === p.id);
    const exitIdx = exits.findIndex((event) => event.process === p.id);
    const fallbackIdx = completedOrder.findIndex((item) => item.id === p.id);
    const exitOrder = exitIdx >= 0 ? exitIdx + 1 : fallbackIdx >= 0 ? fallbackIdx + 1 : null;

    const deadline = deadlineEnabled && Number.isFinite(p.deadline) ? p.deadline : null;
    const completionTime = p.completionTime;
    const turnaroundTime = completionTime !== null ? completionTime - p.arrivalTime : null;
    const waitingTime = turnaroundTime !== null ? turnaroundTime - p.executedTicks : null;
    const missedDeadline = deadlineEnabled
      ? (completionTime !== null && Number.isFinite(p.deadline) ? completionTime > p.deadline : null)
      : false;
    const deadlineOk = deadlineEnabled && missedDeadline !== null ? !missedDeadline : null;

    return {
      id: p.id,
      label: p.label,
      arrivalTime: p.arrivalTime,
      executionTime: p.executedTicks,
      priority: p.priority,
      deadline,
      startTime: p.startTime,
      startTimes: [...p.startTimes],
      completionTime,
      waitingTime,
      turnaroundTime,
      missedDeadline,
      deadlineOk,
      prints: processEvents.filter((event) => event.kind === 'print').map((event) => event.value ?? ''),
      requestedInput: processEvents.filter((event) => event.kind === 'input').length,
      preemptions: processEvents.filter((event) => event.kind === 'preempt').length,
      exitOrder,
      averageQuantum: p.avgQuantumUsed,
    };
  });

  const maxCompletion = processes.reduce(
    (max, p) => (p.completionTime !== null && p.completionTime > max ? p.completionTime : max),
    0,
  );
  const totalTime = ticks.length > 0 ? ticks[ticks.length - 1]!.tick + 1 : maxCompletion;

  const completed = summaries.filter((s) => s.turnaroundTime !== null);
  const completedCount = completed.length;
  const averageTurnaround =
    completedCount > 0 ? completed.reduce((acc, s) => acc + (s.turnaroundTime ?? 0), 0) / completedCount : 0;
  const averageWaitingTime =
    completedCount > 0 ? completed.reduce((acc, s) => acc + (s.waitingTime ?? 0), 0) / completedCount : 0;
  const throughput = totalTime > 0 ? completedCount / totalTime : 0;
  const totalPreemptions = events.filter((event) => event.kind === 'preempt').length;
  const idleTicks = ticks.filter((tick) => tick.kind === 'idle').length;
  const blockingTicks = ticks.filter((tick) => tick.kind === 'blocking').length;
  const overheadTicks = ticks.filter((tick) => tick.kind === 'preemption').length;
  const cpuIdlePercent = totalTime > 0 ? ((idleTicks + blockingTicks + overheadTicks) / totalTime) * 100 : 0;

  return {
    processes: summaries,
    metrics: {
      totalTime,
      averageTurnaround,
      averageWaitingTime,
      throughput,
      totalPreemptions,
      idleTicks,
      overheadTicks,
      cpuIdlePercent,
    },
  };
}
