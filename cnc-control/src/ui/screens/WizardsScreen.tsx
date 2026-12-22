import { useDeferredValue, useMemo, useState } from "react";
import { AlertTriangle, Download, FileInput, Layers, CircleDot, Square, Scissors } from "lucide-react";
import {
  generateDrilling,
  generatePocket,
  generateProfile,
  generateSurfacing,
  type DrillParams,
  type PocketParams,
  type ProfileParams,
  type SurfacingParams,
} from "../../core/wizards";
import { interpret } from "../../core/gcode";
import type { Toolpath } from "../../core/types";
import { isJobActive, useStore } from "../store";
import { useT, type MsgKey } from "../i18n";
import { NumField, SelectField, FieldGroup, CheckField } from "../components/Form";
import { Viewer3D } from "../viewer/Viewer3D";
import { downloadText, fmtDuration, loadJSON, saveJSON } from "../util";
import { highlightLine } from "../components/GcodeList";

type WizardId = "surfacing" | "pocket" | "drilling" | "profile";

type AnyParams = Record<string, unknown>;

interface FieldDef {
  key: string;
  label: MsgKey;
  kind: "num" | "select" | "check";
  unit?: string;
  step?: number;
  options?: Array<{ value: string; label: MsgKey }>;
  show?: (p: AnyParams) => boolean;
  group: "geom" | "cut" | "tool";
}

const COMMON_TOOL: FieldDef[] = [
  { key: "toolDiameter", label: "wz.toolDiameter", kind: "num", unit: "mm", group: "tool" },
  { key: "feedRate", label: "wz.feedRate", kind: "num", unit: "mm/min", group: "tool" },
  { key: "plungeRate", label: "wz.plungeRate", kind: "num", unit: "mm/min", group: "tool" },
  { key: "spindleRpm", label: "wz.spindleRpm", kind: "num", unit: "rpm", step: 100, group: "tool" },
  { key: "safeZ", label: "wz.safeZ", kind: "num", unit: "mm", group: "tool" },
  { key: "stockTop", label: "wz.stockTop", kind: "num", unit: "mm", group: "tool" },
  {
    key: "coolant",
    label: "wz.coolant",
    kind: "select",
    options: [
      { value: "off", label: "wz.opt.off" },
      { value: "flood", label: "wz.opt.flood" },
      { value: "mist", label: "wz.opt.mist" },
    ],
    group: "tool",
  },
];

const isRect = (p: AnyParams) => p.shape === "rect";
const isCircle = (p: AnyParams) => p.shape === "circle";
const SHAPE: FieldDef = {
  key: "shape",
  label: "wz.shape",
  kind: "select",
  options: [
    { value: "rect", label: "wz.opt.rect" },
    { value: "circle", label: "wz.opt.circle" },
  ],
  group: "geom",
};
const CUT_DIR: FieldDef = {
  key: "cutDirection",
  label: "wz.cutDirection",
  kind: "select",
  options: [
    { value: "climb", label: "wz.opt.climb" },
    { value: "conventional", label: "wz.opt.conventional" },
  ],
  group: "cut",
};

