import { useEffect, useRef, useState } from "react";
import { Box, Crosshair, Eye, Maximize2, Square } from "lucide-react";
import type { Bounds, Toolpath } from "../../core/types";
import { useStore } from "../store";
import { useT } from "../i18n";
import { DARK_SCENE, LIGHT_SCENE, ToolpathScene, type ViewPreset } from "./ToolpathScene";

export interface Viewer3DProps {
  toolpath: Toolpath | null;
  /** Follow live job progress and tool position from the store. */
  live?: boolean;
  envelope?: Bounds | null;
  className?: string;
  label?: string;
}

export function Viewer3D({ toolpath, live = false, envelope = null, className, label }: Viewer3DProps) {
  const t = useT();
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ToolpathScene | null>(null);
  const [failed, setFailed] = useState(false);
  const theme = useStore((s) => s.prefs.theme);

  // create / dispose
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let scene: ToolpathScene;
    try {
      scene = new ToolpathScene(host);
    } catch {
      setFailed(true);
      return;
    }
    sceneRef.current = scene;
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => scene.resize(host.clientWidth, host.clientHeight))
        : null;
    ro?.observe(host);
    scene.resize(host.clientWidth, host.clientHeight);
    return () => {
      ro?.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.applyTheme(theme === "light" ? LIGHT_SCENE : DARK_SCENE);
  }, [theme, failed]);

  useEffect(() => {
    sceneRef.current?.setToolpath(toolpath);
    if (live) {
      const s = useStore.getState();
      const line = s.progress.state === "idle" ? 0 : s.progress.currentLine;
      sceneRef.current?.setProgressLine(line);
    }
  }, [toolpath, failed, live]);

  useEffect(() => {
    sceneRef.current?.setEnvelope(envelope);
  }, [envelope?.min.x, envelope?.min.y, envelope?.min.z, envelope?.max.x, envelope?.max.y, envelope?.max.z, failed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live updates bypass React rendering entirely.
  useEffect(() => {
    if (!live) {
      sceneRef.current?.setToolPosition(null);
      return;
    }
    const apply = (s: ReturnType<typeof useStore.getState>) => {
      const sc = sceneRef.current;
      if (!sc) return;
      sc.setToolPosition(s.connected ? s.machine.wpos : null);
      const p = s.progress;
      sc.setProgressLine(p.state === "idle" ? 0 : p.state === "completed" ? Number.MAX_SAFE_INTEGER : p.currentLine);
    };
    apply(useStore.getState());
    return useStore.subscribe((s, prev) => {
      if (s.machine !== prev.machine || s.progress !== prev.progress || s.connected !== prev.connected) apply(s);
    });
  }, [live, failed]);

  const view = (v: ViewPreset) => sceneRef.current?.setView(v);

  return (
    <div className={`viewer ${className ?? ""}`} aria-label={label ?? t("viewer.label")} role="region">
      <div ref={hostRef} className="viewer-canvas" />
      {failed && <div className="viewer-fallback">{t("viewer.noWebgl")}</div>}
      {!toolpath && !failed && <div className="viewer-empty">{t("viewer.empty")}</div>}
      <div className="viewer-tools" role="toolbar" aria-label={t("viewer.views")}>
        <button className="icon-btn sm" onClick={() => view("top")} aria-label={t("viewer.top")} title={t("viewer.top")}>
          <Square size={16} />
        </button>
        <button className="icon-btn sm" onClick={() => view("front")} aria-label={t("viewer.front")} title={t("viewer.front")}>
          <Eye size={16} />
        </button>
        <button className="icon-btn sm" onClick={() => view("iso")} aria-label={t("viewer.iso")} title={t("viewer.iso")}>
          <Box size={16} />
        </button>
        <button className="icon-btn sm" onClick={() => view("fit")} aria-label={t("viewer.fit")} title={t("viewer.fit")}>
          <Maximize2 size={16} />
        </button>
      </div>
      {live && (
        <div className="viewer-legend" aria-hidden>
          <span><i className="lg-rapid" />{t("viewer.rapid")}</span>
          <span><i className="lg-feed" />{t("viewer.feed")}</span>
          <span><i className="lg-done" />{t("viewer.done")}</span>
          <span><Crosshair size={12} />{t("viewer.tool")}</span>
        </div>
      )}
    </div>
  );
}
