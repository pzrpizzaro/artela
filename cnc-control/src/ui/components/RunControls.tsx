import { useEffect, useRef, useState } from "react";
import { Droplet, Droplets, Pause, Play, RotateCcw, RotateCw, Square, SkipBack, StepForward, ShieldCheck, Power, Wind, Undo2 } from "lucide-react";
import { isJobActive, useStore } from "../store";
import { useT } from "../i18n";
import { cycleStart, feedHold, rewind, runFromLine, stopJob, toggleCheckMode } from "../actions";
import { fmtClock, fmtDuration } from "../util";

export function CycleControls() {
  const t = useT();
  const connected = useStore((s) => s.connected);
  const progressState = useStore((s) => s.progress.state);
  const status = useStore((s) => s.machine.status);
  const hasProgram = useStore((s) => !!s.program && s.program.lines.length > 0);
  const singleBlock = useStore((s) => s.singleBlock);
  const setSingleBlock = useStore((s) => s.setSingleBlock);
  const checkMode = useStore((s) => s.checkMode || s.machine.status === "Check");
  const selectedLine = useStore((s) => s.selectedLine);
  const active = progressState === "running" || progressState === "paused";
  const held = progressState === "paused" || status === "Hold" || status === "Door";

  return (
    <section className="panel cycle" aria-label={t("run.cycle")}>
      <div className="cycle-main">
        <button
          className={`btn cycle-btn start${held ? " pulse" : ""}`}
          onClick={() => void cycleStart()}
          disabled={!connected || (!hasProgram && !held) || (active && !held)}
          aria-label={t("run.cycleStart")}
          title={`${t("run.cycleStart")} (Ctrl+Enter)`}
        >
          <Play size={22} />
          <span>{held ? t("run.resume") : t("run.cycleStart")}</span>
        </button>
        <button
          className="btn cycle-btn hold"
          onClick={() => void feedHold()}
          disabled={!connected}
          aria-label={t("run.feedHold")}
          title={`${t("run.feedHold")} (Space)`}
        >
          <Pause size={22} />
          <span>{t("run.feedHold")}</span>
        </button>
        <button
          className="btn cycle-btn stop"
          onClick={() => void stopJob()}
          disabled={!connected}
          aria-label={t("run.stop")}
          title={`${t("run.stop")} (Esc)`}
        >
          <Square size={20} />
          <span>{t("run.stop")}</span>
        </button>
      </div>
      <div className="cycle-sub">
        <button className="btn sm" onClick={rewind} disabled={active} aria-label={t("run.rewind")}>
          <SkipBack size={16} />
          {t("run.rewind")}
        </button>
        <button
          className="btn sm"
          onClick={() => void runFromLine(selectedLine)}
          disabled={!connected || !hasProgram || active}
          aria-label={t("run.runFromHere")}
          title={t("run.runFromHint")}
        >
          <StepForward size={16} />
          {t("run.runFromLine", { line: selectedLine })}
        </button>
        <button
          className={`btn sm toggle${singleBlock ? " on" : ""}`}
          aria-pressed={singleBlock}
          onClick={() => setSingleBlock(!singleBlock)}
          disabled={active}
          aria-label={t("run.singleBlock")}
        >
          <Undo2 size={16} style={{ transform: "scaleX(-1)" }} />
          {t("run.singleBlock")}
        </button>
        <button
          className={`btn sm toggle${checkMode ? " on" : ""}`}
          aria-pressed={checkMode}
          onClick={() => void toggleCheckMode()}
          disabled={!connected || active}
          aria-label={t("run.checkMode")}
          title={t("run.checkHint")}
        >
          <ShieldCheck size={16} />
          {t("run.checkMode")}
        </button>
      </div>
    </section>
  );
}

