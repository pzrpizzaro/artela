import { useEffect, useRef, useState } from "react";
import { AlertOctagon, AlertTriangle, CheckCircle2, Home, Info, LockOpen, Wrench, X, XCircle } from "lucide-react";
import { isWebSerialSupported } from "../../core/transports";
import { alarmMessage } from "../../core/controllers";
import { useStore } from "../store";
import { useT } from "../i18n";
import { useDialogs } from "../dialogs";

export function AlarmBanner() {
  const t = useT();
  const alarm = useStore((s) => s.alarm);
  const status = useStore((s) => s.machine.status);
  const machineAlarm = useStore((s) => s.machine.alarm);
  const fw = useStore((s) => s.controller?.firmware);
  const act = useStore((s) => s.act);
  const dismiss = useStore((s) => s.dismissAlarm);
  if (status !== "Alarm" && !alarm) return null;
  const a = alarm ?? machineAlarm;
  let msg = a?.message;
  if (!msg && a && fw) {
    try {
      msg = alarmMessage(fw, a.code);
    } catch {
      /* ignore */
    }
  }
  return (
    <div className="banner alarm" role="alert">
      <AlertOctagon size={22} />
      <div className="banner-text">
        <strong>
          {t("alarm.title")}
          {a ? ` ${a.code}` : ""}
        </strong>
        <span>{msg || t("alarm.generic")}</span>
      </div>
      <div className="banner-actions">
        <button
          className="btn"
          onClick={() =>
            void act(async (c) => {
              await c.unlock();
              dismiss();
            })
          }
          aria-label={t("alarm.unlock")}
        >
          <LockOpen size={16} />
          {t("alarm.unlock")}
        </button>
        <button
          className="btn"
          onClick={() =>
            void act(async (c) => {
              dismiss();
              await c.home();
            })
          }
          aria-label={t("alarm.home")}
        >
          <Home size={16} />
          {t("alarm.home")}
        </button>
        {status !== "Alarm" && (
          <button className="icon-btn sm" onClick={dismiss} aria-label={t("common.dismiss")}>
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

export function ErrorBanner() {
  const t = useT();
  const error = useStore((s) => s.error);
  const dismiss = useStore((s) => s.dismissError);
  if (!error) return null;
  return (
    <div className="banner error" role="alert">
      <AlertTriangle size={20} />
      <div className="banner-text">
        <strong>
          {t("error.title")} {error.code}
          {error.line ? ` — ${t("error.line", { n: error.line })}` : ""}
        </strong>
        <span>{error.message}</span>
      </div>
      <div className="banner-actions">
        <button className="icon-btn sm" onClick={dismiss} aria-label={t("common.dismiss")}>
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

export function SerialNotice() {
  const t = useT();
  const transport = useStore((s) => s.prefs.transport);
  const [hidden, setHidden] = useState(false);
  if (hidden || isWebSerialSupported()) return null;
  return (
    <div className="banner info" role="note">
      <Info size={18} />
      <div className="banner-text">
        <strong>{t("serial.unsupportedTitle")}</strong>
        <span>{t("serial.unsupported")}</span>
      </div>
      <div className="banner-actions">
        {transport !== "simulator" && (
          <button className="btn sm" onClick={() => useStore.getState().setPrefs({ transport: "simulator" })}>
            {t("serial.useSim")}
          </button>
        )}
        <button className="icon-btn sm" onClick={() => setHidden(true)} aria-label={t("common.dismiss")}>
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

function Modal({ title, children, onClose, labelId, className }: { title: string; children: React.ReactNode; onClose?: () => void; labelId: string; className?: string }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>("[data-autofocus], input, button.primary, button");
    el?.focus();
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} className={`modal ${className ?? ""}`} role="dialog" aria-modal="true" aria-labelledby={labelId}>
        <header className="modal-head">
          <h2 id={labelId}>{title}</h2>
          {onClose && (
            <button className="icon-btn sm" onClick={onClose} aria-label={t("common.close")}>
              <X size={16} />
            </button>
          )}
        </header>
        {children}
      </div>
    </div>
  );
}

export function ToolChangeModal() {
  const t = useT();
  const tool = useStore((s) => s.toolChange);
  const clear = useStore((s) => s.clearToolChange);
  const act = useStore((s) => s.act);
  if (tool === null) return null;
  return (
    <Modal title={t("tc.title", { n: tool })} labelId="tc-title" className="toolchange">
      <div className="modal-body">
        <div className="tc-icon">
          <Wrench size={40} />
          <span>T{tool}</span>
        </div>
        <p>{t("tc.msg", { n: tool })}</p>
        <ol className="tc-steps">
          <li>{t("tc.step1")}</li>
          <li>{t("tc.step2", { n: tool })}</li>
          <li>{t("tc.step3")}</li>
        </ol>
      </div>
      <footer className="modal-foot">
        <button
          className="btn danger"
          onClick={() =>
            void act(async (c) => {
              clear();
              await c.stop();
            })
          }
        >
          {t("tc.abort")}
        </button>
        <button
          className="btn primary"
          data-autofocus
          onClick={() =>
            void act(async (c) => {
              clear();
              await c.resume();
            })
          }
        >
          {t("tc.continue")}
        </button>
      </footer>
    </Modal>
  );
}

const SHORTCUTS: Array<[string, string]> = [
  ["Ctrl + Enter", "sc.cycleStart"],
  ["Space", "sc.feedHold"],
  ["Esc", "sc.stop"],
  ["← → ↑ ↓", "sc.jogXY"],
  ["PgUp / PgDn", "sc.jogZ"],
  ["Shift + ←→↑↓", "sc.jogFast"],
  ["[ / ]", "sc.step"],
  ["K", "sc.kbdToggle"],
  ["F1 … F8", "sc.screens"],
  ["Ctrl + O", "sc.open"],
  ["?", "sc.help"],
];

export function ShortcutsOverlay() {
  const t = useT();
  const open = useStore((s) => s.shortcutsOpen);
  const setOpen = useStore((s) => s.setShortcutsOpen);
  if (!open) return null;
  return (
    <Modal title={t("sc.title")} labelId="sc-title" onClose={() => setOpen(false)} className="shortcuts">
      <div className="modal-body">
        <table className="sc-table">
          <tbody>
            {SHORTCUTS.map(([k, d]) => (
              <tr key={k}>
                <td>
                  {k.split(" + ").map((p, i) => (
                    <span key={i}>
                      {i > 0 && " + "}
                      <kbd>{p}</kbd>
                    </span>
                  ))}
                </td>
                <td>{t(d as "sc.help")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">{t("sc.note")}</p>
      </div>
    </Modal>
  );
}

export function DialogHost() {
  const t = useT();
  const current = useDialogs((s) => s.current);
  const close = useDialogs((s) => s.close);
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    if (current?.fields) setValues(Object.fromEntries(current.fields.map((f) => [f.name, f.value])));
    else setValues({});
  }, [current]);
  if (!current) return null;
  const ok = () => close(values);
  return (
    <Modal title={current.title} labelId="dlg-title" onClose={() => close(null)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ok();
        }}
      >
        <div className="modal-body">
          {current.message && <p>{current.message}</p>}
          {current.fields?.map((f) => (
            <label key={f.name} className="form-row">
              <span>{f.label}</span>
              <input
                className="input"
                type={f.type ?? "text"}
                step="any"
                value={values[f.name] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
              />
            </label>
          ))}
        </div>
        <footer className="modal-foot">
          <button type="button" className="btn" onClick={() => close(null)}>
            {current.cancelLabel ?? t("common.cancel")}
          </button>
          <button type="submit" className={`btn ${current.danger ? "danger" : "primary"}`} data-autofocus>
            {current.okLabel ?? t("common.ok")}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function Toasts() {
  const notices = useStore((s) => s.notices);
  const dismiss = useStore((s) => s.dismissNotice);
  return (
    <div className="toasts" aria-live="polite">
      {notices.map((n) => (
        <div key={n.id} className={`toast ${n.kind}`} role={n.kind === "error" ? "alert" : "status"}>
          {n.kind === "success" ? <CheckCircle2 size={16} /> : n.kind === "error" ? <XCircle size={16} /> : n.kind === "warn" ? <AlertTriangle size={16} /> : <Info size={16} />}
          <span>{n.text}</span>
          <button className="icon-btn xs" onClick={() => dismiss(n.id)} aria-label="×">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
