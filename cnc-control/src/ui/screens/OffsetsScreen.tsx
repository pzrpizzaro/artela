import { useMemo, useState } from "react";
import { Plus, RefreshCw, Trash2, Save } from "lucide-react";
import { canManual, useStore } from "../store";
import { useT } from "../i18n";
import { sendMdi } from "../actions";
import { fmtLen, fromDisplay, loadJSON, saveJSON, toDisplay } from "../util";

export const WCS_LIST = ["G54", "G55", "G56", "G57", "G58", "G59"] as const;

export interface ToolEntry {
  id: string;
  number: number;
  diameter: number;
  length: number;
  description: string;
}

const TOOLS_KEY = "axion.tools.v1";

export const DEFAULT_TOOLS: ToolEntry[] = [
  { id: "t1", number: 1, diameter: 3.175, length: 0, description: "Flat end mill 1/8\" 2F" },
  { id: "t2", number: 2, diameter: 6, length: 0, description: "Flat end mill 6 mm 3F" },
  { id: "t3", number: 3, diameter: 1, length: 0, description: "V-bit 30° engraving" },
];

export function loadTools(): ToolEntry[] {
  return loadJSON<ToolEntry[]>(TOOLS_KEY, DEFAULT_TOOLS);
}

/** Parse `$#` responses ([G54:x,y,z]) found in the console. */
export function parseOffsets(lines: string[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const l of lines) {
    const m = /^\[(G5[4-9]|G28|G30|G92|TLO|PRB):([-\d.,]+)(?::\d)?\]$/.exec(l.trim());
    if (m) out[m[1]] = m[2].split(",").map(Number);
  }
  return out;
}

