// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Analysis } from "../../lib/api";
import type { AnalysisState } from "../../lib/useAnalysis";
import TimelinePanel from "./TimelinePanel";

const state = (status: "queued" | "running"): AnalysisState => ({
  phase: "active", chords: [], notes: [], error: null, starting: false, start: () => undefined,
  analysis: { id: "a", status, stage: status === "running" ? "chroma" : null, progress: 0 } as Analysis,
});
const view = (s: AnalysisState) => (
  <MemoryRouter>
    <TimelinePanel songId="s1" analysis={s} player={{ currentTime: 0, duration: 10, playing: false, seek: () => undefined }} activeId={null} pinnedId={null} onSelect={() => undefined} />
  </MemoryRouter>
);

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("worker hint", () => {
  it("appears only after the job has been queued for 20 seconds, with the command to start the worker", () => {
    render(view(state("queued")));
    expect(screen.getByText("Waiting for a free worker…")).toBeTruthy();
    expect(screen.queryByRole("note")).toBeNull();
    act(() => { vi.advanceTimersByTime(19_900); });
    expect(screen.queryByRole("note")).toBeNull();
    act(() => { vi.advanceTimersByTime(200); });
    const note = screen.getByRole("note");
    expect(note.textContent).toContain("worker may not be running");
    expect(note.textContent).toContain("python -m app.worker");
  });

  it("never appears for a job that a worker has picked up, and disappears if it does", () => {
    const { rerender } = render(view(state("queued")));
    act(() => { vi.advanceTimersByTime(25_000); });
    expect(screen.getByRole("note")).toBeTruthy();
    rerender(view(state("running")));
    expect(screen.queryByRole("note")).toBeNull();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.queryByRole("note")).toBeNull();
  });
});
