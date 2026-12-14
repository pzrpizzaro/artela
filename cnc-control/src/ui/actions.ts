/** Job / machine actions shared by buttons, keyboard shortcuts and gamepad. */
import { isJobActive, useStore } from "./store";
import { confirmDialog } from "./dialogs";
import { translate, type MsgKey } from "./i18n";

const tr = (k: MsgKey, v?: Record<string, string | number>) => translate(useStore.getState().prefs.lang, k, v);

/** Lines that do nothing on the machine (blank / comment-only / % markers). */
function isBlankLine(raw: string): boolean {
  const s = raw
    .replace(/\([^)]*\)/g, "")
    .replace(/;.*$/, "")
    .trim();
  return s === "" || s === "%";
}

export async function cycleStart(): Promise<void> {
  const s = useStore.getState();
  const { controller, progress, machine, program } = s;
  if (!controller || !s.connected) {
    s.notify("warn", tr("msg.notConnected"));
    return;
  }
  if (progress.state === "paused" || machine.status === "Hold" || machine.status === "Door") {
    await s.act((c) => c.resume());
    return;
  }
  if (isJobActive(progress)) return;
  if (!program || program.lines.length === 0) {
    s.notify("warn", tr("msg.noProgram"));
    return;
  }
  if (machine.status === "Alarm") {
    s.notify("error", tr("msg.alarmBlocks"));
    return;
  }
  if (s.singleBlock) {
    // Single block: each Cycle Start executes the next non-empty line.
    let n = s.singleBlockLine;
    while (n <= program.lines.length && isBlankLine(program.lines[n - 1])) n++;
    if (n > program.lines.length) {
      s.notify("info", tr("msg.programEnd"));
      useStore.setState({ singleBlockLine: 1 });
      return;
    }
    const line = program.lines[n - 1];
    useStore.setState({ singleBlockLine: n + 1, selectedLine: n });
    await s.act((c) => c.sendCommand(line.trim()));
    return;
  }
  await s.act(async (c) => {
    c.loadProgram(program.lines);
    await c.start(1);
  });
}

export async function runFromLine(line: number): Promise<void> {
  const s = useStore.getState();
  if (!s.program || !s.connected || isJobActive(s.progress)) return;
  const ok = await confirmDialog({
    title: tr("run.runFromTitle"),
    message: tr("run.runFromMsg", { line }),
    okLabel: tr("run.runFromHere"),
  });
  if (!ok) return;
  const program = useStore.getState().program;
  if (!program) return;
  await s.act(async (c) => {
    c.loadProgram(program.lines);
    await c.start(line);
  });
}

export async function feedHold(): Promise<void> {
  await useStore.getState().act((c) => c.pause(), { quiet: true });
}

export async function stopJob(askConfirm = true): Promise<void> {
  const s = useStore.getState();
  if (!s.controller) return;
  const running = isJobActive(s.progress) || s.machine.status === "Run";
  if (askConfirm && running && s.prefs.confirmStop) {
    // Hold first so the machine is not moving while the operator decides.
    await s.act((c) => c.pause(), { quiet: true });
    const ok = await confirmDialog({
      title: tr("run.stopTitle"),
      message: tr("run.stopMsg"),
      okLabel: tr("run.stop"),
      danger: true,
    });
    if (!ok) return;
  }
  await s.act((c) => c.stop(), { quiet: true });
}

/** Emergency stop: always immediate, no confirmation. */
export async function emergencyStop(): Promise<void> {
  const s = useStore.getState();
  if (!s.controller) return;
  await s.act(async (c) => {
    try {
      await c.stop();
    } finally {
      await c.softReset();
    }
  }, { quiet: true });
  s.addConsole("warn", tr("msg.estop"));
}

export function rewind(): void {
  const s = useStore.getState();
  if (isJobActive(s.progress)) return;
  useStore.setState({
    selectedLine: 1,
    singleBlockLine: 1,
    progress: { ...s.progress, state: "idle", currentLine: 0, linesAcked: 0, linesSent: 0, elapsedMs: 0, remainingMs: undefined },
  });
}

export async function toggleCheckMode(): Promise<void> {
  const s = useStore.getState();
  const caps = s.info?.capabilities;
  if (caps && !caps.checkMode) {
    s.notify("warn", tr("msg.checkUnsupported"));
    return;
  }
  const ok = await s.act((c) => c.sendCommand("$C"));
  if (ok) s.setCheckMode(!s.checkMode);
}

export async function sendMdi(line: string): Promise<boolean> {
  const s = useStore.getState();
  const cmd = line.trim();
  if (!cmd) return false;
  if (isJobActive(s.progress)) {
    s.notify("warn", tr("msg.busy"));
    return false;
  }
  return s.act((c) => c.sendCommand(cmd));
}
