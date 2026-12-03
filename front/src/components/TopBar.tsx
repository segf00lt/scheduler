import { useEffect, useRef, useState } from 'react';
import type { ModeInfo } from '../constants.js';
import { MAX_EVENT_DURATION, MAX_QUANTUM, MIN_EVENT_DURATION, MIN_QUANTUM } from '../constants.js';
import type { SchedulerMode } from '../types.js';

interface Props {
  mode: SchedulerMode;
  modes: ModeInfo[];
  quantum: number;
  blockingDuration: number;
  preemptionDuration: number;
  preemptive: boolean;
  quantumBased: boolean;
  theme: 'dark' | 'light';
  busy: boolean;
  onModeChange: (mode: SchedulerMode) => void;
  onQuantumChange: (value: number) => void;
  onBlockingDurationChange: (value: number) => void;
  onPreemptionDurationChange: (value: number) => void;
  onThemeToggle: () => void;
  onRun: () => void;
}

export function TopBar(props: Props) {
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="13" r="8" />
            <path d="M12 9v4l2.5 2.5M9 2h6" />
          </svg>
        </span>
        <div>
          <p className="brand-name">Scheduler</p>
          <p className="brand-sub">OS Process Simulator</p>
        </div>
      </div>

      <div className="topbar-controls">
        <ModeSelector mode={props.mode} modes={props.modes} onChange={props.onModeChange} />

        <div
          className={`control ${props.quantumBased ? '' : 'is-disabled'}`}
          title={
            props.quantumBased
              ? 'Quantum: quantas instruções cada processo executa antes de ser interrompido.'
              : 'Este modo não usa quantum fixo.'
          }
        >
          <label className="control-label" htmlFor="quantum-control">Quantum</label>
          <NumberStepper
            id="quantum-control"
            ariaLabel="Quantum (instruções por fatia)"
            value={props.quantum}
            min={MIN_QUANTUM}
            max={MAX_QUANTUM}
            disabled={!props.quantumBased}
            onChange={props.onQuantumChange}
          />
        </div>

        <div className="control" title="Duração em instantes simulados de input e print.">
          <label className="control-label" htmlFor="blocking-control">Bloqueio</label>
          <NumberStepper
            id="blocking-control"
            ariaLabel="Duração de bloqueio em instantes"
            value={props.blockingDuration}
            min={MIN_EVENT_DURATION}
            max={MAX_EVENT_DURATION}
            onChange={props.onBlockingDurationChange}
          />
        </div>

        <div
          className={`control ${props.preemptive ? '' : 'is-disabled'}`}
          title="Duração em instantes simulados para troca de processo após preempção."
        >
          <label className="control-label" htmlFor="preemption-control">Preempção</label>
          <NumberStepper
            id="preemption-control"
            ariaLabel="Duração de preempção em instantes"
            value={props.preemptionDuration}
            min={MIN_EVENT_DURATION}
            max={MAX_EVENT_DURATION}
            disabled={!props.preemptive}
            onChange={props.onPreemptionDurationChange}
          />
        </div>
      </div>

      <div className="topbar-actions">
        <button
          type="button"
          className="icon-button"
          onClick={props.onThemeToggle}
          aria-label={props.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
          title={props.theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
        >
          {props.theme === 'dark' ? '☀' : '☾'}
        </button>
        <button type="button" className="run-button" onClick={props.onRun} disabled={props.busy}>
          <span aria-hidden="true">▷</span> {props.busy ? 'Simulando…' : 'Simular'}
        </button>
      </div>
    </header>
  );
}

interface ModeSelectorProps {
  mode: SchedulerMode;
  modes: ModeInfo[];
  onChange: (mode: SchedulerMode) => void;
}

function ModeSelector({ mode, modes, onChange }: ModeSelectorProps) {
  const [open, setOpen] = useState(false);
  const selectedIndex = Math.max(0, modes.findIndex((item) => item.id === mode));
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const selected = modes[selectedIndex];
  const listId = 'scheduler-mode-options';

  useEffect(() => {
    if (!open) {
      setActiveIndex(selectedIndex);
      return;
    }
    optionRefs.current[activeIndex]?.focus();
  }, [open, activeIndex, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [open]);

  const choose = (index: number) => {
    const next = modes[index];
    if (next) onChange(next.id);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const openAt = (index: number) => {
    setActiveIndex(Math.max(0, Math.min(modes.length - 1, index)));
    setOpen(true);
  };

  return (
    <div ref={rootRef} className={`control mode-control ${open ? 'is-open' : ''}`}>
      <span className="control-label" id="scheduler-mode-label">Modo</span>
      <div className="mode-select">
        <button
          ref={triggerRef}
          type="button"
          className="mode-trigger"
          aria-labelledby="scheduler-mode-label"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => open ? setOpen(false) : openAt(selectedIndex)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              openAt(selectedIndex + (event.key === 'ArrowDown' ? 1 : -1));
            }
          }}
        >
          <span className="mode-trigger-text">{selected?.title ?? mode}</span>
          <span className={`mode-chevron ${open ? 'is-open' : ''}`} aria-hidden="true" />
        </button>
        {open && (
          <div id={listId} className="mode-options" role="listbox" aria-labelledby="scheduler-mode-label">
            {modes.map((item, index) => (
              <div
                key={item.id}
                ref={(node) => { optionRefs.current[index] = node; }}
                id={`${listId}-${item.id}`}
                className={`mode-option ${item.id === mode ? 'is-selected' : ''} ${index === activeIndex ? 'is-active' : ''}`}
                role="option"
                aria-selected={item.id === mode}
                tabIndex={index === activeIndex ? 0 : -1}
                onClick={() => choose(index)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    setActiveIndex((current) => (current + (event.key === 'ArrowDown' ? 1 : -1) + modes.length) % modes.length);
                  } else if (event.key === 'Home' || event.key === 'End') {
                    event.preventDefault();
                    setActiveIndex(event.key === 'Home' ? 0 : modes.length - 1);
                  } else if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    choose(activeIndex);
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    setOpen(false);
                    triggerRef.current?.focus();
                  }
                }}
              >
                <span>{item.title}</span>
                {item.id === mode && <span className="mode-option-check" aria-hidden="true">✓</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface NumberStepperProps {
  id: string;
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

function NumberStepper({ id, ariaLabel, value, min, max, disabled = false, onChange }: NumberStepperProps) {
  const current = Number.isFinite(value) ? value : min;
  const stepBy = (amount: number) => {
    const next = Math.max(min, Math.min(max, current + amount));
    onChange(next);
  };

  return (
    <div className="number-stepper">
      <input
        id={id}
        type="number"
        className="control-number"
        min={min}
        max={max}
        step={1}
        disabled={disabled}
        value={Number.isNaN(value) ? '' : value}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
      <span className="stepper-buttons">
        <button type="button" className="stepper-button stepper-increase" aria-label={`Aumentar ${ariaLabel}`} title="Aumentar" disabled={disabled || current >= max} onClick={() => stepBy(1)} />
        <button type="button" className="stepper-button stepper-decrease" aria-label={`Diminuir ${ariaLabel}`} title="Diminuir" disabled={disabled || current <= min} onClick={() => stepBy(-1)} />
      </span>
    </div>
  );
}
