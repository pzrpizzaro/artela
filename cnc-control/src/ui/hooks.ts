/** Global keyboard shortcuts, keyboard jogging and gamepad jogging. */
import { useEffect } from "react";
import { isJobActive, useStore } from "./store";
import { cycleStart, feedHold, stopJob } from "./actions";
import { JOG_STEPS, jogPress, jogRelease, type JogDir } from "./jog";
import { isEditableTarget } from "./util";
import { useDialogs } from "./dialogs";
import { SCREENS } from "./components/Sidebar";

export const OPEN_FILE_EVENT = "axion:open-file";

const JOG_KEYS: Record<string, JogDir> = {
  ArrowLeft: { x: -1 },
  ArrowRight: { x: 1 },
  ArrowUp: { y: 1 },
  ArrowDown: { y: -1 },
  PageUp: { z: 1 },
  PageDown: { z: -1 },
};

const STEP_CYCLE = [...JOG_STEPS, 0];

export function useGlobalShortcuts(): void {
  useEffect(() => {
    const held = new Set<string>();

    const onDown = (e: KeyboardEvent) => {
      const s = useStore.getState();
      const dialogOpen = !!useDialogs.getState().current || s.shortcutsOpen || s.toolChange !== null;
      const editable = isEditableTarget(e.target);

      if (e.key === "Escape") {
        if (s.shortcutsOpen) {
          s.setShortcutsOpen(false);
          return;
        }
        if (useDialogs.getState().current) {
          useDialogs.getState().close(null);
          return;
        }
        if (editable) return;
        if (isJobActive(s.progress) || s.machine.status === "Run") {
          e.preventDefault();
          void stopJob(true);
        } else if (s.machine.status === "Jog") {
          void s.act((c) => c.jogCancel(), { quiet: true });
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (!dialogOpen) void cycleStart();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "o" || e.key === "O")) {
        e.preventDefault();
        window.dispatchEvent(new Event(OPEN_FILE_EVENT));
        return;
      }
      if (/^F[1-8]$/.test(e.key) && !e.ctrlKey && !e.altKey) {
        const idx = Number(e.key.slice(1)) - 1;
        e.preventDefault();
        s.setScreen(SCREENS[idx].id);
        return;
      }

      if (editable || dialogOpen || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === " ") {
        e.preventDefault();
        void feedHold();
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        s.setShortcutsOpen(true);
        return;
      }
      if (e.key === "k" || e.key === "K") {
        s.setPrefs({ keyboardJog: !s.prefs.keyboardJog });
        return;
      }
      if (e.key === "[" || e.key === "]") {
        const i = STEP_CYCLE.indexOf(s.prefs.jogStep as (typeof STEP_CYCLE)[number]);
        const next = e.key === "]" ? Math.min(STEP_CYCLE.length - 1, i + 1) : Math.max(0, i - 1);
        s.setPrefs({ jogStep: STEP_CYCLE[next < 0 ? 2 : next] });
        return;
      }
      if (s.prefs.keyboardJog && JOG_KEYS[e.key]) {
        e.preventDefault();
        if (e.repeat) return;
        held.add(e.key);
        jogPress(JOG_KEYS[e.key], { multiplier: e.shiftKey ? 10 : 1 });
      }
    };

    const onUp = (e: KeyboardEvent) => {
      if (held.has(e.key)) {
        held.delete(e.key);
        if (useStore.getState().prefs.jogStep <= 0) jogRelease();
      }
    };
    const onBlur = () => {
      if (held.size) {
        held.clear();
        jogRelease();
      }
    };

    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
}

/**
 * Gamepad jogging (standard mapping): left stick X/Y, right stick Y → Z,
 * A = cycle start, B = feed hold, Start = stop. Analog deflection scales
 * the feed; motion is sent as short incremental jogs every tick.
 */
export function useGamepadJog(): void {
  const enabled = useStore((s) => s.prefs.gamepad);
  useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || !("getGamepads" in navigator)) return;
    const TICK = 100;
    const DEAD = 0.18;
    let prevButtons: boolean[] = [];
    const id = setInterval(() => {
      const pads = navigator.getGamepads?.() ?? [];
      const gp = Array.from(pads).find((p) => p && p.connected);
      if (!gp) return;
      const btn = gp.buttons.map((b) => b.pressed);
      const edge = (i: number) => btn[i] && !prevButtons[i];
      if (edge(0)) void cycleStart();
      if (edge(1)) void feedHold();
      if (edge(9)) void stopJob(true);
      prevButtons = btn;

      const s = useStore.getState();
      if (s.machine.status !== "Idle" && s.machine.status !== "Jog") return;
      const ax = (v: number | undefined) => (v === undefined || Math.abs(v) < DEAD ? 0 : v);
      const lx = ax(gp.axes[0]);
      const ly = -ax(gp.axes[1]);
      const rz = -ax(gp.axes[3]);
      const mag = Math.max(Math.abs(lx), Math.abs(ly), Math.abs(rz));
      if (mag === 0) return;
      const feed = s.prefs.jogFeed * mag;
      const dist = (feed / 60) * (TICK / 1000) * 1.1;
      const axes: Record<string, number> = {};
      if (lx) axes.x = (lx / mag) * dist;
      if (ly) axes.y = (ly / mag) * dist;
      if (rz) axes.z = (rz / mag) * dist;
      void s.act((c) => c.jog({ axes, feed: Math.max(10, feed) }), { quiet: true });
    }, TICK);
    return () => clearInterval(id);
  }, [enabled]);
}
