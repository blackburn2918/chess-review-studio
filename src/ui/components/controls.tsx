import { useId, useState, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

type Look = 'primary' | 'secondary' | 'ghost' | 'danger';

const LOOKS: Record<Look, string> = {
  primary: 'bg-primary text-on-primary hover:opacity-90',
  secondary: 'bg-raised text-ink border border-line hover:border-line-strong',
  ghost: 'text-ink-2 hover:text-ink hover:bg-raised',
  danger: 'text-danger border border-line hover:border-danger',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: Look;
  icon?: ReactNode;
}

export function Button({ look = 'secondary', icon, children, className = '', type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-md px-3.5 font-semibold whitespace-nowrap transition disabled:pointer-events-none disabled:opacity-45 ${LOOKS[look]} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Read out by screen readers and shown as a tooltip. */
  label: string;
  /** Shown after the label in the tooltip. */
  shortcut?: string;
  active?: boolean;
}

export function IconButton({ label, shortcut, active, children, className = '', type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`grid size-9 shrink-0 place-items-center rounded-md transition disabled:pointer-events-none disabled:opacity-35 ${
        active ? 'bg-raised text-ink' : 'text-ink-2 hover:bg-raised hover:text-ink'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-line bg-sunken p-0.5">
      {options.map((option) => (
        <label key={option.value} className="relative cursor-pointer">
          <input type="radio" name={name} className="peer sr-only" checked={option.value === value} onChange={() => onChange(option.value)} />
          <span className="block rounded-[5px] px-3 py-1 font-medium text-ink-2 transition peer-checked:bg-raised peer-checked:text-ink peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--focus)]">
            {option.label}
          </span>
        </label>
      ))}
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`relative h-5.5 w-10 shrink-0 rounded-full border transition ${checked ? 'border-primary bg-primary' : 'border-line-strong bg-sunken'}`}>
      <span className={`absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full transition-all ${checked ? 'left-[21px] bg-on-primary' : 'left-1 bg-ink-2'}`} />
    </button>
  );
}

export function Select({ label, className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <select aria-label={label} className={`h-9 rounded-md border border-line bg-raised px-2.5 pr-7 text-ink hover:border-line-strong ${className}`} {...rest}>
      {children}
    </select>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  className?: string;
}

/** A number that is only taken over when it is complete and inside its limits. */
export function NumberField({ label, value, min, max, step = 1, onChange, className = '' }: NumberFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const next = Number(draft);
    if (draft !== null && draft.trim() !== '' && Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
    setDraft(null);
  };
  return (
    <input
      type="number"
      aria-label={label}
      value={draft ?? value}
      min={min}
      max={max}
      step={step}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === 'Enter' && commit()}
      className={`h-9 w-24 rounded-md border border-line bg-raised px-2.5 tnum hover:border-line-strong ${className}`}
    />
  );
}

export const fieldClass = 'h-9 w-full rounded-md border border-line bg-raised px-3 placeholder:text-ink-3 hover:border-line-strong';
