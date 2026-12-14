import type { PointerEvent as RPointerEvent, ReactNode } from "react";
import { ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUp, ArrowUpLeft, ArrowUpRight, ChevronsDown, ChevronsUp, Keyboard, OctagonX, RotateCcw, RotateCw } from "lucide-react";
import { canManual, useStore, visibleAxes } from "../store";
import { useT } from "../i18n";
import { JOG_STEPS, jogPress, jogRelease, type JogDir } from "../jog";

function JogButton({
  dir,
  label,
  children,
  className,
  disabled,
}: {
  dir: JogDir;
  label: string;
  children: ReactNode;
  className?: string;
  disabled: boolean;
}) {
  const continuous = useStore((s) => s.prefs.jogStep <= 0);
  const down = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!continuous) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    jogPress(dir);
  };
  return (
    <button
      className={`jog-btn ${className ?? ""}`}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => {
        if (!continuous) jogPress(dir);
      }}
      onPointerDown={down}
      onPointerUp={() => continuous && jogRelease()}
      onPointerCancel={() => continuous && jogRelease()}
      onLostPointerCapture={() => continuous && jogRelease()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

export function JogPad({ showSettings = true }: { showSettings?: boolean }) {
  const t = useT();
  const enabled = useStore((s) => canManual(s));
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const act = useStore((s) => s.act);
  const connected = useStore((s) => s.connected);
  const hasA = useStore((s) => visibleAxes(s.info, s.machine).includes("a"));
  const dis = !enabled;
  const L = (k: string) => t("jog.axis", { axis: k });

  return (
    <section className="panel jogpad" aria-label={t("jog.title")}>
      <header className="panel-head">
        <h2>{t("jog.title")}</h2>
        <button
          className={`chip toggle${prefs.keyboardJog ? " on" : ""}`}
          onClick={() => setPrefs({ keyboardJog: !prefs.keyboardJog })}
          aria-pressed={prefs.keyboardJog}
          aria-label={t("jog.keyboard")}
          title={t("jog.keyboardHint")}
        >
          <Keyboard size={14} />
          {t("jog.keyboard")}
        </button>
      </header>
      <div className="jog-grid">
        <div className="jog-xy">
          <JogButton dir={{ x: -1, y: 1 }} label={L("X- Y+")} disabled={dis} className="diag">
            <ArrowUpLeft size={20} />
          </JogButton>
          <JogButton dir={{ y: 1 }} label={L("Y+")} disabled={dis}>
            <ArrowUp size={22} />
            <span>Y+</span>
          </JogButton>
          <JogButton dir={{ x: 1, y: 1 }} label={L("X+ Y+")} disabled={dis} className="diag">
            <ArrowUpRight size={20} />
          </JogButton>
          <JogButton dir={{ x: -1 }} label={L("X-")} disabled={dis}>
            <ArrowLeft size={22} />
            <span>X−</span>
          </JogButton>
          <button className="jog-btn jog-stop" aria-label={t("jog.stop")} title={t("jog.stop")} disabled={!connected} onClick={() => void act((c) => c.jogCancel(), { quiet: true })}>
            <OctagonX size={22} />
          </button>
          <JogButton dir={{ x: 1 }} label={L("X+")} disabled={dis}>
            <ArrowRight size={22} />
            <span>X+</span>
          </JogButton>
          <JogButton dir={{ x: -1, y: -1 }} label={L("X- Y-")} disabled={dis} className="diag">
            <ArrowDownLeft size={20} />
          </JogButton>
          <JogButton dir={{ y: -1 }} label={L("Y-")} disabled={dis}>
            <ArrowDown size={22} />
            <span>Y−</span>
          </JogButton>
          <JogButton dir={{ x: 1, y: -1 }} label={L("X+ Y-")} disabled={dis} className="diag">
            <ArrowDownRight size={20} />
          </JogButton>
        </div>
        <div className="jog-z">
          <JogButton dir={{ z: 1 }} label={L("Z+")} disabled={dis} className="z">
            <ChevronsUp size={22} />
            <span>Z+</span>
          </JogButton>
          <JogButton dir={{ z: -1 }} label={L("Z-")} disabled={dis} className="z">
            <ChevronsDown size={22} />
            <span>Z−</span>
          </JogButton>
        </div>
        {hasA && (
          <div className="jog-z">
            <JogButton dir={{ a: 1 }} label={L("A+")} disabled={dis} className="a">
              <RotateCw size={20} />
              <span>A+</span>
            </JogButton>
            <JogButton dir={{ a: -1 }} label={L("A-")} disabled={dis} className="a">
              <RotateCcw size={20} />
              <span>A−</span>
            </JogButton>
          </div>
        )}
      </div>
      {showSettings && (
        <>
          <div className="field-label">{t("jog.step")}</div>
          <div className="seg" role="radiogroup" aria-label={t("jog.step")}>
            {JOG_STEPS.map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={prefs.jogStep === s}
                className={prefs.jogStep === s ? "on" : ""}
                onClick={() => setPrefs({ jogStep: s })}
              >
                {s}
              </button>
            ))}
            <button
              role="radio"
              aria-checked={prefs.jogStep <= 0}
              className={prefs.jogStep <= 0 ? "on" : ""}
              onClick={() => setPrefs({ jogStep: 0 })}
            >
              {t("jog.continuous")}
            </button>
          </div>
          <label className="slider-row">
            <span className="field-label">{t("jog.feed")}</span>
            <input
              type="range"
              min={10}
              max={6000}
              step={10}
              value={prefs.jogFeed}
              aria-label={t("jog.feed")}
              onChange={(e) => setPrefs({ jogFeed: Number(e.target.value) })}
            />
            <span className="slider-val">
              {prefs.jogFeed}
              <small> mm/min</small>
            </span>
          </label>
        </>
      )}
    </section>
  );
}
