import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, ArrowDownToLine, Filter, Search } from "lucide-react";
import type { ConsoleEntry } from "../../core/types";
import { useStore } from "../store";
import { useT } from "../i18n";
import { VirtualList, type VirtualListHandle } from "./VirtualList";
import { fmtTime } from "../util";

export function isStatusReport(e: ConsoleEntry): boolean {
  const s = e.text.trim();
  if (e.direction === "tx") return s === "?" || s === "M114" || s === "M27" || /^\{\s*"?sr"?\s*:/.test(s);
  if (e.direction === "rx") return (s.startsWith("<") && s.endsWith(">")) || /^\{\s*"?sr"?\s*:/.test(s) || /^X:-?[\d.]+ Y:/.test(s);
  return false;
}

const ARROW: Record<ConsoleEntry["direction"], string> = { tx: "›", rx: "‹", info: "i", warn: "!", error: "✕" };

export function ConsolePanel({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const entries = useStore((s) => s.console);
  const hide = useStore((s) => s.prefs.hideStatusReports);
  const autoscroll = useStore((s) => s.prefs.autoscroll);
  const setPrefs = useStore((s) => s.setPrefs);
  const clear = useStore((s) => s.clearConsole);
  const [q, setQ] = useState("");
  const list = useRef<VirtualListHandle>(null);

  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return entries.filter((e) => (!hide || !isStatusReport(e)) && (!ql || e.text.toLowerCase().includes(ql)));
  }, [entries, hide, q]);

  useEffect(() => {
    if (autoscroll) list.current?.scrollToBottom();
  }, [rows, autoscroll]);

  return (
    <section className={`panel console${compact ? " compact" : ""}`} aria-label={t("con.title")}>
      <header className="panel-head">
        <h2>{t("con.title")}</h2>
        <div className="con-tools">
          <label className="search">
            <Search size={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("con.search")} aria-label={t("con.search")} />
          </label>
          <button
            className={`chip toggle${hide ? " on" : ""}`}
            aria-pressed={hide}
            onClick={() => setPrefs({ hideStatusReports: !hide })}
            aria-label={t("con.hideStatus")}
            title={t("con.hideStatus")}
          >
            <Filter size={13} />
            {t("con.hideStatusShort")}
          </button>
          <button
            className={`chip toggle${autoscroll ? " on" : ""}`}
            aria-pressed={autoscroll}
            onClick={() => setPrefs({ autoscroll: !autoscroll })}
            aria-label={t("con.autoscroll")}
            title={t("con.autoscroll")}
          >
            <ArrowDownToLine size={13} />
            {t("con.autoscrollShort")}
          </button>
          <button className="icon-btn sm" onClick={clear} aria-label={t("con.clear")} title={t("con.clear")}>
            <Trash2 size={15} />
          </button>
        </div>
      </header>
      <VirtualList
        ref={list}
        className="console-list"
        count={rows.length}
        rowHeight={20}
        fallbackHeight={400}
        ariaLabel={t("con.log")}
        role="log"
        renderRow={(i) => {
          const e = rows[i];
          return (
            <div className={`con-line ${e.direction}`}>
              <span className="con-time">{fmtTime(e.time)}</span>
              <span className="con-dir">{ARROW[e.direction]}</span>
              <span className="con-text">{e.text}</span>
            </div>
          );
        }}
      />
      {rows.length === 0 && <div className="con-empty muted">{t("con.empty")}</div>}
    </section>
  );
}
