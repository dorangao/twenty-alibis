import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { usdToNano } from "../src/spend/pricing";
import type { EnvelopeTotals } from "../src/spend/store";
import { envelopeClosed, ONE_REQUEST_NANO, roomNano } from "../src/web/model-state";
import { readiness, type ReadinessInput, type StoreState } from "../src/web/readiness";

const LIMIT = usdToNano(2.5);
const open: EnvelopeTotals = { settledNano: 0, heldNano: 0, retainedNano: 0, committedNano: 0, attempts: 0, suspended: null, paidAllowed: "judges" };
const SECRET_KEY = "sk-not-a-real-key-0123456789";
const SECRET_REDIS = "rediss://user:hunter2@example.invalid:6379";
const env = (extra: Record<string, string | undefined> = {}) => ({
  PUBLIC_ORIGIN: "https://alibis.example",
  REDIS_URL: SECRET_REDIS,
  SPEND_ENVELOPE: "deployed",
  SPEND_LIMIT_USD: "2.50",
  EMBER_API_KEY: SECRET_KEY,
  ...extra,
});
const read = (totals: Partial<EnvelopeTotals> = {}, fixedNano = LIMIT, consistent = true): StoreState => ({ kind: "read", totals: { ...open, ...totals }, fixedNano, consistent });
const check = (input: Partial<ReadinessInput> = {}) => readiness({ env: env(), expect: { envelope: "deployed", origin: "https://alibis.example" }, store: read(), ...input });
const text = (r: ReturnType<typeof readiness>) => r.lines.map((l) => `${l.en} ${l.zh}`).join("\n");

describe("the rule for a new game", () => {
  it("is closed when suspended, not authorized, or without room for one request", () => {
    expect(envelopeClosed(open, LIMIT, LIMIT)).toBeNull();
    expect(envelopeClosed({ ...open, suspended: "breach" }, LIMIT, LIMIT)).toBe("suspended");
    expect(envelopeClosed({ ...open, paidAllowed: null }, LIMIT, LIMIT)).toBe("not-authorized");
    expect(envelopeClosed({ ...open, committedNano: LIMIT - ONE_REQUEST_NANO }, LIMIT, LIMIT)).toBeNull();
    expect(envelopeClosed({ ...open, committedNano: LIMIT - ONE_REQUEST_NANO + 1 }, LIMIT, LIMIT)).toBe("no-room");
  });

  it("uses the lower of the configured and the fixed limit", () => {
    expect(roomNano(open, LIMIT, usdToNano(1))).toBe(usdToNano(1));
    expect(roomNano(open, usdToNano(1), LIMIT)).toBe(usdToNano(1));
    expect(envelopeClosed(open, LIMIT, ONE_REQUEST_NANO - 1)).toBe("no-room");
  });
});

