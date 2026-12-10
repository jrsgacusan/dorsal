import { afterEach, describe, expect, it, vi } from "vitest";
import { setupLogging, type LoggerLike } from "./logging";

const original = {
  log: console.log,
  info: console.info,
  warn: console.warn,
  error: console.error,
};

function fakeLogger(): LoggerLike {
  return {
    transports: { file: { maxSize: 0 } },
    functions: { log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}

describe("setupLogging", () => {
  afterEach(() => {
    Object.assign(console, original);
  });

  it("caps the file transport at 1 MB", () => {
    const fake = fakeLogger();
    setupLogging(fake);
    expect(fake.transports.file.maxSize).toBe(1048576);
  });

  it("routes console through the logger", () => {
    const fake = fakeLogger();
    setupLogging(fake);
    expect(console.error).toBe(fake.functions["error"]);
    expect(console.log).toBe(fake.functions["log"]);
    expect(console.info).toBe(fake.functions["info"]);
    expect(console.warn).toBe(fake.functions["warn"]);
  });
});
