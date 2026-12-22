import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { DICTS, translate } from "./i18n";
import { useStore } from "./store";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { resetStore } from "./test/mockController";

describe("i18n", () => {
  beforeEach(() => resetStore());

  it("has the same keys in both languages and no empty strings", () => {
    const ro = Object.keys(DICTS.ro).sort();
    const en = Object.keys(DICTS.en).sort();
    expect(ro).toEqual(en);
    for (const lang of ["ro", "en"] as const) for (const v of Object.values(DICTS[lang])) expect(v.length).toBeGreaterThan(0);
  });

  it("interpolates variables", () => {
    expect(translate("en", "job.lineOf", { a: 5, b: 10 })).toBe("5 / 10");
    expect(translate("ro", "file.lines", { n: 42 })).toBe("42 linii");
  });

  it("defaults to Romanian and switches to English", () => {
    render(<Sidebar />);
    expect(screen.getByRole("tab", { name: /Rulare program/ })).toBeInTheDocument();
    act(() => useStore.getState().setPrefs({ lang: "en" }));
    expect(screen.getByRole("tab", { name: /Program Run/ })).toBeInTheDocument();
    expect(screen.queryByText("Rulare program")).toBeNull();
  });

  it("language button in the top bar toggles the language and persists it", () => {
    render(<TopBar />);
    expect(screen.getByRole("button", { name: "Conectare" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Limba/ }));
    expect(useStore.getState().prefs.lang).toBe("en");
    expect(screen.getByRole("button", { name: "Connect" })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("axion.prefs.v1")!).lang).toBe("en");
  });
});
