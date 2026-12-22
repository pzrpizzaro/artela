import { useState, type ReactNode } from 'react';
import { evaluate, ExprError } from '../domain/expr';
import { formatFraction, formatNumber, mmToIn } from '../domain/units';
import { useFmt, useT } from '../i18n';
import { useSettings } from '../store/settings';
import { Icon } from './Icon';
import { Modal } from './kit';

export interface NumPadProps {
  open: boolean;
  title: string;
  initial?: number | null;
  min?: number;
  max?: number;
  allowNegative?: boolean;
  onSubmit: (mm: number) => void;
  onClose: () => void;
  submitLabel?: string;
}

function initialText(mm: number | null | undefined, units: 'mm' | 'in', lang: string) {
  if (mm === null || mm === undefined || !Number.isFinite(mm) || mm === 0) return '';
  if (units === 'in') return formatFraction(mmToIn(mm), 64);
  return formatNumber(mm, 2, lang);
}

export interface NumPadBodyProps {
  initial?: number | null;
  min?: number;
  max?: number;
  allowNegative?: boolean;
  onSubmit: (mm: number) => void;
  submitLabel?: string;
  /** Inline (always on screen): big labelled GO row instead of the ✓ key; after GO the value
   * stays visible and the next key press starts a new value (fast repeat in the workshop). */
  inline?: boolean;
  /** Disables the GO action (e.g. device busy / not homed). Keys keep working. */
  submitDisabled?: boolean;
  /** Controls placed left / right of the GO button in inline mode (e.g. Home / STOP). */
  left?: ReactNode;
  right?: ReactNode;
  autoFocus?: boolean;
}

