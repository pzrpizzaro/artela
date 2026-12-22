/**
 * GRBL-family message and settings tables (GRBL 1.1, grblHAL, FluidNC).
 */

export const GRBL_ALARMS: Record<number, string> = {
  1: "Hard limit triggered. Machine position is likely lost due to sudden and immediate halt. Re-homing is highly recommended.",
  2: "G-code motion target exceeds machine travel. Machine position safely retained. Alarm may be unlocked.",
  3: "Reset while in motion. Grbl cannot guarantee position. Lost steps are likely. Re-homing is highly recommended.",
  4: "Probe fail. The probe is not in the expected initial state before starting probe cycle, where G38.2 and G38.3 is not triggered and G38.4 and G38.5 is triggered.",
  5: "Probe fail. Probe did not contact the workpiece within the programmed travel for G38.2 and G38.4.",
  6: "Homing fail. Reset during active homing cycle.",
  7: "Homing fail. Safety door was opened during active homing cycle.",
  8: "Homing fail. Cycle failed to clear limit switch when pulling off. Try increasing pull-off setting or check wiring.",
  9: "Homing fail. Could not find limit switch within search distance. Defined as 1.5 * max_travel on search and 5 * pulloff on locate phases.",
};

export const GRBLHAL_ALARMS: Record<number, string> = {
  ...GRBL_ALARMS,
  10: "EStop asserted. Clear and reset.",
  11: "Homing required. Execute homing command ($H) to continue.",
  12: "Limit switch engaged. Clear before continuing.",
  13: "Probe protection triggered. Clear before continuing.",
  14: "Spindle at speed timeout. Clear before continuing.",
  15: "Homing fail. Could not find second limit switch for auto squared axis within search distances. Try increasing max travel, decreasing pull-off distance, or check wiring.",
  16: "Power on self test (POST) failed. Reset required.",
  17: "Motor fault.",
  18: "Homing fail. Bad configuration.",
};

export const FLUIDNC_ALARMS: Record<number, string> = {
  ...GRBL_ALARMS,
  10: "Spindle control failure.",
  11: "Control pin is active at startup.",
  12: "Homing fail. Ambiguous limit switch state.",
  13: "Hard stop (motor driver fault or emergency stop).",
  14: "Machine is not homed. Home before continuing.",
  15: "Initialization failure (configuration error). Check the configuration file.",
};

export const GRBL_ERRORS: Record<number, string> = {
  1: "G-code words consist of a letter and a value. Letter was not found.",
  2: "Numeric value format is not valid or missing an expected value.",
  3: "Grbl '$' system command was not recognized or supported.",
  4: "Negative value received for an expected positive value.",
  5: "Homing cycle is not enabled via settings.",
  6: "Minimum step pulse time must be greater than 3usec.",
  7: "EEPROM read failed. Reset and restored to default values.",
  8: "Grbl '$' command cannot be used unless Grbl is IDLE. Ensures smooth operation during a job.",
  9: "G-code locked out during alarm or jog state.",
  10: "Soft limits cannot be enabled without homing also enabled.",
  11: "Max characters per line exceeded. Line was not processed and executed.",
  12: "Grbl '$' setting value exceeds the maximum step rate supported.",
  13: "Safety door detected as opened and door state initiated.",
  14: "Build info or startup line exceeded EEPROM line length limit.",
  15: "Jog target exceeds machine travel. Command ignored.",
  16: "Jog command with no '=' or contains prohibited g-code.",
  17: "Laser mode requires PWM output.",
  20: "Unsupported or invalid g-code command found in block.",
  21: "More than one g-code command from same modal group found in block.",
  22: "Feed rate has not yet been set or is undefined.",
  23: "G-code command in block requires an integer value.",
  24: "Two G-code commands that both require the use of the XYZ axis words were detected in the block.",
  25: "A G-code word was repeated in the block.",
  26: "A G-code command implicitly or explicitly requires XYZ axis words in the block, but none were detected.",
  27: "N line number value is not within the valid range of 1 - 9,999,999.",
  28: "A G-code command was sent, but is missing some required P or L value words in the line.",
  29: "Grbl supports six work coordinate systems G54-G59. G59.1, G59.2, and G59.3 are not supported.",
  30: "The G53 G-code command requires either a G0 seek or G1 feed motion mode to be active. A different motion was active.",
  31: "There are unused axis words in the block and G80 motion mode cancel is active.",
  32: "A G2 or G3 arc was commanded but there are no XYZ axis words in the selected plane to trace the arc.",
  33: "The motion command has an invalid target. G2, G3, and G38.2 generates this error, if the arc is impossible to generate or if the probe target is the current position.",
  34: "A G2 or G3 arc, traced with the radius definition, had a mathematical error when computing the arc geometry. Try either breaking up the arc into semi-circles or quadrants, or redefine them with the arc offset definition.",
  35: "A G2 or G3 arc, traced with the offset definition, is missing the IJK offset word in the selected plane to trace the arc.",
  36: "There are unused, leftover G-code words that aren't used by any command in the block.",
  37: "The G43.1 dynamic tool length offset command cannot apply an offset to an axis other than its configured axis. The Grbl default axis is the Z-axis.",
  38: "Tool number greater than max supported value.",
};

