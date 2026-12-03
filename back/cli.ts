import * as fs from 'node:fs';
import * as readline from 'node:readline';
import { loadJsonScenario, parseBoundedInt, parseCliArgs, parseProcessArg, USAGE } from './cliArgs.js';
import { formatSummaryReport } from './cliReport.js';
import {
  buildRunSummary,
  DEFAULT_BLOCKING_DURATION,
  DEFAULT_PREEMPTION_DURATION,
  DEFAULT_QUANTUM,
  MAX_EVENT_DURATION,
  MAX_QUANTUM,
  MIN_EVENT_DURATION,
  MIN_QUANTUM,
  runScheduler,
  SCHEDULER_MODES,
  type ProcessInput,
  type SchedulerEvent,
  type SchedulerMode,
  type SchedulerOptions,
  type TickInfo,
} from './scheduler.js';

async function main(argv: string[]): Promise<number> {
  if (argv.length < 1) {
    process.stderr.write(USAGE);
    return 1;
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const {
      modeRaw,
      inputFile,
      quantumFlag,
      preemptionDurationFlag,
      blockingDurationFlag,
      processArgs,
    } = parseCliArgs(argv);
    if (!modeRaw) {
      process.stderr.write(USAGE);
      return 1;
    }
    const normalizedMode = modeRaw.toLowerCase() as SchedulerMode;
    if (!SCHEDULER_MODES.includes(normalizedMode)) {
      process.stderr.write(`Unknown option '${modeRaw}'\n`);
      return 1;
    }
    const mode: SchedulerMode = normalizedMode;

    if (inputFile !== undefined && processArgs.length > 0) {
      throw new Error("Cannot combine '--input' with positional process arguments in the same run");
    }

    const jsonScenario = inputFile !== undefined ? loadJsonScenario(inputFile, mode) : undefined;
    const cliProcesses: ProcessInput[] = processArgs.map((arg) => {
      const parsed = parseProcessArg(arg, mode);
      return {
        ...(parsed.label !== undefined ? { label: parsed.label } : {}),
        ...(parsed.executionTime !== undefined
          ? { executionTime: parsed.executionTime }
          : { source: fs.readFileSync(parsed.file!, 'utf8') }),
        deadline: parsed.deadline,
        priority: parsed.priority,
        arrivalTime: parsed.arrivalTime,
      };
    });

    const processes: ProcessInput[] = jsonScenario ? jsonScenario.processes : cliProcesses;
    if (processes.length === 0) {
      process.stderr.write(USAGE);
      return 1;
    }

    const envQuantum = process.env.SCHEDULER_QUANTUM;
    const envOverload = process.env.SCHEDULER_OVERLOAD;
    const options: SchedulerOptions = {
      quantum:
        quantumFlag ??
        jsonScenario?.quantum ??
        (envQuantum !== undefined && envQuantum.trim() !== ''
          ? parseBoundedInt(envQuantum, 'SCHEDULER_QUANTUM', MIN_QUANTUM, MAX_QUANTUM)
          : DEFAULT_QUANTUM),
      preemptionDuration:
        preemptionDurationFlag ??
        jsonScenario?.preemptionDuration ??
        (envOverload !== undefined && envOverload.trim() !== ''
          ? parseBoundedInt(envOverload, 'SCHEDULER_OVERLOAD', MIN_EVENT_DURATION, MAX_EVENT_DURATION)
          : DEFAULT_PREEMPTION_DURATION),
      blockingDuration:
        blockingDurationFlag ?? jsonScenario?.blockingDuration ?? DEFAULT_BLOCKING_DURATION,
    };

    const ticks: TickInfo[] = [];
    const events: SchedulerEvent[] = [];
    const exited = await runScheduler(processes, mode, options, {
      output: (text) => process.stdout.write(text),
      input: async () => new Promise<string>((resolve) => rl.question('', resolve)),
      tick: (tick) => {
        ticks.push(tick);
        if (process.env.SCHEDULER_TRACE === '1') {
          if (tick.kind === 'idle') process.stdout.write(`trace ${tick.tick} - idle\n`);
          else process.stdout.write(`trace ${tick.tick} ${tick.process} ${tick.opcode ?? tick.kind}\n`);
        }
      },
      event: (event) => {
        events.push(event);
      },
    });
    const summary = buildRunSummary(exited, ticks, events, mode);
    process.stdout.write(formatSummaryReport(summary.processes, summary.metrics, mode));
    return 0;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  } finally {
    rl.close();
  }
}

const isMainModule =
  typeof require !== 'undefined' && typeof module !== 'undefined'
    ? require.main === module
    : typeof process.argv[1] === 'string' && /(?:^|[\\/])cli(?:\.(?:ts|mts|cts|js|mjs|cjs))?$/i.test(process.argv[1]);

if (isMainModule) {
  void main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
}
