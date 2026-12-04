import * as fs from 'node:fs';
import {
  MAX_EVENT_DURATION,
  MAX_QUANTUM,
  MIN_EVENT_DURATION,
  MIN_QUANTUM,
  SCHEDULER_MODES,
  type ProcessInput,
  type SchedulerMode,
} from './scheduler.js';

export const USAGE =
  `Usage: cli.ts <${SCHEDULER_MODES.join('|')}> [options] [<[LABEL@]<file.asm|exec=N>[:deadline[:priority[:arrivalTime]]]>...]\n` +
  `Options:\n` +
  `  --alg, -a <mode>\n` +
  `  --input, -i <file.json>\n` +
  `  --quantum, -q <${MIN_QUANTUM}-${MAX_QUANTUM}>\n` +
  `  --sobrecarga, --overload, -s <${MIN_EVENT_DURATION}-${MAX_EVENT_DURATION}>\n` +
  `  --blocking, -b <${MIN_EVENT_DURATION}-${MAX_EVENT_DURATION}>\n`;

export interface ParsedProcessArg {
  label?: string;
  file?: string;
  executionTime?: number;
  deadline: number;
  priority: number;
  arrivalTime: number;
}

export interface ParsedCliArgs {
  modeRaw: string | undefined;
  inputFile: string | undefined;
  quantumFlag: number | undefined;
  preemptionDurationFlag: number | undefined;
  blockingDurationFlag: number | undefined;
  processArgs: string[];
}

export function parseBoundedInt(raw: string, flagName: string, min: number, max: number): number {
  const trimmed = raw.trim();
  const value = trimmed !== '' ? Number(trimmed) : NaN;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${flagName} '${raw}' (expected integer between ${min} and ${max})`);
  }
  return value;
}

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  let quantumFlag: number | undefined;
  let preemptionDurationFlag: number | undefined;
  let blockingDurationFlag: number | undefined;
  let inputFile: string | undefined;
  let algFlag: string | undefined;
  const positionals: string[] = [];

  const readFlagValue = (flag: string, inlineValue: string | undefined, nextArg: string | undefined): [string, boolean] => {
    if (inlineValue !== undefined) {
      if (inlineValue.trim() === '') throw new Error(`Missing value for '${flag}'`);
      return [inlineValue, false];
    }
    if (nextArg === undefined || nextArg.trim() === '' || /^-[a-zA-Z-]/.test(nextArg)) {
      throw new Error(`Missing value for '${flag}'`);
    }
    return [nextArg, true];
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token.startsWith('-')) {
      const eqIdx = token.indexOf('=');
      const flag = eqIdx >= 0 ? token.slice(0, eqIdx) : token;
      const inlineValue = eqIdx >= 0 ? token.slice(eqIdx + 1) : undefined;

      if (flag === '--quantum' || flag === '-q') {
        const [raw, consumedNext] = readFlagValue(flag, inlineValue, argv[i + 1]);
        if (consumedNext) i++;
        quantumFlag = parseBoundedInt(raw, 'quantum', MIN_QUANTUM, MAX_QUANTUM);
      } else if (flag === '--sobrecarga' || flag === '--overload' || flag === '-s') {
        const [raw, consumedNext] = readFlagValue(flag, inlineValue, argv[i + 1]);
        if (consumedNext) i++;
        preemptionDurationFlag = parseBoundedInt(raw, 'sobrecarga', MIN_EVENT_DURATION, MAX_EVENT_DURATION);
      } else if (flag === '--blocking' || flag === '-b') {
        const [raw, consumedNext] = readFlagValue(flag, inlineValue, argv[i + 1]);
        if (consumedNext) i++;
        blockingDurationFlag = parseBoundedInt(raw, 'blocking', MIN_EVENT_DURATION, MAX_EVENT_DURATION);
      } else if (flag === '--input' || flag === '-i') {
        const [raw, consumedNext] = readFlagValue(flag, inlineValue, argv[i + 1]);
        if (consumedNext) i++;
        inputFile = raw.trim();
      } else if (flag === '--alg' || flag === '-a') {
        const [raw, consumedNext] = readFlagValue(flag, inlineValue, argv[i + 1]);
        if (consumedNext) i++;
        algFlag = raw.trim();
      } else {
        throw new Error(`Unknown flag '${flag}'`);
      }
    } else {
      positionals.push(token);
    }
  }

  return {
    modeRaw: algFlag ?? positionals[0],
    inputFile,
    quantumFlag,
    preemptionDurationFlag,
    blockingDurationFlag,
    processArgs: algFlag !== undefined ? positionals : positionals.slice(1),
  };
}

export function parseJsonBoundedInt(value: unknown, fieldName: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${fieldName} '${String(value)}' in JSON (expected integer between ${min} and ${max})`);
  }
  return value;
}

