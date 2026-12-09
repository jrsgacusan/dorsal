import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Announcer } from "./Announcer";

afterEach(cleanup);

describe("Announcer", () => {
  it("renders one atomic polite status with the sentence", () => {
    render(<Announcer view={{ status: "ready", agents: [], at: 0 }} />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.getAttribute("aria-atomic")).toBe("true");
    expect(status.textContent).toBe("No agents running in Orca");
    expect(screen.getByRole("alert").textContent).toBe("");
  });

  it("error goes to an alert", () => {
    render(<Announcer view={{ status: "error", message: "Orca timed out" }} />);
    expect(screen.getByRole("alert").textContent).toBe("Can't read Orca: Orca timed out");
  });

  it("an error is announced once, by the alert", () => {
    render(<Announcer view={{ status: "error", message: "Orca timed out" }} />);
    expect(screen.getByRole("status").textContent).toBe("");
    expect(screen.getByRole("alert").textContent).toBe("Can't read Orca: Orca timed out");
  });
});