const FIELDS: Record<WizardId, FieldDef[]> = {
  surfacing: [
    { key: "xMin", label: "wz.xMin", kind: "num", unit: "mm", group: "geom" },
    { key: "yMin", label: "wz.yMin", kind: "num", unit: "mm", group: "geom" },
    { key: "width", label: "wz.width", kind: "num", unit: "mm", group: "geom" },
    { key: "height", label: "wz.height", kind: "num", unit: "mm", group: "geom" },
    {
      key: "direction",
      label: "wz.direction",
      kind: "select",
      options: [
        { value: "x", label: "wz.opt.alongX" },
        { value: "y", label: "wz.opt.alongY" },
      ],
      group: "cut",
    },
    {
      key: "pattern",
      label: "wz.pattern",
      kind: "select",
      options: [
        { value: "zigzag", label: "wz.opt.zigzag" },
        { value: "oneway", label: "wz.opt.oneway" },
      ],
      group: "cut",
    },
    { key: "stepoverPercent", label: "wz.stepover", kind: "num", unit: "%", group: "cut" },
    { key: "depthPerPass", label: "wz.depthPerPass", kind: "num", unit: "mm", group: "cut" },
    { key: "totalDepth", label: "wz.totalDepth", kind: "num", unit: "mm", group: "cut" },
    { key: "finishDepth", label: "wz.finishDepth", kind: "num", unit: "mm", group: "cut" },
    ...COMMON_TOOL,
  ],
  pocket: [
    SHAPE,
    { key: "centerX", label: "wz.centerX", kind: "num", unit: "mm", group: "geom" },
    { key: "centerY", label: "wz.centerY", kind: "num", unit: "mm", group: "geom" },
    { key: "width", label: "wz.width", kind: "num", unit: "mm", group: "geom", show: isRect },
    { key: "height", label: "wz.height", kind: "num", unit: "mm", group: "geom", show: isRect },
    { key: "cornerRadius", label: "wz.cornerRadius", kind: "num", unit: "mm", group: "geom", show: isRect },
    { key: "diameter", label: "wz.diameter", kind: "num", unit: "mm", group: "geom", show: isCircle },
    {
      key: "strategy",
      label: "wz.strategy",
      kind: "select",
      options: [
        { value: "offset", label: "wz.opt.offset" },
        { value: "zigzag", label: "wz.opt.zigzag" },
      ],
      group: "cut",
    },
    {
      key: "entry",
      label: "wz.entry",
      kind: "select",
      options: [
        { value: "plunge", label: "wz.opt.plunge" },
        { value: "ramp", label: "wz.opt.ramp" },
      ],
      group: "cut",
    },
    { key: "stepoverPercent", label: "wz.stepover", kind: "num", unit: "%", group: "cut" },
    { key: "depthPerPass", label: "wz.depthPerPass", kind: "num", unit: "mm", group: "cut" },
    { key: "totalDepth", label: "wz.totalDepth", kind: "num", unit: "mm", group: "cut" },
    { key: "finishAllowance", label: "wz.finishAllowance", kind: "num", unit: "mm", group: "cut" },
    CUT_DIR,
    ...COMMON_TOOL,
  ],
  drilling: [
    {
      key: "pattern",
      label: "wz.pattern",
      kind: "select",
      options: [
        { value: "grid", label: "wz.opt.grid" },
        { value: "boltCircle", label: "wz.opt.boltCircle" },
      ],
      group: "geom",
    },
    { key: "originX", label: "wz.originX", kind: "num", unit: "mm", group: "geom", show: (p) => p.pattern === "grid" },
    { key: "originY", label: "wz.originY", kind: "num", unit: "mm", group: "geom", show: (p) => p.pattern === "grid" },
    { key: "cols", label: "wz.cols", kind: "num", step: 1, group: "geom", show: (p) => p.pattern === "grid" },
    { key: "rows", label: "wz.rows", kind: "num", step: 1, group: "geom", show: (p) => p.pattern === "grid" },
    { key: "spacingX", label: "wz.spacingX", kind: "num", unit: "mm", group: "geom", show: (p) => p.pattern === "grid" },
    { key: "spacingY", label: "wz.spacingY", kind: "num", unit: "mm", group: "geom", show: (p) => p.pattern === "grid" },
    { key: "centerX", label: "wz.centerX", kind: "num", unit: "mm", group: "geom", show: (p) => p.pattern === "boltCircle" },
    { key: "centerY", label: "wz.centerY", kind: "num", unit: "mm", group: "geom", show: (p) => p.pattern === "boltCircle" },
    { key: "radius", label: "wz.radius", kind: "num", unit: "mm", group: "geom", show: (p) => p.pattern === "boltCircle" },
    { key: "count", label: "wz.count", kind: "num", step: 1, group: "geom", show: (p) => p.pattern === "boltCircle" },
    { key: "startAngle", label: "wz.startAngle", kind: "num", unit: "°", group: "geom", show: (p) => p.pattern === "boltCircle" },
    { key: "depth", label: "wz.depth", kind: "num", unit: "mm", group: "cut" },
    { key: "drillFeed", label: "wz.drillFeed", kind: "num", unit: "mm/min", group: "cut" },
    { key: "peckDepth", label: "wz.peckDepth", kind: "num", unit: "mm", group: "cut" },
    {
      key: "peckRetract",
      label: "wz.peckRetract",
      kind: "select",
      options: [
        { value: "full", label: "wz.opt.full" },
        { value: "chipbreak", label: "wz.opt.chipbreak" },
      ],
      group: "cut",
    },
    { key: "dwell", label: "wz.dwell", kind: "num", unit: "s", group: "cut" },
    { key: "retractHeight", label: "wz.retractHeight", kind: "num", unit: "mm", group: "cut" },
    { key: "toolDiameter", label: "wz.toolDiameter", kind: "num", unit: "mm", group: "tool" },
    { key: "spindleRpm", label: "wz.spindleRpm", kind: "num", unit: "rpm", step: 100, group: "tool" },
    { key: "safeZ", label: "wz.safeZ", kind: "num", unit: "mm", group: "tool" },
    { key: "stockTop", label: "wz.stockTop", kind: "num", unit: "mm", group: "tool" },
  ],
  profile: [
    SHAPE,
    { key: "centerX", label: "wz.centerX", kind: "num", unit: "mm", group: "geom" },
    { key: "centerY", label: "wz.centerY", kind: "num", unit: "mm", group: "geom" },
    { key: "width", label: "wz.width", kind: "num", unit: "mm", group: "geom", show: isRect },
    { key: "height", label: "wz.height", kind: "num", unit: "mm", group: "geom", show: isRect },
    { key: "cornerRadius", label: "wz.cornerRadius", kind: "num", unit: "mm", group: "geom", show: isRect },
    { key: "diameter", label: "wz.diameter", kind: "num", unit: "mm", group: "geom", show: isCircle },
    {
      key: "side",
      label: "wz.side",
      kind: "select",
      options: [
        { value: "outside", label: "wz.opt.outside" },
        { value: "inside", label: "wz.opt.inside" },
        { value: "on", label: "wz.opt.on" },
      ],
      group: "cut",
    },
    { key: "depthPerPass", label: "wz.depthPerPass", kind: "num", unit: "mm", group: "cut" },
    { key: "totalDepth", label: "wz.totalDepth", kind: "num", unit: "mm", group: "cut" },
    CUT_DIR,
    { key: "tabs.count", label: "wz.tabCount", kind: "num", step: 1, group: "cut" },
    { key: "tabs.width", label: "wz.tabWidth", kind: "num", unit: "mm", group: "cut", show: (p) => ((p.tabs as { count: number })?.count ?? 0) > 0 },
    { key: "tabs.height", label: "wz.tabHeight", kind: "num", unit: "mm", group: "cut", show: (p) => ((p.tabs as { count: number })?.count ?? 0) > 0 },
    ...COMMON_TOOL,
  ],
};

