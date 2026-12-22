import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { useStore, CONSOLE_LIMIT, STATE_THROTTLE_MS } from "./store";
import { emptyMachineState } from "../core/types";
import { setupConnected, resetStore } from "./test/mockController";
import { AlarmBanner, ToolChangeModal } from "./components/Overlays";
import { StatusPill } from "./components/TopBar";

describe("store", () => {
  beforeEach(() => resetStore());
  afterEach(() => vi.useRealTimers());

  it("applies controller state updates (throttled, latest wins)", () => {
    vi.useFakeTimers();
    const c = setupConnected();
    vi.advanceTimersByTime(1000);
    const s1 = { ...emptyMachineState(), status: "Run" as const, wpos: { x: 1, y: 2, z: 3 } };
    c.emit("state", s1);
    expect(useStore.getState().machine.status).toBe("Run"); // leading edge applied immediately
    for (let i = 0; i < 50; i++) c.emit("state", { ...s1, wpos: { x: i, y: 0, z: 0 } });
    expect(useStore.getState().machine.wpos.x).toBe(1); // coalesced
    vi.advanceTimersByTime(STATE_THROTTLE_MS + 5);
    expect(useStore.getState().machine.wpos.x).toBe(49);
  });

  it("keeps the console as a capped ring buffer", () => {
    vi.useFakeTimers();
    const c = setupConnected();
    for (let i = 0; i < CONSOLE_LIMIT + 500; i++) c.emit("console", { id: i, time: 0, direction: "rx", text: `ok ${i}` });
    vi.advanceTimersByTime(500);
    const con = useStore.getState().console;
    expect(con.length).toBe(CONSOLE_LIMIT);
    expect(con[con.length - 1].text).toBe(`ok ${CONSOLE_LIMIT + 499}`);
  });

  it("tracks progress, alarm, error and tool change events", () => {
    const c = setupConnected();
    c.emit("progress", { state: "running", linesAcked: 5, linesSent: 9, totalLines: 100, currentLine: 6, elapsedMs: 1000 });
    expect(useStore.getState().progress.state).toBe("running");
    c.emit("alarm", { code: 1, message: "Hard limit triggered" });
    expect(useStore.getState().alarm).toEqual({ code: 1, message: "Hard limit triggered" });
    c.emit("error", { code: 20, message: "Unsupported command", line: 12 });
    expect(useStore.getState().error?.line).toBe(12);
    c.emit("toolChange", 3);
    expect(useStore.getState().toolChange).toBe(3);
    c.emit("disconnect", "cable unplugged");
    expect(useStore.getState().connected).toBe(false);
    expect(useStore.getState().machine.status).toBe("Disconnected");
  });

  it("status pill, alarm banner and tool change modal react to events", async () => {
    const c = setupConnected();
    render(
      <>
        <StatusPill />
        <AlarmBanner />
        <ToolChangeModal />
      </>,
    );
    expect(screen.getByRole("status", { name: "Starea mașinii" })).toHaveAttribute("data-status", "Idle");
    act(() => {
      c.emit("state", { ...emptyMachineState(), status: "Alarm" });
      c.emit("alarm", { code: 2, message: "Soft limit" });
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, STATE_THROTTLE_MS + 20));
    });
    expect(screen.getByRole("status", { name: "Starea mașinii" })).toHaveAttribute("data-status", "Alarm");
    expect(screen.getByRole("alert")).toHaveTextContent("Soft limit");
    fireEvent.click(screen.getByRole("button", { name: "Deblochează" }));
    await act(async () => {});
    expect(c.unlock).toHaveBeenCalled();

    act(() => c.emit("toolChange", 4));
    expect(screen.getByRole("dialog")).toHaveTextContent("T4");
    fireEvent.click(screen.getByRole("button", { name: "Continuă" }));
    await act(async () => {});
    expect(c.resume).toHaveBeenCalled();
    expect(useStore.getState().toolChange).toBeNull();
  });

  it("loads a program, parses it and forwards it to the controller", async () => {
    const c = setupConnected();
    await act(async () => {
      await useStore.getState().loadProgramText("t.nc", "G21 G90\nG0 X10 Y10\nG1 Z-1 F100\nG1 X20\nM30\n");
    });
    const p = useStore.getState().program!;
    expect(p.lines.length).toBe(5);
    expect(p.toolpath?.segments.length).toBeGreaterThan(0);
    expect(c.loadProgram).toHaveBeenCalledWith(p.lines);
  });
});