export function loadJsonScenario(
  filePath: string,
  mode: SchedulerMode,
): {
  quantum?: number;
  preemptionDuration?: number;
  blockingDuration?: number;
  processes: ProcessInput[];
} {
  const rawText = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (cause) {
    throw new Error(`Invalid JSON in '${filePath}': ${cause instanceof Error ? cause.message : String(cause)}`);
  }

  if (!parsedJson || typeof parsedJson !== 'object' || Array.isArray(parsedJson)) {
    throw new Error(`JSON root in '${filePath}' must be an object`);
  }

  const root = parsedJson as Record<string, unknown>;
  // Campos bônus (`custo_disco`, `seed`, `num_paginas`) são ignorados silenciosamente.
  const quantum =
    root.quantum !== undefined && root.quantum !== null
      ? parseJsonBoundedInt(root.quantum, 'quantum', MIN_QUANTUM, MAX_QUANTUM)
      : undefined;

  const rawOverload = root.sobrecarga_contexto ?? root.sobrecarga ?? root.overload ?? root.preemptionDuration;
  const preemptionDuration =
    rawOverload !== undefined && rawOverload !== null
      ? parseJsonBoundedInt(rawOverload, 'sobrecarga_contexto', MIN_EVENT_DURATION, MAX_EVENT_DURATION)
      : undefined;

  const blockingDuration =
    root.blockingDuration !== undefined && root.blockingDuration !== null
      ? parseJsonBoundedInt(root.blockingDuration, 'blockingDuration', MIN_EVENT_DURATION, MAX_EVENT_DURATION)
      : undefined;

  const rawProcesses = root.processos ?? root.processes;
  if (!Array.isArray(rawProcesses) || rawProcesses.length === 0) {
    throw new Error(`JSON in '${filePath}' must contain a non-empty 'processos' array`);
  }

  const defaultPriority = mode === 'custom' ? 0 : 1;
  const processes: ProcessInput[] = rawProcesses.map((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`Invalid process entry at index ${idx} in '${filePath}'`);
    }
    const rec = entry as Record<string, unknown>;

    const rawId = rec.id ?? rec.label;
    let label: string | undefined;
    if (rawId !== undefined && rawId !== null) {
      if (typeof rawId !== 'string' && typeof rawId !== 'number') {
        throw new Error(`Invalid id for process at index ${idx} in '${filePath}'`);
      }
      label = String(rawId).trim();
      if (!label) throw new Error(`Empty id for process at index ${idx} in '${filePath}'`);
    }

    const rawArrival = rec.chegada ?? rec.arrivalTime ?? 0;
    if (typeof rawArrival !== 'number' || !Number.isInteger(rawArrival) || rawArrival < 0) {
      throw new Error(`Invalid chegada '${String(rawArrival)}' for process ${label ?? idx}`);
    }

    const rawExec = rec.execucao ?? rec.executionTime;
    const rawSource = rec.source;
    let executionTime: number | undefined;
    let source: string | undefined;
    if (rawExec !== undefined && rawExec !== null) {
      if (typeof rawExec !== 'number' || !Number.isInteger(rawExec) || rawExec < 1) {
        throw new Error(`Invalid execucao '${String(rawExec)}' for process ${label ?? idx}`);
      }
      executionTime = rawExec;
    }
    if (rawSource !== undefined && rawSource !== null) {
      if (typeof rawSource !== 'string' || rawSource.trim() === '') {
        throw new Error(`Invalid source for process ${label ?? idx}`);
      }
      source = rawSource;
    }
    if (executionTime === undefined && source === undefined) {
      throw new Error(`Process ${label ?? idx} in '${filePath}' must specify 'execucao' or 'source'`);
    }

    const rawDeadline = rec.deadline;
    let deadline = Infinity;
    if (mode === 'edf') {
      if (
        rawDeadline === undefined ||
        rawDeadline === null ||
        typeof rawDeadline !== 'number' ||
        Number.isNaN(rawDeadline) ||
        !Number.isFinite(rawDeadline) ||
        rawDeadline < 0
      ) {
        throw new Error(`Mode 'edf' requires a finite deadline >= 0 for process ${label ?? idx}`);
      }
      deadline = rawDeadline;
    } else if (rawDeadline !== undefined && rawDeadline !== null) {
      if (typeof rawDeadline !== 'number' || Number.isNaN(rawDeadline) || rawDeadline < 0) {
        throw new Error(`Invalid deadline '${String(rawDeadline)}' for process ${label ?? idx}`);
      }
      deadline = rawDeadline;
    }

    const rawPriority = rec.prioridade ?? rec.priority;
    let priority = defaultPriority;
    if (rawPriority !== undefined && rawPriority !== null) {
      if (mode === 'custom') {
        if (typeof rawPriority !== 'number' || !Number.isFinite(rawPriority)) {
          throw new Error(`Invalid prioridade '${String(rawPriority)}' for process ${label ?? idx}`);
        }
      } else if (typeof rawPriority !== 'number' || !Number.isInteger(rawPriority) || rawPriority < 1) {
        throw new Error(`Invalid prioridade '${String(rawPriority)}' for process ${label ?? idx}`);
      }
      priority = rawPriority;
    }

    return {
      ...(label !== undefined ? { label } : {}),
      ...(source !== undefined ? { source } : {}),
      ...(executionTime !== undefined ? { executionTime } : {}),
      arrivalTime: rawArrival,
      deadline,
      priority,
    };
  });

  return {
    ...(quantum !== undefined ? { quantum } : {}),
    ...(preemptionDuration !== undefined ? { preemptionDuration } : {}),
    ...(blockingDuration !== undefined ? { blockingDuration } : {}),
    processes,
  };
}

