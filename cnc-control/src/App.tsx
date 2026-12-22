import { useEffect, useRef, useState, type DragEvent } from "react";
import { FileUp } from "lucide-react";
import { useStore } from "./ui/store";
import { useT } from "./ui/i18n";
import { TopBar } from "./ui/components/TopBar";
import { Sidebar } from "./ui/components/Sidebar";
import { AlarmBanner, DialogHost, ErrorBanner, SerialNotice, ShortcutsOverlay, Toasts, ToolChangeModal } from "./ui/components/Overlays";
import { RunScreen } from "./ui/screens/RunScreen";
import { MdiScreen } from "./ui/screens/MdiScreen";
import { JogScreen } from "./ui/screens/JogScreen";
import { OffsetsScreen } from "./ui/screens/OffsetsScreen";
import { ProbeScreen } from "./ui/screens/ProbeScreen";
import { WizardsScreen } from "./ui/screens/WizardsScreen";
import { MacrosScreen } from "./ui/screens/MacrosScreen";
import { SettingsScreen } from "./ui/screens/SettingsScreen";
import { OPEN_FILE_EVENT, useGamepadJog, useGlobalShortcuts } from "./ui/hooks";
import { loadFile } from "./ui/components/FilePanel";
import { G_FILE_EXTENSIONS } from "./ui/util";

export default function App() {
  const t = useT();
  const screen = useStore((s) => s.screen);
  const theme = useStore((s) => s.prefs.theme);
  const lang = useStore((s) => s.prefs.lang);
  const busy = useStore((s) => s.progress.state === "running" || s.progress.state === "paused");
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useGlobalShortcuts();
  useGamepadJog();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang;
  }, [theme, lang]);

  useEffect(() => {
    const open = () => {
      if (useStore.getState().progress.state === "running") return;
      fileInput.current?.click();
    };
    window.addEventListener(OPEN_FILE_EVENT, open);
    return () => window.removeEventListener(OPEN_FILE_EVENT, open);
  }, []);

  const accept = async (f: File) => {
    const ok = G_FILE_EXTENSIONS.some((ext) => f.name.toLowerCase().endsWith(ext));
    if (!ok) {
      useStore.getState().notify("warn", t("file.badType", { name: f.name }));
      return;
    }
    await loadFile(f);
    useStore.getState().setScreen("run");
  };

  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

  return (
    <div
      className="app"
      onDragEnter={(e) => {
        if (!hasFiles(e) || busy) return;
        e.preventDefault();
        dragDepth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (hasFiles(e) && !busy) e.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f && !busy) void accept(f);
      }}
    >
      <input
        ref={fileInput}
        type="file"
        hidden
        accept={G_FILE_EXTENSIONS.join(",")}
        data-testid="file-input"
        aria-label={t("file.open")}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void accept(f);
          e.target.value = "";
        }}
      />
      <TopBar />
      <div className="app-body">
        <Sidebar />
        <main className="main" id="main">
          <div className="banners">
            <SerialNotice />
            <AlarmBanner />
            <ErrorBanner />
          </div>
          {screen === "run" && <RunScreen />}
          {screen === "mdi" && <MdiScreen />}
          {screen === "jog" && <JogScreen />}
          {screen === "offsets" && <OffsetsScreen />}
          {screen === "probe" && <ProbeScreen />}
          {screen === "wizards" && <WizardsScreen />}
          {screen === "macros" && <MacrosScreen />}
          {screen === "settings" && <SettingsScreen />}
        </main>
      </div>
      {dragging && (
        <div className="drop-overlay" aria-hidden>
          <div className="drop-card">
            <FileUp size={48} />
            <strong>{t("file.dropHere")}</strong>
            <span>{G_FILE_EXTENSIONS.join("  ")}</span>
          </div>
        </div>
      )}
      <ToolChangeModal />
      <ShortcutsOverlay />
      <DialogHost />
      <Toasts />
    </div>
  );
}