function OverrideSlider({ kind, value, label }: { kind: "feed" | "spindle"; value: number; label: string }) {
  const t = useT();
  const act = useStore((s) => s.act);
  const [draft, setDraft] = useState(value);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (!dragging) setDraft(value);
  }, [value, dragging]);
  const commit = (v: number) => {
    setDragging(false);
    void act((c) => c.setOverride(kind, v), { quiet: true });
  };
  return (
    <div className="ovr-row">
      <div className="ovr-head">
        <span className="field-label">{label}</span>
        <span className={`ovr-val${draft !== 100 ? " changed" : ""}`}>{draft}%</span>
      </div>
      <div className="ovr-ctl">
        <button className="icon-btn sm" aria-label={t("ovr.minus", { what: label })} onClick={() => commit(Math.max(10, value - 10))}>
          −
        </button>
        <input
          type="range"
          min={10}
          max={200}
          step={1}
          value={draft}
          aria-label={label}
          onChange={(e) => {
            setDragging(true);
            setDraft(Number(e.target.value));
          }}
          onPointerUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
          onKeyUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
        />
        <button className="icon-btn sm" aria-label={t("ovr.plus", { what: label })} onClick={() => commit(Math.min(200, value + 10))}>
          +
        </button>
        <button className="btn sm ghost" aria-label={t("ovr.reset", { what: label })} onClick={() => commit(100)}>
          100%
        </button>
      </div>
    </div>
  );
}

