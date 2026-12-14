import { useState, type KeyboardEvent } from "react";
import { Crosshair, Home, LocateFixed } from "lucide-react";
import type { Axis } from "../../core/types";
import { canManual, useStore, visibleAxes } from "../store";
import { useT } from "../i18n";
import { fmtLen, fromDisplay, toDisplay } from "../util";

function AxisRow({ axis, editable }: { axis: Axis; editable: boolean }) {
  const t = useT();
  const units = useStore((s) => s.prefs.units);
  const w = useStore((s) => s.machine.wpos[axis]);
  const m = useStore((s) => s.machine.mpos[axis]);
  const act = useStore((s) => s.act);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const rotary = axis === "a" || axis === "b" || axis === "c";
  const u = rotary ? "mm" : units;
  const label = axis.toUpperCase();

  const begin = () => {
    if (!editable) return;
    setDraft(toDisplay(w ?? 0, u).toFixed(u === "inch" ? 4 : 3));
    setEditing(true);
  };
  const commit = () => {
    const v = parseFloat(draft.replace(",", "."));
    setEditing(false);
    if (!isFinite(v)) return;
    void act((c) => c.setWorkZero([axis], fromDisplay(v, u)));
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") commit();
    else if (e.key === "Escape") setEditing(false);
  };

  return (
    <div className={`dro-row axis-${axis}`}>
      <div className="dro-axis" aria-hidden>
        {label}
      </div>
      <div className="dro-values">
        {editing ? (
          <input
            className="dro-input"
            autoFocus
            inputMode="decimal"
            value={draft}
            aria-label={t("dro.setValue", { axis: label })}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            onBlur={() => setEditing(false)}
          />
        ) : (
          <button
            className="dro-work"
            onClick={begin}
            disabled={!editable}
            aria-label={t("dro.workAxis", { axis: label })}
            title={editable ? t("dro.clickToSet") : undefined}
            data-testid={`dro-work-${axis}`}
          >
            {fmtLen(w, u, rotary ? 3 : undefined)}
          </button>
        )}
        <div className="dro-mach" aria-label={t("dro.machineAxis", { axis: label })} data-testid={`dro-mach-${axis}`}>
          <span className="dro-tag">{t("dro.mach")}</span>
          {fmtLen(m, u, rotary ? 3 : undefined)}
        </div>
      </div>
      <button
        className="btn dro-zero"
        disabled={!editable}
        onClick={() => void act((c) => c.setWorkZero([axis]))}
        aria-label={t("dro.zeroAxis", { axis: label })}
      >
        {t("dro.zero")}
        <span className="axis-badge">{label}</span>
      </button>
    </div>
  );
}

export function Dro({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const axesKey = useStore((s) => visibleAxes(s.info, s.machine).join(","));
  const units = useStore((s) => s.prefs.units);
  const feed = useStore((s) => s.machine.feedRate);
  const rpm = useStore((s) => s.machine.spindleSpeed);
  const modal = useStore((s) => s.machine.modal);
  const editable = useStore((s) => canManual(s));
  const act = useStore((s) => s.act);
  const axes = axesKey.split(",") as Axis[];
  const lin = axes.filter((a) => a === "x" || a === "y" || a === "z");

  return (
    <section className={`panel dro${compact ? " compact" : ""}`} aria-label={t("dro.title")}>
      <header className="panel-head">
        <h2>{t("dro.title")}</h2>
        <div className="dro-head-meta">
          <span className="chip">{modal.wcs ?? "G54"}</span>
          <span className="chip">{units === "inch" ? "inch" : "mm"}</span>
        </div>
      </header>
      <div className="dro-rows">
        {axes.map((a) => (
          <AxisRow key={a} axis={a} editable={editable} />
        ))}
      </div>
      <div className="dro-actions">
        <button className="btn" disabled={!editable} onClick={() => void act((c) => c.setWorkZero(lin))} aria-label={t("dro.zeroAll")}>
          <Crosshair size={16} />
          {t("dro.zeroAll")}
        </button>
        <button className="btn" disabled={!editable} onClick={() => void act((c) => c.goToWorkZero())} aria-label={t("dro.goZero")}>
          <LocateFixed size={16} />
          {t("dro.goZero")}
        </button>
        <button className="btn" disabled={!editable} onClick={() => void act((c) => c.home())} aria-label={t("dro.home")}>
          <Home size={16} />
          {t("dro.home")}
        </button>
      </div>
      {!compact && (
        <div className="dro-meta">
          <div>
            <span className="lbl">{t("dro.feed")}</span>
            <span className="val">
              {units === "inch" ? (feed / 25.4).toFixed(1) : Math.round(feed)}
              <small>{units === "inch" ? " in/min" : " mm/min"}</small>
            </span>
          </div>
          <div>
            <span className="lbl">{t("dro.spindle")}</span>
            <span className="val">
              {Math.round(rpm)}
              <small> rpm</small>
            </span>
          </div>
          <div>
            <span className="lbl">{t("dro.tool")}</span>
            <span className="val">T{modal.tool ?? 0}</span>
          </div>
          <div>
            <span className="lbl">{t("dro.modal")}</span>
            <span className="val modal-line">
              {[modal.motion, modal.plane, modal.units, modal.distance, modal.feedMode].filter(Boolean).join(" ") || "—"}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
