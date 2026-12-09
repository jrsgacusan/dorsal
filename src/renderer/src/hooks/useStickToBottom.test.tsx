import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useStickToBottom } from "./useStickToBottom";

function viewportWith(metrics: { scrollHeight: number; clientHeight: number; scrollTop: number }) {
  const element = document.createElement("div");
  Object.defineProperty(element, "scrollHeight", {
    configurable: true,
    get: () => metrics.scrollHeight,
  });
  Object.defineProperty(element, "clientHeight", {
    configurable: true,
    get: () => metrics.clientHeight,
  });
  let top = metrics.scrollTop;
  Object.defineProperty(element, "scrollTop", {
    configurable: true,
    get: () => top,
    set: (value: number) => {
      top = value;
    },
  });
  return element;
}

describe("useStickToBottom", () => {
  it("scrolls to the bottom on mount", () => {
    const element = viewportWith({ scrollHeight: 1000, clientHeight: 300, scrollTop: 0 });
    renderHook(({ signature }) => useStickToBottom({ current: element }, signature), {
      initialProps: { signature: "1" },
    });
    expect(element.scrollTop).toBe(1000);
  });

  it("stays at the bottom when new turns arrive", () => {
    const element = viewportWith({ scrollHeight: 1000, clientHeight: 300, scrollTop: 700 });
    const ref = { current: element };
    const { result, rerender } = renderHook(({ signature }) => useStickToBottom(ref, signature), {
      initialProps: { signature: "1" },
    });
    act(() => result.current.onScroll());
    expect(result.current.atBottom).toBe(true);
    Object.defineProperty(element, "scrollHeight", { configurable: true, get: () => 1400 });
    rerender({ signature: "2" });
    expect(element.scrollTop).toBe(1400);
  });

  it("follows a new last turn when the count stays the same", () => {
    const element = viewportWith({ scrollHeight: 1000, clientHeight: 300, scrollTop: 700 });
    const ref = { current: element };
    const { result, rerender } = renderHook(({ signature }) => useStickToBottom(ref, signature), {
      initialProps: { signature: "20:a:5" },
    });
    act(() => result.current.onScroll());
    Object.defineProperty(element, "scrollHeight", { configurable: true, get: () => 1300 });
    rerender({ signature: "20:b:5" });
    expect(element.scrollTop).toBe(1300);
  });

  it("keeps the position when scrolled up", () => {
    const element = viewportWith({ scrollHeight: 1000, clientHeight: 300, scrollTop: 100 });
    const ref = { current: element };
    const { result, rerender } = renderHook(({ signature }) => useStickToBottom(ref, signature), {
      initialProps: { signature: "1" },
    });
    element.scrollTop = 100;
    act(() => result.current.onScroll());
    expect(result.current.atBottom).toBe(false);
    Object.defineProperty(element, "scrollHeight", { configurable: true, get: () => 1400 });
    rerender({ signature: "2" });
    expect(element.scrollTop).toBe(100);
  });

  it("treats within 24 px as the bottom", () => {
    const element = viewportWith({ scrollHeight: 1000, clientHeight: 300, scrollTop: 676 });
    const { result } = renderHook(() => useStickToBottom({ current: element }, "1"));
    act(() => result.current.onScroll());
    expect(result.current.atBottom).toBe(true);
    element.scrollTop = 675;
    act(() => result.current.onScroll());
    expect(result.current.atBottom).toBe(false);
  });
});
