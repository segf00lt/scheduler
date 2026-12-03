
import {
  cfsWeight,
  compareCfs,
  compareCustom,
  compareEdf,
  comparePriority,
  CUSTOM_PRIORITY_WEIGHT,
  shouldPreemptDiscrete,
} from './policies.js';

export { CUSTOM_PRIORITY_WEIGHT };
export { buildRunSummary, isDeadlineMode, isPriorityMode } from './metrics.js';

export const SCHEDULER_MODES = ["fifo", "round_robin", "sjf", "strf", "priority", "edf", "cfs", "custom"] as const;
export const DEFAULT_QUANTUM = 6;
export const MIN_QUANTUM = 1;
export const MAX_QUANTUM = 20;
export const DEFAULT_BLOCKING_DURATION = 1;
export const DEFAULT_PREEMPTION_DURATION = 1;
export const MIN_EVENT_DURATION = 0;
export const MAX_EVENT_DURATION = 20;
export const MAX_PROCESSES = 6;
export const MAX_INSTRUCTIONS = 100_000;
export const SCHEDULER_EVENT_KINDS = ['input', 'print', 'exit', 'preempt'] as const;

export type SchedulerMode = (typeof SCHEDULER_MODES)[number];

export interface ProgramInfo {
  id: string;
  file: string;
  source: string;
  hasCode: boolean;
}

export interface ProgramsResponse {
  programs: ProgramInfo[];
  modes: SchedulerMode[];
}

export interface SchedulerOptions {
  quantum: number;
  blockingDuration: number;
  preemptionDuration: number;
}

export interface ProcessInput {
  label?: string;
  source?: string;
  executionTime?: number;
  priority?: number;
  deadline?: number | null;
  arrivalTime?: number;
}

export interface RunRequest extends SchedulerOptions {
  mode: SchedulerMode;
  processes: ProcessInput[];
}

export interface RunSnapshot {
  status: 'running' | 'done';
  stdout: string;
  events: SchedulerEvent[];
  waitingInput: { process: number; register: number } | null;
  result: RunResult | null;
}

export type SchedulerEventKind = (typeof SCHEDULER_EVENT_KINDS)[number];

export interface SchedulerEvent {
  order: number;
  kind: SchedulerEventKind;
  process: number;
  value: string | null;
  register: number | null;
  tick: number | null;
  duration: number;
}

export type SchedulerTickKind = 'instruction' | 'blocking' | 'preemption' | 'idle';

export interface TickInfo {
  tick: number;
  process: number;
  kind: SchedulerTickKind;
  event: SchedulerEventKind | null;
  opcode: string | null;
}

export interface ProcessSummary {
  id: number;
  label?: string;
  arrivalTime?: number;
  executionTime?: number;
  priority: number;
  deadline: number | null;
  startTime?: number | null;
  startTimes?: number[];
  completionTime?: number | null;
  waitingTime?: number | null;
  missedDeadline: boolean | null;
  deadlineOk?: boolean | null;
  prints: string[];
  requestedInput: number;
  preemptions: number;
  exitOrder: number | null;
  averageQuantum: number | null;
  turnaroundTime: number | null;
}

export interface GlobalMetrics {
  totalTime: number;
  averageTurnaround: number;
  averageWaitingTime: number;
  throughput: number;
  totalPreemptions: number;
  idleTicks: number;
  overheadTicks: number;
  cpuIdlePercent: number;
}

export type RunStatus = 'ok' | 'error' | 'missing_input' | 'timeout' | 'invalid';

export interface RunResult {
  status: RunStatus;
  message: string | null;
  mode: SchedulerMode;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  inputsUsed: string[];
  totalTicks: number;
  ticks: TickInfo[];
  events: SchedulerEvent[];
  processes: ProcessSummary[];
  metrics?: GlobalMetrics;
}

export type Opcode =
| "GOTO" | "IFGOTO" | "ADD" | "SUB" | "MUL" | "DIV" | "LT" | "GTE"
| "LOAD" | "STORE" | "REGMOV" | "REGSETIMM" | "INPUT" | "PRINT";

export type Syscall =
"NONE" |
"INPUT" |
"PRINT";

export interface Instruction {
  opcode: Opcode;
  ra?: number;
  rb?: number;
  rc?: number;
  imm?: number;
  signed?: boolean;
}

