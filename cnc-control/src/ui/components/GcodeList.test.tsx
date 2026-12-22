import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GcodeList } from "./GcodeList";
import { resetStore } from "../test/mockController";

describe("GcodeList (virtualised)", () => {
  beforeEach(() => resetStore());

  it("renders only the visible rows for 100k lines", () => {
    const lines = Array.from({ length: 100_000 }, (_, i) => `G1 X${i} Y${i * 2} F1000`);
    const { container } = render(<GcodeList lines={lines} currentLine={0} selectedLine={1} fallbackHeight={440} />);
    const rows = container.querySelectorAll(".gline");
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.length).toBeLessThan(60);
    // total scroll height represents all lines
    const inner = container.querySelector(".vlist-inner") as HTMLElement;
    expect(inner.style.height).toBe(`${100_000 * 22}px`);
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("renders rows around the scroll position", () => {
    const lines = Array.from({ length: 100_000 }, (_, i) => `N${i + 1} G0 X1`);
    const { container } = render(<GcodeList lines={lines} currentLine={0} selectedLine={1} fallbackHeight={440} />);
    const list = container.querySelector(".vlist") as HTMLElement;
    list.scrollTop = 50_000 * 22;
    fireEvent.scroll(list);
    const nums = Array.from(container.querySelectorAll(".gline")).map((el) => Number(el.getAttribute("data-line")));
    expect(Math.min(...nums)).toBeGreaterThan(49_980);
    expect(Math.max(...nums)).toBeLessThan(50_060);
    expect(nums.length).toBeLessThan(60);
  });

  it("highlights the current line and reports selection", () => {
    const onSelect = vi.fn();
    const lines = ["G21", "G0 X0", "G1 X10 F100", "M30"];
    const { container } = render(<GcodeList lines={lines} currentLine={3} selectedLine={2} onSelect={onSelect} />);
    expect(container.querySelector('[data-line="3"]')).toHaveClass("current");
    expect(container.querySelector('[data-line="2"]')).toHaveClass("selected");
    fireEvent.click(container.querySelector('[data-line="4"]')!);
    expect(onSelect).toHaveBeenCalledWith(4);
  });
});
