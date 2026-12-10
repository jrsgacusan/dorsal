import { describe, expect, it, vi } from "vitest";
import type { ReplyResult } from "../../../shared/agents";
import { createReplyStore, type SendReply } from "./replies";

function deferred() {
  let resolve: (result: ReplyResult) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<ReplyResult>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function storeWith(send: SendReply, now: () => number = () => 1000) {
  return createReplyStore(send, now);
}

describe("createReplyStore", () => {
  it("a draft started for agent A and sent after selecting agent B still goes to agent A", async () => {
    const send = vi.fn<SendReply>(async () => ({ ok: true }));
    const store = storeWith(send);
    store.setDraft("A", "round on the total");
    store.setDraft("B", "");
    store.get("B");
    await store.send("A");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ key: "A", text: "round on the total" });
    expect(store.get("B").outgoing).toBeNull();
  });

  it("send marks sending before the reply resolves", () => {
    const store = storeWith(
      () => new Promise<ReplyResult>(() => undefined),
      () => 4242,
    );
    store.setDraft("A", "hello");
    void store.send("A");
    expect(store.get("A").outgoing).toMatchObject({
      text: "hello",
      status: "sending",
      sentAt: 4242,
    });
  });

  it("delivered clears the draft", async () => {
    const store = storeWith(async () => ({ ok: true }));
    store.setDraft("A", "hello");
    await store.send("A");
    expect(store.get("A").draft).toBe("");
    expect(store.get("A").outgoing).toMatchObject({ status: "delivered", message: null });
  });

  it("failed keeps the draft and the message", async () => {
    const store = storeWith(async () => ({
      ok: false,
      reason: "failed",
      message: "Orca isn't running",
    }));
    store.setDraft("A", "hello");
    await store.send("A");
    expect(store.get("A").draft).toBe("hello");
    expect(store.get("A").outgoing).toMatchObject({
      status: "failed",
      message: "Orca isn't running",
    });
  });

  it("menu becomes not-sent and keeps the draft", async () => {
    const store = storeWith(async () => ({
      ok: false,
      reason: "menu",
      message: "Answer this one in Orca",
    }));
    store.setDraft("A", "hello");
    await store.send("A");
    expect(store.get("A").draft).toBe("hello");
    expect(store.get("A").outgoing).toMatchObject({
      status: "not-sent",
      message: "Answer this one in Orca",
    });
  });

  it("a thrown send becomes failed", async () => {
    const store = storeWith(async () => {
      throw new Error("ipc down");
    });
    store.setDraft("A", "hello");
    await store.send("A");
    expect(store.get("A").outgoing).toMatchObject({ status: "failed", message: "ipc down" });
    expect(store.get("A").draft).toBe("hello");
  });

  it("send while sending is a no-op", async () => {
    const pending = deferred();
    const send = vi.fn<SendReply>(() => pending.promise);
    const store = storeWith(send);
    store.setDraft("A", "hello");
    const first = store.send("A");
    await store.send("A");
    pending.resolve({ ok: true });
    await first;
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("blank draft does not send", async () => {
    const send = vi.fn<SendReply>(async () => ({ ok: true }));
    const store = storeWith(send);
    store.setDraft("A", "   ");
    await store.send("A");
    expect(send).not.toHaveBeenCalled();
    expect(store.get("A").outgoing).toBeNull();
  });

  it("sends the untrimmed text", async () => {
    const send = vi.fn<SendReply>(async () => ({ ok: true }));
    const store = storeWith(send);
    store.setDraft("A", "  hello\n");
    await store.send("A");
    expect(send).toHaveBeenCalledWith({ key: "A", text: "  hello\n" });
  });

  it("retry resends the outgoing text", async () => {
    const send = vi
      .fn<SendReply>()
      .mockResolvedValueOnce({ ok: false, reason: "failed", message: "nope" })
      .mockResolvedValueOnce({ ok: true });
    const store = storeWith(send);
    store.setDraft("A", "hello");
    await store.send("A");
    await store.retry("A");
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith({ key: "A", text: "hello" });
    expect(store.get("A").outgoing?.status).toBe("delivered");
    expect(store.get("A").draft).toBe("");
  });

  it("delivered keeps a draft the user edited", async () => {
    const send = vi
      .fn<SendReply>()
      .mockResolvedValueOnce({ ok: false, reason: "failed", message: "nope" })
      .mockResolvedValueOnce({ ok: true });
    const store = storeWith(send);
    store.setDraft("A", "one");
    await store.send("A");
    store.setDraft("A", "one edited");
    await store.retry("A");
    expect(send).toHaveBeenLastCalledWith({ key: "A", text: "one" });
    expect(store.get("A").draft).toBe("one edited");
  });

  it("delivered clears the draft when it still holds the sent text", async () => {
    const store = storeWith(async () => ({ ok: true }));
    store.setDraft("A", "one");
    await store.send("A");
    expect(store.get("A").draft).toBe("");
  });

  it("retry does nothing after delivered", async () => {
    const send = vi.fn<SendReply>(async () => ({ ok: true }));
    const store = storeWith(send);
    store.setDraft("A", "one");
    await store.send("A");
    await store.retry("A");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("retry does nothing after not-sent", async () => {
    const send = vi.fn<SendReply>(async () => ({
      ok: false,
      reason: "menu",
      message: "Answer this one in Orca",
    }));
    const store = storeWith(send);
    store.setDraft("A", "one");
    await store.send("A");
    await store.retry("A");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("retry with nothing outgoing does nothing", async () => {
    const send = vi.fn<SendReply>(async () => ({ ok: true }));
    const store = storeWith(send);
    await store.retry("A");
    expect(send).not.toHaveBeenCalled();
  });

  it("retry while sending is a no-op", async () => {
    const pending = deferred();
    const send = vi.fn<SendReply>(() => pending.promise);
    const store = storeWith(send);
    store.setDraft("A", "hello");
    const first = store.send("A");
    await store.retry("A");
    pending.resolve({ ok: true });
    await first;
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("drafts are kept per agent", () => {
    const store = storeWith(async () => ({ ok: true }));
    store.setDraft("A", "one");
    store.setDraft("B", "two");
    expect(store.get("A").draft).toBe("one");
    expect(store.get("B").draft).toBe("two");
  });

  it("get is stable until the key changes", () => {
    const store = storeWith(async () => ({ ok: true }));
    store.setDraft("A", "one");
    const first = store.get("A");
    expect(store.get("A")).toBe(first);
    store.setDraft("B", "two");
    expect(store.get("A")).toBe(first);
    store.setDraft("A", "three");
    expect(store.get("A")).not.toBe(first);
  });

  it("an unknown key is empty and shared", () => {
    const store = storeWith(async () => ({ ok: true }));
    expect(store.get("x")).toEqual({ draft: "", outgoing: null });
    expect(store.get("x")).toBe(store.get("y"));
  });

  it("notifies subscribers on change and stops after unsubscribe", () => {
    const store = storeWith(async () => ({ ok: true }));
    const listener = vi.fn();
    const off = store.subscribe(listener);
    const before = store.version();
    store.setDraft("A", "one");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.version()).toBeGreaterThan(before);
    off();
    store.setDraft("A", "two");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("setting the same draft does not notify", () => {
    const store = storeWith(async () => ({ ok: true }));
    store.setDraft("A", "one");
    const listener = vi.fn();
    store.subscribe(listener);
    store.setDraft("A", "one");
    expect(listener).not.toHaveBeenCalled();
  });
});
