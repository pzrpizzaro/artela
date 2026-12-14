import { useState } from "react";
import { Gamepad2, Keyboard, Navigation } from "lucide-react";
import type { Axis } from "../../core/types";
import { canManual, useStore } from "../store";
import { useT } from "../i18n";
import { JogPad } from "../components/JogPad";
import { Dro } from "../components/Dro";
import { ConsolePanel } from "../components/Console";
import { fromDisplay } from "../util";

function GotoPanel() {
  const t = useT();
  const enabled = useStore((s) => canManual(s));
  const units = useStore((s) => s.prefs.units);
  const jogFeed = useStore((s) => s.prefs.jogFeed);
  const act = useStore((s) => s.act);
  const [vals, setVals] = useState<Record<string, string>>({ x: "", y: "", z: "" });
  const [machine, setMachine] = useState(false);
  const [feed, setFeed] = useState(String(jogFeed));

  const go = () => {
    const axes: Partial<Record<Axis, number>> = {};
    for (const a of ["x", "y", "z"] as const) {
      const v = parseFloat(vals[a].replace(",", "."));
      if (isFinite(v)) axes[a] = fromDisplay(v, units);
    }
    if (!Object.keys(axes).length) return;
    void act((c) => c.jog({ axes, feed: Number(feed) || jogFeed, absolute: true, machine }));
  };

  return (
    <section className="panel goto" aria-label={t("goto.title")}>
      <header className="panel-head">
        <h2>{t("goto.title")}</h2>
        <label className="check">
          <input type="checkbox" checked={machine} onChange={(e) => setMachine(e.target.checked)} />
          {t("goto.machine")}
        </label>
      </header>
      <div className="goto-grid">
        {(["x", "y", "z"] as const).map((a) => (
          <label key={a} className="num-field">
            <span>{a.toUpperCase()}</span>
            <input
              inputMode="decimal"
              value={vals[a]}
              placeholder="—"
              aria-label={t("goto.axis", { axis: a.toUpperCase() })}
              onChange={(e) => setVals((v) => ({ ...v, [a]: e.target.value }))}
            />
          </label>
        ))}
        <label className="num-field">
          <span>F</span>
          <input inputMode="decimal" value={feed} aria-label={t("goto.feed")} onChange={(e) => setFeed(e.target.value)} />
        </label>
      </div>
      <button className="btn primary wide" onClick={go} disabled={!enabled} aria-label={t("goto.go")}>
        <Navigation size={16} />
        {t("goto.go")}
      </button>
    </section>
  );
}

export function JogScreen() {
  const t = useT();
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const gamepadSupported = typeof navigator !== "undefined" && "getGamepads" in navigator;

  return (
    <div className="screen jog-screen">
      <div className="jog-col">
        <JogPad />
        <section className="panel input-devices" aria-label={t("jog.devices")}>
          <header className="panel-head">
            <h2>{t("jog.devices")}</h2>
          </header>
          <label className="switch-row">
            <Keyboard size={18} />
            <span>
              <strong>{t("jog.keyboard")}</strong>
              <small>{t("jog.keyboardHint")}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={prefs.keyboardJog}
              onChange={(e) => setPrefs({ keyboardJog: e.target.checked })}
              aria-label={t("jog.keyboardToggle")}
            />
          </label>
          <label className="switch-row">
            <Gamepad2 size={18} />
            <span>
              <strong>{t("jog.gamepad")}</strong>
              <small>{gamepadSupported ? t("jog.gamepadHint") : t("jog.gamepadNo")}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={prefs.gamepad}
              disabled={!gamepadSupported}
              onChange={(e) => setPrefs({ gamepad: e.target.checked })}
              aria-label={t("jog.gamepadToggle")}
            />
          </label>
        </section>
      </div>
      <div className="jog-col">
        <Dro />
        <GotoPanel />
      </div>
      <div className="jog-col console-col">
        <ConsolePanel compact />
      </div>
    </div>
  );
}