export interface Program {
  instructions: Instruction[];
}

export type ProcessStatus = "run" | "block" | "exit";

export interface ProcessState {
  id: number;
  label: string;
  priority: number;
  deadline: number;
  arrivalTime: number;
  instructions: Instruction[];
  pc: number;
  registers: bigint[];
  memory: Uint8Array;
  maxPcValue: number;
  status: ProcessStatus;
  curSyscall: Syscall;
  syscallReg: number; // registrador usado pelo input/print (o `ra` da instrução)
  startTime: number | null;
  startTimes: number[];
  lastTick: number | null;
  completionTime: number | null;
  executedTicks: number;
  vruntime: number;
  quantumUsedThisRun: number;
  avgQuantumUsed: number;
}

const opcodeQuantumCost: Record<Opcode, number> = {
  GOTO: 1, IFGOTO: 1, ADD: 1, SUB: 1, MUL: 1, DIV: 1, LT: 1, GTE: 1,
  LOAD: 1, STORE: 1, REGMOV: 1, REGSETIMM: 1, INPUT: 1, PRINT: 1,
};

function assert(condition: unknown, message: string): asserts condition {
  if(!condition) throw new Error(message);
}

function exponentialMovingAverage(previous: number, sample: number, alpha = 0.125): number {
  return previous + alpha * (sample - previous);
}

export function isPreemptiveMode(mode: SchedulerMode): boolean {
  return mode === "strf" || mode === "round_robin" || mode === "priority" || mode === "edf" || mode === "cfs" || mode === "custom";
}

export function usesQuantum(mode: SchedulerMode): boolean {
  return mode === 'round_robin' || mode === 'strf' || mode === 'custom';
}

export function isBlockingEvent(event: SchedulerEvent | SchedulerEventKind | null | undefined): boolean {
  const kind = typeof event === 'string' ? event : event?.kind;
  return kind === 'input' || kind === 'print';
}

function createProcess(
  program: Program,
  id: number,
  priority = 0,
  deadline = Infinity,
  arrivalTime = 0,
  label = `P${id}`,
): ProcessState {
  assert(program.instructions.length > 0, "Cannot create a process from an empty program");
  return {
    id, label, priority, deadline, arrivalTime, instructions: program.instructions, pc: 0,
    registers: Array.from({ length: 256 }, () => 0n), memory: new Uint8Array(64 * 1024),
    maxPcValue: program.instructions.length - 1, status: "run",
    quantumUsedThisRun: 0, avgQuantumUsed: 0,
    curSyscall: "NONE", syscallReg: 0,
    startTime: null,
    startTimes: [],
    lastTick: null,
    completionTime: null,
    executedTicks: 0,
    vruntime: 0,
  };
}

function createSyntheticProgram(executionTime: number): Program {
  return {
    instructions: Array.from({ length: executionTime }, (): Instruction => ({ opcode: "REGSETIMM", ra: 0, imm: 0 })),
  };
}

function remainingInstructions(p: ProcessState): number {
  return p.maxPcValue - p.pc + 1;
}

function sortQueue(queue: ProcessState[], mode: SchedulerMode, currentTick = 0): void {
  switch(mode) {
    case "fifo": case "round_robin":
    return;
    case "custom":
    queue.sort((a, b) => compareCustom(a, b, currentTick));
    return;
    case "sjf":
    queue.sort((a, b) => a.instructions.length - b.instructions.length);
    return;
    case "strf":
    queue.sort((a, b) => remainingInstructions(a) - remainingInstructions(b));
    return;
    case "priority":
    queue.sort(comparePriority);
    return;
    case "edf":
    queue.sort(compareEdf);
    return;
    case "cfs":
    queue.sort(compareCfs);
    return;
  }
}

// NOTE jfd: These callbacks are for plugging the scheduler code in to the cli or the web ui
export interface SchedulerCallbacks {
  input: (process: number, register: number) => Promise<string>; // get input
  output: (text: string) => void; // send output (print)
  tick?: (tick: TickInfo) => void; // sends cpu ticks to the web ui
  event?: (event: SchedulerEvent) => void; // sends events to the ui like preemption, exit or syscalls
  maxInstructions?: number; // ???
}

export function hasInstructions(source: string): boolean {
  return source.split(/\r?\n/).some((line) => line.replace(/;.*/, '').trim() !== '');
}

