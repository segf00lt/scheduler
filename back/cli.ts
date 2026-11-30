import * as fs from 'node:fs';
import * as readline from 'node:readline';
import {
  DEFAULT_BLOCKING_DURATION,
  DEFAULT_PREEMPTION_DURATION,
  DEFAULT_QUANTUM,
  runScheduler,
  SCHEDULER_MODES,
  type SchedulerMode,
} from './scheduler.js';

function parseProcessArg(arg: string): { file: string; deadline: number; priority: number } {
  const drivePrefix = /^[a-zA-Z]:[\\/]/.test(arg) ? arg.slice(0, 2) : '';
  const parts = arg.slice(drivePrefix.length).split(':');
  if (parts.length > 3) throw new Error(`Invalid process argument '${arg}'`);

  const file = drivePrefix + (parts[0] ?? '');
  const rawDeadline = parts[1];
  const rawPriority = parts[2];

  const deadline = rawDeadline !== undefined && rawDeadline.trim() !== '' ? Number(rawDeadline) : Infinity;
  const priority = rawPriority !== undefined && rawPriority.trim() !== '' ? Number(rawPriority) : 0;

  if (Number.isNaN(deadline) || deadline < 0) throw new Error(`Invalid deadline '${rawDeadline}'`);
  if (Number.isNaN(priority) || !Number.isFinite(priority)) throw new Error(`Invalid priority '${rawPriority}'`);

  return { file, deadline, priority };
}

async function main(argv: string[]): Promise<number> {
  if (argv.length < 2) {
    process.stderr.write(`Usage: cli.ts <${SCHEDULER_MODES.join('|')}> <file.asm[:deadline[:priority]]>...\n`);
    return 1;
  }
  const mode = argv[0] as SchedulerMode;
  if (!SCHEDULER_MODES.includes(mode)) {
    process.stderr.write(`Unknown option '${argv[0]}'\n`);
    return 1;
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const processes = argv.slice(1).map((arg) => {
      const { file, deadline, priority } = parseProcessArg(arg);
      return {
        source: fs.readFileSync(file, 'utf8'),
        deadline,
        priority,
      };
    });
    await runScheduler(processes, mode, {
      quantum: Number(process.env.SCHEDULER_QUANTUM) || DEFAULT_QUANTUM,
      blockingDuration: DEFAULT_BLOCKING_DURATION,
      preemptionDuration: DEFAULT_PREEMPTION_DURATION,
    }, {
      output: (text) => process.stdout.write(text),
      input: async () => new Promise<string>((resolve) => rl.question('', resolve)),
      tick: (tick) => {
        if (process.env.SCHEDULER_TRACE === '1') process.stdout.write(`trace ${tick.tick} ${tick.process} ${tick.opcode ?? tick.kind}\n`);
      },
    });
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
