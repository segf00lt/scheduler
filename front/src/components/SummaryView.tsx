import type { RunResult } from '../types.js';
import { MODES, PROCESS_COLORS } from '../constants.js';

interface Props {
  result: RunResult;
}

const fmtQuantum = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const fmtTurnaround = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} instantes`;

export function SummaryView({ result }: Props) {
  const { processes, events, mode, inputsUsed } = result;
  const modeInfo = MODES.find((m) => m.id === mode);
  const finished = processes.filter((p) => p.exitOrder !== null).length;
  const completed = processes.filter((p) => p.turnaroundTime !== null);
  const averageTurnaround = completed.length
    ? completed.reduce((sum, process) => sum + (process.turnaroundTime ?? 0), 0) / completed.length
    : null;
  const prints = events.filter((e) => e.kind === 'print').length;
  const withDeadline = processes.filter((p) => p.deadline !== null);
  const metDeadline = withDeadline.filter((p) => p.missedDeadline === false).length;

  const cards = [
    { label: 'Modo', value: modeInfo?.label ?? mode, help: modeInfo?.preemptive ? 'Preemptivo' : 'Não preemptivo' },
    { label: 'Terminaram', value: `${finished} de ${processes.length}`, help: 'Processos que chegaram ao fim.' },
    { label: 'Turnaround médio', value: averageTurnaround === null ? '—' : fmtTurnaround(averageTurnaround), help: 'Tempo médio entre a chegada (t = 0) e o término.' },
    ...(withDeadline.length > 0
      ? [{ label: 'Deadlines cumpridos', value: `${metDeadline} de ${withDeadline.length}`, help: 'Processos com prazo que terminaram até o deadline.' }]
      : []),
    { label: 'Prints', value: String(prints), help: 'Valores impressos pelos processos.' },
    { label: 'Entradas usadas', value: String(inputsUsed.length), help: inputsUsed.length ? inputsUsed.join(', ') : 'Nenhuma.' },
  ];

  return (
    <div className="summary">
      <ul className="indicator-grid">
        {cards.map((card) => (
          <li key={card.label} className="indicator">
            <span className="indicator-value">{card.value}</span>
            <span className="indicator-label">{card.label}</span>
            <span className="indicator-help">{card.help}</span>
          </li>
        ))}
      </ul>

      <h3 className="sub-title">Por processo</h3>
      <div className="table-scroll">
        <table className="stats-table">
          <thead>
            <tr>
              <th scope="col">Processo</th>
              <th scope="col">Pediu entrada</th>
              <th scope="col">Preempções</th>
              <th scope="col">Prints (r0)</th>
              <th scope="col">Ordem de término</th>
              <th scope="col">Turnaround</th>
              <th scope="col">Prioridade</th>
              <th scope="col">Deadline</th>
              <th scope="col">Quantum médio usado</th>
            </tr>
          </thead>
          <tbody>
            {processes.map((stat) => (
              <tr key={stat.id}>
                <th scope="row">
                  <span
                    className="color-dot small"
                    style={{ background: PROCESS_COLORS[stat.id] ?? PROCESS_COLORS[0] }}
                    aria-hidden="true"
                  />
                  P{stat.id}
                </th>
                <td>{stat.requestedInput}</td>
                <td>{stat.preemptions}</td>
                <td>{stat.prints.length ? stat.prints.join(', ') : '—'}</td>
                <td>{stat.exitOrder ?? '—'}</td>
                <td>{stat.turnaroundTime === null ? '—' : fmtTurnaround(stat.turnaroundTime)}</td>
                <td>{stat.priority}</td>
                <td>
                  {stat.deadline === null ? (
                    'Sem prazo (∞)'
                  ) : (
                    <span className="deadline-cell">
                      <span>{fmtTurnaround(stat.deadline)}</span>
                      {stat.missedDeadline !== null && (
                        <span className={`deadline-pill ${stat.missedDeadline ? 'is-missed' : 'is-ok'}`}>
                          {stat.missedDeadline ? 'Estourou' : 'Cumpriu'}
                        </span>
                      )}
                    </span>
                  )}
                </td>
                <td>
                  {stat.averageQuantum === null || !modeInfo?.preemptive
                    ? '—'
                    : fmtQuantum(stat.averageQuantum)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!modeInfo?.preemptive && (
        <p className="hint">Quantum médio só é medido em modos preemptivos. Em {modeInfo?.label ?? mode}, o back-end não o calcula.</p>
      )}
    </div>
  );
}
