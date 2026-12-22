import { Globe, Keyboard, Languages, Loader2, Moon, Plug, PlugZap, Cpu, Sun, Unplug, Usb, Gamepad2 } from "lucide-react";
import type { ReactNode } from "react";
import type { MachineStatus, TransportKind } from "../../core/types";
import { FIRMWARES } from "../../core/controllers";
import { isWebSerialSupported } from "../../core/transports";
import { useStore } from "../store";
import { useT } from "../i18n";
import { emergencyStop } from "../actions";
import { Logo } from "./Logo";

export const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 250000, 500000, 921600, 1000000];

export function statusClass(s: MachineStatus): string {
  switch (s) {
    case "Idle":
      return "st-idle";
    case "Run":
    case "Jog":
    case "Home":
      return "st-run";
    case "Hold":
    case "Door":
    case "Tool":
      return "st-hold";
    case "Alarm":
      return "st-alarm";
    case "Check":
      return "st-check";
    case "Connecting":
      return "st-connecting";
    default:
      return "st-off";
  }
}

export function StatusPill() {
  const t = useT();
  const status = useStore((s) => s.machine.status);
  const sub = useStore((s) => s.machine.subState);
  return (
    <div className={`status-pill ${statusClass(status)}`} role="status" aria-live="polite" aria-label={t("status.label")} data-status={status}>
      <span className="dot" />
      <span className="status-text">
        {t(`status.${status}` as "status.Idle")}
        {sub !== undefined && (status === "Hold" || status === "Door") ? `:${sub}` : ""}
      </span>
    </div>
  );
}

export function ConnectionPanel() {
  const t = useT();
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const connected = useStore((s) => s.connected);
  const connecting = useStore((s) => s.connecting);
  const info = useStore((s) => s.info);
  const connect = useStore((s) => s.connect);
  const disconnect = useStore((s) => s.disconnect);
  const serialOk = isWebSerialSupported();
  const locked = connected || connecting;
  const sim = prefs.transport === "simulator";

  const transports: Array<{ id: TransportKind; label: string; icon: ReactNode; disabled?: boolean }> = [
    { id: "serial", label: t("conn.serial"), icon: <Usb size={14} />, disabled: !serialOk },
    { id: "websocket", label: t("conn.network"), icon: <Globe size={14} /> },
    { id: "simulator", label: t("conn.simulator"), icon: <Cpu size={14} /> },
  ];

  return (
    <div className="conn" role="group" aria-label={t("conn.title")}>
      <div className="seg conn-transport" role="radiogroup" aria-label={t("conn.transport")}>
        {transports.map((tr) => (
          <button
            key={tr.id}
            role="radio"
            aria-checked={prefs.transport === tr.id}
            className={prefs.transport === tr.id ? "on" : ""}
            disabled={locked || tr.disabled}
            title={tr.disabled ? t("conn.serialUnsupported") : tr.label}
            onClick={() => setPrefs({ transport: tr.id })}
          >
            {tr.icon}
            <span className="hide-narrow">{tr.label}</span>
          </button>
        ))}
      </div>
      <select
        className="select"
        aria-label={t("conn.firmware")}
        value={sim ? "grbl" : prefs.firmware}
        disabled={locked || sim}
        onChange={(e) => {
          const fw = FIRMWARES.find((f) => f.type === e.target.value);
          setPrefs({ firmware: e.target.value as typeof prefs.firmware, ...(fw ? { baud: fw.defaultBaud } : {}) });
        }}
        title={FIRMWARES.find((f) => f.type === prefs.firmware)?.description}
      >
        {FIRMWARES.map((f) => (
          <option key={f.type} value={f.type}>
            {f.label}
          </option>
        ))}
      </select>
      {prefs.transport === "serial" && (
        <select
          className="select baud"
          aria-label={t("conn.baud")}
          value={prefs.baud}
          disabled={locked}
          onChange={(e) => setPrefs({ baud: Number(e.target.value) })}
        >
          {BAUD_RATES.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      )}
      {prefs.transport === "websocket" && (
        <input
          className="input url"
          aria-label={t("conn.url")}
          value={prefs.wsUrl}
          disabled={locked}
          spellCheck={false}
          onChange={(e) => setPrefs({ wsUrl: e.target.value })}
          placeholder="ws://192.168.1.50:81"
        />
      )}
      {connected ? (
        <button className="btn conn-btn connected" onClick={() => void disconnect()} aria-label={t("conn.disconnect")}>
          <Unplug size={16} />
          <span>{t("conn.disconnect")}</span>
        </button>
      ) : (
        <button
          className="btn conn-btn primary"
          onClick={() => void connect()}
          disabled={connecting || (prefs.transport === "serial" && !serialOk)}
          aria-label={t("conn.connect")}
        >
          {connecting ? <Loader2 size={16} className="spin" /> : <Plug size={16} />}
          <span>{connecting ? t("conn.connecting") : t("conn.connect")}</span>
        </button>
      )}
      {connected && info && (
        <span className="fw-info" title={info.info}>
          <PlugZap size={13} /> {info.type} {info.version}
        </span>
      )}
    </div>
  );
}

export function TopBar() {
  const t = useT();
  const prefs = useStore((s) => s.prefs);
  const setPrefs = useStore((s) => s.setPrefs);
  const connected = useStore((s) => s.connected);
  const setShortcutsOpen = useStore((s) => s.setShortcutsOpen);
  const status = useStore((s) => s.machine.status);
  const act = useStore((s) => s.act);

  return (
    <header className="topbar">
      <div className="brand">
        <Logo size={30} />
        <div className="brand-text">
          <strong>Axion</strong>
          <span>CNC</span>
        </div>
      </div>
      <ConnectionPanel />
      <div className="topbar-spacer" />
      <StatusPill />
      {prefs.keyboardJog && (
        <span className="kbd-indicator" title={t("jog.keyboardHint")} aria-label={t("jog.keyboardOn")}>
          <Keyboard size={14} /> {t("jog.kbd")}
        </span>
      )}
      {prefs.gamepad && (
        <span className="kbd-indicator" aria-label={t("jog.gamepadOn")}>
          <Gamepad2 size={14} />
        </span>
      )}
      <div className="top-actions">
        <button
          className="icon-btn"
          onClick={() => setPrefs({ lang: prefs.lang === "ro" ? "en" : "ro" })}
          aria-label={t("top.language")}
          title={t("top.language")}
        >
          <Languages size={18} />
          <span className="lang-code">{prefs.lang.toUpperCase()}</span>
        </button>
        <button
          className="icon-btn"
          onClick={() => setPrefs({ theme: prefs.theme === "dark" ? "light" : "dark" })}
          aria-label={t("top.theme")}
          title={t("top.theme")}
        >
          {prefs.theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button className="icon-btn" onClick={() => setShortcutsOpen(true)} aria-label={t("top.shortcuts")} title={`${t("top.shortcuts")} (?)`}>
          <span className="qmark">?</span>
        </button>
      </div>
      {status === "Alarm" || status === "Door" ? (
        <button className="estop reset" onClick={() => void act((c) => c.softReset())} aria-label={t("top.reset")} disabled={!connected}>
          <span className="estop-ring" />
          <span className="estop-label">RESET</span>
        </button>
      ) : (
        <button className="estop" onClick={() => void emergencyStop()} aria-label={t("top.estop")} title={t("top.estopHint")}>
          <span className="estop-ring" />
          <span className="estop-label">E-STOP</span>
        </button>
      )}
    </header>
  );
}
