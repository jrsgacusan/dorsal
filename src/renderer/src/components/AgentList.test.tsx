import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentRow, AgentsView } from "../../../shared/agents";
import type { Layout } from "../../../shared/layout";
import { AgentList } from "./AgentList";

const TAB: Layout = { anchor: "menu-bar", shape: "tab", maxHeight: 600, notch: null };
const CAPSULE: Layout = { anchor: "corner", shape: "capsule", maxHeight: 944, notch: null };

afterEach(cleanup);

const AT = 1_800_000_000_000;

function row(overrides: Partial<AgentRow> & Pick<AgentRow, "key" | "state">): AgentRow {
  return {
    failed: false,
    title: `title ${overrides.key}`,
    repo: "api",
    worktree: "checkout-fix",
    lastMessage: `message ${overrides.key}`,
    updatedAt: AT - 4 * 60_000,
    ...overrides,
  };
}

function ready(...agents: AgentRow[]): AgentsView {
  return { status: "ready", agents, at: AT };
}

const mixed = ready(
  row({ key: "d1", state: "done" }),
  row({ key: "w1", state: "working" }),
  row({ key: "n1", state: "needs-you" }),
  row({ key: "n2", state: "needs-you" }),
);

describe("AgentList", () => {
  it("renders groups in the order Needs you, Working, Done and hides empty groups", () => {
    render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Needs you 2", "Working 1", "Done 1"]);
    cleanup();
    render(
      <AgentList
        layout={TAB}
        view={ready(row({ key: "w1", state: "working" }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Working 1",
    ]);
  });

  it("each row shows title, repo · worktree, time and the last message", () => {
    render(
      <AgentList
        layout={TAB}
        view={ready(row({ key: "a", state: "working" }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const item = screen.getByRole("listitem");
    expect(item.textContent).toContain("title a");
    expect(item.textContent).toContain("api · checkout-fix");
    expect(item.textContent).toContain("4m");
    expect(item.textContent).toContain("message a");
    expect(screen.getByRole("listitem", { name: "title a working api · checkout-fix 4m" })).toBe(
      item,
    );
  });

  it("a row's description is its last message", () => {
    render(
      <AgentList
        layout={TAB}
        view={ready(row({ key: "a", state: "working" }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const item = screen.getByRole("listitem");
    const describedBy = item.getAttribute("aria-describedby");
    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy ?? "")?.textContent).toBe("message a");
    expect(item.hasAttribute("aria-label")).toBe(false);
    expect(item.getAttribute("aria-labelledby")?.split(" ")).not.toContain(describedBy);
  });

  it("rows draw a solid focus ring", () => {
    render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const classes = screen.getAllByRole("listitem").map((item) => item.className.split(" "));
    for (const list of classes) {
      expect(list).toContain("focus-visible:outline-solid");
      expect(list).toContain("outline-hidden");
      expect(list).not.toContain("outline-none");
    }
    const panel = screen.getByRole("region", { name: "Dorsal agents" });
    expect(panel.className.split(" ")).not.toContain("outline-none");
  });

  it("drops the time clause from the row label without a timestamp", () => {
    render(
      <AgentList
        layout={TAB}
        view={ready(row({ key: "a", state: "needs-you", updatedAt: null }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(
      screen.getByRole("listitem", { name: "title a needs you api · checkout-fix" }),
    ).not.toBeNull();
  });

  it("every row is focusable", () => {
    render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    for (const item of screen.getAllByRole("listitem")) expect(item.tabIndex).toBe(0);
  });

  it("a failed run shows the crossed ring", () => {
    render(
      <AgentList
        layout={TAB}
        view={ready(row({ key: "f", state: "done", failed: true }))}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const item = screen.getByRole("listitem");
    expect(item.querySelector('[data-mark="failed"]')).not.toBeNull();
    expect(item.getAttribute("aria-labelledby")).not.toBeNull();
    expect(screen.getByRole("listitem", { name: /failed/ })).toBe(item);
  });

  it("shows No agents running in Orca when empty", () => {
    render(
      <AgentList
        layout={TAB}
        view={ready()}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("No agents running in Orca")).not.toBeNull();
  });

  it("shows Loading agents… while loading", () => {
    render(
      <AgentList
        layout={TAB}
        view={{ status: "loading" }}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("Loading agents…")).not.toBeNull();
  });

  it("shows Orca isn't running", () => {
    render(
      <AgentList
        layout={TAB}
        view={{ status: "orca-not-running", message: "Orca isn't running" }}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("Orca isn't running")).not.toBeNull();
    expect(screen.getByText("Dorsal checks again every few seconds")).not.toBeNull();
  });

  it("shows the not-installed hint", () => {
    render(
      <AgentList
        layout={TAB}
        view={{ status: "orca-not-running", message: "Orca CLI not found" }}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("Orca CLI not found")).not.toBeNull();
    expect(screen.getByText("Install Orca, or set ORCA_CLI_PATH")).not.toBeNull();
    expect(screen.queryByText("Dorsal checks again every few seconds")).toBeNull();
  });

  it("shows Can't read Orca with the message", () => {
    render(
      <AgentList
        layout={TAB}
        view={{ status: "error", message: "Orca timed out" }}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    expect(screen.getByText("Can't read Orca")).not.toBeNull();
    expect(screen.getByText("Orca timed out")).not.toBeNull();
  });

  it("Escape and the Collapse to the tab button call onCollapse", () => {
    const onCollapse = vi.fn();
    render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    fireEvent.keyDown(screen.getAllByRole("listitem")[0] as HTMLElement, { key: "Escape" });
    expect(onCollapse).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Collapse to the tab" }));
    expect(onCollapse).toHaveBeenCalledTimes(2);
  });

  it("the header has a Placement settings button", () => {
    const onOpenSettings = vi.fn();
    render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={onOpenSettings}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Placement settings" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("ignores other keys", () => {
    const onCollapse = vi.fn();
    render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    fireEvent.keyDown(screen.getAllByRole("listitem")[0] as HTMLElement, { key: "a" });
    expect(onCollapse).not.toHaveBeenCalled();
  });

  it("Escape collapses when focus is on the body", () => {
    const onCollapse = vi.fn();
    render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onCollapse).toHaveBeenCalledTimes(1);
  });

  it("Escape collapses after the focused row is removed", () => {
    const onCollapse = vi.fn();
    const { rerender } = render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    (screen.getAllByRole("listitem")[0] as HTMLElement).focus();
    rerender(
      <AgentList
        layout={TAB}
        view={{ status: "orca-not-running", message: "Orca isn't running" }}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onCollapse).toHaveBeenCalledTimes(1);
  });

  it("other keys do nothing", () => {
    const onCollapse = vi.fn();
    render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    fireEvent.keyDown(document.body, { key: "a" });
    expect(onCollapse).not.toHaveBeenCalled();
  });

  it("the listener is removed on unmount", () => {
    const onCollapse = vi.fn();
    const { unmount } = render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={onCollapse}
        onOpenSettings={() => undefined}
      />,
    );
    unmount();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onCollapse).not.toHaveBeenCalled();
  });

  it("Tab moves through every row in order", () => {
    render(
      <AgentList
        layout={TAB}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const region = screen.getByRole("region", { name: "Dorsal agents" });
    const stops = Array.from(region.querySelectorAll<HTMLElement>("[tabindex='0'], button"));
    const items = within(region).getAllByRole("listitem");
    expect(stops).toEqual([
      screen.getByRole("button", { name: "Placement settings" }),
      screen.getByRole("button", { name: "Collapse to the tab" }),
      ...items,
    ]);
    expect(items.map((item) => item.textContent?.includes("title"))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(items.map((item) => item.querySelector("span")?.textContent)).toEqual([
      "title n1",
      "title n2",
      "title w1",
      "title d1",
    ]);
    for (const stop of stops) {
      stop.focus();
      expect(document.activeElement).toBe(stop);
    }
  });

  it("the body is capped by the layout's maxHeight", () => {
    const { container } = render(
      <AgentList
        layout={{ ...TAB, maxHeight: 500 }}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const body = container.querySelector(".overflow-y-auto") as HTMLElement;
    expect(body.style.maxHeight).toBe("456px");
    cleanup();
    const capsule = render(
      <AgentList
        layout={{ ...CAPSULE, maxHeight: 500 }}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const capsuleBody = capsule.container.querySelector(".overflow-y-auto") as HTMLElement;
    expect(capsuleBody.style.maxHeight).toBe("440px");
  });

  it("the corner list is round on all corners", () => {
    render(
      <AgentList
        layout={CAPSULE}
        view={mixed}
        onCollapse={() => undefined}
        onOpenSettings={() => undefined}
      />,
    );
    const classes = screen.getByRole("region", { name: "Dorsal agents" }).className.split(" ");
    expect(classes).toContain("rounded-[16px]");
    expect(classes).toContain(
      "shadow-[0_2px_6px_rgba(0,0,0,0.4),0_0_0_1px_rgba(255,255,255,0.08)]",
    );
    expect(classes.some((name) => name.startsWith("before:"))).toBe(false);
  });
});