/** Executes until the quantum expires (preemptive modes), or until block/exit. */
function processRunStep(
  p: ProcessState,
  ignoreQuantum: boolean,
  options: SchedulerOptions,
  callbacks: SchedulerCallbacks,
  clock: { tick: number; instructions: number },
  createTimedEvent: (kind: 'preempt', process: ProcessState, value: string | null, register: number | null) => SchedulerEvent,
  advanceEventDuration: (event: SchedulerEvent) => void,
  // Chamado após cada instrução executada; retornar true cede a CPU nos modos discretos.
  afterTick?: () => boolean,
): number {

  let quantumRemaining = options.quantum;
  let used = 0;
  let recordedStart = false;
  p.status = "run";

  while (p.pc >= 0 && p.pc <= p.maxPcValue && p.status === "run" && (ignoreQuantum || quantumRemaining > 0)) {

    const inst = p.instructions[p.pc];

    assert(inst, `Invalid program counter ${p.pc} in process ${p.id}`);

    const ra = inst.ra ?? 0, rb = inst.rb ?? 0, rc = inst.rc ?? 0, imm = inst.imm ?? 0;

    if(clock.instructions >= (callbacks.maxInstructions ?? MAX_INSTRUCTIONS)) throw new Error("Instruction limit exceeded; possible infinite loop.");
    if(!recordedStart) {
      p.startTime ??= clock.tick;
      p.startTimes.push(clock.tick);
      recordedStart = true;
    }
    callbacks.tick?.({ tick: clock.tick, process: p.id, kind: 'instruction', event: null, opcode: inst.opcode });
    p.lastTick = clock.tick;
    p.executedTicks++;
    clock.tick++;
    clock.instructions++;

    let advancePc = true;

    if(!ignoreQuantum) {
      const cost = opcodeQuantumCost[inst.opcode];
      quantumRemaining = Math.max(0, quantumRemaining - cost);
      used += cost;
    }

    switch(inst.opcode) {
      case "GOTO":
      p.pc = imm; advancePc = false;
      break;

      case "IFGOTO":
      if(p.registers[ra] !== 0n) { p.pc = imm; advancePc = false; }
      break;

      case "ADD":
      p.registers[ra] = BigInt.asUintN(64, p.registers[rb] + p.registers[rc]);
      break;

      case "SUB":
      p.registers[ra] = BigInt.asUintN(64, p.registers[rb] - p.registers[rc]);
      break;

      case "MUL":
      p.registers[ra] = BigInt.asUintN(64, p.registers[rb] * p.registers[rc]);
      break;

      case "DIV":
      assert(p.registers[rc] !== 0n, `Division by zero in process ${p.id}`); p.registers[ra] = p.registers[rb] / p.registers[rc];
      break;

      case "LT": {
        const left = inst.signed ? BigInt.asIntN(32, p.registers[rb]) : p.registers[rb];
        const right = inst.signed ? BigInt.asIntN(32, p.registers[rc]) : p.registers[rc];
        p.registers[ra] = left < right ? 1n : 0n;
        break;
      }

      case "GTE": {
        const left = inst.signed ? BigInt.asIntN(32, p.registers[rb]) : p.registers[rb];
        const right = inst.signed ? BigInt.asIntN(32, p.registers[rc]) : p.registers[rc];
        p.registers[ra] = left >= right ? 1n : 0n;
        break;
      }

      case "LOAD": {
        const address = Number(p.registers[rb]);
        assert(address >= 0 && address < p.memory.length, `Memory read out of bounds: ${address}`);
        p.registers[ra] = BigInt(p.memory[address]);
        break;
      }

      case "STORE": {
        const address = Number(p.registers[rb]);
        assert(address >= 0 && address < p.memory.length, `Memory write out of bounds: ${address}`);
        p.memory[address] = Number(p.registers[ra] & 0xffn);
        break;
      }

      case "REGMOV":
      p.registers[ra] = p.registers[rb];
      break;

      case "REGSETIMM":
      p.registers[ra] = BigInt.asUintN(64, BigInt(imm));
      break;

      case "INPUT":
      p.status = "block";
      p.curSyscall = "INPUT";
      p.syscallReg = ra;

      break;

      case "PRINT":

      p.status = "block";
      p.curSyscall = "PRINT";
      p.syscallReg = ra;

      break;
    }

    if(advancePc) {
      p.pc++;
    }

    // Só termina se não estiver bloqueado: um print/input na última instrução ainda precisa do syscall.
    if(p.pc > p.maxPcValue && p.status === "run") {
      p.status = "exit";
    }

    if(afterTick?.()) break;

  }

  // Preempção: a fatia (quantum) acabou sem bloquear nem terminar, então o processo perde a CPU.
  if(!ignoreQuantum && p.status === "run") {
    callbacks.output(`process ${p.id} preempted\n`);
    const event = createTimedEvent('preempt', p, null, null);
    advanceEventDuration(event);
  }

  p.quantumUsedThisRun = ignoreQuantum ? 0 : used;
  p.avgQuantumUsed = exponentialMovingAverage(p.avgQuantumUsed, p.quantumUsedThisRun);
  return p.quantumUsedThisRun;
}

