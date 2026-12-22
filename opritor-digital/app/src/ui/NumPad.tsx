import { useEffect, useState } from 'react';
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

export function NumPad({ open, title, initial, min, max, allowNegative, onSubmit, onClose, submitLabel }: NumPadProps) {
  const t = useT();
  const f = useFmt();
  const units = useSettings((s) => s.units);
  const [txt, setTxt] = useState('');
  useEffect(() => {
    if (open) setTxt(initialText(initial, units, f.lang));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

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
  const submit = () => {
    if (ok && value !== null) {
      onSubmit(Math.round(value * 1000) / 1000);
      onClose();
    }
  };
  const press = (k: string) => setTxt((s) => s + k);
  const dec = f.lang === 'ro' ? ',' : '.';
  const keys: { k: string; label?: string; cls?: string; aria?: string }[] = [
    { k: '7' }, { k: '8' }, { k: '9' }, { k: '/', label: '÷', cls: 'op', aria: '÷' },
    { k: '4' }, { k: '5' }, { k: '6' }, { k: '*', label: '×', cls: 'op', aria: '×' },
    { k: '1' }, { k: '2' }, { k: '3' }, { k: '-', label: '−', cls: 'op', aria: '−' },
    units === 'in' ? { k: ' ', label: '␣', cls: 'op', aria: t('numpad.space') } : { k: dec, label: dec, aria: t('numpad.decimal') },
    { k: '0' }, { k: '()', label: '( )', cls: 'op', aria: '( )' }, { k: '+', label: '+', cls: 'op', aria: '+' },
  ];
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <div className="numpad">
        <div className={`numpad-display ${error ? 'bad' : ok ? 'good' : ''}`}>
          <input
            aria-label={t('numpad.expression')}
            className="numpad-input"
            value={txt}
            inputMode="none"
            onChange={(e) => setTxt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder={units === 'in' ? '29 3/16' : '600-2*18'}
            autoFocus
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
                  const open = (txt.match(/\(/g) || []).length;
                  const close = (txt.match(/\)/g) || []).length;
                  press(open > close && /[0-9)]$/.test(txt) ? ')' : '(');
                } else press(k.k);
              }}
            >
              {k.label ?? k.k}
            </button>
          ))}
          <button type="button" className="key fn" aria-label={t('numpad.clear')} onClick={() => setTxt('')}>
            C
          </button>
          <button type="button" className="key fn" aria-label={t('numpad.backspace')} onClick={() => setTxt((s) => s.slice(0, -1))}>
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
          <button type="button" className="key ok" aria-label={submitLabel ?? t('common.ok')} disabled={!ok} onClick={submit}>
            <Icon name="check" size={28} />
          </button>
        </div>
      </div>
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
