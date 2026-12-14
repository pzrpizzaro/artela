import { Play, Terminal, Move, Ruler, Crosshair, Wand2, LayoutGrid, Settings } from "lucide-react";
import type { ComponentType } from "react";
import { useStore, type ScreenId } from "../store";
import { useT, type MsgKey } from "../i18n";

export const SCREENS: Array<{ id: ScreenId; key: MsgKey; icon: ComponentType<{ size?: number }>; hotkey: string }> = [
  { id: "run", key: "nav.run", icon: Play, hotkey: "F1" },
  { id: "mdi", key: "nav.mdi", icon: Terminal, hotkey: "F2" },
  { id: "jog", key: "nav.jog", icon: Move, hotkey: "F3" },
  { id: "offsets", key: "nav.offsets", icon: Ruler, hotkey: "F4" },
  { id: "probe", key: "nav.probe", icon: Crosshair, hotkey: "F5" },
  { id: "wizards", key: "nav.wizards", icon: Wand2, hotkey: "F6" },
  { id: "macros", key: "nav.macros", icon: LayoutGrid, hotkey: "F7" },
  { id: "settings", key: "nav.settings", icon: Settings, hotkey: "F8" },
];

export function Sidebar() {
  const t = useT();
  const screen = useStore((s) => s.screen);
  const setScreen = useStore((s) => s.setScreen);
  return (
    <nav className="sidebar" aria-label={t("nav.title")}>
      <ul role="tablist" aria-orientation="vertical">
        {SCREENS.map(({ id, key, icon: Icon, hotkey }) => (
          <li key={id}>
            <button
              role="tab"
              aria-selected={screen === id}
              className={screen === id ? "active" : ""}
              onClick={() => setScreen(id)}
              title={`${t(key)} (${hotkey})`}
            >
              <Icon size={22} />
              <span>{t(key)}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
