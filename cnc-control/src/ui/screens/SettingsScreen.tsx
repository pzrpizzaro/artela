import { useMemo, useState } from "react";
import { Download, RefreshCw, Search, Upload as UploadIcon, Save, RotateCcw } from "lucide-react";
import type { ControllerSetting } from "../../core/types";
import { canManual, DEFAULT_PREFS, useStore } from "../store";
import { useT } from "../i18n";
import { NumField, SelectField, CheckField, FieldGroup } from "../components/Form";
import { JOG_STEPS } from "../jog";
import { downloadText } from "../util";
import { confirmDialog } from "../dialogs";

function ControllerSettings() {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  const connected = useStore((s) => s.connected);
  const enabled = useStore((s) => canManual(s));
  const caps = useStore((s) => s.info?.capabilities);
  const act = useStore((s) => s.act);
  const notify = useStore((s) => s.notify);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [writing, setWriting] = useState(false);

  const read = async () => {
    setLoading(true);
    await act(async (c) => {
      const s = await c.readSettings();
      setSettings(s);
      setEdits({});
    });
    setLoading(false);
  };

  const changed = Object.entries(edits).filter(([k, v]) => settings.find((s) => s.key === k)?.value !== v);

  const write = async () => {
    if (!changed.length) return;
    const ok = await confirmDialog({
      title: t("set.writeTitle"),
      message: t("set.writeMsg", { n: changed.length }) + "\n" + changed.map(([k, v]) => `${k}=${v}`).join(", "),
      okLabel: t("set.write"),
    });
    if (!ok) return;
    setWriting(true);
    let n = 0;
    await act(async (c) => {
      for (const [k, v] of changed) {
        await c.writeSetting(k, v);
        n++;
      }
    });
    setWriting(false);
    if (n) notify("success", t("set.written", { n }));
    setSettings(settings.map((s) => (edits[s.key] !== undefined ? { ...s, value: edits[s.key] } : s)));
    setEdits({});
  };

  const groups = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const map = new Map<string, ControllerSetting[]>();
    for (const s of settings) {
      if (ql && !`${s.key} ${s.description ?? ""} ${s.group ?? ""}`.toLowerCase().includes(ql)) continue;
      const g = s.group || t("set.general");
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(s);
    }
    return [...map.entries()];
  }, [settings, q, t]);

  return (
    <section className="panel ctrl-settings" aria-label={t("set.controller")}>
      <header className="panel-head">
        <h2>{t("set.controller")}</h2>
        <div className="con-tools">
          <label className="search">
            <Search size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("set.search")} aria-label={t("set.search")} />
          </label>
          <button className="btn sm" disabled={!connected || loading || caps?.settings === false} onClick={() => void read()} aria-label={t("set.read")}>
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            {t("set.read")}
          </button>
          <button
            className="btn sm"
            disabled={!settings.length}
            onClick={() => downloadText("controller-settings.txt", settings.map((s) => `${s.key}=${s.value}`).join("\n"))}
            aria-label={t("set.backup")}
          >
            <Download size={14} />
            {t("set.backup")}
          </button>
          <button className="btn sm primary" disabled={!enabled || !changed.length || writing} onClick={() => void write()} aria-label={t("set.write")}>
            <Save size={14} />
            {t("set.write")} {changed.length ? `(${changed.length})` : ""}
          </button>
        </div>
      </header>
      {!settings.length ? (
        <div className="empty-state">
          <p>{connected ? t("set.emptyConnected") : t("set.emptyDisconnected")}</p>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table settings-table">
            <thead>
              <tr>
                <th>{t("set.key")}</th>
                <th>{t("set.description")}</th>
                <th>{t("set.value")}</th>
                <th>{t("set.units")}</th>
              </tr>
            </thead>
            {groups.map(([g, items]) => (
              <tbody key={g}>
                <tr className="group-row">
                  <th colSpan={4}>{g}</th>
                </tr>
                {items.map((s) => {
                  const v = edits[s.key] ?? s.value;
                  const dirty = v !== s.value;
                  return (
                    <tr key={s.key} className={dirty ? "dirty" : ""}>
                      <td className="mono key">{s.key}</td>
                      <td className="desc">{s.description ?? ""}</td>
                      <td>
                        <input
                          className="input sm mono"
                          value={v}
                          aria-label={`${s.key} ${s.description ?? ""}`}
                          onChange={(e) => setEdits((ed) => ({ ...ed, [s.key]: e.target.value }))}
                        />
                      </td>
                      <td className="muted">{s.units ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </section>
  );
}

function AppSettings() {
  const t = useT();
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);

  const exportAll = () => {
    const data: Record<string, unknown> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith("axion.")) data[k] = JSON.parse(localStorage.getItem(k) ?? "null");
    }
    downloadText("axion-config.json", JSON.stringify(data, null, 2), "application/json");
  };
  const importAll = (f: File) => {
    void f.text().then((txt) => {
      try {
        const data = JSON.parse(txt) as Record<string, unknown>;
        for (const [k, v] of Object.entries(data)) if (k.startsWith("axion.")) localStorage.setItem(k, JSON.stringify(v));
        location.reload();
      } catch (e) {
        useStore.getState().notify("error", e instanceof Error ? e.message : String(e));
      }
    });
  };

  return (
    <section className="panel app-settings" aria-label={t("set.app")}>
      <header className="panel-head">
        <h2>{t("set.app")}</h2>
      </header>
      <FieldGroup title={t("set.display")}>
        <SelectField
          label={t("set.language")}
          value={prefs.lang}
          options={[
            { value: "ro", label: "Română" },
            { value: "en", label: "English" },
          ]}
          onChange={(v) => setPrefs({ lang: v })}
        />
        <SelectField
          label={t("set.theme")}
          value={prefs.theme}
          options={[
            { value: "dark", label: t("set.dark") },
            { value: "light", label: t("set.light") },
          ]}
          onChange={(v) => setPrefs({ theme: v })}
        />
        <SelectField
          label={t("set.units")}
          value={prefs.units}
          options={[
            { value: "mm", label: "mm" },
            { value: "inch", label: "inch" },
          ]}
          onChange={(v) => setPrefs({ units: v })}
        />
      </FieldGroup>
      <FieldGroup title={t("set.jogging")}>
        <SelectField
          label={t("jog.step")}
          value={String(prefs.jogStep)}
          options={[...JOG_STEPS.map((s) => ({ value: String(s), label: `${s} mm` })), { value: "0", label: t("jog.continuous") }]}
          onChange={(v) => setPrefs({ jogStep: Number(v) })}
        />
        <NumField label={t("jog.feed")} value={prefs.jogFeed} unit="mm/min" min={1} onChange={(v) => setPrefs({ jogFeed: v })} />
        <CheckField label={t("jog.keyboard")} checked={prefs.keyboardJog} onChange={(v) => setPrefs({ keyboardJog: v })} />
        <CheckField label={t("jog.gamepad")} checked={prefs.gamepad} onChange={(v) => setPrefs({ gamepad: v })} />
      </FieldGroup>
      <FieldGroup title={t("set.machine")}>
        <NumField label={t("set.safeZ")} value={prefs.safeZ} unit="mm" onChange={(v) => setPrefs({ safeZ: v })} />
        <NumField label={t("set.poll")} value={prefs.pollMs} unit="ms" min={50} step={50} onChange={(v) => setPrefs({ pollMs: v })} hint={t("set.pollHint")} />
        <NumField label={t("set.rpm")} value={prefs.spindleRpm} unit="rpm" step={100} onChange={(v) => setPrefs({ spindleRpm: v })} />
        <CheckField label={t("set.confirmStop")} checked={prefs.confirmStop} onChange={(v) => setPrefs({ confirmStop: v })} />
      </FieldGroup>
      <div className="btn-row">
        <button className="btn sm" onClick={exportAll} aria-label={t("set.export")}>
          <Download size={14} />
          {t("set.export")}
        </button>
        <label className="btn sm">
          <UploadIcon size={14} />
          {t("set.import")}
          <input type="file" accept=".json" hidden onChange={(e) => e.target.files?.[0] && importAll(e.target.files[0])} />
        </label>
        <div className="spacer" />
        <button className="btn sm ghost" onClick={() => setPrefs({ ...DEFAULT_PREFS, lang: prefs.lang })} aria-label={t("set.resetPrefs")}>
          <RotateCcw size={14} />
          {t("set.resetPrefs")}
        </button>
      </div>
    </section>
  );
}

export function SettingsScreen() {
  return (
    <div className="screen settings-screen">
      <ControllerSettings />
      <AppSettings />
    </div>
  );
}
