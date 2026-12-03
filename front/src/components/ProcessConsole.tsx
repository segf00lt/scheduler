import { useMemo, useState } from 'react';
import type { SchedulerEvent } from '../types.js';

interface Props {
  process: number;
  events: SchedulerEvent[];
  waitingInput: { process: number; register: number } | null;
  running: boolean;
  onSubmit: (value: string) => Promise<void>;
}

export function ProcessConsole({ process, events, waitingInput, running, onSubmit }: Props) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const output = useMemo(() => {
    const rows: string[] = [];
    for (const event of events) {
      if (event.process !== process) continue;
      if (event.kind === 'print') rows.push(`Saída (print r${event.register}) = ${event.value}`);
      if (event.kind === 'input') rows.push(`Leitura (input r${event.register}) =${event.value !== null ? ` ${event.value}` : ' aguardando número'}`);
    }
    return rows;
  }, [process, events]);
  const isWaiting = waitingInput?.process === process;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    try {
      await onSubmit(value);
      setValue('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível enviar a entrada.');
    }
  };

  return (
    <section className="process-console" aria-label={`Console do processo P${process}`}>
      <div className="section-head">
        <h3 className="section-title">Console · P{process}</h3>
        <span className={`console-status ${isWaiting ? 'is-waiting' : ''}`}>
          {isWaiting ? 'aguardando número' : running ? 'executando' : 'parado'}
        </span>
      </div>
      <pre className="process-console-output" aria-live="polite">
        {output.length ? output.join('\n') : 'A saída deste processo aparecerá aqui.'}
      </pre>
      {isWaiting && (
        <p className="hint">
          O assembly executou <code>input r{waitingInput?.register}</code>: a simulação pausou para você digitar um número.
          Ao enviar, esse valor será guardado em <code>r{waitingInput?.register}</code>. Por exemplo, o Fibonacci usa esse número
          para saber quantos passos calcular.
        </p>
      )}
      <form className="process-console-form" onSubmit={submit}>
        <label className="visually-hidden" htmlFor={`process-input-${process}`}>Número pedido pelo processo P{process}</label>
        <input
          id={`process-input-${process}`}
          className="text-input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={isWaiting ? 'Digite um número inteiro' : 'O processo ainda não pediu um número'}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          disabled={!isWaiting}
        />
        <button className="ghost-button" type="submit" disabled={!isWaiting || value.trim() === ''}>Enviar</button>
      </form>
      {error && <p className="hint console-input-error" role="alert">{error}</p>}
    </section>
  );
}