export function OverridesPanel() {
  const t = useT();
  const ov = useStore((s) => s.machine.overrides);
  const act = useStore((s) => s.act);
  return (
    <section className="panel overrides" aria-label={t("ovr.title")}>
      <header className="panel-head">
        <h2>{t("ovr.title")}</h2>
        <button
          className="btn sm ghost"
          onClick={() =>
            void act(async (c) => {
              await c.setOverride("feed", 100);
              await c.setOverride("rapid", 100);
              await c.setOverride("spindle", 100);
            })
          }
          aria-label={t("ovr.resetAll")}
        >
          {t("ovr.resetAll")}
        </button>
      </header>
      <OverrideSlider kind="feed" value={ov.feed} label={t("ovr.feed")} />
      <OverrideSlider kind="spindle" value={ov.spindle} label={t("ovr.spindle")} />
      <div className="ovr-row">
        <div className="ovr-head">
          <span className="field-label">{t("ovr.rapid")}</span>
          <span className={`ovr-val${ov.rapid !== 100 ? " changed" : ""}`}>{ov.rapid}%</span>
        </div>
        <div className="seg" role="radiogroup" aria-label={t("ovr.rapid")}>
          {[25, 50, 100].map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={ov.rapid === r}
              className={ov.rapid === r ? "on" : ""}
              onClick={() => void act((c) => c.setOverride("rapid", r), { quiet: true })}
            >
              {r}%
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SpindleCoolant() {
  const t = useT();
  const dir = useStore((s) => s.machine.spindleDirection);
  const on = useStore((s) => s.machine.spindleOn);
  const actual = useStore((s) => s.machine.spindleSpeed);
  const flood = useStore((s) => s.machine.floodCoolant);
  const mist = useStore((s) => s.machine.mistCoolant);
  const rpm = useStore((s) => s.prefs.spindleRpm);
  const setPrefs = useStore((s) => s.setPrefs);
  const act = useStore((s) => s.act);
  const busy = useStore((s) => isJobActive(s.progress));

  return (
    <section className="panel spindle" aria-label={t("sp.title")}>
      <header className="panel-head">
        <h2>{t("sp.title")}</h2>
        <span className={`chip ${on ? "ok" : ""}`}>
          {Math.round(actual)} rpm
        </span>
      </header>
      <div className="sp-row">
        <label className="num-field">
          <span>RPM</span>
          <input
            type="number"
            min={0}
            step={100}
            value={rpm}
            aria-label={t("sp.rpm")}
            onChange={(e) => setPrefs({ spindleRpm: Math.max(0, Number(e.target.value) || 0) })}
          />
        </label>
        <div className="seg">
          <button
            className={dir === "cw" ? "on ok" : ""}
            disabled={busy}
            aria-pressed={dir === "cw"}
            onClick={() => void act((c) => c.setSpindle("cw", rpm))}
            aria-label={t("sp.cw")}
            title={t("sp.cw")}
          >
            <RotateCw size={16} /> M3
          </button>
          <button
            className={dir === "ccw" ? "on ok" : ""}
            disabled={busy}
            aria-pressed={dir === "ccw"}
            onClick={() => void act((c) => c.setSpindle("ccw", rpm))}
            aria-label={t("sp.ccw")}
            title={t("sp.ccw")}
          >
            <RotateCcw size={16} /> M4
          </button>
          <button
            className={dir === "off" ? "on" : ""}
            onClick={() => void act((c) => c.setSpindle("off"))}
            aria-label={t("sp.off")}
            title={t("sp.off")}
          >
            <Power size={16} /> M5
          </button>
        </div>
      </div>
      <div className="sp-row">
        <span className="field-label">{t("sp.coolant")}</span>
        <div className="seg">
          <button
            className={flood ? "on info" : ""}
            aria-pressed={flood}
            onClick={() => void act((c) => c.setCoolant(flood ? "off" : "flood"))}
            aria-label={t("sp.flood")}
          >
            <Droplets size={16} /> {t("sp.flood")}
          </button>
          <button
            className={mist ? "on info" : ""}
            aria-pressed={mist}
            onClick={() => void act((c) => c.setCoolant(mist ? "off" : "mist"))}
            aria-label={t("sp.mist")}
          >
            <Wind size={16} /> {t("sp.mist")}
          </button>
          <button onClick={() => void act((c) => c.setCoolant("off"))} aria-label={t("sp.coolantOff")}>
            <Droplet size={16} /> M9
          </button>
        </div>
      </div>
    </section>
  );
}

export function JobProgressBar() {
  const t = useT();
  const p = useStore((s) => s.progress);
  const program = useStore((s) => s.program);
  // Tick once a second while running so elapsed / ETA stay live between events.
  const [, setTick] = useState(0);
  const seenAt = useRef({ p, at: Date.now() });
  if (seenAt.current.p !== p) seenAt.current = { p, at: Date.now() };
  useEffect(() => {
    if (p.state !== "running") return;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [p.state]);
  const elapsedMs = p.state === "running" ? p.elapsedMs + (Date.now() - seenAt.current.at) : p.elapsedMs;
  const total = p.totalLines || program?.lines.length || 0;
  const done = p.state === "completed" ? total : Math.max(0, p.linesAcked);
  const pct = total ? Math.min(100, (done / total) * 100) : 0;
  const est = program?.toolpath?.stats.estimatedSeconds;
  const remainingS =
    p.remainingMs !== undefined
      ? p.remainingMs / 1000
      : est !== undefined && p.state !== "idle"
        ? Math.max(0, est * (1 - pct / 100))
        : est;
  const eta = p.state === "running" && remainingS !== undefined ? fmtClock(Date.now() + remainingS * 1000) : "--:--";
  const stateLabel = t(`job.${p.state}` as "job.idle");

  return (
    <section className={`panel progress state-${p.state}`} aria-label={t("job.title")}>
      <div className="prog-top">
        <span className={`job-state ${p.state}`}>{stateLabel}</span>
        <span className="prog-name" title={program?.name}>
          {program?.name ?? t("job.noFile")}
        </span>
        <span className="prog-pct">{pct.toFixed(1)}%</span>
      </div>
      <div
        className="bar"
        role="progressbar"
        aria-label={t("job.title")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
      >
        <div className="bar-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="prog-stats">
        <div>
          <span className="lbl">{t("job.line")}</span>
          <span className="val">
            {t("job.lineOf", { a: p.currentLine || 0, b: total })}
          </span>
        </div>
        <div>
          <span className="lbl">{t("job.elapsed")}</span>
          <span className="val">{fmtDuration(elapsedMs / 1000)}</span>
        </div>
        <div>
          <span className="lbl">{t("job.remaining")}</span>
          <span className="val">{fmtDuration(remainingS)}</span>
        </div>
        <div>
          <span className="lbl">ETA</span>
          <span className="val">{eta}</span>
        </div>
      </div>
    </section>
  );
}