const BASE = { spindleRpm: 12000, safeZ: 5, stockTop: 0, coolant: "off" as const };

const DEFAULTS: { surfacing: SurfacingParams; pocket: PocketParams; drilling: DrillParams; profile: ProfileParams } = {
  surfacing: {
    ...BASE,
    toolDiameter: 25,
    feedRate: 1500,
    plungeRate: 300,
    xMin: 0,
    yMin: 0,
    width: 150,
    height: 100,
    stepoverPercent: 70,
    depthPerPass: 0.5,
    totalDepth: 1,
    direction: "x",
    pattern: "zigzag",
    finishDepth: 0,
  },
  pocket: {
    ...BASE,
    toolDiameter: 6,
    feedRate: 1000,
    plungeRate: 250,
    shape: "rect",
    centerX: 40,
    centerY: 30,
    width: 60,
    height: 40,
    cornerRadius: 5,
    diameter: 40,
    stepoverPercent: 45,
    depthPerPass: 1.5,
    totalDepth: 6,
    strategy: "offset",
    entry: "ramp",
    finishAllowance: 0.2,
    cutDirection: "climb",
  },
  drilling: {
    ...BASE,
    pattern: "boltCircle",
    originX: 10,
    originY: 10,
    cols: 4,
    rows: 3,
    spacingX: 20,
    spacingY: 20,
    centerX: 50,
    centerY: 50,
    radius: 30,
    count: 8,
    startAngle: 0,
    depth: 8,
    drillFeed: 150,
    peckDepth: 2,
    peckRetract: "full",
    dwell: 0,
    retractHeight: 1,
    toolDiameter: 5,
  },
  profile: {
    ...BASE,
    toolDiameter: 3.175,
    feedRate: 900,
    plungeRate: 200,
    shape: "rect",
    centerX: 50,
    centerY: 40,
    width: 80,
    height: 60,
    cornerRadius: 8,
    diameter: 60,
    side: "outside",
    depthPerPass: 1.5,
    totalDepth: 6,
    cutDirection: "climb",
    tabs: { count: 4, width: 6, height: 1.5 },
  },
};

