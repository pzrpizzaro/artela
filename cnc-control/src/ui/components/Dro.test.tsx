import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { Dro } from "./Dro";
import { useStore } from "../store";
import { setupConnected, resetStore } from "../test/mockController";

describe("Dro", () => {
  beforeEach(() => resetStore());

  it("renders work and machine coordinates for X Y Z", () => {
    setupConnected();
    act(() => {
      useStore.setState({
        machine: {
          ...useStore.getState().machine,
          status: "Idle",
          wpos: { x: 12.345, y: -3.2, z: 0.5 },
          mpos: { x: -100, y: -200.125, z: -10 },
        },
      });
    });
    render(<Dro />);
    expect(screen.getByTestId("dro-work-x")).toHaveTextContent("12.345");
    expect(screen.getByTestId("dro-work-y")).toHaveTextContent("-3.200");
    expect(screen.getByTestId("dro-work-z")).toHaveTextContent("0.500");
    expect(screen.getByTestId("dro-mach-x")).toHaveTextContent("-100.000");
    expect(screen.getByTestId("dro-mach-y")).toHaveTextContent("-200.125");
    expect(screen.queryByTestId("dro-work-a")).toBeNull();
  });

  it("shows the A axis when reported", () => {
    setupConnected();
    act(() => {
      useStore.setState({
        machine: { ...useStore.getState().machine, wpos: { x: 0, y: 0, z: 0, a: 90 }, mpos: { x: 0, y: 0, z: 0, a: 90 } },
      });
    });
    render(<Dro />);
    expect(screen.getByTestId("dro-work-a")).toHaveTextContent("90.000");
  });

  it("displays inches when the unit preference is inch", () => {
    setupConnected();
    act(() => {
      useStore.getState().setPrefs({ units: "inch" });
      useStore.setState({ machine: { ...useStore.getState().machine, wpos: { x: 25.4, y: 0, z: 0 } } });
    });
    render(<Dro />);
    expect(screen.getByTestId("dro-work-x")).toHaveTextContent("1.0000");
  });

  it("zero buttons and editable values call the controller", async () => {
    const c = setupConnected();
    render(<Dro />);
    fireEvent.click(screen.getByRole("button", { name: "Zero X" }));
    expect(c.setWorkZero).toHaveBeenCalledWith(["x"]);
    fireEvent.click(screen.getByRole("button", { name: "Zero toate" }));
    expect(c.setWorkZero).toHaveBeenCalledWith(["x", "y", "z"]);
    fireEvent.click(screen.getByRole("button", { name: "Mergi la zero" }));
    expect(c.goToWorkZero).toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("dro-work-y"));
    const input = screen.getByRole("textbox", { name: /Y/ });
    fireEvent.change(input, { target: { value: "15.5" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(c.setWorkZero).toHaveBeenCalledWith(["y"], 15.5);
  });

  it("disables zeroing while disconnected", () => {
    render(<Dro />);
    expect(screen.getByRole("button", { name: "Zero X" })).toBeDisabled();
  });
});
