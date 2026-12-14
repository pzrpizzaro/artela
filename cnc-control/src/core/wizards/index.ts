/**
 * Axion CNC wizards: G-code generators, autolevel height maps and macros.
 * All generators are pure functions returning RS274 G-code in millimetres.
 */
export type { BaseParams, ToolParams } from "./common";
export { fmt } from "./common";
export { generateSurfacing, validateSurfacing } from "./surfacing";
export type { SurfacingParams } from "./surfacing";
export { generatePocket, validatePocket } from "./pocket";
export type { PocketParams } from "./pocket";
export { generateDrilling, drillPoints, validateDrilling } from "./drilling";
export type { DrillParams } from "./drilling";
export { generateProfile, validateProfile } from "./profile";
export type { ProfileParams, ProfileTabs } from "./profile";
export {
  buildProbeGridProgram,
  probeGridPoints,
  heightMapFromProbes,
  interpolateHeight,
  applyHeightMap,
} from "./heightmap";
export type { HeightMap, ProbeGridParams, ProbePoint, ApplyHeightMapOptions } from "./heightmap";
export { DEFAULT_MACROS, expandMacro, evaluateExpression } from "./macros";
export type { Macro, MacroVar } from "./macros";
