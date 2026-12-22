import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { JogPad } from "./JogPad";
import { useStore } from "../store";
import { setupConnected, resetStore } from "../test/mockController";
import { CONTINUOUS_DISTANCE } from "../jog";

describe("JogPad", () => {
  beforeEach(() => resetStore());

  it("jogs by the selected step and feed", () => {
    const c = setupConnected();
    render(<JogPad />);
    fireEvent.click(screen.getByRole("button", { name: "Jog X+" }));
    expect(c.jog).toHaveBeenLastCalledWith({ axes: { x: 1 }, feed: 1000 });

    fireEvent.click(screen.getByRole("radio", { name: "10" }));
    fireEvent.click(screen.getByRole("button", { name: "Jog Y-" }));
    expect(c.jog).toHaveBeenLastCalledWith({ axes: { y: -10 }, feed: 1000 });

    fireEvent.change(screen.getByRole("slider", { name: "Avans jog" }), { target: { value: "2500" } });
    fireEvent.click(screen.getByRole("radio", { name: "0.1" }));
    fireEvent.click(screen.getByRole("button", { name: "Jog Z-" }));
    expect(c.jog).toHaveBeenLastCalledWith({ axes: { z: -0.1 }, feed: 2500 });

    fireEvent.click(screen.getByRole("button", { name: "Jog X+ Y-" }));
    expect(c.jog).toHaveBeenLastCalledWith({ axes: { x: 0.1, y: -0.1 }, feed: 2500 });
  });

  it("continuous mode jogs on press and cancels on release", () => {
    const c = setupConnected();
    act(() => useStore.getState().setPrefs({ jogStep: 0 }));
    render(<JogPad />);
    const btn = screen.getByRole("button", { name: "Jog X-" });
    fireEvent.pointerDown(btn, { pointerId: 1 });
    expect(c.jog).toHaveBeenLastCalledWith({ axes: { x: -CONTINUOUS_DISTANCE }, feed: 1000 });
    fireEvent.click(btn); // click must not issue an extra step
    expect(c.jog).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(btn, { pointerId: 1 });
    expect(c.jogCancel).toHaveBeenCalledTimes(1);
  });

  it("does not jog when the machine is in alarm or a job runs", () => {
    const c = setupConnected();
    act(() => useStore.setState({ machine: { ...useStore.getState().machine, status: "Alarm" } }));
    render(<JogPad />);
    expect(screen.getByRole("button", { name: "Jog X+" })).toBeDisabled();
    act(() =>
      useStore.setState({
        machine: { ...useStore.getState().machine, status: "Idle" },
        progress: { ...useStore.getState().progress, state: "running" },
      }),
    );
    expect(screen.getByRole("button", { name: "Jog X+" })).toBeDisabled();
    expect(c.jog).not.toHaveBeenCalled();
  });

  it("toggles keyboard jogging", () => {
    setupConnected();
    render(<JogPad />);
    const t = screen.getByRole("button", { name: "Jog tastatură" });
    expect(t).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(t);
    expect(useStore.getState().prefs.keyboardJog).toBe(true);
  });
});