async function syscallHandler(
  blockedQueue: ProcessState[],
  runQueue: ProcessState[],
  callbacks: SchedulerCallbacks,
  createTimedEvent: (kind: 'input' | 'print', process: ProcessState, value: string | null, register: number | null) => SchedulerEvent,
  advanceEventDuration: (event: SchedulerEvent) => void,
): Promise<void> {

  for(const p of blockedQueue) {
    assert(p.status === "block", "expected blocked process");

    let didSyscall: boolean = false;

    switch(p.curSyscall) {
      case "INPUT":
      {
      const event = createTimedEvent('input', p, null, p.syscallReg);
      callbacks.output(`process ${p.id} requesting input for r${p.syscallReg} = `);
      const value = await callbacks.input(p.id, p.syscallReg);
      assert(/^-?\d+$/.test(value.trim()), `Invalid input '${value}'`);
      event.value = value.trim();
      p.registers[p.syscallReg] = BigInt.asUintN(64, BigInt(value.trim()));
      advanceEventDuration(event);
      didSyscall = true;
      break;
      }

      case "PRINT":
      {
      const event = createTimedEvent('print', p, String(p.registers[p.syscallReg]), p.syscallReg);
      callbacks.output(`process ${p.id} print r${p.syscallReg} = ${p.registers[p.syscallReg]}\n`);
      advanceEventDuration(event);
      didSyscall = true;
      break;
      }
    }

    if(didSyscall) {
      p.status = p.pc > p.maxPcValue ? "exit" : "run";
      runQueue.push(p);
    }

  }
}

