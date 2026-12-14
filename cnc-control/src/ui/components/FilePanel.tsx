import { useRef, useState } from "react";
import { FileUp, FolderOpen, Loader2, X, ChevronDown, AlertTriangle, Download } from "lucide-react";
import { useStore } from "../store";
import { useT } from "../i18n";
import { downloadText, fmtDuration, fmtLen, G_FILE_EXTENSIONS } from "../util";

export const SAMPLES = [
  { file: "axion-logo.nc", title: "Axion logo (engraving, arcs)" },
  { file: "pocket-rect.nc", title: "Rectangular pocket 60×40" },
  { file: "wave-contour.nc", title: "3D wave contour" },
  { file: "spiral-circle.nc", title: "Spiral + bolt circle" },
] as const;

export async function loadFile(file: File): Promise<void> {
  const text = await file.text();
  await useStore.getState().loadProgramText(file.name, text);
}

export async function loadSample(file: string): Promise<void> {
  const s = useStore.getState();
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}samples/${file}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await s.loadProgramText(file, await res.text());
  } catch (e) {
    s.notify("error", `${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export function FileBar() {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const program = useStore((s) => s.program);
  const loading = useStore((s) => s.programLoading);
  const clear = useStore((s) => s.clearProgram);
  const busy = useStore((s) => s.progress.state === "running" || s.progress.state === "paused");
  const [menu, setMenu] = useState(false);

  return (
    <div className="filebar">
      <input
        ref={input}
        type="file"
        hidden
        accept={G_FILE_EXTENSIONS.join(",")}
        data-testid="file-input"
        aria-label={t("file.open")}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadFile(f);
          e.target.value = "";
        }}
      />
      <button className="btn primary" disabled={busy} onClick={() => input.current?.click()} aria-label={t("file.open")}>
        <FolderOpen size={16} />
        {t("file.open")}
      </button>
      <div className="menu-wrap">
        <button
          className="btn"
          disabled={busy}
          onClick={() => setMenu((m) => !m)}
          aria-haspopup="menu"
          aria-expanded={menu}
          aria-label={t("file.samples")}
        >
          <FileUp size={16} />
          {t("file.samples")}
          <ChevronDown size={14} />
        </button>
        {menu && (
          <>
            <div className="menu-backdrop" onClick={() => setMenu(false)} />
            <div className="menu" role="menu">
              {SAMPLES.map((s) => (
                <button
                  key={s.file}
                  role="menuitem"
                  onClick={() => {
                    setMenu(false);
                    void loadSample(s.file);
                  }}
                >
                  <span>{s.title}</span>
                  <small>{s.file}</small>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="file-name" title={program?.name}>
        {loading ? (
          <>
            <Loader2 size={14} className="spin" /> {t("file.loading")}
          </>
        ) : program ? (
          <>
            <strong>{program.name}</strong>
            <small>{t("file.lines", { n: program.lines.length.toLocaleString() })}</small>
          </>
        ) : (
          <span className="muted">{t("file.dropHint")}</span>
        )}
      </div>
      {program && (
        <>
          <button className="icon-btn sm" onClick={() => downloadText(program.name, program.text)} aria-label={t("file.save")} title={t("file.save")}>
            <Download size={16} />
          </button>
          <button className="icon-btn sm" disabled={busy} onClick={clear} aria-label={t("file.close")} title={t("file.close")}>
            <X size={16} />
          </button>
        </>
      )}
    </div>
  );
}

export function FileStats() {
  const t = useT();
  const program = useStore((s) => s.program);
  const units = useStore((s) => s.prefs.units);
  const stats = program?.toolpath?.stats;
  if (!program) return null;
  if (!stats) {
    return (
      <section className="panel stats" aria-label={t("stats.title")}>
        <div className="warn-line">
          <AlertTriangle size={14} /> {program.error ?? t("stats.none")}
        </div>
      </section>
    );
  }
  const b = stats.bounds;
  const u = units === "inch" ? "in" : "mm";
  const dim = (a: "x" | "y" | "z") => (
    <tr key={a}>
      <th>{a.toUpperCase()}</th>
      <td>{fmtLen(b.min[a], units, 2)}</td>
      <td>{fmtLen(b.max[a], units, 2)}</td>
      <td>{fmtLen(b.max[a] - b.min[a], units, 2)}</td>
    </tr>
  );
  return (
    <section className="panel stats" aria-label={t("stats.title")}>
      <header className="panel-head">
        <h2>{t("stats.title")}</h2>
        <span className="chip">{t("stats.est")}: {fmtDuration(stats.estimatedSeconds)}</span>
      </header>
      <table className="bounds-table">
        <thead>
          <tr>
            <th />
            <th>{t("stats.min")}</th>
            <th>{t("stats.max")}</th>
            <th>{t("stats.size")} ({u})</th>
          </tr>
        </thead>
        <tbody>{(["x", "y", "z"] as const).map(dim)}</tbody>
      </table>
      <dl className="kv">
        <dt>{t("stats.tools")}</dt>
        <dd>{stats.toolsUsed.length ? stats.toolsUsed.map((n) => `T${n}`).join(", ") : "—"}</dd>
        <dt>{t("stats.feedDist")}</dt>
        <dd>{fmtLen(stats.feedDistance, units, 0)} {u}</dd>
        <dt>{t("stats.rapidDist")}</dt>
        <dd>{fmtLen(stats.rapidDistance, units, 0)} {u}</dd>
        <dt>{t("stats.feedRange")}</dt>
        <dd>
          {Math.round(stats.feedRange.min)}–{Math.round(stats.feedRange.max)} mm/min
        </dd>
        <dt>{t("stats.spindleRange")}</dt>
        <dd>
          {Math.round(stats.spindleRange.min)}–{Math.round(stats.spindleRange.max)} rpm
        </dd>
      </dl>
      {stats.warnings.length > 0 && (
        <details className="warnings">
          <summary>
            <AlertTriangle size={14} /> {t("stats.warnings", { n: stats.warnings.length })}
          </summary>
          <ul>
            {stats.warnings.slice(0, 50).map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
