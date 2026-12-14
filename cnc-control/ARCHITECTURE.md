# Axion CNC — architecture and module contracts

Axion CNC is a browser-based (Chrome/Edge, Web Serial API) CNC machine control
program with Mach3-style screens, talking to modern motion controllers over
USB serial or network (WebSocket). Stack: TypeScript, React 18, Vite, Three.js,
Zustand, Vitest, Playwright.

Shared types live in `src/core/types.ts` (do not change without need).

## Folder ownership

| Folder | Owner | Contents |
|---|---|---|
| `src/core/gcode/` | G-code engine | parser, interpreter, toolpath, time estimate |
| `src/core/controllers/` | Protocol layer | firmware drivers, streaming, settings metadata |
| `src/core/transports/` | Protocol layer | Web Serial, WebSocket, simulator transport |
| `src/core/simulator/` | Protocol layer | virtual GRBL machine used for demo mode and tests |
| `src/core/wizards/` | Wizards | G-code generators, probing routines, height-map autolevel, macros |
| `src/ui/`, `src/main.tsx`, `src/App.tsx` | UI | React screens, 3D viewer, store |
| `tests/e2e/` | QA | Playwright end-to-end tests |

## Public module APIs (what the UI imports)

### `src/core/gcode/index.ts`
```ts
export function parseLine(raw: string, lineNumber: number): ParsedLine;
export function parseProgram(text: string): ParsedLine[];
export function interpret(program: string | ParsedLine[], opts?: InterpretOptions): Toolpath;
export function initialModalState(): ModalState;
```

### `src/core/controllers/index.ts`
```ts
export interface FirmwareDescriptor {
  type: FirmwareType; label: string; defaultBaud: number; description: string;
}
export const FIRMWARES: FirmwareDescriptor[];          // all 6 firmware families
export function createController(type: FirmwareType): Controller;
/** Guess firmware from a startup banner / first lines; undefined if unknown. */
export function detectFirmware(text: string): FirmwareType | undefined;
export function alarmMessage(fw: FirmwareType, code: number | string): string;
export function errorMessage(fw: FirmwareType, code: number | string): string;
```

### `src/core/transports/index.ts`
```ts
export function isWebSerialSupported(): boolean;
export class WebSerialTransport implements Transport {
  constructor(opts: SerialOptions, port?: SerialPort); // requests a port on open() if none
}
export class WebSocketTransport implements Transport {
  constructor(url: string); // e.g. ws://192.168.1.50:81 (FluidNC), ws://host:port
}
export class SimulatorTransport implements Transport {
  constructor(opts?: { firmware?: "grbl"; speedFactor?: number });
}
```

### `src/core/wizards/index.ts`
```ts
export function generateSurfacing(p: SurfacingParams): string;
export function generatePocket(p: PocketParams): string;        // rectangular/circular
export function generateDrilling(p: DrillParams): string;       // grid/bolt-circle, peck
export function generateProfile(p: ProfileParams): string;      // rect/circle cutout with tabs
export function generateText?  (optional)
export interface HeightMap { ... }                              // autolevel
export function buildProbeGridProgram(p: ProbeGridParams): string;
export function applyHeightMap(gcode: string, map: HeightMap, opts?): string;
export function interpolateHeight(map: HeightMap, x: number, y: number): number;
export const DEFAULT_MACROS: Macro[];
export function expandMacro(m: Macro, vars: Record<string, number>): string[];
```

## Behavioural rules
- Units inside the app are millimetres; inch programs/firmware are converted.
- Streaming uses character-counting (GRBL RX buffer 128 bytes; grblHAL/FluidNC
  configurable, default 1024 for grblHAL, 128 safe default) or send-response
  (Marlin, Smoothieware), and line-mode with queue reports for g2core.
- Status polling ~5 Hz (`?` realtime for GRBL family, `M114`/`M27` for Marlin,
  `?` for Smoothieware, `{sr:n}` for g2core).
- Safety: never send jog/MDI while a job runs; stop() always issues feed hold
  then soft reset; alarm state blocks motion until unlock/home.