export const GRBLHAL_ERRORS: Record<number, string> = {
  ...GRBL_ERRORS,
  39: "Value out of range.",
  40: "G-code command not allowed when tool change is pending.",
  41: "Spindle not running when motion commanded in CSS or spindle sync mode.",
  42: "Plane must be ZX for threading.",
  43: "Max. feed rate exceeded.",
  44: "RPM out of range.",
  45: "Only homing is allowed when a limit switch is engaged.",
  46: "Home machine to continue.",
  47: "ATC: current tool is not set. Set current tool with M61.",
  48: "Value word conflict.",
  49: "Self test failed.",
  50: "Emergency stop active.",
  51: "Motor fault.",
  52: "Setting is not available, possibly hidden.",
  53: "Invalid parameter.",
  60: "SD card mount failed.",
  61: "SD card file open/read failed.",
  62: "SD card directory listing failed.",
  63: "SD card directory not found.",
  64: "SD card file empty.",
  70: "Bluetooth initialisation failed.",
};

export const FLUIDNC_ERRORS: Record<number, string> = {
  ...GRBL_ERRORS,
  18: "No homing cycles are defined.",
  19: "Single axis homing is not allowed.",
  39: "P parameter value exceeds the maximum.",
  60: "Failed to mount the file system.",
  61: "Failed to read the file.",
  62: "Failed to open the directory.",
  63: "Directory not found.",
  64: "File is empty.",
  65: "File not found.",
  66: "Failed to open the file.",
  67: "File system is busy.",
  68: "Failed to delete the directory.",
  69: "Failed to delete the file.",
  70: "Bluetooth failed to start.",
  71: "WiFi failed to start.",
  80: "Number is out of range.",
  81: "Invalid value.",
  82: "Failed to create the file.",
  83: "Failed to format the file system.",
  90: "Failed to send the message.",
  100: "Failed to store the setting.",
  101: "Failed to get setting status.",
  110: "Authentication failed.",
  111: "End of line.",
  112: "End of file.",
  113: "Another interface is busy.",
  120: "Jog cancelled.",
  130: "Bad pin specification.",
  131: "Bad runtime config setting.",
  132: "Configuration is invalid. Check the configuration file and the boot log ($SS).",
  150: "File upload failed.",
  151: "File download failed.",
  152: "Setting is read-only.",
};

export interface SettingMeta {
  description: string;
  units?: string;
  group: string;
}

const axisSettings = (base: number, what: string, units: string, group: string): Record<number, SettingMeta> => {
  const out: Record<number, SettingMeta> = {};
  ["X", "Y", "Z", "A", "B", "C"].forEach((a, i) => {
    out[base + i] = { description: `${a}-axis ${what}`, units: i < 3 ? units : units.replace("mm", "deg"), group };
  });
  return out;
};

/** Standard GRBL 1.1 settings ($0 - $132). */
export const GRBL_SETTINGS: Record<number, SettingMeta> = {
  0: { description: "Step pulse time", units: "µs", group: "Stepper" },
  1: { description: "Step idle delay (255 = always on)", units: "ms", group: "Stepper" },
  2: { description: "Step pulse invert", units: "mask", group: "Stepper" },
  3: { description: "Step direction invert", units: "mask", group: "Stepper" },
  4: { description: "Invert step enable pin", units: "boolean", group: "Stepper" },
  5: { description: "Invert limit pins", units: "boolean", group: "Limits" },
  6: { description: "Invert probe pin", units: "boolean", group: "Probe" },
  10: { description: "Status report options", units: "mask", group: "General" },
  11: { description: "Junction deviation", units: "mm", group: "Motion" },
  12: { description: "Arc tolerance", units: "mm", group: "Motion" },
  13: { description: "Report in inches", units: "boolean", group: "General" },
  20: { description: "Soft limits enable", units: "boolean", group: "Limits" },
  21: { description: "Hard limits enable", units: "boolean", group: "Limits" },
  22: { description: "Homing cycle enable", units: "boolean", group: "Homing" },
  23: { description: "Homing direction invert", units: "mask", group: "Homing" },
  24: { description: "Homing locate feed rate", units: "mm/min", group: "Homing" },
  25: { description: "Homing search seek rate", units: "mm/min", group: "Homing" },
  26: { description: "Homing switch debounce delay", units: "ms", group: "Homing" },
  27: { description: "Homing switch pull-off distance", units: "mm", group: "Homing" },
  30: { description: "Maximum spindle speed", units: "RPM", group: "Spindle" },
  31: { description: "Minimum spindle speed", units: "RPM", group: "Spindle" },
  32: { description: "Laser-mode enable", units: "boolean", group: "Spindle" },
  ...pick(axisSettings(100, "travel resolution", "step/mm", "Axes"), 3),
  ...pick(axisSettings(110, "maximum rate", "mm/min", "Axes"), 3),
  ...pick(axisSettings(120, "acceleration", "mm/sec^2", "Axes"), 3),
  ...pick(axisSettings(130, "maximum travel", "mm", "Axes"), 3),
};

