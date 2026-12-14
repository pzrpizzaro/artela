import { useMemo, useState } from "react";
import type { Bounds } from "../../core/types";
import { useStore } from "../store";
import { useT } from "../i18n";
import { GcodeList } from "../components/GcodeList";
import { Viewer3D } from "../viewer/Viewer3D";
import { Dro } from "../components/Dro";
import { CycleControls, JobProgressBar, OverridesPanel, SpindleCoolant } from "../components/RunControls";
import { FileBar, FileStats } from "../components/FilePanel";
import { runFromLine } from "../actions";

/** Machine envelope in work coordinates from GRBL-style travel settings. */
export function useEnvelope(): Bounds | null {
  const settings = useStore((s) => s.settings);
  const wx = useStore((s) => s.machine.wco.x);
  const wy = useStore((s) => s.machine.wco.y);
  const wz = useStore((s) => s.machine.wco.z);
  return useMemo(() => {
    const get = (k: string) => {
      const v = parseFloat(settings.find((s) => s.key === k)?.value ?? "");
      return isFinite(v) && v > 0 ? v : undefined;
    };
    const tx = get("$130");
    const ty = get("$131");
    const tz = get("$132");
    if (!tx || !ty || !tz) return null;
    return {
      min: { x: -tx - wx, y: -ty - wy, z: -tz - wz },
      max: { x: -wx, y: -wy, z: -wz },
    };
  }, [settings, wx, wy, wz]);
}

export function RunScreen() {
  const t = useT();
  const program = useStore((s) => s.program);
  const currentLine = useStore((s) => (s.progress.state === "idle" ? 0 : s.progress.currentLine));
  const selectedLine = useStore((s) => s.selectedLine);
  const setSelectedLine = useStore((s) => s.setSelectedLine);
  const singleBlock = useStore((s) => s.singleBlock);
  const sbLine = useStore((s) => s.singleBlockLine);
  const envelope = useEnvelope();
  const [tab, setTab] = useState<"code" | "info">("code");

  return (
    <div className="screen run-screen">
      <div className="run-left">
        <FileBar />
        <div className="run-work">
          <section className="panel code-pane" aria-label={t("gcode.title")}>
            <div className="tabs small" role="tablist">
              <button role="tab" aria-selected={tab === "code"} className={tab === "code" ? "on" : ""} onClick={() => setTab("code")}>
                {t("gcode.title")}
              </button>
              <button role="tab" aria-selected={tab === "info"} className={tab === "info" ? "on" : ""} onClick={() => setTab("info")}>
                {t("stats.title")}
              </button>
            </div>
            {tab === "code" ? (
              program ? (
                <GcodeList
                  lines={program.lines}
                  currentLine={singleBlock && currentLine === 0 ? Math.max(0, sbLine - 1) : currentLine}
                  selectedLine={selectedLine}
                  onSelect={setSelectedLine}
                  onRunFrom={(n) => void runFromLine(n)}
                />
              ) : (
                <div className="empty-state">
                  <p>{t("gcode.empty")}</p>
                  <p className="muted small">{t("file.dropHint")}</p>
                </div>
              )
            ) : (
              <div className="stats-scroll">
                {program ? <FileStats /> : <div className="empty-state">{t("gcode.empty")}</div>}
              </div>
            )}
          </section>
          <Viewer3D toolpath={program?.toolpath ?? null} live envelope={envelope} className="run-viewer" />
        </div>
        <JobProgressBar />
      </div>
      <aside className="run-right">
        <Dro />
        <CycleControls />
        <OverridesPanel />
        <SpindleCoolant />
      </aside>
    </div>
  );
}
