/**
 * Axion CNC G-code engine — public API.
 *
 *   parseLine(raw, lineNumber)   one line -> ParsedLine (never throws)
 *   parseProgram(text)           whole program -> ParsedLine[]
 *   interpret(program, opts)     -> Toolpath (segments + stats + final modal state)
 *   initialModalState()          power-on modal state
 */
export { parseLine, parseProgram } from "./parser";
export type { GcodeLine } from "./parser";
export { interpret, initialModalState, PECK_CLEARANCE } from "./interpreter";
export type { CannedCycle, GcodeModalState, GcodeInterpretOptions, GcodeToolpath } from "./interpreter";