const GENERATORS: Record<WizardId, (p: AnyParams) => string> = {
  surfacing: (p) => generateSurfacing(p as unknown as SurfacingParams),
  pocket: (p) => generatePocket(p as unknown as PocketParams),
  drilling: (p) => generateDrilling(p as unknown as DrillParams),
  profile: (p) => generateProfile(p as unknown as ProfileParams),
};

const WIZ_KEY = "axion.wizards.v1";

function getPath(o: AnyParams, key: string): unknown {
  return key.split(".").reduce<unknown>((acc, k) => (acc && typeof acc === "object" ? (acc as AnyParams)[k] : undefined), o);
}
function setPath(o: AnyParams, key: string, v: unknown): AnyParams {
  const [head, ...rest] = key.split(".");
  if (!rest.length) return { ...o, [head]: v };
  return { ...o, [head]: setPath((o[head] as AnyParams) ?? {}, rest.join("."), v) };
}

const TABS: Array<{ id: WizardId; label: MsgKey; icon: typeof Layers }> = [
  { id: "surfacing", label: "wz.surfacing", icon: Layers },
  { id: "pocket", label: "wz.pocket", icon: Square },
  { id: "drilling", label: "wz.drilling", icon: CircleDot },
  { id: "profile", label: "wz.profile", icon: Scissors },
];