export async function processScheduler(initial: ProcessState[], mode: SchedulerMode, options: SchedulerOptions, callbacks: SchedulerCallbacks): Promise<ProcessState[]> {

  // Processos ainda não chegados, ordenados por (arrivalTime, id); `currentQueue` guarda só os que já chegaram.
  const pendingQueue: ProcessState[] = [...initial].sort((a, b) => a.arrivalTime - b.arrivalTime || a.id - b.id);
  let currentQueue: ProcessState[] = [];
  const exitedQueue: ProcessState[] = [];
  let blockedQueue: ProcessState[] = [];
  const ignoreQuantum = !isPreemptiveMode(mode);
  const clock = { tick: 0, instructions: 0 };
  let eventOrder = 0;

  // NOTE jfd: This sends an event to the event callback that get's passed in by the cli or the web ui bridge
  const emitEvent = (event: Omit<SchedulerEvent, 'order'>): SchedulerEvent => {
    const orderedEvent = { order: ++eventOrder, ...event };
    callbacks.event?.(orderedEvent);
    return orderedEvent;
  };

  // NOTE jfd: Create an event that will have a duration, which will appear on the gantt chart, according to the options set by the user
  const createTimedEvent = (
    kind: 'input' | 'print' | 'preempt',
    process: ProcessState,
    value: string | null,
    register: number | null,
  ): SchedulerEvent => {

    // NOTE jfd: Options set by the user
    const duration = isBlockingEvent(kind) ? options.blockingDuration : options.preemptionDuration;

    return emitEvent({
      kind,
      process: process.id,
      value,
      register,
      tick: duration > 0 ? clock.tick : process.lastTick,
      duration,
    });
  };

  // NOTE jfd: Add pending processes to queue as they arrive
  const admitArrivals = (): void => {
    while(pendingQueue.length > 0 && pendingQueue[0].arrivalTime <= clock.tick) {
      const proc = pendingQueue.shift()!;
      if(mode === "cfs") proc.vruntime = clock.tick;
      currentQueue.push(proc);
    }
  };

  // NOTE codex: If all current processes have finished and the next one arrives at tick 5 while the clock is at tick 2,
  // the scheduler reports idle ticks 2, 3, and 4, then resumes at tick 5. 
  // This keeps the simulated timeline and any tick-based output aligned with process arrival times
  const advanceIdleUntil = (targetTick: number): void => {
    while(clock.tick < targetTick) {
      callbacks.tick?.({ tick: clock.tick, process: -1, kind: 'idle', event: null, opcode: null });
      clock.tick++;
    }
  };

  // NOTE jfd: Send cpu ticks to the ui while a blocking event (syscall) or a preemption/context switch is taking place
  const advanceEventDuration = (event: SchedulerEvent): void => {
    const kind: SchedulerTickKind = isBlockingEvent(event) ? 'blocking' : 'preemption';
    for (let i = 0; i < event.duration; i++) {
      callbacks.tick?.({ tick: clock.tick, process: event.process, kind, event: event.kind, opcode: null });
      clock.tick++;
      admitArrivals();
    }
  };

  admitArrivals();

  if(mode === "priority" || mode === "edf" || mode === "cfs") {
    // NOTE jfd: Handle the algorithms that must check if a more urgent process has arrived after each cpu instruction cycle.
    // It does this by passing an afterTick() callback to processRunStep() which will admitArrivals() after each instruction executes.

    // Modos discretos sem quantum fixo (`priority`, `edf`, `cfs`): executam 1 u.t. por passo e só cedem a CPU
    // quando outro processo pronto se torna ESTRITAMENTE mais urgente (empate não causa troca de contexto).
    const flushExited = (): void => {
      currentQueue = currentQueue.filter((q) => {
        if(q.status !== "exit") return true;
        q.completionTime ??= clock.tick;
        callbacks.output(`process ${q.id} exitedQueue...\n`);
        emitEvent({ kind: 'exit', process: q.id, value: null, register: null, tick: clock.tick, duration: 0 });
        exitedQueue.push(q);
        return false;
      });
    };

    while(currentQueue.length > 0 || pendingQueue.length > 0) {
      admitArrivals();
      flushExited();

      if(currentQueue.length === 0) {
        if(pendingQueue.length === 0) break;
        // CPU ociosa: emite ticks 'idle' até a próxima chegada.
        advanceIdleUntil(pendingQueue[0].arrivalTime);
        continue;
      }

      sortQueue(currentQueue, mode, clock.tick);
      const p = currentQueue.shift()!;

      // quantum infinito: não há fatia fixa; a preempção ocorre exclusivamente via `afterTick`.
      processRunStep(p, false, { ...options, quantum: Infinity }, callbacks, clock, createTimedEvent, advanceEventDuration, () => {
        if(mode === "cfs") p.vruntime += cfsWeight(p.priority);
        admitArrivals();
        return currentQueue.some((q) => shouldPreemptDiscrete(mode, p, q));
      });

      if((p.status as ProcessStatus) === "exit") {
        p.completionTime = clock.tick;
        callbacks.output(`process ${p.id} exitedQueue...\n`);
        emitEvent({ kind: 'exit', process: p.id, value: null, register: null, tick: clock.tick, duration: 0 });
        exitedQueue.push(p);
      } else if((p.status as ProcessStatus) === "block") {
        // A syscall é resolvida na hora (a CPU fica livre durante o bloqueio); ao voltar, o processo
        // disputa a CPU com todos os prontos, inclusive os que chegaram nesse intervalo.
        await syscallHandler([p], currentQueue, callbacks, createTimedEvent, advanceEventDuration);
      } else {
        // Preemptado por um processo estritamente mais urgente (evento e sobrecarga já aplicados).
        p.status = "run";
        admitArrivals();
        currentQueue.push(p);
      }
    }
  } else {
    // NOTE jfd: This block handles the ordinary scheduling algorithms like fifo, sjf, strf, round_robin and custom

    while (currentQueue.length > 0 || pendingQueue.length > 0) {
      admitArrivals();

      if (currentQueue.length === 0) {
        // Nada pronto nem bloqueado: emite ticks 'idle' até a próxima chegada.
        advanceIdleUntil(pendingQueue[0].arrivalTime);
        continue;
      }

      sortQueue(currentQueue, mode, clock.tick);

      // Snapshot da rodada: no round_robin quem chega durante ela entra direto em `nextQueue`, na ordem real de
      // enfileiramento (antes do processo que está rodando, que só é reenfileirado ao fim do turno).
      // Nos demais modos fica em `currentQueue` e entra na rodada seguinte.
      const round = currentQueue;
      const nextQueue: ProcessState[] = [];
      currentQueue = mode === "round_robin" ? nextQueue : [];

      // Snapshot means each process in this round receives one turn.
      for (let i = 0; i < round.length; i++) {

        let p = round[i];

        if (p.status === "exit") {
          p.completionTime ??= clock.tick;
          callbacks.output(`process ${p.id} exitedQueue...\n`);
          emitEvent({ kind: 'exit', process: p.id, value: null, register: null, tick: clock.tick, duration: 0 });
          exitedQueue.push(p);
          continue;
        }

        processRunStep(p, ignoreQuantum, options, callbacks, clock, createTimedEvent, advanceEventDuration);
        admitArrivals();

        if ((p.status as ProcessStatus) === "exit") {
          p.completionTime = clock.tick;
          callbacks.output(`process ${p.id} exitedQueue...\n`);
          emitEvent({ kind: 'exit', process: p.id, value: null, register: null, tick: clock.tick, duration: 0 });
          exitedQueue.push(p);
        } else if ((p.status as ProcessStatus) === "block") {
          blockedQueue.push(p);

          // NOTE jfd 19/11/26:
          // If the scheduling mode is not preemptive then we don't want to have the other process get in front of the one that was blocked on a syscall.
          // So in order to do that we do this very nasty hack :D
          if (!isPreemptiveMode(mode)) {
            await syscallHandler(blockedQueue, nextQueue, callbacks, createTimedEvent, advanceEventDuration);
            nextQueue.push(...round.slice(i + 1));
            blockedQueue = [];
            break;
          }

        } else {
          // The C implementation treats BLOCK as ready again after the operation.
          p.status = "run";
          nextQueue.push(p);
        }

      }

      await syscallHandler(blockedQueue, nextQueue, callbacks, createTimedEvent, advanceEventDuration);
      blockedQueue = [];

      // Nos demais modos, quem já estava na fila vem antes de quem chegou durante a rodada.
      currentQueue = mode === "round_robin" ? nextQueue : [...nextQueue, ...currentQueue];

    }

  }

  for(const p of exitedQueue) {
    callbacks.output(`process ${p.id} average quantum used: ${p.avgQuantumUsed.toFixed(3)}\n`);
  }

  return exitedQueue;
}

