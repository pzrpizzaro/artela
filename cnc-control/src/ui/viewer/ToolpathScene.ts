/**
 * Imperative Three.js scene for the toolpath viewer. Kept outside React so
 * that high-rate updates (tool position, job progress) never re-render the
 * component tree; the scene renders on demand only.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Bounds, Toolpath, Vec3 } from "../../core/types";

export type ViewPreset = "top" | "front" | "iso" | "fit";

export interface SceneTheme {
  background: string;
  grid: string;
  gridMinor: string;
  rapid: string;
  feedHigh: string;
  feedLow: string;
  done: string;
  tool: string;
  envelope: string;
}

export const DARK_SCENE: SceneTheme = {
  background: "#0b0f15",
  grid: "#2a3442",
  gridMinor: "#18202b",
  rapid: "#7b8796",
  feedHigh: "#38bdf8",
  feedLow: "#818cf8",
  done: "#22c55e",
  tool: "#f59e0b",
  envelope: "#3b4a5e",
};

export const LIGHT_SCENE: SceneTheme = {
  background: "#f4f6f9",
  grid: "#c3ccd8",
  gridMinor: "#e0e5ec",
  rapid: "#8a96a8",
  feedHigh: "#0284c7",
  feedLow: "#6d28d9",
  done: "#16a34a",
  tool: "#ea580c",
  envelope: "#9aa7b8",
};

export class ToolpathScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pathGroup = new THREE.Group();
  private gridGroup = new THREE.Group();
  private feedLines: THREE.LineSegments | null = null;
  private rapidLines: THREE.LineSegments | null = null;
  private feedLineNums: Uint32Array = new Uint32Array(0);
  private baseColors: Float32Array = new Float32Array(0);
  private doneIdx = 0;
  private tool: THREE.Mesh;
  private axes: THREE.AxesHelper;
  private bounds: Bounds | null = null;
  private envelope: Bounds | null = null;
  private frame = 0;
  private theme: SceneTheme = DARK_SCENE;
  private width = 1;
  private height = 1;
  private disposed = false;
  private lastView: ViewPreset = "iso";

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.domElement.style.display = "block";
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(150, -200, 180);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener("change", () => this.invalidate());

    this.axes = new THREE.AxesHelper(20);
    (this.axes.material as THREE.Material).depthTest = false;
    this.axes.renderOrder = 10;

    const coneH = 1;
    const geo = new THREE.ConeGeometry(0.32, coneH, 24);
    geo.rotateX(-Math.PI / 2); // apex toward -Z
    geo.translate(0, 0, coneH / 2); // apex at origin
    this.tool = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: this.theme.tool, transparent: true, opacity: 0.9, depthTest: false }),
    );
    this.tool.renderOrder = 20;
    this.tool.visible = false;

    this.scene.add(this.gridGroup, this.pathGroup, this.axes, this.tool);
    this.applyTheme(this.theme);
    this.rebuildGrid();
    this.setView("iso");
  }

  /* ------------------------------------------------------------------ */

  applyTheme(t: SceneTheme): void {
    this.theme = t;
    this.scene.background = new THREE.Color(t.background);
    (this.tool.material as THREE.MeshBasicMaterial).color.set(t.tool);
    if (this.rapidLines) (this.rapidLines.material as THREE.LineDashedMaterial).color.set(t.rapid);
    this.rebuildGrid();
    this.recolorFeeds();
    this.invalidate();
  }

  resize(w: number, h: number): void {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.domElement.style.width = `${this.width}px`;
    this.renderer.domElement.style.height = `${this.height}px`;
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  setEnvelope(env: Bounds | null): void {
    this.envelope = env;
    this.rebuildGrid();
    this.invalidate();
  }

  setToolpath(tp: Toolpath | null): void {
    this.clearPath();
    this.bounds = null;
    if (tp && tp.segments.length) {
      this.buildPath(tp);
      const b = tp.stats?.bounds;
      if (b && isFinite(b.min.x) && isFinite(b.max.x)) this.bounds = b;
    }
    this.rebuildGrid();
    this.setView(this.lastView === "fit" ? "iso" : this.lastView);
  }

  /** Colour everything up to (and including) the given 1-based line as completed. */
  setProgressLine(line: number): void {
    if (!this.feedLines) return;
    const nums = this.feedLineNums;
    // first segment whose line is >= current line (current line still executing)
    let lo = 0;
    let hi = nums.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (nums[mid] < line) lo = mid + 1;
      else hi = mid;
    }
    const target = line <= 0 ? 0 : lo;
    if (target === this.doneIdx) return;
    const attr = this.feedLines.geometry.getAttribute("color") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const done = new THREE.Color(this.theme.done);
    const from = Math.min(target, this.doneIdx);
    const to = Math.max(target, this.doneIdx);
    if (target > this.doneIdx) {
      for (let i = from * 6; i < to * 6; i += 3) {
        arr[i] = done.r;
        arr[i + 1] = done.g;
        arr[i + 2] = done.b;
      }
    } else {
      arr.set(this.baseColors.subarray(from * 6, to * 6), from * 6);
    }
    attr.clearUpdateRanges();
    attr.addUpdateRange(from * 6, (to - from) * 6);
    attr.needsUpdate = true;
    this.doneIdx = target;
    this.invalidate();
  }

  setToolPosition(p: Vec3 | null): void {
    if (!p) {
      this.tool.visible = false;
    } else {
      this.tool.visible = true;
      this.tool.position.set(p.x, p.y, p.z);
    }
    this.invalidate();
  }

  setView(v: ViewPreset): void {
    this.lastView = v;
    const b = this.viewBounds();
    const center = new THREE.Vector3(
      (b.min.x + b.max.x) / 2,
      (b.min.y + b.max.y) / 2,
      (b.min.z + b.max.z) / 2,
    );
    const size = new THREE.Vector3(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
    const radius = Math.max(10, size.length() / 2);
    const fov = (this.camera.fov * Math.PI) / 180;
    const fitH = radius / Math.sin(fov / 2);
    const fitW = fitH / Math.min(1, this.camera.aspect);
    const dist = Math.max(fitH, fitW) * 0.82;

    let dir: THREE.Vector3;
    if (v === "top") dir = new THREE.Vector3(0, -0.0001, 1);
    else if (v === "front") dir = new THREE.Vector3(0, -1, 0.0001);
    else if (v === "fit") {
      dir = this.camera.position.clone().sub(this.controls.target).normalize();
      if (!isFinite(dir.x) || dir.lengthSq() < 0.5) dir = new THREE.Vector3(0.6, -0.9, 0.7);
    } else dir = new THREE.Vector3(0.65, -1, 0.85);
    dir.normalize();

    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.camera.near = Math.max(0.05, dist / 1000);
    this.camera.far = dist * 50;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.controls.update();

    const s = Math.max(4, Math.min(40, radius * 0.06));
    this.tool.scale.setScalar(s * 1.4);
    this.axes.scale.setScalar(Math.max(0.5, radius / 40));
    this.invalidate();
  }

  invalidate(): void {
    if (this.frame || this.disposed) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.disposed) this.renderer.render(this.scene, this.camera);
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.clearPath();
    this.disposeGroup(this.gridGroup);
    this.controls.dispose();
    this.tool.geometry.dispose();
    (this.tool.material as THREE.Material).dispose();
    this.axes.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /* ------------------------------------------------------------------ */

  private viewBounds(): Bounds {
    const b = this.bounds ?? { min: { x: 0, y: 0, z: -5 }, max: { x: 100, y: 100, z: 5 } };
    // always keep the work origin in view
    return {
      min: { x: Math.min(0, b.min.x), y: Math.min(0, b.min.y), z: Math.min(0, b.min.z) },
      max: { x: Math.max(0, b.max.x), y: Math.max(0, b.max.y), z: Math.max(0, b.max.z) },
    };
  }

  private buildPath(tp: Toolpath): void {
    let nFeed = 0;
    let nRapid = 0;
    for (const s of tp.segments) {
      if (s.kind === "rapid") nRapid++;
      else nFeed++;
    }
    const fPos = new Float32Array(nFeed * 6);
    const fCol = new Float32Array(nFeed * 6);
    const fNums = new Uint32Array(nFeed);
    const rPos = new Float32Array(nRapid * 6);

    let zMin = Infinity;
    let zMax = -Infinity;
    for (const s of tp.segments) {
      if (s.kind === "rapid") continue;
      zMin = Math.min(zMin, s.from.z, s.to.z);
      zMax = Math.max(zMax, s.from.z, s.to.z);
    }
    const zSpan = zMax - zMin || 1;
    const hi = new THREE.Color(this.theme.feedHigh);
    const lo = new THREE.Color(this.theme.feedLow);
    const tmp = new THREE.Color();

    let fi = 0;
    let ri = 0;
    let n = 0;
    for (const s of tp.segments) {
      if (s.kind === "rapid") {
        rPos[ri++] = s.from.x;
        rPos[ri++] = s.from.y;
        rPos[ri++] = s.from.z;
        rPos[ri++] = s.to.x;
        rPos[ri++] = s.to.y;
        rPos[ri++] = s.to.z;
      } else {
        const base = fi;
        fPos[fi++] = s.from.x;
        fPos[fi++] = s.from.y;
        fPos[fi++] = s.from.z;
        fPos[fi++] = s.to.x;
        fPos[fi++] = s.to.y;
        fPos[fi++] = s.to.z;
        tmp.copy(lo).lerp(hi, (s.from.z - zMin) / zSpan);
        fCol[base] = tmp.r;
        fCol[base + 1] = tmp.g;
        fCol[base + 2] = tmp.b;
        tmp.copy(lo).lerp(hi, (s.to.z - zMin) / zSpan);
        fCol[base + 3] = tmp.r;
        fCol[base + 4] = tmp.g;
        fCol[base + 5] = tmp.b;
        fNums[n++] = s.lineNumber;
      }
    }
    this.feedLineNums = fNums;
    this.baseColors = fCol.slice();
    this.doneIdx = 0;

    if (nFeed) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(fPos, 3));
      const colAttr = new THREE.BufferAttribute(fCol, 3);
      colAttr.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("color", colAttr);
      g.computeBoundingSphere();
      this.feedLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true }));
      this.pathGroup.add(this.feedLines);
    }
    if (nRapid) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(rPos, 3));
      g.computeBoundingSphere();
      const ls = new THREE.LineSegments(
        g,
        new THREE.LineDashedMaterial({
          color: this.theme.rapid,
          dashSize: 1.5,
          gapSize: 1.2,
          transparent: true,
          opacity: 0.55,
        }),
      );
      ls.computeLineDistances();
      this.rapidLines = ls;
      this.pathGroup.add(ls);
    }
  }

  private recolorFeeds(): void {
    if (!this.feedLines) return;
    // Recompute base gradient with the new theme colours.
    const attr = this.feedLines.geometry.getAttribute("color") as THREE.BufferAttribute;
    const pos = this.feedLines.geometry.getAttribute("position") as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    let zMin = Infinity;
    let zMax = -Infinity;
    for (let i = 2; i < p.length; i += 3) {
      zMin = Math.min(zMin, p[i]);
      zMax = Math.max(zMax, p[i]);
    }
    const span = zMax - zMin || 1;
    const hi = new THREE.Color(this.theme.feedHigh);
    const lo = new THREE.Color(this.theme.feedLow);
    const done = new THREE.Color(this.theme.done);
    const tmp = new THREE.Color();
    const arr = attr.array as Float32Array;
    for (let v = 0; v < p.length / 3; v++) {
      tmp.copy(lo).lerp(hi, (p[v * 3 + 2] - zMin) / span);
      this.baseColors[v * 3] = tmp.r;
      this.baseColors[v * 3 + 1] = tmp.g;
      this.baseColors[v * 3 + 2] = tmp.b;
      const isDone = Math.floor(v / 2) < this.doneIdx;
      arr[v * 3] = isDone ? done.r : tmp.r;
      arr[v * 3 + 1] = isDone ? done.g : tmp.g;
      arr[v * 3 + 2] = isDone ? done.b : tmp.b;
    }
    attr.clearUpdateRanges();
    attr.needsUpdate = true;
  }

  private clearPath(): void {
    this.disposeGroup(this.pathGroup);
    this.feedLines = null;
    this.rapidLines = null;
    this.feedLineNums = new Uint32Array(0);
    this.baseColors = new Float32Array(0);
    this.doneIdx = 0;
  }

  private disposeGroup(g: THREE.Group): void {
    for (const child of [...g.children]) {
      g.remove(child);
      const o = child as THREE.Mesh;
      o.geometry?.dispose();
      const m = o.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m?.dispose();
    }
  }

  private rebuildGrid(): void {
    this.disposeGroup(this.gridGroup);
    // The floor grid covers the program (and the work origin); the machine
    // envelope, when known, is drawn as a separate wireframe box.
    const ref = this.bounds;
    let minX = 0;
    let minY = 0;
    let maxX = 100;
    let maxY = 100;
    if (ref) {
      minX = Math.min(0, ref.min.x);
      minY = Math.min(0, ref.min.y);
      maxX = Math.max(0, ref.max.x);
      maxY = Math.max(0, ref.max.y);
    }
    const span = Math.max(maxX - minX, maxY - minY, 20);
    const step = niceStep(span / 10);
    const x0 = Math.floor((minX - step * 0.5) / step) * step;
    const x1 = Math.ceil((maxX + step * 0.5) / step) * step;
    const y0 = Math.floor((minY - step * 0.5) / step) * step;
    const y1 = Math.ceil((maxY + step * 0.5) / step) * step;
    const z = Math.min(0, this.bounds?.min.z ?? 0) - 0.01;

    const major: number[] = [];
    const minor: number[] = [];
    const minorStep = step / 5;
    const pushLine = (arr: number[], ax: number, ay: number, bx: number, by: number) => arr.push(ax, ay, z, bx, by, z);
    for (let x = x0; x <= x1 + 1e-6; x += minorStep) {
      const isMajor = Math.abs(x / step - Math.round(x / step)) < 1e-6;
      pushLine(isMajor ? major : minor, x, y0, x, y1);
    }
    for (let y = y0; y <= y1 + 1e-6; y += minorStep) {
      const isMajor = Math.abs(y / step - Math.round(y / step)) < 1e-6;
      pushLine(isMajor ? major : minor, x0, y, x1, y);
    }
    const mk = (arr: number[], color: string) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    };
    this.gridGroup.add(mk(minor, this.theme.gridMinor), mk(major, this.theme.grid));

    if (this.envelope) {
      const e = this.envelope;
      const box = new THREE.Box3(new THREE.Vector3(e.min.x, e.min.y, e.min.z), new THREE.Vector3(e.max.x, e.max.y, e.max.z));
      const helper = new THREE.Box3Helper(box, new THREE.Color(this.theme.envelope));
      this.gridGroup.add(helper);
    }
  }
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-6))));
  const n = raw / p;
  const m = n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10;
  return m * p;
}