export function parseProcessArg(arg: string, mode: SchedulerMode): ParsedProcessArg {
  let label: string | undefined;
  let rest = arg;
  const atIdx = arg.indexOf('@');
  if (atIdx !== -1) {
    label = arg.slice(0, atIdx).trim();
    if (!label) throw new Error(`Invalid label in process argument '${arg}'`);
    rest = arg.slice(atIdx + 1);
  }

  const drivePrefix = /^[a-zA-Z]:[\\/]/.test(rest) ? rest.slice(0, 2) : '';
  const parts = rest.slice(drivePrefix.length).split(':');
  if (parts.length > 4) throw new Error(`Invalid process argument '${arg}'`);

  const target = drivePrefix + (parts[0] ?? '');
  if (!target) throw new Error(`Invalid process argument '${arg}'`);

  let file: string | undefined;
  let executionTime: number | undefined;
  if (!drivePrefix && target.startsWith('exec=')) {
    const rawExec = target.slice('exec='.length);
    const parsedExec = rawExec.trim() !== '' ? Number(rawExec) : NaN;
    if (!Number.isInteger(parsedExec) || parsedExec < 1) {
      throw new Error(`Invalid executionTime '${rawExec}'`);
    }
    executionTime = parsedExec;
  } else {
    file = target;
  }

  const rawDeadline = parts[1];
  const rawPriority = parts[2];
  const rawArrivalTime = parts[3];

  // `custom` mantém prioridade livre (padrão 0); nos demais modos 1 = maior prioridade (inteiro >= 1).
  const defaultPriority = mode === 'custom' ? 0 : 1;
  const deadline = rawDeadline !== undefined && rawDeadline.trim() !== '' ? Number(rawDeadline) : Infinity;
  const priority = rawPriority !== undefined && rawPriority.trim() !== '' ? Number(rawPriority) : defaultPriority;
  const arrivalTime = rawArrivalTime !== undefined && rawArrivalTime.trim() !== '' ? Number(rawArrivalTime) : 0;

  if (Number.isNaN(deadline) || deadline < 0) throw new Error(`Invalid deadline '${rawDeadline}'`);
  if (mode === 'edf' && !Number.isFinite(deadline)) {
    throw new Error(`Mode 'edf' requires a finite deadline >= 0 in '${arg}'`);
  }
  if (mode === 'custom') {
    if (!Number.isFinite(priority)) throw new Error(`Invalid priority '${rawPriority}'`);
  } else if (!Number.isInteger(priority) || priority < 1) {
    throw new Error(`Invalid priority '${rawPriority}'`);
  }
  if (!Number.isInteger(arrivalTime) || arrivalTime < 0) throw new Error(`Invalid arrivalTime '${rawArrivalTime}'`);

  return {
    ...(label !== undefined ? { label } : {}),
    ...(executionTime !== undefined ? { executionTime } : { file: file! }),
    deadline,
    priority,
    arrivalTime,
  };
}
