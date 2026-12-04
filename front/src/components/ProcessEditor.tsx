import type { ProgramInfo, SchedulerEvent, SchedulerMode } from '../types.js';
import { isDeadlineMode, isPriorityMode, MAX_PROCESSES, PROCESS_COLORS } from '../constants.js';
import { ProcessConsole } from './ProcessConsole.js';

export interface ProcessDraft {
  // Exemplo de onde veio o código (id de tests/*.asm), ou null se o usuário editou/escreveu.
  example: string | null;
  source: string;
  priority: number;
  deadline: number | null;
  arrivalTime: number;
  executionTime: number | null;
}

interface Props {
  mode: SchedulerMode;
  programs: ProgramInfo[];
  processes: ProcessDraft[];
  activeIndex: number;
  onActiveChange: (index: number) => void;
  onProcessesChange: (rows: ProcessDraft[]) => void;
  modeNote: string;
  events: SchedulerEvent[];
  waitingInput: { process: number; register: number } | null;
  running: boolean;
  onSubmitInput: (value: string) => Promise<void>;
}

const NEW_PROCESS_SOURCE = 'set r0, 1\nprint r0\nset r1, 2\n';

export function ProcessEditor(props: Props) {
  const { programs, processes, activeIndex, onProcessesChange } = props;
  const active = processes[activeIndex] ?? processes[0];
  const activeColor = PROCESS_COLORS[activeIndex] ?? PROCESS_COLORS[0];
  const showPriority = isPriorityMode(props.mode);
  const showDeadline = isDeadlineMode(props.mode);

  const updateActive = (patch: Partial<ProcessDraft>) =>
    onProcessesChange(processes.map((row, i) => (i === activeIndex ? { ...row, ...patch } : row)));

  const addProcess = () => {
    if (processes.length >= MAX_PROCESSES) return;
    onProcessesChange([...processes, { example: null, source: NEW_PROCESS_SOURCE, priority: 1, deadline: null, arrivalTime: 0, executionTime: null }]);
    props.onActiveChange(processes.length);
  };

  const removeProcess = (index: number) => {
    if (processes.length <= 1) return;
    const next = processes.filter((_, i) => i !== index);
    onProcessesChange(next);
    props.onActiveChange(Math.max(0, Math.min(activeIndex, next.length - 1)));
  };

  const pickExample = (value: string) => {
    if (value === 'custom') {
      updateActive({ example: null });
      return;
    }
    const program = programs.find((p) => p.id === value);
    if (program) updateActive({ example: program.id, source: program.source });
  };

  const selectedExample = active?.example ?? 'custom';

  return (
    <div className="editor">
      <div className="section-head">
        <h2 className="section-title">Processos</h2>
        <button type="button" className="ghost-button" onClick={addProcess} disabled={processes.length >= MAX_PROCESSES}>
          + Adicionar
        </button>
      </div>

      <div className="tabs process-tabs" role="tablist" aria-label="Processos">
        {processes.map((row, index) => {
          const selected = index === activeIndex;
          const color = PROCESS_COLORS[index] ?? PROCESS_COLORS[0];
          return (
            <div key={index} className={`process-tab ${selected ? 'is-on' : ''}`}>
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                className="process-tab-main"
                onClick={() => props.onActiveChange(index)}
              >
                <span className="color-dot" style={{ background: color }} aria-hidden="true" />
                P{index}
              </button>
              {processes.length > 1 && (
                <button
                  type="button"
                  className="process-tab-x"
                  onClick={() => removeProcess(index)}
                  aria-label={`Remover P${index}`}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="field-row">
        <label htmlFor="example-select" className="field-label">
          Código assembly
        </label>
        <div className="select-wrap">
        <select
          id="example-select"
          className="select"
          value={selectedExample}
          onChange={(e) => pickExample(e.target.value)}
        >
          {programs.map((program) => (
            <option key={program.id} value={program.id}>
              {program.file}
              {program.hasCode ? '' : ' (sem instruções)'}
            </option>
          ))}
          <option value="custom">Personalizado</option>
        </select>
        </div>
      </div>

      {(showPriority || showDeadline) && (
        <div className={showPriority && showDeadline ? 'field-grid' : undefined}>
          {showPriority && (
            <div className="field-row">
              <label htmlFor="process-priority" className="field-label">
                Prioridade (1 = maior)
              </label>
              <input
                id="process-priority"
                type="number"
                step={1}
                min={1}
                placeholder="1"
                className="text-input"
                value={!active || Number.isNaN(active.priority) ? '' : active.priority}
                onChange={(e) => updateActive({ priority: e.target.valueAsNumber })}
                onBlur={() => {
                  if (active && (!Number.isInteger(active.priority) || active.priority < 1)) updateActive({ priority: 1 });
                }}
              />
            </div>
          )}

          {showDeadline && (
            <div className="field-row">
              <label
                htmlFor="process-deadline"
                className="field-label"
                title="Instante máximo desejado (absoluto, contado desde t = 0)"
              >
                Deadline absoluto (u.t.)
              </label>
              <input
                id="process-deadline"
                type="number"
                min={0}
                step={1}
                required={props.mode === 'edf'}
                className="text-input"
                placeholder={props.mode === 'edf' ? 'Obrigatório (>= 0)' : 'Opcional (sem prazo)'}
                value={active?.deadline === null || active?.deadline === undefined ? '' : active.deadline}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  updateActive({ deadline: raw === '' ? null : Number(raw) });
                }}
                onBlur={() => {
                  if (active?.deadline !== null && active?.deadline !== undefined && (!Number.isInteger(active.deadline) || active.deadline < 0)) {
                    updateActive({ deadline: null });
                  }
                }}
              />
            </div>
          )}
        </div>
      )}

      <div className="field-grid">
        <div className="field-row">
          <label htmlFor="process-arrival" className="field-label">Chegada (instante)</label>
          <input
            id="process-arrival"
            type="number"
            min={0}
            step={1}
            className="text-input"
            value={!active || Number.isNaN(active.arrivalTime) ? '' : active.arrivalTime}
            onChange={(e) => updateActive({ arrivalTime: e.target.valueAsNumber })}
            onBlur={() => {
              if (active && (!Number.isInteger(active.arrivalTime) || active.arrivalTime < 0)) updateActive({ arrivalTime: 0 });
            }}
          />
        </div>
        <div className="field-row">
          <label htmlFor="process-execution" className="field-label">Duração fixa de CPU</label>
          <input
            id="process-execution"
            type="number"
            min={1}
            step={1}
            className="text-input"
            placeholder="Opcional (usa assembly)"
            value={active?.executionTime ?? ''}
            onChange={(e) => {
              const raw = e.target.value.trim();
              updateActive({ executionTime: raw === '' ? null : Number(raw) });
            }}
            onBlur={() => {
              if (active?.executionTime !== null && active?.executionTime !== undefined && (!Number.isInteger(active.executionTime) || active.executionTime < 1)) {
                updateActive({ executionTime: null });
              }
            }}
          />
        </div>
      </div>

      <details className="notice mode-note-help">
        <summary>Como funciona este algoritmo?</summary>
        <p className="hint">{props.modeNote}</p>
      </details>

      <details className="notice">
        <summary>O que significam os campos do processo?</summary>
        <p className="hint">
          Um instante é uma unidade de tempo da simulação: cada instrução do assembly ocupa 1 instante de CPU.
          {showDeadline
            ? ' Chegada e deadline são instantes absolutos, contados desde t = 0.'
            : ' A chegada é um instante contado desde t = 0.'}
          {showPriority ? ' Prioridade 1 é a maior.' : ''} A duração fixa de CPU é opcional: quando preenchida, o simulador não executa
          o processo com base no assembly, mas sim com base na duração delimitada. Deixe-a vazia para executar o assembly.
        </p>
      </details>

      <div className="code-section">
        <div className="section-head">
          <h3 className="section-title">Editor Assembly</h3>
        </div>
        <div className="code-box" style={{ borderColor: activeColor }}>
          <label htmlFor="asm-source" className="visually-hidden">
            Código assembly do P{activeIndex}
          </label>
          <textarea
            id="asm-source"
            className="code-area"
            spellCheck={false}
            value={active?.source ?? ''}
            onChange={(e) => updateActive({ source: e.target.value, example: null })}
            rows={14}
          />
        </div>
      </div>

      <ProcessConsole
        process={activeIndex}
        events={props.events}
        waitingInput={props.waitingInput}
        running={props.running}
        onSubmit={props.onSubmitInput}
      />

    </div>
  );
}
