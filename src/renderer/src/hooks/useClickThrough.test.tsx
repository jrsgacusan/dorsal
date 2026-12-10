import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useClickThrough } from "./useClickThrough";

function Harness({
  setInteractive,
  onRecheck,
  onFollow,
}: {
  setInteractive: (interactive: boolean) => void;
  onRecheck?: (recheck: () => void) => void;
  onFollow?: (follow: (ms: number) => void) => void;
}) {
  const { recheck, follow } = useClickThrough(setInteractive);
  onRecheck?.(recheck);
  onFollow?.(follow);
  return (
    <div>
      <div data-interactive data-testid="shape">
        <button type="button">inside</button>
      </div>
      <div data-testid="empty" />
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "elementFromPoint");
});

describe("useClickThrough", () => {
  it("tells main it is not interactive once on mount", () => {
    const setInteractive = vi.fn();
    render(<Harness setInteractive={setInteractive} />);
    expect(setInteractive).toHaveBeenCalledTimes(1);
    expect(setInteractive).toHaveBeenCalledWith(false);
  });

  it("turns interaction on over a data-interactive element and off elsewhere, once per change", () => {
    const setInteractive = vi.fn();
    const { getByText, getByTestId } = render(<Harness setInteractive={setInteractive} />);
    setInteractive.mockClear();
    fireEvent.pointerMove(getByTestId("empty"));
    expect(setInteractive).not.toHaveBeenCalled();
    fireEvent.pointerMove(getByText("inside"));
    fireEvent.pointerMove(getByTestId("shape"));
    expect(setInteractive).toHaveBeenCalledTimes(1);
    expect(setInteractive).toHaveBeenLastCalledWith(true);
    fireEvent.pointerMove(getByTestId("empty"));
    fireEvent.pointerMove(getByTestId("empty"));
    expect(setInteractive).toHaveBeenCalledTimes(2);
    expect(setInteractive).toHaveBeenLastCalledWith(false);
  });

  it("treats a portaled popup marked data-interactive as interactive", () => {
    const setInteractive = vi.fn();
    render(<Harness setInteractive={setInteractive} />);
    const popup = document.createElement("div");
    popup.setAttribute("data-interactive", "");
    const item = document.createElement("span");
    popup.appendChild(item);
    document.body.appendChild(popup);
    fireEvent.pointerMove(item);
    expect(setInteractive).toHaveBeenCalledWith(true);
    popup.remove();
  });

  it("turns interaction off when the pointer leaves the window", () => {
    const setInteractive = vi.fn();
    const { getByTestId } = render(<Harness setInteractive={setInteractive} />);
    fireEvent.pointerMove(getByTestId("shape"));
    setInteractive.mockClear();
    fireEvent.mouseLeave(document.documentElement);
    expect(setInteractive).toHaveBeenCalledTimes(1);
    expect(setInteractive).toHaveBeenLastCalledWith(false);
  });

  it("recheck re-reads the element under the last pointer position", () => {
    const setInteractive = vi.fn();
    let recheck: () => void = () => undefined;
    const { getByText, getByTestId } = render(
      <Harness
        setInteractive={setInteractive}
        onRecheck={(next) => {
          recheck = next;
        }}
      />,
    );
    fireEvent.pointerMove(getByTestId("empty"), { clientX: 12, clientY: 34 });
    setInteractive.mockClear();
    const elementFromPoint = vi.fn();
    Object.defineProperty(document, "elementFromPoint", {
      value: elementFromPoint,
      configurable: true,
    });
    elementFromPoint.mockReturnValue(getByText("inside"));
    act(() => recheck());
    expect(elementFromPoint).toHaveBeenCalledWith(12, 34);
    expect(setInteractive).toHaveBeenLastCalledWith(true);
    elementFromPoint.mockReturnValue(getByTestId("empty"));
    act(() => recheck());
    expect(setInteractive).toHaveBeenLastCalledWith(false);
    Reflect.deleteProperty(document, "elementFromPoint");
  });

  it("recheck with no known pointer position reports not interactive", () => {
    const setInteractive = vi.fn();
    let recheck: () => void = () => undefined;
    render(
      <Harness
        setInteractive={setInteractive}
        onRecheck={(next) => {
          recheck = next;
        }}
      />,
    );
    setInteractive.mockClear();
    act(() => recheck());
    expect(setInteractive).not.toHaveBeenCalledWith(true);
  });

  it("stops listening after unmount", () => {
    const setInteractive = vi.fn();
    const { getByTestId, unmount } = render(<Harness setInteractive={setInteractive} />);
    const shape = getByTestId("shape");
    unmount();
    setInteractive.mockClear();
    document.body.appendChild(shape);
    fireEvent.pointerMove(shape);
    expect(setInteractive).not.toHaveBeenCalled();
  });

  it("follow rechecks every frame until the window ends", () => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
      ],
    });
    const elementFromPoint = vi.fn().mockReturnValue(null);
    Object.defineProperty(document, "elementFromPoint", {
      value: elementFromPoint,
      configurable: true,
    });
    let follow: (ms: number) => void = () => undefined;
    render(
      <Harness
        setInteractive={vi.fn()}
        onFollow={(next) => {
          follow = next;
        }}
      />,
    );
    fireEvent.pointerMove(document.body, { clientX: 1, clientY: 2 });
    elementFromPoint.mockClear();
    act(() => follow(32));
    expect(elementFromPoint).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(elementFromPoint).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(elementFromPoint).toHaveBeenCalledTimes(2);
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(elementFromPoint).toHaveBeenCalledTimes(2);
  });

  it("follow restarts its window when called again", () => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
      ],
    });
    const elementFromPoint = vi.fn().mockReturnValue(null);
    Object.defineProperty(document, "elementFromPoint", {
      value: elementFromPoint,
      configurable: true,
    });
    let follow: (ms: number) => void = () => undefined;
    render(
      <Harness
        setInteractive={vi.fn()}
        onFollow={(next) => {
          follow = next;
        }}
      />,
    );
    fireEvent.pointerMove(document.body, { clientX: 1, clientY: 2 });
    elementFromPoint.mockClear();
    act(() => follow(32));
    act(() => {
      vi.advanceTimersByTime(32);
    });
    act(() => follow(32));
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(elementFromPoint).toHaveBeenCalledTimes(4);
  });

  it("does not become interactive from a stale point after the pointer leaves", () => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
      ],
    });
    const setInteractive = vi.fn();
    let follow: (ms: number) => void = () => undefined;
    const { container } = render(
      <Harness
        setInteractive={setInteractive}
        onFollow={(next) => {
          follow = next;
        }}
      />,
    );
    const shape = container.querySelector("[data-testid='shape']") as HTMLElement;
    const elementFromPoint = vi.fn().mockReturnValue(shape);
    Object.defineProperty(document, "elementFromPoint", {
      value: elementFromPoint,
      configurable: true,
    });
    fireEvent.pointerMove(shape, { clientX: 5, clientY: 6 });
    fireEvent.mouseLeave(document.documentElement);
    act(() => follow(100));
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(setInteractive).toHaveBeenLastCalledWith(false);
  });

  it("follow stops rechecking after unmount", () => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
      ],
    });
    const elementFromPoint = vi.fn().mockReturnValue(null);
    Object.defineProperty(document, "elementFromPoint", {
      value: elementFromPoint,
      configurable: true,
    });
    let follow: (ms: number) => void = () => undefined;
    const { unmount } = render(
      <Harness
        setInteractive={vi.fn()}
        onFollow={(next) => {
          follow = next;
        }}
      />,
    );
    fireEvent.pointerMove(document.body, { clientX: 1, clientY: 2 });
    elementFromPoint.mockClear();
    act(() => follow(640));
    unmount();
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(elementFromPoint).not.toHaveBeenCalled();
  });
});
