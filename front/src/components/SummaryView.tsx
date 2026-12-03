import type { RunResult } from '../types.js';
import { isDeadlineMode, isPriorityMode, MODES, PROCESS_COLORS } from '../constants.js';

interface Props {
  result: RunResult;
}

const fmtTurnaround = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} instantes`;

export function SummaryView({ result }: Props) {
  const { processes, events, mode, inputsUsed } = result;
  const modeInfo = MODES.find((m) => m.id === mode);
  const showDeadline = isDeadlineMode(mode);
  const showPriority = isPriorityMode(mode);
  const finished = processes.filter((p) => p.exitOrder !== null).length;
  const prints = events.filter((e) => e.kind === 'print').length;
  const withDeadline = showDeadline ? processes.filter((p) => p.deadline !== null) : [];
  const metDeadline = withDeadline.filter((p) => p.deadlineOk === true).length;
  const metrics = result.metrics;

  const cards = [
    { label: 'Modo', value: modeInfo?.label ?? mode, help: modeInfo?.preemptive ? 'Preemptivo' : 'Não preemptivo' },
    { label: 'Terminaram', value: `${finished} de ${processes.length}`, help: 'Processos que chegaram ao fim.' },
    { label: 'Tempo total', value: `${metrics?.totalTime ?? 0} instantes`, help: 'Do instante zero até o último tick simulado.' },
    { label: 'Turnaround médio', value: metrics ? fmtTurnaround(metrics.averageTurnaround) : '—', help: 'Término menos instante de chegada.' },
    { label: 'Espera média', value: metrics ? fmtTurnaround(metrics.averageWaitingTime) : '—', help: 'Turnaround menos tempo de CPU executado.' },
    { label: 'Throughput', value: metrics?.throughput.toLocaleString('pt-BR', { maximumFractionDigits: 4 }) ?? '—', help: 'Processos concluídos por instante.' },
    { label: 'CPU ociosa', value: metrics ? `${metrics.cpuIdlePercent.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%` : '—', help: 'Inclui espera de chegada, bloqueio e troca de contexto.' },
    { label: 'Trocas de contexto', value: String(metrics?.totalPreemptions ?? 0), help: 'Total de preempções.' },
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
              <th scope="col">Chegada</th>
              <th scope="col">Execução</th>
              {showDeadline && <th scope="col">Deadline</th>}
              {showPriority && <th scope="col">Prioridade</th>}
              <th scope="col">Início(s)</th>
              <th scope="col">Término</th>
              <th scope="col">Espera</th>
              <th scope="col">Turnaround</th>
              {showDeadline && <th scope="col">Deadline OK?</th>}
              <th scope="col">Preempções</th>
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
                  {stat.label ?? `P${stat.id}`}
                </th>
                <td>{stat.arrivalTime ?? '—'}</td>
                <td>{stat.executionTime ?? '—'}</td>
                {showDeadline && <td>{stat.deadline === null ? '—' : stat.deadline}</td>}
                {showPriority && <td>{stat.priority}</td>}
                <td>{stat.startTimes?.join(', ') || '—'}</td>
                <td>{stat.completionTime ?? '—'}</td>
                <td>{stat.waitingTime ?? '—'}</td>
                <td>{stat.turnaroundTime ?? '—'}</td>
                {showDeadline && (
                  <td>{stat.deadlineOk === null || stat.deadlineOk === undefined ? '—' : stat.deadlineOk ? 'Sim' : 'Não'}</td>
                )}
                <td>{stat.preemptions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showDeadline && (
        <p className="hint">A coluna Deadline exibe o instante limite relativo à chegada (chegada + prazo informado).</p>
      )}
    </div>
  );
}