export function WizardsScreen() {
  const t = useT();
  const [tab, setTab] = useState<WizardId>("pocket");
  const [all, setAll] = useState<Record<WizardId, AnyParams>>(() => {
    const stored = loadJSON<Partial<Record<WizardId, AnyParams>>>(WIZ_KEY, {});
    const d = DEFAULTS as unknown as Record<WizardId, AnyParams>;
    return {
      surfacing: { ...d.surfacing, ...stored.surfacing },
      pocket: { ...d.pocket, ...stored.pocket },
      drilling: { ...d.drilling, ...stored.drilling },
      profile: { ...d.profile, ...stored.profile },
    };
  });
  const params = all[tab];
  const deferred = useDeferredValue(params);
  const busy = useStore((s) => isJobActive(s.progress));
  const loadProgramText = useStore((s) => s.loadProgramText);
  const setScreen = useStore((s) => s.setScreen);
  const notify = useStore((s) => s.notify);
  const [showCode, setShowCode] = useState(false);

  const update = (key: string, v: unknown) => {
    const next = { ...all, [tab]: setPath(all[tab], key, v) };
    setAll(next);
    saveJSON(WIZ_KEY, next);
  };

  const result = useMemo((): { code?: string; toolpath?: Toolpath; error?: string } => {
    try {
      const code = GENERATORS[tab](deferred);
      let toolpath: Toolpath | undefined;
      try {
        toolpath = interpret(code);
      } catch {
        /* preview unavailable */
      }
      return { code, toolpath };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [tab, deferred]);

  const fields = FIELDS[tab].filter((f) => !f.show || f.show(params));
  const groups: Array<{ id: FieldDef["group"]; label: MsgKey }> = [
    { id: "geom", label: "wz.g.geom" },
    { id: "cut", label: "wz.g.cut" },
    { id: "tool", label: "wz.g.tool" },
  ];

  const loadIntoJob = async () => {
    if (!result.code) return;
    await loadProgramText(`${tab}.nc`, result.code);
    notify("success", t("wz.loaded"));
    setScreen("run");
  };

  return (
    <div className="screen wizards-screen">
      <section className="panel wz-form" aria-label={t("nav.wizards")}>
        <div className="tabs" role="tablist" aria-label={t("nav.wizards")}>
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
              <Icon size={16} />
              {t(label)}
            </button>
          ))}
        </div>
        <div className="wz-fields">
          {groups.map((g) => {
            const fs = fields.filter((f) => f.group === g.id);
            if (!fs.length) return null;
            return (
              <FieldGroup key={g.id} title={t(g.label)}>
                {fs.map((f) => {
                  const v = getPath(params, f.key);
                  if (f.kind === "select")
                    return (
                      <SelectField
                        key={f.key}
                        label={t(f.label)}
                        value={String(v ?? f.options![0].value)}
                        options={f.options!.map((o) => ({ value: o.value, label: t(o.label) }))}
                        onChange={(nv) => update(f.key, nv)}
                      />
                    );
                  if (f.kind === "check") return <CheckField key={f.key} label={t(f.label)} checked={!!v} onChange={(nv) => update(f.key, nv)} />;
                  return (
                    <NumField
                      key={f.key}
                      label={t(f.label)}
                      value={Number(v ?? 0)}
                      unit={f.unit}
                      step={f.step ?? "any"}
                      onChange={(nv) => update(f.key, f.step === 1 ? Math.round(nv) : nv)}
                    />
                  );
                })}
              </FieldGroup>
            );
          })}
        </div>
        <div className="wz-actions">
          <button
            className="btn ghost"
            onClick={() => {
              const next = { ...all, [tab]: (DEFAULTS as unknown as Record<WizardId, AnyParams>)[tab] };
              setAll(next);
              saveJSON(WIZ_KEY, next);
            }}
          >
            {t("wz.reset")}
          </button>
          <div className="spacer" />
          <button className="btn" disabled={!result.code} onClick={() => result.code && downloadText(`${tab}.nc`, result.code)} aria-label={t("wz.download")}>
            <Download size={16} />
            {t("wz.download")}
          </button>
          <button className="btn primary" disabled={!result.code || busy} onClick={() => void loadIntoJob()} aria-label={t("wz.load")}>
            <FileInput size={16} />
            {t("wz.load")}
          </button>
        </div>
      </section>
      <div className="wz-preview">
        {result.error ? (
          <div className="banner error inline" role="alert">
            <AlertTriangle size={18} />
            <div className="banner-text">
              <strong>{t("wz.invalid")}</strong>
              <span>{result.error}</span>
            </div>
          </div>
        ) : (
          <div className="wz-summary">
            <span className="chip">{t("file.lines", { n: result.code?.split("\n").length ?? 0 })}</span>
            {result.toolpath && (
              <>
                <span className="chip">
                  {t("stats.est")}: {fmtDuration(result.toolpath.stats.estimatedSeconds)}
                </span>
                <span className="chip">
                  {(result.toolpath.stats.bounds.max.x - result.toolpath.stats.bounds.min.x).toFixed(1)} ×{" "}
                  {(result.toolpath.stats.bounds.max.y - result.toolpath.stats.bounds.min.y).toFixed(1)} mm
                </span>
              </>
            )}
            <div className="spacer" />
            <button className={`chip toggle${showCode ? " on" : ""}`} aria-pressed={showCode} onClick={() => setShowCode(!showCode)}>
              {t("wz.showCode")}
            </button>
          </div>
        )}
        <div className="wz-view">
          <Viewer3D toolpath={result.toolpath ?? null} label={t("wz.preview")} />
          {showCode && result.code && (
            <pre className="wz-code" aria-label={t("wz.code")}>
              {result.code
                .split("\n")
                .slice(0, 400)
                .map((l, i) => (
                  <div key={i}>{highlightLine(l)}</div>
                ))}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
