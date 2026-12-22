import { useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Ban, CornerDownRight, Download, Grid3x3, Upload, Wand, MoveHorizontal } from "lucide-react";
import { applyHeightMap, heightMapFromProbes, probeGridPoints, type HeightMap, type ProbeGridParams } from "../../core/wizards";
import { canManual, useStore } from "../store";
import { useT } from "../i18n";
import { NumField, CheckField, FieldGroup } from "../components/Form";
import { abortProbing, probeController, probeCorner, probeEdge, probeGrid, probeZ, ProbeAbort } from "../probing";
import { downloadText, loadJSON, saveJSON } from "../util";

const PROBE_PREFS_KEY = "axion.probe.v1";

interface ProbePrefs {
  plate: number;
  feed: number;
  distance: number;
  retract: number;
  toolDiameter: number;
  edgePlate: number;
  offset: number;
  depth: number;
  probeZFirst: boolean;
  grid: ProbeGridParams;
  segmentLength: number;
}

const DEFAULTS: ProbePrefs = {
  plate: 15,
  feed: 100,
  distance: 30,
  retract: 3,
  toolDiameter: 6,
  edgePlate: 0,
  offset: 15,
  depth: 5,
  probeZFirst: true,
  grid: { xMin: 0, yMin: 0, xMax: 100, yMax: 60, cols: 5, rows: 4, probeFeed: 100, probeDepth: 3, clearance: 2, safeZ: 10 },
  segmentLength: 1,
};

function useProbePrefs(): [ProbePrefs, (p: Partial<ProbePrefs>) => void] {
  const [prefs, setPrefs] = useState<ProbePrefs>(() => {
    const s = loadJSON<Partial<ProbePrefs>>(PROBE_PREFS_KEY, {});
    return { ...DEFAULTS, ...s, grid: { ...DEFAULTS.grid, ...(s.grid ?? {}) } };
  });
  return [
    prefs,
    (p) =>
      setPrefs((cur) => {
        const next = { ...cur, ...p };
        saveJSON(PROBE_PREFS_KEY, next);
        return next;
      }),
  ];
}

type Busy = null | "z" | "edge" | "corner" | "grid";

function heatColor(t: number): string {
  // blue (low) → cyan → green → yellow → red (high)
  const h = (1 - Math.min(1, Math.max(0, t))) * 240;
  return `hsl(${h}, 85%, 50%)`;
}

export function HeightMapView({ map, partial }: { map: HeightMap | null; partial?: Array<number | null> | null }) {
  const t = useT();
  const grid = useMemo(() => {
    if (map) return map.z;
    return null;
  }, [map]);
  if (!grid && !partial) return <div className="hm-empty muted">{t("probe.noMap")}</div>;
  const values = grid ? grid.flat() : (partial ?? []).filter((v): v is number => v !== null);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const span = max - min || 1;
  const rows = grid ? grid.length : 0;
  const cols = grid ? grid[0]?.length ?? 0 : 0;
  return (
    <div className="hm">
      <div className="hm-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }} role="img" aria-label={t("probe.heightmap")}>
        {grid &&
          [...grid].reverse().map((row, ri) =>
            row.map((z, ci) => (
              <div key={`${ri}-${ci}`} className="hm-cell" style={{ background: heatColor((z - min) / span) }} title={`r${rows - 1 - ri} c${ci}: ${z.toFixed(3)}`}>
                {z.toFixed(3)}
              </div>
            )),
          )}
      </div>
      <div className="hm-legend">
        <span>{min.toFixed(3)} mm</span>
        <div className="hm-bar" />
        <span>{max.toFixed(3)} mm</span>
        <span className="muted">Δ {(max - min).toFixed(3)} mm</span>
      </div>
    </div>
  );
}

