import { useState } from "react";
import {
  ArrowDownToDot,
  ArrowUpToLine,
  Copy,
  Crosshair,
  Drill,
  Fan,
  Flame,
  Gauge,
  House,
  Lightbulb,
  Pencil,
  Play,
  Plus,
  Ruler,
  Save,
  Square,
  SquareParking,
  Target,
  Trash2,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { DEFAULT_MACROS, expandMacro, type Macro, type MacroVar } from "../../core/wizards";
import { canManual, useStore } from "../store";
import { useT } from "../i18n";
import { promptDialog, confirmDialog } from "../dialogs";
import { sendMdi } from "../actions";
import { loadJSON, saveJSON } from "../util";

const MACROS_KEY = "axion.macros.v1";

export function loadUserMacros(): Macro[] {
  return loadJSON<Macro[]>(MACROS_KEY, []);
}

export const MACRO_ICONS: Record<string, LucideIcon> = {
  "arrow-up-to-line": ArrowUpToLine,
  crosshair: Crosshair,
  "parking-square": SquareParking,
  "square-parking": SquareParking,
  wrench: Wrench,
  "arrow-down-to-dot": ArrowDownToDot,
  flame: Flame,
  square: Square,
  home: House,
  house: House,
  zap: Zap,
  drill: Drill,
  fan: Fan,
  lightbulb: Lightbulb,
  target: Target,
  ruler: Ruler,
  gauge: Gauge,
};

function iconFor(name?: string): LucideIcon {
  return (name && MACRO_ICONS[name]) || Zap;
}

export async function runMacro(m: Macro, lang: "ro" | "en"): Promise<void> {
  let vars: Record<string, number> = {};
  if (m.vars?.length) {
    const r = await promptDialog({
      title: m.name,
      message: m.description,
      okLabel: lang === "ro" ? "Rulează" : "Run",
      fields: m.vars.map((v) => ({ name: v.name, label: v.label, value: String(v.default), type: "number" })),
    });
    if (!r) return;
    vars = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, parseFloat(v)]));
  }
  let lines: string[];
  try {
    lines = expandMacro(m, vars);
  } catch (e) {
    useStore.getState().notify("error", e instanceof Error ? e.message : String(e));
    return;
  }
  for (const l of lines) {
    if (!(await sendMdi(l))) break;
  }
}

interface Draft {
  id: string;
  name: string;
  description: string;
  icon: string;
  code: string;
  vars: string;
}

function toDraft(m?: Macro): Draft {
  return {
    id: m?.id ?? `user-${Date.now()}`,
    name: m?.name ?? "",
    description: m?.description ?? "",
    icon: m?.icon ?? "zap",
    code: (m?.lines ?? ["G0 Z${safeZ}"]).join("\n"),
    vars: (m?.vars ?? [{ name: "safeZ", label: "Safe Z", default: 10 }]).map((v) => `${v.name}|${v.label}|${v.default}`).join("\n"),
  };
}

function fromDraft(d: Draft): Macro {
  const vars: MacroVar[] = d.vars
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [name, label, def] = l.split("|").map((s) => s.trim());
      return { name, label: label || name, default: parseFloat(def) || 0 };
    })
    .filter((v) => /^[A-Za-z_]\w*$/.test(v.name));
  return {
    id: d.id,
    name: d.name.trim() || "Macro",
    description: d.description.trim(),
    icon: d.icon.trim() || undefined,
    lines: d.code.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim()),
    vars,
  };
}