// Minimal two-pass assembler compatible with the accompanying C assembler.
function parseRegister(token: string): number {
  assert(/^r\d+$/i.test(token), `Invalid register '${token}'`);
  const n = Number(token.slice(1));
  assert(n >= 0 && n < 256, `Register out of range '${token}'`);
  return n;
}

function parseImmediate(token: string): number {
  let value: number;
  if(/^0x[\da-f]+$/i.test(token)) value = Number.parseInt(token.slice(2), 16);
  else if(/^0[0-7]+$/.test(token) && token.length > 1) value = Number.parseInt(token, 8);
  else value = Number(token);
  assert(Number.isSafeInteger(value) && value >= 0, `Invalid immediate '${token}'`);
  return value;
}

export function assemble(source: string): Program {
  const lines = source.split(/\r?\n/).map(line => line.replace(/;.*/, "").trim()).filter(Boolean);

  const labels = new Map<string, number>();

  let pc = 0;
  for(const line of lines) {
    const label = line.match(/^([\w.$-]+):\s*$/);
    if(label) labels.set(label[1], pc); else pc++;
  }

  const instructions: Instruction[] = [];
  
  const target = (name: string): number => {
    const value = labels.get(name);
    assert(value !== undefined, `Unknown label '${name}'`);
    return value;
  };
  
  for(const line of lines) {
    if(/^[\w.$-]+:\s*$/.test(line)) continue;
    const [opRaw, ...rest] = line.split(/\s+/);
    const op = opRaw.toLowerCase();
    const args = rest.join(" ").split(",").map(s => s.trim()).filter(Boolean);
    const reg = (i: number) => parseRegister(args[i] ?? "");
    const binary: Record<string, Opcode> = { add: "ADD", sub: "SUB", mul: "MUL", div: "DIV", lt: "LT", ult: "LT", gte: "GTE", ugte: "GTE" };
    let inst: Instruction;

    if(op === "goto")        inst = { opcode: "GOTO", imm: target(args[0] ?? "") };
    else if(op === "ifgoto") inst = { opcode: "IFGOTO", ra: reg(0), imm: target(args[1] ?? "") };
    else if(binary[op])      inst = { opcode: binary[op], ra: reg(0), rb: reg(1), rc: reg(2), signed: op === "lt" || op === "gte" };
    else if(op === "load")   inst = { opcode: "LOAD", ra: reg(0), rb: reg(1) };
    else if(op === "store")  inst = { opcode: "STORE", ra: reg(0), rb: reg(1) };
    else if(op === "mov")    inst = { opcode: "REGMOV", ra: reg(0), rb: reg(1) };
    else if(op === "set")    inst = { opcode: "REGSETIMM", ra: reg(0), imm: parseImmediate(args[1] ?? "") };
    else if(op === "input")  inst = { opcode: "INPUT", ra: reg(0) };
    else if(op === "print")  inst = { opcode: "PRINT", ra: reg(0) };

    else throw new Error(`Unknown instruction '${opRaw}'`);
    instructions.push(inst);
  }
  
  return { instructions };
}