export function ProbeScreen() {
  const t = useT();
  const [p, setP] = useProbePrefs();
  const [busy, setBusy] = useState<Busy>(null);
  const [edgeDir, setEdgeDir] = useState<"x+" | "x-" | "y+" | "y-">("x+");
  const [corner, setCorner] = useState<"fl" | "fr" | "bl" | "br">("fl");
  const [partial, setPartial] = useState<Array<number | null> | null>(null);
  const heightMap = useStore((s) => s.heightMap);
  const setHeightMap = useStore((s) => s.setHeightMap);
  const program = useStore((s) => s.program);
  const enabled = useStore((s) => canManual(s));
  const lastProbe = useStore((s) => s.lastProbe);
  const notify = useStore((s) => s.notify);
  const fileRef = useRef<HTMLInputElement>(null);

  const pointCount = useMemo(() => {
    try {
      return probeGridPoints(p.grid).length;
    } catch {
      return 0;
    }
  }, [p.grid]);

  const run = async (kind: Busy, fn: () => Promise<unknown>) => {
    const c = probeController();
    if (!c) {
      notify("warn", t("msg.notConnected"));
      return;
    }
    setBusy(kind);
    try {
      await fn();
      notify("success", t("probe.done"));
    } catch (e) {
      if (e instanceof ProbeAbort) notify("warn", t("probe.aborted"));
      else notify("error", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const doZ = () => run("z", () => probeZ(probeController()!, { plate: p.plate, feed: p.feed, distance: p.distance, retract: p.retract }));
  const doEdge = () =>
    run("edge", () =>
      probeEdge(probeController()!, {
        axis: edgeDir[0] as "x" | "y",
        direction: edgeDir[1] === "+" ? 1 : -1,
        toolDiameter: p.toolDiameter,
        plate: p.edgePlate,
        feed: p.feed,
        distance: p.distance,
        retract: p.retract,
      }),
    );
  const doCorner = () =>
    run("corner", () =>
      probeCorner(probeController()!, {
        dirX: corner.endsWith("l") ? 1 : -1,
        dirY: corner.startsWith("f") ? 1 : -1,
        toolDiameter: p.toolDiameter,
        plate: p.edgePlate,
        feed: p.feed,
        distance: p.distance,
        retract: p.retract,
        offset: p.offset,
        depth: p.depth,
        travelFeed: 1000,
        probeZFirst: p.probeZFirst,
      }),
    );
  const doGrid = () =>
    run("grid", async () => {
      const arr: Array<number | null> = new Array(pointCount).fill(null);
      setPartial(arr);
      setHeightMap(null);
      const zs = await probeGrid(probeController()!, p.grid, (i, z) => {
        arr[i] = z;
        setPartial([...arr]);
      });
      setHeightMap(heightMapFromProbes(p.grid, zs));
      setPartial(null);
    });

  const applyMap = async () => {
    if (!heightMap || !program) return;
    try {
      const text = applyHeightMap(program.text, heightMap, { segmentLength: p.segmentLength });
      const name = program.name.replace(/(\.[^.]+)?$/, "-autolevel$1");
      await useStore.getState().loadProgramText(name, text);
      notify("success", t("probe.applied", { name }));
    } catch (e) {
      notify("error", e instanceof Error ? e.message : String(e));
    }
  };

  const loadMap = async (f: File) => {
    try {
      const m = JSON.parse(await f.text()) as HeightMap;
      if (!m || !Array.isArray(m.z) || typeof m.cols !== "number" || typeof m.rows !== "number") throw new Error(t("probe.badMap"));
      setHeightMap(m);
      notify("success", t("probe.mapLoaded"));
    } catch (e) {
      notify("error", e instanceof Error ? e.message : String(e));
    }
  };

  const dis = !enabled || busy !== null;
  const g = p.grid;
  const setG = (patch: Partial<ProbeGridParams>) => setP({ grid: { ...g, ...patch } });

  return (
    <div className="screen probe-screen">
      <div className="probe-col">
        <section className="panel" aria-label={t("probe.zTitle")}>
          <header className="panel-head">
            <h2>
              <ArrowDownToLine size={18} /> {t("probe.zTitle")}
            </h2>
          </header>
          <div className="probe-illus z" aria-hidden>
            <div className="tool" />
            <div className="plate">{p.plate} mm</div>
            <div className="stock" />
          </div>
          <FieldGroup>
            <NumField label={t("probe.plate")} value={p.plate} unit="mm" min={0} onChange={(v) => setP({ plate: v })} />
            <NumField label={t("probe.feed")} value={p.feed} unit="mm/min" min={1} onChange={(v) => setP({ feed: v })} />
            <NumField label={t("probe.distance")} value={p.distance} unit="mm" min={1} onChange={(v) => setP({ distance: v })} />
            <NumField label={t("probe.retract")} value={p.retract} unit="mm" min={0} onChange={(v) => setP({ retract: v })} />
          </FieldGroup>
          <div className="btn-row">
            <button className="btn primary" disabled={dis} onClick={() => void doZ()} aria-label={t("probe.runZ")}>
              <ArrowDownToLine size={16} />
              {busy === "z" ? t("probe.running") : t("probe.runZ")}
            </button>
          </div>
        </section>

        <section className="panel" aria-label={t("probe.edgeTitle")}>
          <header className="panel-head">
            <h2>
              <CornerDownRight size={18} /> {t("probe.edgeTitle")}
            </h2>
          </header>
          <FieldGroup>
            <NumField label={t("probe.toolDia")} value={p.toolDiameter} unit="mm" min={0} onChange={(v) => setP({ toolDiameter: v })} />
            <NumField label={t("probe.edgePlate")} value={p.edgePlate} unit="mm" min={0} onChange={(v) => setP({ edgePlate: v })} />
            <NumField label={t("probe.offset")} value={p.offset} unit="mm" min={1} onChange={(v) => setP({ offset: v })} />
            <NumField label={t("probe.depth")} value={p.depth} unit="mm" min={0} onChange={(v) => setP({ depth: v })} />
          </FieldGroup>
          <div className="probe-split">
            <div>
              <div className="field-label">{t("probe.edge")}</div>
              <div className="seg" role="radiogroup" aria-label={t("probe.edge")}>
                {(["x+", "x-", "y+", "y-"] as const).map((d) => (
                  <button key={d} role="radio" aria-checked={edgeDir === d} className={edgeDir === d ? "on" : ""} onClick={() => setEdgeDir(d)}>
                    {d.toUpperCase()}
                  </button>
                ))}
              </div>
              <button className="btn" disabled={dis} onClick={() => void doEdge()} aria-label={t("probe.runEdge")}>
                <MoveHorizontal size={16} />
                {busy === "edge" ? t("probe.running") : t("probe.runEdge")}
              </button>
            </div>
            <div>
              <div className="field-label">{t("probe.corner")}</div>
              <div className="corner-pick" role="radiogroup" aria-label={t("probe.corner")}>
                {(["bl", "br", "fl", "fr"] as const).map((c) => (
                  <button key={c} role="radio" aria-checked={corner === c} className={`cp ${c}${corner === c ? " on" : ""}`} onClick={() => setCorner(c)} aria-label={t(`probe.c.${c}` as "probe.c.fl")} title={t(`probe.c.${c}` as "probe.c.fl")} />
                ))}
                <div className="cp-stock" />
              </div>
              <CheckField label={t("probe.zFirst")} checked={p.probeZFirst} onChange={(v) => setP({ probeZFirst: v })} />
              <button className="btn" disabled={dis} onClick={() => void doCorner()} aria-label={t("probe.runCorner")}>
                <CornerDownRight size={16} />
                {busy === "corner" ? t("probe.running") : t("probe.runCorner")}
              </button>
            </div>
          </div>
          {lastProbe && (
            <div className="last-probe">
              {t("probe.last")}: X{lastProbe.position.x.toFixed(3)} Y{lastProbe.position.y.toFixed(3)} Z{lastProbe.position.z.toFixed(3)}{" "}
              <span className={lastProbe.success ? "ok" : "bad"}>{lastProbe.success ? "✓" : "✕"}</span>
            </div>
          )}
        </section>
        {busy && (
          <button className="btn danger wide" onClick={abortProbing} aria-label={t("probe.abort")}>
            <Ban size={16} />
            {t("probe.abort")}
          </button>
        )}
      </div>

      <section className="panel autolevel" aria-label={t("probe.alTitle")}>
        <header className="panel-head">
          <h2>
            <Grid3x3 size={18} /> {t("probe.alTitle")}
          </h2>
          <span className="chip">{t("probe.points", { n: pointCount })}</span>
        </header>
        <FieldGroup title={t("probe.area")}>
          <NumField label="X min" value={g.xMin} unit="mm" onChange={(v) => setG({ xMin: v })} />
          <NumField label="X max" value={g.xMax} unit="mm" onChange={(v) => setG({ xMax: v })} />
          <NumField label="Y min" value={g.yMin} unit="mm" onChange={(v) => setG({ yMin: v })} />
          <NumField label="Y max" value={g.yMax} unit="mm" onChange={(v) => setG({ yMax: v })} />
          <NumField label={t("probe.cols")} value={g.cols} step={1} min={1} onChange={(v) => setG({ cols: Math.max(1, Math.round(v)) })} />
          <NumField label={t("probe.rows")} value={g.rows} step={1} min={1} onChange={(v) => setG({ rows: Math.max(1, Math.round(v)) })} />
        </FieldGroup>
        <FieldGroup title={t("probe.params")}>
          <NumField label={t("probe.feed")} value={g.probeFeed} unit="mm/min" onChange={(v) => setG({ probeFeed: v })} />
          <NumField label={t("probe.maxDepth")} value={g.probeDepth} unit="mm" onChange={(v) => setG({ probeDepth: v })} />
          <NumField label={t("probe.clearance")} value={g.clearance ?? 2} unit="mm" onChange={(v) => setG({ clearance: v })} />
          <NumField label={t("probe.safeZ")} value={g.safeZ ?? 10} unit="mm" onChange={(v) => setG({ safeZ: v })} />
        </FieldGroup>
        <div className="btn-row">
          {program?.toolpath && (
            <button
              className="btn sm"
              onClick={() => {
                const b = program.toolpath!.stats.cutBounds;
                if (isFinite(b.min.x)) setG({ xMin: +b.min.x.toFixed(2), xMax: +b.max.x.toFixed(2), yMin: +b.min.y.toFixed(2), yMax: +b.max.y.toFixed(2) });
              }}
            >
              {t("probe.fromProgram")}
            </button>
          )}
          <button className="btn primary" disabled={dis || pointCount === 0} onClick={() => void doGrid()} aria-label={t("probe.runGrid")}>
            <Grid3x3 size={16} />
            {busy === "grid" ? t("probe.running") : t("probe.runGrid")}
          </button>
        </div>
        <div className="hm-wrap">
          {busy === "grid" && partial ? (
            <div className="hm-progress">
              {t("probe.progress", { a: partial.filter((v) => v !== null).length, b: partial.length })}
              <div className="bar">
                <div className="bar-fill" style={{ width: `${(partial.filter((v) => v !== null).length / Math.max(1, partial.length)) * 100}%` }} />
              </div>
            </div>
          ) : (
            <HeightMapView map={heightMap} />
          )}
        </div>
        <div className="btn-row">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadMap(f);
              e.target.value = "";
            }}
          />
          <button className="btn sm" onClick={() => fileRef.current?.click()} aria-label={t("probe.loadMap")}>
            <Upload size={14} />
            {t("probe.loadMap")}
          </button>
          <button
            className="btn sm"
            disabled={!heightMap}
            onClick={() => heightMap && downloadText("heightmap.json", JSON.stringify(heightMap, null, 2), "application/json")}
            aria-label={t("probe.saveMap")}
          >
            <Download size={14} />
            {t("probe.saveMap")}
          </button>
          <div className="spacer" />
          <NumField label={t("probe.segLen")} value={p.segmentLength} unit="mm" min={0.1} onChange={(v) => setP({ segmentLength: v })} />
          <button className="btn primary" disabled={!heightMap || !program} onClick={() => void applyMap()} aria-label={t("probe.apply")}>
            <Wand size={16} />
            {t("probe.apply")}
          </button>
        </div>
      </section>
    </div>
  );
}
