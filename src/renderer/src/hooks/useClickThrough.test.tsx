import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useClickThrough } from "./useClickThrough";

function Harness({ setInteractive }: { setInteractive: (interactive: boolean) => void }) {
  useClickThrough(setInteractive);
  return (
    <div>
      <div data-interactive data-testid="shape">
        <button type="button">inside</button>
      </div>
      <div data-testid="empty" />
    </div>
  );
}

afterEach(cleanup);

describe("useClickThrough", () => {
  it("turns interaction on over a data-interactive element and off elsewhere, once per change", () => {
    const setInteractive = vi.fn();
    const { getByText, getByTestId } = render(<Harness setInteractive={setInteractive} />);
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

  it("turns interaction off when the pointer leaves the page", () => {
    const setInteractive = vi.fn();
    const { getByTestId } = render(<Harness setInteractive={setInteractive} />);
    fireEvent.pointerMove(getByTestId("shape"));
    fireEvent.pointerLeave(document);
    expect(setInteractive).toHaveBeenLastCalledWith(false);
    expect(setInteractive).toHaveBeenCalledTimes(2);
  });

  it("stops listening after unmount", () => {
    const setInteractive = vi.fn();
    const { getByTestId, unmount } = render(<Harness setInteractive={setInteractive} />);
    const shape = getByTestId("shape");
    unmount();
    document.body.appendChild(shape);
    fireEvent.pointerMove(shape);
    expect(setInteractive).not.toHaveBeenCalled();
  });
});