describe("the deployed settings check", () => {
  it("says on when everything the server needs is in place, and how many requests fit", () => {
    const r = check({ live: { model: "on" } });
    expect(r.newGame).toBe("on");
    expect(r.problems).toBe(0);
    // $2.50 at about $0.315 a request.
    expect(text(r)).toContain("7 request(s)");
  });

  it("never prints the key or the Redis address", () => {
    for (const input of [{}, { store: { kind: "unreachable" } as StoreState }, { env: env({ PUBLIC_ORIGIN: "http://x" }) }]) {
      const all = text(check(input));
      expect(all).not.toContain(SECRET_KEY);
      expect(all).not.toContain("hunter2");
      expect(all).not.toContain("example.invalid");
    }
  });

  it("flags the wrong envelope or origin", () => {
    const r = check({ env: env({ SPEND_ENVELOPE: "local", PUBLIC_ORIGIN: "https://other.example" }) });
    expect(r.problems).toBe(2);
    expect(text(r)).toContain("does not match the expected name");
    expect(text(r)).not.toContain('"deployed"');
    expect(text(r)).toContain("does not match --origin");
    // The values in the settings are not echoed.
    expect(text(r)).not.toContain("local\"");
    expect(text(r)).not.toContain("other.example");
  });

  it("shows an operator's notes only as present or not", () => {
    const authorized = text(check({ store: read({ paidAllowed: "NOTE-A from someone" }) }));
    expect(authorized).toContain("authorized");
    expect(authorized).not.toContain("NOTE-A");
    const suspended = text(check({ store: read({ suspended: "NOTE-B breach detail" }) }));
    expect(suspended).toContain("SUSPENDED");
    expect(suspended).not.toContain("NOTE-B");
  });

  it("is off, and says why, for each missing piece", () => {
    expect(check({ env: env({ EMBER_DISABLED: "1" }) }).newGame).toBe("off");
    expect(check({ env: env({ EMBER_API_KEY: undefined }) }).newGame).toBe("off");
    expect(check({ store: read({ paidAllowed: null }) }).newGame).toBe("off");
    expect(check({ store: { kind: "not-initialized" } }).problems).toBe(1);
    const suspended = check({ store: read({ suspended: "breach" }) });
    expect(suspended.newGame).toBe("off");
    expect(suspended.problems).toBe(1);
    const full = check({ store: read({ retainedNano: LIMIT - 1, committedNano: LIMIT - 1 }) });
    expect(full.newGame).toBe("off");
    expect(text(full)).toContain("no room");
    expect(check({ store: read({}, LIMIT, false) }).problems).toBe(1);
  });

  it("reports settings the server would refuse", () => {
    const r = check({ env: env({ SPEND_LIMIT_USD: "" }), store: null });
    expect(r.newGame).toBe("off");
    expect(r.problems).toBe(1);
    expect(text(r)).toContain("SPEND_LIMIT_USD");
  });

  it("compares the limit in force with the amount the operator expects", () => {
    expect(check({ expect: { envelope: "deployed", limitNano: LIMIT } }).problems).toBe(0);
    expect(check({ expect: { envelope: "deployed", limitNano: usdToNano(2) } }).problems).toBe(1);
    // The lower of the two limits is the one in force.
    expect(check({ store: read({}, usdToNano(2)), expect: { envelope: "deployed", limitNano: LIMIT } }).problems).toBe(1);
  });

  it("compares with what the live site says", () => {
    expect(check({ live: { model: "off" } }).problems).toBe(1);
    expect(check({ live: { error: "timeout" } }).problems).toBe(1);
    expect(check({ live: { error: "timeout" } }).live).toBe("unavailable");
    expect(check({}).live).toBe("not-asked");
    // A pulled file lacks a sensitive key; the host may still have it.
    const noKey = check({ env: env({ EMBER_API_KEY: undefined }), live: { model: "on" } });
    expect(noKey.newGame).toBe("off");
    expect(noKey.live).toBe("on");
    expect(noKey.problems).toBe(0);
    // But not when something else is off as well.
    expect(check({ env: env({ EMBER_API_KEY: undefined }), store: read({ paidAllowed: null }), live: { model: "on" } }).problems).toBe(1);
  });
});

describe("the deployed check from the command line", () => {
  const run = async (args: string[], settings: string): Promise<{ code: number | null; out: string }> => {
    const dir = mkdtempSync(join(tmpdir(), "ta-doctor-"));
    const file = join(dir, "host.env");
    writeFileSync(file, settings);
    try {
      return await new Promise((resolve) => {
        const child = spawn(process.execPath, ["--import", "tsx", "scripts/doctor-deployed.ts", "--settings", file, ...args], { env: { PATH: process.env.PATH ?? "" } });
        let out = "";
        child.stdout.on("data", (chunk) => (out += chunk));
        child.stderr.on("data", (chunk) => (out += chunk));
        child.on("close", (code) => resolve({ code, out }));
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  // Port 1 refuses at once on this machine's loopback: the store cannot be read.
  const settings = (envelope: string) => `PUBLIC_ORIGIN=https://alibis.example\nREDIS_URL=redis://user:hunter2@127.0.0.1:1/0\nSPEND_ENVELOPE=${envelope}\nSPEND_LIMIT_USD=2.50\nEMBER_API_KEY=${SECRET_KEY}\n`;

  it("says the site was asked but could not be read, and echoes no label or secret", async () => {
    const server = createServer((_req, res) => {
      res.statusCode = 503;
      res.end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    let hits = 0;
    server.on("request", () => hits++);
    try {
      const { code, out } = await run(["--origin", `http://127.0.0.1:${port}`, "--envelope", "LABEL-ZZ", "--live"], settings("OTHER-YY"));
      expect(code).toBe(1);
      expect(hits).toBe(1);
      expect(out).toContain("The live site was asked but could not be read.");
      expect(out).not.toContain("was not asked");
      for (const hidden of ["LABEL-ZZ", "OTHER-YY", "hunter2", SECRET_KEY, "alibis.example"]) expect(out).not.toContain(hidden);
    } finally {
      server.close();
    }
  }, 20_000);

  it("says the site was not asked without --live", async () => {
    const { out } = await run([], settings("deployed"));
    expect(out).toContain("The live site was not asked.");
  }, 20_000);
});
