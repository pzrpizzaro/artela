import { useEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { Icon, type IconName } from './Icon';
import { useT } from '../i18n';

/* ---------------- Modal / sheet ---------------- */
export function Modal({ open, title, onClose, children, footer, wide, labelledBy }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; labelledBy?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const first = ref.current?.querySelector<HTMLElement>('input,select,textarea,button:not(.modal-x)');
    first?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const id = labelledBy ?? `m-${title.replace(/\W+/g, '-')}`;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
        <header className="modal-head">
          <h2 id={id}>{title}</h2>
          <button className="icon-btn modal-x" onClick={onClose} aria-label={t('common.close')}>
            <Icon name="x" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

/* ---------------- Toasts ---------------- */
interface Toast {
  id: number;
  msg: string;
  kind: 'info' | 'ok' | 'error';
}
export const useToasts = create<{ toasts: Toast[]; push: (msg: string, kind?: Toast['kind']) => void; drop: (id: number) => void }>((set, get) => ({
  toasts: [],
  push(msg, kind = 'info') {
    const id = Date.now() + Math.random();
    set({ toasts: [...get().toasts.slice(-3), { id, msg, kind }] });
    setTimeout(() => get().drop(id), kind === 'error' ? 5000 : 2800);
  },
  drop(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));
export const toast = (msg: string, kind?: Toast['kind']) => useToasts.getState().push(msg, kind);

export function Toasts() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} onClick={() => useToasts.getState().drop(t.id)}>
          <Icon name={t.kind === 'error' ? 'alert' : t.kind === 'ok' ? 'check' : 'info'} size={18} />
          <span>{t.msg}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------------- Inputs ---------------- */
export function Field({ label, children, hint, htmlFor }: { label: string; children: ReactNode; hint?: ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

let fid = 0;
export function useId(prefix = 'f') {
  const [id] = useState(() => `${prefix}-${++fid}`);
  return id;
}

export function TextField({ label, value, onChange, placeholder, type = 'text', hint, autoFocus, inputMode }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; hint?: ReactNode; autoFocus?: boolean; inputMode?: 'text' | 'decimal' | 'numeric' | 'email' | 'tel' }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <input id={id} className="input" type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} inputMode={inputMode} />
    </Field>
  );
}

export function NumberField({ label, value, onChange, step = 0.1, min, max, hint, suffix }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; hint?: ReactNode; suffix?: string }) {
  const id = useId();
  const [txt, setTxt] = useState(String(value));
  useEffect(() => {
    if (Number(txt.replace(',', '.')) !== value) setTxt(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="input-wrap">
        <input
          id={id}
          className="input num"
          inputMode="decimal"
          value={txt}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            setTxt(e.target.value);
            const v = Number(e.target.value.replace(',', '.'));
            if (e.target.value.trim() !== '' && Number.isFinite(v)) onChange(v);
          }}
        />
        {suffix && <span className="input-suffix">{suffix}</span>}
      </div>
    </Field>
  );
}

export function Select<T extends string>({ label, value, options, onChange, hint }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; hint?: ReactNode }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="toggle-row">
      <div>
        <label htmlFor={id}>{label}</label>
        {hint && <div className="hint">{hint}</div>}
      </div>
      <input id={id} type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; icon?: IconName }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)} type="button">
          {o.icon && <Icon name={o.icon} size={18} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 9999, label }: { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="icon-btn" aria-label={`${label} −`} onClick={() => onChange(Math.max(min, value - 1))}>
        <Icon name="minus" />
      </button>
      <input
        aria-label={label}
        className="input num"
        inputMode="numeric"
        value={value}
        onChange={(e) => {
          const v = parseInt(e.target.value, 10);
          if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v)));
        }}
      />
      <button type="button" className="icon-btn" aria-label={`${label} +`} onClick={() => onChange(Math.min(max, value + 1))}>
        <Icon name="plus" />
      </button>
    </div>
  );
}

export function Btn({ children, icon, kind = 'default', size, onClick, disabled, type = 'button', label, className = '', title }: { children?: ReactNode; icon?: IconName; kind?: 'default' | 'primary' | 'danger' | 'ghost' | 'success' | 'warn'; size?: 'sm' | 'lg' | 'xl'; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit'; label?: string; className?: string; title?: string }) {
  return (
    <button type={type} className={`btn btn-${kind} ${size ? 'btn-' + size : ''} ${className}`} onClick={onClick} disabled={disabled} aria-label={label} title={title ?? label}>
      {icon && <Icon name={icon} size={size === 'xl' ? 30 : size === 'lg' ? 24 : 20} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={36} />
      </div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function ProBadge() {
  return <span className="pro-badge">PRO</span>;
}

export function Card({ children, title, actions, className = '' }: { children: ReactNode; title?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          {title && <h3>{title}</h3>}
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function downloadFile(name: string, content: string | Blob, mime = 'text/plain') {
  const blob = typeof content === 'string' ? new Blob([content], { type: mime }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.onchange = () => res(i.files?.[0] ?? null);
    i.click();
  });
}
