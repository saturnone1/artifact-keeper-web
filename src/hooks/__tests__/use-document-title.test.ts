// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { renderHook, cleanup } from "@testing-library/react";
import { useDocumentTitle } from "../use-document-title";

afterEach(() => {
  cleanup();
  document.title = "LIG Artifact Keeper";
});

describe("useDocumentTitle", () => {
  it("sets document.title with the app name suffix", () => {
    renderHook(() => useDocumentTitle("Repositories"));
    expect(document.title).toBe("Repositories · LIG Artifact Keeper");
  });

  it("falls back to the app name for an empty title", () => {
    renderHook(() => useDocumentTitle(""));
    expect(document.title).toBe("LIG Artifact Keeper");
  });

  it("restores the previous title on unmount", () => {
    document.title = "LIG Artifact Keeper";
    const { unmount } = renderHook(() => useDocumentTitle("Search"));
    expect(document.title).toBe("Search · LIG Artifact Keeper");
    unmount();
    expect(document.title).toBe("LIG Artifact Keeper");
  });

  it("updates the title when the value changes", () => {
    const { rerender } = renderHook(({ title }) => useDocumentTitle(title), {
      initialProps: { title: "Packages" },
    });
    expect(document.title).toBe("Packages · LIG Artifact Keeper");
    rerender({ title: "my-package" });
    expect(document.title).toBe("my-package · LIG Artifact Keeper");
  });
});