export async function runScheduler(sources: (string | ProcessInput)[], mode: SchedulerMode, options: SchedulerOptions, callbacks: SchedulerCallbacks): Promise<ProcessState[]> {
  assert(SCHEDULER_MODES.includes(mode), `Unknown scheduler mode '${mode}'`);
  assert(Number.isInteger(options.quantum) && options.quantum >= MIN_QUANTUM && options.quantum <= MAX_QUANTUM, `Quantum must be between ${MIN_QUANTUM} and ${MAX_QUANTUM}`);
  for (const [name, value] of [['blocking duration', options.blockingDuration], ['preemption duration', options.preemptionDuration]] as const) {
    assert(Number.isInteger(value) && value >= MIN_EVENT_DURATION && value <= MAX_EVENT_DURATION, `${name} must be between ${MIN_EVENT_DURATION} and ${MAX_EVENT_DURATION}`);
  }
  const seenLabels = new Set<string>();
  const queue = sources.map((entry, id) => {
    const input = typeof entry === "string" ? { source: entry } : entry;
    let label = `P${id}`;
    if(input.label !== undefined) {
      assert(typeof input.label === "string" && input.label.trim().length > 0, `Invalid label '${input.label}' for process ${id}`);
      label = input.label.trim();
    }
    assert(!seenLabels.has(label), `Duplicate process label '${label}'`);
    seenLabels.add(label);

    if(input.executionTime !== undefined) {
      assert(Number.isInteger(input.executionTime) && input.executionTime >= 1, `Invalid executionTime '${input.executionTime}' for process ${id}`);
    }
    const hasSource = typeof input.source === "string" && input.source.trim().length > 0;
    assert(hasSource || input.executionTime !== undefined, `Process ${id} must specify 'source' or 'executionTime'`);

    // `custom` mantém prioridade livre (padrão 0); nos demais modos 1 = maior prioridade (inteiro >= 1).
    const priority = input.priority ?? (mode === "custom" ? 0 : 1);
    const rawDeadline = input.deadline ?? Infinity;
    const arrivalTime = input.arrivalTime ?? 0;
    if(mode === "custom") assert(Number.isFinite(priority), `Invalid priority '${priority}' for process ${id}`);
    else assert(Number.isInteger(priority) && priority >= 1, `Invalid priority '${priority}' for process ${id}`);
    assert(!Number.isNaN(rawDeadline) && rawDeadline >= 0, `Invalid deadline '${rawDeadline}' for process ${id}`);
    assert(Number.isInteger(arrivalTime) && arrivalTime >= 0, `Invalid arrivalTime '${arrivalTime}' for process ${id}`);
    const effectiveDeadline = Number.isFinite(rawDeadline) ? arrivalTime + rawDeadline : Infinity;

    const program = hasSource ? assemble(input.source!) : createSyntheticProgram(input.executionTime!);
    return createProcess(program, id, priority, effectiveDeadline, arrivalTime, label);
  });
  return processScheduler(queue, mode, options, callbacks);
}
