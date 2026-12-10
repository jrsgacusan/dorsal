import { describe, expect, it, vi } from "vitest";
import { parsePhysFootprint, readPhysFootprint, type ExecFileLike } from "./footprint";

const sample = [
  "claude [36271]: 64-bit    Footprint: 132204224 B (16384 bytes per page)",
  "Auxiliary data:",
  "    phys_footprint: 134399680 B",
  "    phys_footprint_peak: 167429800 B",
  "zsh [37990]: 64-bit    Footprint: 2441552 B (16384 bytes per page)",
  "Auxiliary data:",
  "    phys_footprint: 2457936 B",
  "    phys_footprint_peak: 2539856 B",
  "Summary Footprint: 134596624 B",
].join("\n");

function fake(stdout: string, error: Error | null = null) {
  const calls: { file: string; args: readonly string[]; options: { timeout: number } }[] = [];
  const run: ExecFileLike = (file, args, options, callback) => {
    calls.push({ file, args, options });
    callback(error, stdout, "");
    return undefined;
  };
  return { run: vi.fn(run), calls };
}

describe("parsePhysFootprint", () => {
  it("parses and sums phys_footprint lines", () => {
    expect(parsePhysFootprint(sample, [36271, 37990])).toEqual({
      bytes: 134399680 + 2457936,
      processes: 2,
    });
  });

  it("ignores processes matched by name, not pid", () => {
    const stdout = [
      "1Password [901]: 64-bit    Footprint: 5000 B (16384 bytes per page)",
      "Auxiliary data:",
      "    phys_footprint: 5000 B",
      "Dorsal [36271]: 64-bit    Footprint: 1048576 B (16384 bytes per page)",
      "Auxiliary data:",
      "    phys_footprint: 1048576 B",
    ].join("\n");
    expect(parsePhysFootprint(stdout, [36271, 1])).toEqual({ bytes: 1048576, processes: 1 });
  });

  it("returns undefined with no phys_footprint", () => {
    expect(parsePhysFootprint("Summary Footprint: 5 B", [1])).toBeUndefined();
  });
});

describe("readPhysFootprint", () => {
  it("rejects output with no phys_footprint", async () => {
    const { run } = fake("");
    await expect(readPhysFootprint([1], run)).rejects.toThrow("no phys_footprint");
  });

  it("runs footprint with the pids", async () => {
    const { run, calls } = fake(sample);
    await readPhysFootprint([36271, 37990], run);
    expect(calls[0]?.file).toBe("/usr/bin/footprint");
    expect(calls[0]?.args).toEqual(["--noCategories", "-f", "bytes", "-p", "36271", "-p", "37990"]);
    expect(calls[0]?.options.timeout).toBe(5000);
  });

  it("sums the processes footprint found", async () => {
    const stdout = [
      "footprint: Unable to find pid for process matching '20'",
      "claude [10]: 64-bit    Footprint: 1048576 B (16384 bytes per page)",
      "Auxiliary data:",
      "    phys_footprint: 1048576 B",
      "    phys_footprint_peak: 2097152 B",
    ].join("\n");
    const { run } = fake(stdout);
    await expect(readPhysFootprint([10, 20], run)).resolves.toEqual({
      bytes: 1048576,
      processes: 1,
    });
  });

  it("rejects when footprint fails", async () => {
    const { run } = fake("", new Error("exit 66"));
    await expect(readPhysFootprint([1], run)).rejects.toThrow("exit 66");
  });

  it("rejects an empty pid list without running footprint", async () => {
    const { run } = fake(sample);
    await expect(readPhysFootprint([], run)).rejects.toThrow("no processes");
    expect(run).not.toHaveBeenCalled();
  });
});
