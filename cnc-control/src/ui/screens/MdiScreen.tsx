import { useRef, useState, type KeyboardEvent } from "react";
import { CornerDownLeft } from "lucide-react";
import { isJobActive, useStore } from "../store";
import { useT } from "../i18n";
import { sendMdi } from "../actions";
import { ConsolePanel } from "../components/Console";
import { Dro } from "../components/Dro";
import { loadJSON, saveJSON } from "../util";

const HISTORY_KEY = "axion.mdiHistory.v1";
const HISTORY_MAX = 100;

const QUICK: Array<{ cmd: string; key: string }> = [
  { cmd: "$H", key: "mdi.q.home" },
  { cmd: "$X", key: "mdi.q.unlock" },
  { cmd: "G28", key: "mdi.q.g28" },
  { cmd: "$$", key: "mdi.q.settings" },
  { cmd: "$#", key: "mdi.q.offsets" },
  { cmd: "$G", key: "mdi.q.modal" },
  { cmd: "$I", key: "mdi.q.info" },
  { cmd: "?", key: "mdi.q.status" },
];

export function MdiInput() {
  const t = useT();
  const [value, setValue] = useState("");
  const [history, setHistory] = useState<string[]>(() => loadJSON<string[]>(HISTORY_KEY, []));
  const idx = useRef(-1);
  const connected = useStore((s) => s.connected);
  const busy = useStore((s) => isJobActive(s.progress));

  const submit = async (cmd = value) => {
    const c = cmd.trim();
    if (!c) return;
    const lines = c.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const next = [c, ...history.filter((h) => h !== c)].slice(0, HISTORY_MAX);
    setHistory(next);
    saveJSON(HISTORY_KEY, next);
    idx.current = -1;
    setValue("");
    for (const l of lines) {
      if (!(await sendMdi(l))) break;
    }
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void submit();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (idx.current < history.length - 1) {
        idx.current++;
        setValue(history[idx.current]);
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (idx.current > 0) {
        idx.current--;
        setValue(history[idx.current]);
      } else {
        idx.current = -1;
        setValue("");
      }
    }
  };

  return (
    <section className="panel mdi" aria-label={t("mdi.title")}>
      <header className="panel-head">
        <h2>{t("mdi.title")}</h2>
        <span className="muted small">{t("mdi.hint")}</span>
      </header>
      <div className="mdi-input-row">
        <span className="mdi-prompt">&gt;</span>
        <input
          className="input mdi-input"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            idx.current = -1;
          }}
          onKeyDown={onKey}
          placeholder="G0 X10 Y10"
          aria-label={t("mdi.command")}
          spellCheck={false}
          autoComplete="off"
          disabled={!connected || busy}
        />
        <button className="btn primary" onClick={() => void submit()} disabled={!connected || busy || !value.trim()} aria-label={t("mdi.send")}>
          <CornerDownLeft size={16} />
          {t("mdi.send")}
        </button>
      </div>
      <div className="quick-grid">
        {QUICK.map((q) => (
          <button key={q.cmd} className="btn quick" disabled={!connected || busy} onClick={() => void submit(q.cmd)} aria-label={`${q.cmd} ${t(q.key as "mdi.q.home")}`}>
            <code>{q.cmd}</code>
            <small>{t(q.key as "mdi.q.home")}</small>
          </button>
        ))}
      </div>
      {history.length > 0 && (
        <div className="history">
          <div className="field-label">{t("mdi.history")}</div>
          <div className="history-list">
            {history.slice(0, 12).map((h, i) => (
              <button key={i} className="chip" onClick={() => setValue(h)} title={t("mdi.recall")}>
                {h}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function MdiScreen() {
  return (
    <div className="screen mdi-screen">
      <div className="mdi-left">
        <MdiInput />
        <Dro compact />
      </div>
      <ConsolePanel />
    </div>
  );
}