function pick(rec: Record<number, SettingMeta>, n: number): Record<number, SettingMeta> {
  const out: Record<number, SettingMeta> = {};
  Object.keys(rec)
    .map(Number)
    .sort((a, b) => a - b)
    .slice(0, n)
    .forEach((k) => (out[k] = rec[k]));
  return out;
}

/** grblHAL core settings (superset of GRBL). */
export const GRBLHAL_SETTINGS: Record<number, SettingMeta> = {
  ...GRBL_SETTINGS,
  14: { description: "Invert control pins", units: "mask", group: "Control signals" },
  15: { description: "Invert coolant pins", units: "mask", group: "Coolant" },
  16: { description: "Invert spindle signals", units: "mask", group: "Spindle" },
  17: { description: "Pullup disable control pins", units: "mask", group: "Control signals" },
  18: { description: "Pullup disable limit pins", units: "mask", group: "Limits" },
  19: { description: "Pullup disable probe pin", units: "boolean", group: "Probe" },
  28: { description: "G73 retract distance", units: "mm", group: "General" },
  29: { description: "Step pulse delay", units: "µs", group: "Stepper" },
  33: { description: "Spindle PWM frequency", units: "Hz", group: "Spindle" },
  34: { description: "Spindle PWM off value", units: "percent", group: "Spindle" },
  35: { description: "Spindle PWM min value", units: "percent", group: "Spindle" },
  36: { description: "Spindle PWM max value", units: "percent", group: "Spindle" },
  37: { description: "Steppers deenergize", units: "mask", group: "Stepper" },
  39: { description: "Enable legacy RT commands", units: "boolean", group: "General" },
  40: { description: "Limit jog commands", units: "boolean", group: "Limits" },
  43: { description: "Homing passes", group: "Homing" },
  44: { description: "Axes homing, first pass", units: "mask", group: "Homing" },
  45: { description: "Axes homing, second pass", units: "mask", group: "Homing" },
  46: { description: "Axes homing, third pass", units: "mask", group: "Homing" },
  47: { description: "Axes homing, fourth pass", units: "mask", group: "Homing" },
  48: { description: "Axes homing, fifth pass", units: "mask", group: "Homing" },
  49: { description: "Axes homing, sixth pass", units: "mask", group: "Homing" },
  60: { description: "Restore default overrides after program end", units: "boolean", group: "General" },
  61: { description: "Safety door options", units: "mask", group: "Safety door" },
  62: { description: "Sleep enable", units: "boolean", group: "General" },
  63: { description: "Feed hold actions", units: "mask", group: "General" },
  64: { description: "Force init alarm", units: "boolean", group: "General" },
  65: { description: "Probing feed override", units: "boolean", group: "Probe" },
  341: { description: "Tool change mode", group: "Tool change" },
  342: { description: "Tool change probing distance", units: "mm", group: "Tool change" },
  343: { description: "Tool change locate feed rate", units: "mm/min", group: "Tool change" },
  344: { description: "Tool change search seek rate", units: "mm/min", group: "Tool change" },
  345: { description: "Tool change probe pull-off rate", units: "mm/min", group: "Tool change" },
  346: { description: "Restore position after M6", units: "boolean", group: "Tool change" },
  ...axisSettings(100, "travel resolution", "step/mm", "Axes"),
  ...axisSettings(110, "maximum rate", "mm/min", "Axes"),
  ...axisSettings(120, "acceleration", "mm/sec^2", "Axes"),
  ...axisSettings(130, "maximum travel", "mm", "Axes"),
  ...axisSettings(140, "motor current", "mA", "Axes"),
  ...axisSettings(150, "microsteps", "steps", "Axes"),
  ...axisSettings(170, "dual axis offset", "mm", "Axes"),
};