export function MacrosScreen() {
  const t = useT();
  const lang = useStore((s) => s.prefs.lang);
  const enabled = useStore((s) => canManual(s));
  const [user, setUser] = useState<Macro[]>(loadUserMacros);
  const [draft, setDraft] = useState<Draft | null>(null);

  const persist = (list: Macro[]) => {
    setUser(list);
    saveJSON(MACROS_KEY, list);
  };

  const save = () => {
    if (!draft) return;
    const m = fromDraft(draft);
    const exists = user.some((u) => u.id === m.id);
    persist(exists ? user.map((u) => (u.id === m.id ? m : u)) : [...user, m]);
    setDraft(null);
  };

  const remove = async (m: Macro) => {
    if (await confirmDialog({ title: t("mac.deleteTitle"), message: t("mac.deleteMsg", { name: m.name }), danger: true, okLabel: t("common.delete") }))
      persist(user.filter((u) => u.id !== m.id));
  };

  const card = (m: Macro, builtin: boolean) => {
    const Icon = iconFor(m.icon);
    return (
      <div key={m.id} className={`macro-card${builtin ? " builtin" : ""}`}>
        <button className="macro-run" disabled={!enabled} onClick={() => void runMacro(m, lang)} aria-label={`${t("mac.run")} ${m.name}`}>
          <span className="macro-icon">
            <Icon size={24} />
          </span>
          <span className="macro-name">{m.name}</span>
          <span className="macro-desc">{m.description}</span>
          {m.vars?.length ? <span className="macro-vars">{m.vars.map((v) => v.name).join(", ")}</span> : null}
          <span className="macro-play">
            <Play size={14} />
          </span>
        </button>
        <div className="macro-tools">
          {builtin ? (
            <button className="icon-btn xs" onClick={() => setDraft(toDraft({ ...m, id: `user-${Date.now()}`, name: `${m.name} (copy)` }))} aria-label={`${t("mac.duplicate")} ${m.name}`} title={t("mac.duplicate")}>
              <Copy size={13} />
            </button>
          ) : (
            <>
              <button className="icon-btn xs" onClick={() => setDraft(toDraft(m))} aria-label={`${t("common.edit")} ${m.name}`} title={t("common.edit")}>
                <Pencil size={13} />
              </button>
              <button className="icon-btn xs danger" onClick={() => void remove(m)} aria-label={`${t("common.delete")} ${m.name}`} title={t("common.delete")}>
                <Trash2 size={13} />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={`screen macros-screen${draft ? " editing" : ""}`}>
      <div className="macros-main">
        <section className="panel" aria-label={t("mac.builtin")}>
          <header className="panel-head">
            <h2>{t("mac.builtin")}</h2>
          </header>
          <div className="macro-grid">{DEFAULT_MACROS.map((m) => card(m, true))}</div>
        </section>
        <section className="panel" aria-label={t("mac.user")}>
          <header className="panel-head">
            <h2>{t("mac.user")}</h2>
            <button className="btn sm primary" onClick={() => setDraft(toDraft())} aria-label={t("mac.new")}>
              <Plus size={14} />
              {t("mac.new")}
            </button>
          </header>
          {user.length ? <div className="macro-grid">{user.map((m) => card(m, false))}</div> : <p className="muted">{t("mac.none")}</p>}
        </section>
      </div>
      {draft && (
        <section className="panel macro-editor" aria-label={t("mac.editor")}>
          <header className="panel-head">
            <h2>{t("mac.editor")}</h2>
            <button className="icon-btn sm" onClick={() => setDraft(null)} aria-label={t("common.close")}>
              <X size={16} />
            </button>
          </header>
          <label className="form-row">
            <span>{t("mac.name")}</span>
            <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label={t("mac.name")} />
          </label>
          <label className="form-row">
            <span>{t("mac.description")}</span>
            <input className="input" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} aria-label={t("mac.description")} />
          </label>
          <label className="form-row">
            <span>{t("mac.icon")}</span>
            <input className="input" value={draft.icon} onChange={(e) => setDraft({ ...draft, icon: e.target.value })} aria-label={t("mac.icon")} placeholder={Object.keys(MACRO_ICONS).slice(0, 6).join(", ") + "…"} />
          </label>
          <label className="form-row">
            <span>{t("mac.code")}</span>
            <textarea className="input code" rows={9} value={draft.code} spellCheck={false} onChange={(e) => setDraft({ ...draft, code: e.target.value })} aria-label={t("mac.code")} />
          </label>
          <label className="form-row">
            <span>{t("mac.vars")}</span>
            <textarea className="input code" rows={4} value={draft.vars} spellCheck={false} onChange={(e) => setDraft({ ...draft, vars: e.target.value })} aria-label={t("mac.vars")} placeholder="safeZ|Safe Z|10" />
          </label>
          <p className="muted small">{t("mac.help")}</p>
          <div className="btn-row">
            <button className="btn" onClick={() => setDraft(null)}>
              {t("common.cancel")}
            </button>
            <button className="btn primary" onClick={save} aria-label={t("common.save")}>
              <Save size={14} />
              {t("common.save")}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