function WcsPanel() {
  const t = useT();
  const active = useStore((s) => s.machine.modal.wcs ?? "G54");
  const wco = useStore((s) => s.machine.wco);
  const units = useStore((s) => s.prefs.units);
  const enabled = useStore((s) => canManual(s));
  const consoleEntries = useStore((s) => s.console);
  const offsets = useMemo(
    () => parseOffsets(consoleEntries.filter((e) => e.direction === "rx" && e.text.startsWith("[")).map((e) => e.text)),
    [consoleEntries],
  );
  const [edit, setEdit] = useState<{ wcs: string; x: string; y: string; z: string } | null>(null);

  const saveEdit = async () => {
    if (!edit) return;
    const p = WCS_LIST.indexOf(edit.wcs as (typeof WCS_LIST)[number]) + 1;
    const words = (["x", "y", "z"] as const)
      .map((a) => {
        const v = parseFloat(edit[a]);
        return isFinite(v) ? `${a.toUpperCase()}${fromDisplay(v, units).toFixed(4)}` : "";
      })
      .filter(Boolean)
      .join(" ");
    if (words && (await sendMdi(`G10 L2 P${p} ${words}`))) {
      setEdit(null);
      await sendMdi("$#");
    }
  };

  return (
    <section className="panel wcs" aria-label={t("off.wcs")}>
      <header className="panel-head">
        <h2>{t("off.wcs")}</h2>
        <button className="btn sm" disabled={!enabled} onClick={() => void sendMdi("$#")} aria-label={t("off.refresh")}>
          <RefreshCw size={14} />
          {t("off.refresh")}
        </button>
      </header>
      <div className="wcs-grid" role="radiogroup" aria-label={t("off.wcs")}>
        {WCS_LIST.map((w, i) => (
          <button
            key={w}
            role="radio"
            aria-checked={active === w}
            className={`wcs-btn${active === w ? " on" : ""}`}
            disabled={!enabled}
            onClick={() => void sendMdi(w)}
          >
            <strong>{w}</strong>
            <small>P{i + 1}</small>
          </button>
        ))}
      </div>
      <table className="table offsets-table">
        <thead>
          <tr>
            <th>{t("off.system")}</th>
            <th>X</th>
            <th>Y</th>
            <th>Z</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {WCS_LIST.map((w) => {
            const o = offsets[w] ?? (w === active ? [wco.x, wco.y, wco.z] : undefined);
            const isEdit = edit?.wcs === w;
            return (
              <tr key={w} className={w === active ? "active" : ""}>
                <th>{w}</th>
                {(["x", "y", "z"] as const).map((a, i) => (
                  <td key={a} className="num">
                    {isEdit ? (
                      <input
                        className="input sm"
                        value={edit[a]}
                        aria-label={`${w} ${a.toUpperCase()}`}
                        onChange={(e) => setEdit({ ...edit, [a]: e.target.value })}
                      />
                    ) : o ? (
                      fmtLen(o[i], units)
                    ) : (
                      "—"
                    )}
                  </td>
                ))}
                <td className="actions">
                  {isEdit ? (
                    <button className="btn sm primary" onClick={() => void saveEdit()} aria-label={t("common.save")}>
                      <Save size={14} />
                    </button>
                  ) : (
                    <button
                      className="btn sm ghost"
                      disabled={!enabled}
                      onClick={() =>
                        setEdit({
                          wcs: w,
                          x: o ? toDisplay(o[0], units).toFixed(3) : "0",
                          y: o ? toDisplay(o[1], units).toFixed(3) : "0",
                          z: o ? toDisplay(o[2], units).toFixed(3) : "0",
                        })
                      }
                    >
                      {t("common.edit")}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
          {(["G28", "G30", "G92", "TLO", "PRB"] as const).map((k) =>
            offsets[k] ? (
              <tr key={k} className="aux">
                <th>{k}</th>
                {[0, 1, 2].map((i) => (
                  <td key={i} className="num">
                    {offsets[k][i] !== undefined ? fmtLen(offsets[k][i], units) : ""}
                  </td>
                ))}
                <td />
              </tr>
            ) : null,
          )}
        </tbody>
      </table>
      <p className="muted small">{t("off.note")}</p>
    </section>
  );
}

function ToolTable() {
  const t = useT();
  const [tools, setTools] = useState<ToolEntry[]>(loadTools);
  const currentTool = useStore((s) => s.machine.modal.tool);
  const update = (next: ToolEntry[]) => {
    setTools(next);
    saveJSON(TOOLS_KEY, next);
  };
  const patch = (id: string, p: Partial<ToolEntry>) => update(tools.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const add = () => {
    const n = tools.reduce((m, x) => Math.max(m, x.number), 0) + 1;
    update([...tools, { id: `t${Date.now()}`, number: n, diameter: 3, length: 0, description: "" }]);
  };

  return (
    <section className="panel tools" aria-label={t("tools.title")}>
      <header className="panel-head">
        <h2>{t("tools.title")}</h2>
        <button className="btn sm primary" onClick={add} aria-label={t("tools.add")}>
          <Plus size={14} />
          {t("tools.add")}
        </button>
      </header>
      <div className="table-scroll">
        <table className="table tool-table">
          <thead>
            <tr>
              <th>{t("tools.number")}</th>
              <th>{t("tools.diameter")} (mm)</th>
              <th>{t("tools.length")} (mm)</th>
              <th>{t("tools.description")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {[...tools]
              .sort((a, b) => a.number - b.number)
              .map((tool) => (
                <tr key={tool.id} className={currentTool === tool.number ? "active" : ""}>
                  <td>
                    <input
                      className="input sm num"
                      type="number"
                      min={0}
                      value={tool.number}
                      aria-label={t("tools.number")}
                      onChange={(e) => patch(tool.id, { number: Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <input
                      className="input sm num"
                      type="number"
                      step="0.001"
                      min={0}
                      value={tool.diameter}
                      aria-label={t("tools.diameter")}
                      onChange={(e) => patch(tool.id, { diameter: Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <input
                      className="input sm num"
                      type="number"
                      step="0.001"
                      value={tool.length}
                      aria-label={t("tools.length")}
                      onChange={(e) => patch(tool.id, { length: Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <input
                      className="input sm"
                      value={tool.description}
                      aria-label={t("tools.description")}
                      onChange={(e) => patch(tool.id, { description: e.target.value })}
                    />
                  </td>
                  <td className="actions">
                    <button
                      className="icon-btn sm danger"
                      onClick={() => update(tools.filter((x) => x.id !== tool.id))}
                      aria-label={t("tools.delete", { n: tool.number })}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">{t("tools.note")}</p>
    </section>
  );
}

export function OffsetsScreen() {
  return (
    <div className="screen offsets-screen">
      <WcsPanel />
      <ToolTable />
    </div>
  );
}
