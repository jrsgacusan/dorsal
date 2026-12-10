import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReplyResult } from "../../../shared/agents";
import { createReplyStore, type Outgoing, type SendReply } from "@/lib/replies";
import { ReplyBox, ReplyReceipt } from "./ReplyBox";

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});

afterEach(cleanup);

const HINT = "Enter sends to checkout fix · Esc gives the keyboard back";

function setup(
  send: SendReply = async () => ({ ok: true }),
  props: Partial<{ receipt: boolean; hint: string }> = {},
) {
  const sendSpy = vi.fn(send);
  const store = createReplyStore(sendSpy, () => 1000);
  const keyboard = vi.fn();
  const utils = render(
    <ReplyBox
      agentKey="term_a"
      title="checkout fix"
      store={store}
      keyboard={keyboard}
      hint={HINT}
      {...props}
    />,
  );
  const field = screen.getByRole("textbox", { name: "Reply to checkout fix" });
  return { ...utils, store, keyboard, send: sendSpy, field };
}

function type(field: HTMLElement, text: string) {
  fireEvent.change(field, { target: { value: text } });
}

function outgoing(status: Outgoing["status"], message: string | null = null): Outgoing {
  return { id: 1, text: "hi", status, message, sentAt: 1 };
}

describe("ReplyBox", () => {
  it("labels the field and the send button for the agent", () => {
    const { field } = setup();
    expect(field.getAttribute("placeholder")).toBe("Reply to checkout fix");
    expect(screen.getByRole("button", { name: "Send reply to checkout fix" })).not.toBeNull();
    expect(screen.getByText(HINT)).not.toBeNull();
  });

  it("typing updates that agent's draft", () => {
    const { field, store } = setup();
    type(field, "round on the total");
    expect(store.get("term_a").draft).toBe("round on the total");
    expect((field as HTMLTextAreaElement).value).toBe("round on the total");
  });

  it("pointer down takes the keyboard", () => {
    const { field, keyboard } = setup();
    fireEvent.pointerDown(field);
    expect(keyboard).toHaveBeenCalledWith(true);
  });

  it("Enter sends and gives the keyboard back", () => {
    const { field, send, keyboard } = setup();
    type(field, "hello");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ key: "term_a", text: "hello" });
    expect(keyboard).toHaveBeenLastCalledWith(false);
  });

  it("Shift+Enter does not send", () => {
    const { field, send, keyboard } = setup();
    type(field, "hello");
    fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
    expect(send).not.toHaveBeenCalled();
    expect(keyboard).not.toHaveBeenCalled();
  });

  it("Enter while composing does not send", () => {
    const { field, send, keyboard } = setup();
    type(field, "にほん");
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(send).not.toHaveBeenCalled();
    expect(keyboard).not.toHaveBeenCalled();
  });

  it("Enter on a blank draft keeps the keyboard", () => {
    const { field, send, keyboard } = setup();
    type(field, "   ");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(send).not.toHaveBeenCalled();
    expect(keyboard).not.toHaveBeenCalled();
  });

  it("Enter twice fast sends once", () => {
    const { field, send } = setup(() => new Promise<ReplyResult>(() => undefined));
    type(field, "hello");
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("Esc gives the keyboard back and does not reach the document", () => {
    const { field, keyboard } = setup();
    const onDocument = vi.fn();
    document.addEventListener("keydown", onDocument);
    fireEvent.keyDown(field, { key: "Escape" });
    document.removeEventListener("keydown", onDocument);
    expect(keyboard).toHaveBeenCalledWith(false);
    expect(onDocument).not.toHaveBeenCalled();
  });

  it("the field is read-only while sending", () => {
    const { field } = setup(() => new Promise<ReplyResult>(() => undefined));
    type(field, "hello");
    fireEvent.keyDown(field, { key: "Enter" });
    expect((field as HTMLTextAreaElement).readOnly).toBe(true);
    expect(field.getAttribute("aria-busy")).toBe("true");
  });

  it("the send button sends too", () => {
    const { field, send, keyboard } = setup();
    type(field, "hello");
    fireEvent.click(screen.getByRole("button", { name: "Send reply to checkout fix" }));
    expect(send).toHaveBeenCalledWith({ key: "term_a", text: "hello" });
    expect(keyboard).toHaveBeenLastCalledWith(false);
  });

  it("the send button does nothing on a blank draft", () => {
    const { send } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Send reply to checkout fix" }));
    expect(send).not.toHaveBeenCalled();
  });

  it("with receipt, the box shows its own receipt under the field", async () => {
    const { field } = setup(async () => ({ ok: true }), { receipt: true });
    type(field, "hello");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByText("Delivered")).not.toBeNull();
  });

  it("without receipt, the box shows no receipt", async () => {
    const { field, send } = setup(async () => ({ ok: true }));
    type(field, "hello");
    fireEvent.keyDown(field, { key: "Enter" });
    await Promise.resolve();
    expect(send).toHaveBeenCalled();
    expect(screen.queryByText("Delivered")).toBeNull();
  });

  it("with receipt, a failed reply offers Retry that resends", async () => {
    const { field, send } = setup(
      async () => ({ ok: false, reason: "failed", message: "Orca isn't running" }),
      { receipt: true },
    );
    type(field, "hello");
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("ReplyReceipt", () => {
  it("shows Sending…, Delivered, Not sent", () => {
    const { rerender } = render(<ReplyReceipt outgoing={outgoing("sending")} onRetry={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toBe("Sending…");
    rerender(<ReplyReceipt outgoing={outgoing("delivered")} onRetry={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toBe("Delivered");
    rerender(<ReplyReceipt outgoing={outgoing("not-sent")} onRetry={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toBe("Not sent");
  });

  it("a not-sent receipt offers Answer in Orca", () => {
    const onAnswer = vi.fn();
    render(<ReplyReceipt outgoing={outgoing("not-sent")} onRetry={vi.fn()} onAnswer={onAnswer} />);
    expect(screen.getByRole("status").textContent).toBe("Not sent");
    fireEvent.click(screen.getByRole("button", { name: "Answer in Orca" }));
    expect(onAnswer).toHaveBeenCalledTimes(1);
  });

  it("a failed receipt shows the message and Retry", () => {
    const onRetry = vi.fn();
    render(<ReplyReceipt outgoing={outgoing("failed", "Orca isn't running")} onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toContain("Not sent: Orca isn't running");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