/** The keypad itself, usable inside the modal or directly on a screen. */
export function NumPadBody({ initial, min, max, allowNegative, onSubmit, submitLabel, inline, submitDisabled, left, right, autoFocus }: NumPadBodyProps) {
  const t = useT();
  const f = useFmt();
  const units = useSettings((s) => s.units);
  const [txt, setTxt] = useState(() => initialText(initial, units, f.lang));
  const [fresh, setFresh] = useState(false);

  let value: number | null = null;
  let error = '';
  if (txt.trim()) {
    try {
      value = evaluate(txt, units);
      if (!allowNegative && value < 0) error = t('numpad.negative');
      else if (min !== undefined && value < min - 1e-9) error = t('numpad.min', { v: f.lenU(min) });
      else if (max !== undefined && value > max + 1e-9) error = t('numpad.max', { v: f.lenU(max) });
    } catch (e) {
      error = e instanceof ExprError ? t('numpad.invalid') : String(e);
    }
  }
  const ok = value !== null && !error;
  const canSubmit = ok && !submitDisabled;
  const submit = () => {
    if (canSubmit && value !== null) {
      onSubmit(Math.round(value * 1000) / 1000);
      if (inline) setFresh(true);
    }
  };
  // după MERGI, următoarea tastă începe o valoare nouă (nu se mai șterge manual)
  const edit = (fn: (s: string) => string) => {
    setTxt((s) => fn(fresh ? '' : s));
    setFresh(false);
  };
  const press = (k: string) => edit((s) => s + k);
  const dec = f.lang === 'ro' ? ',' : '.';
  const keys: { k: string; label?: string; cls?: string; aria?: string }[] = [
    { k: '7' }, { k: '8' }, { k: '9' }, { k: '/', label: '÷', cls: 'op', aria: '÷' },
    { k: '4' }, { k: '5' }, { k: '6' }, { k: '*', label: '×', cls: 'op', aria: '×' },
    { k: '1' }, { k: '2' }, { k: '3' }, { k: '-', label: '−', cls: 'op', aria: '−' },
    units === 'in' ? { k: ' ', label: '␣', cls: 'op', aria: t('numpad.space') } : { k: dec, label: dec, aria: t('numpad.decimal') },
    { k: '0' }, { k: '()', label: '( )', cls: 'op', aria: '( )' }, { k: '+', label: '+', cls: 'op', aria: '+' },
  ];
  return (
    <div className={`numpad ${inline ? 'numpad-inline' : ''}`}>
      <div className={`numpad-display ${error ? 'bad' : ok ? 'good' : ''} ${fresh ? 'fresh' : ''}`}>
        <input
          aria-label={t('numpad.expression')}
          className="numpad-input"
          value={txt}
          inputMode="none"
          onChange={(e) => {
            setTxt(e.target.value);
            setFresh(false);
          }}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder={units === 'in' ? '29 3/16' : '600-2*18'}
          autoFocus={autoFocus}
        />
        <div className="numpad-result" aria-live="polite">
          {error ? (
            <span className="err">{error}</span>
          ) : value !== null ? (
            <>
              <b className="tnum">= {f.lenU(value, 2)}</b>
              <span className="muted tnum">{units === 'in' ? `${formatNumber(value, 2, f.lang)} mm` : `${formatFraction(mmToIn(value), 32)}″`}</span>
            </>
          ) : (
            <span className="muted">{t('numpad.help')}</span>
          )}
        </div>
      </div>
      <div className="numpad-keys">
        {keys.map((k) => (
          <button
            key={k.k}
            type="button"
            className={`key ${k.cls ?? ''}`}
            aria-label={k.aria ?? k.k}
            onClick={() => {
              if (k.k === '()') {
                const base = fresh ? '' : txt;
                const open = (base.match(/\(/g) || []).length;
                const close = (base.match(/\)/g) || []).length;
                press(open > close && /[0-9)]$/.test(base) ? ')' : '(');
              } else press(k.k);
            }}
          >
            {k.label ?? k.k}
          </button>
        ))}
        <button type="button" className="key fn" aria-label={t('numpad.clear')} onClick={() => edit(() => '')}>
          C
        </button>
        <button type="button" className={`key fn ${inline ? 'span2' : ''}`} aria-label={t('numpad.backspace')} onClick={() => edit((s) => s.slice(0, -1))}>
          <Icon name="backspace" />
        </button>
        {units === 'in' ? (
          <button type="button" className="key fn" aria-label="inch" onClick={() => press('"')}>
            ″
          </button>
        ) : (
          <button type="button" className="key fn" aria-label={t('numpad.half')} onClick={() => press('/2')}>
            ½
          </button>
        )}
        {!inline && (
          <button type="button" className="key ok" aria-label={submitLabel ?? t('common.ok')} disabled={!canSubmit} onClick={submit}>
            <Icon name="check" size={28} />
          </button>
        )}
      </div>
      {inline && (
        <div className="numpad-actions">
          {left}
          <button type="button" className="btn btn-primary btn-xl numpad-go" disabled={!canSubmit} onClick={submit} aria-label={submitLabel ?? t('common.ok')}>
            <span className="go-lbl">
              <Icon name="target" size={24} />
              {submitLabel ?? t('common.ok')}
            </span>
            {ok && value !== null && <small className="tnum">{f.len(value, 2)} {f.unit}</small>}
          </button>
          {right}
        </div>
      )}
    </div>
  );
}

export function NumPad({ open, title, initial, min, max, allowNegative, onSubmit, onClose, submitLabel }: NumPadProps) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      {open && (
        <NumPadBody
          initial={initial}
          min={min}
          max={max}
          allowNegative={allowNegative}
          submitLabel={submitLabel}
          autoFocus
          onSubmit={(v) => {
            onSubmit(v);
            onClose();
          }}
        />
      )}
    </Modal>
  );
}

/** A tappable field that opens the numpad. */
export function LengthInput({ label, value, onChange, min, max, allowNegative, className = '' }: { label: string; value: number | null; onChange: (mm: number) => void; min?: number; max?: number; allowNegative?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const f = useFmt();
  return (
    <div className={`field ${className}`}>
      <span className="field-label">{label}</span>
      <button type="button" className="input length-input" aria-label={label} onClick={() => setOpen(true)}>
        <span className="tnum">{value !== null && Number.isFinite(value) && (value !== 0 || allowNegative) ? f.len(value, 2) : "—"}</span>
        <span className="unit">{f.unit}</span>
        <Icon name="keypad" size={18} />
      </button>
      <NumPad open={open} title={label} initial={value} min={min} max={max} allowNegative={allowNegative} onSubmit={onChange} onClose={() => setOpen(false)} />
    </div>
  );
}
