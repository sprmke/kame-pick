import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  TEST_USER,
  completeLines,
  evidenceFile,
  hostPending,
  insideDir,
  isLocalSupabaseUrl,
  isLoopbackUrl,
  migrationFailure,
  parseArgs,
  readOnlyQuery,
  sameOrigin,
  sameProcess,
  spawned,
} from "./control.mjs";

const CONTROL = fileURLToPath(new URL("./control.mjs", import.meta.url));
const SEED = fileURLToPath(new URL("../../../supabase/seed.sql", import.meta.url));
const run = (...argv) => spawnSync(process.execPath, [CONTROL, ...argv], { encoding: "utf8" });

describe("parseArgs", () => {
  it("parses commands, arguments and flags", () => {
    expect(parseArgs([]).command).toBe("help");
    expect(parseArgs(["--help"]).command).toBe("help");
    expect(parseArgs(["click", "link", "Candidates"])).toEqual({
      command: "click",
      args: ["link", "Candidates"],
      flags: {},
    });
    expect(parseArgs(["screenshot", "--width", "375", "--full", "--name", "candidates-375"]).flags).toEqual({
      width: 375,
      full: true,
      name: "candidates-375",
    });
    expect(parseArgs(["screenshot", "--width=768", "--pr=12"]).flags).toEqual({ width: 768, pr: "12" });
    expect(parseArgs(["open", "/candidates?q=seed"]).args).toEqual(["/candidates?q=seed"]);
    expect(parseArgs(["select", "Rows", "25"]).args).toEqual(["Rows", "25"]);
  });

  it("ends flags at -- and treats help after it as text", () => {
    expect(parseArgs(["fill", "--", "Search name, email…", "--help"])).toEqual({
      command: "fill",
      args: ["Search name, email…", "--help"],
      flags: {},
    });
    expect(parseArgs(["fill", "Report name", "help"]).command).toBe("fill");
    expect(parseArgs(["click", "button", "x", "--help"]).command).toBe("help");
  });

  it.each([
    [["deploy"], /unknown command/],
    [["constructor"], /unknown command/],
    [["screenshot", "--toString"], /does not take --toString/],
    [["open", "/candidates", "--full"], /does not take --full/],
    [["click", "button"], /takes 2 argument/],
    [["up", "extra"], /takes 0 argument/],
    [["open", "https://example.com"], /path on this origin/],
    [["open", "//evil.example/x"], /path on this origin/],
    [["open", "/\\evil.example"], /path on this origin/],
    [["open", "candidates"], /path on this origin/],
    [["screenshot", "--width", "1024"], /375, 768 or 1280/],
    [["screenshot", "--width"], /needs a value/],
    [["screenshot", "--name", "--full"], /needs a value/],
    [["screenshot", "--full=yes"], /takes no value/],
    [["screenshot", "--name", "../escape"], /lowercase letters/],
    [["screenshot", "--name", "Shot.png"], /lowercase letters/],
    [["screenshot", "--pr", "12/../x"], /pull request number/],
    [["sql", "delete from candidates"], /read-only select/],
  ])("rejects %j", (argv, error) => {
    expect(() => parseArgs(argv)).toThrow(error);
  });
});

describe("sameOrigin", () => {
  const base = "http://127.0.0.1:3300";
  it("accepts paths on the same origin", () => {
    expect(sameOrigin("/candidates", base)).toBe(true);
    expect(sameOrigin("http://127.0.0.1:3300/x", base)).toBe(true);
  });
  it.each([
    "//evil.example/x",
    "/\\evil.example",
    "http://127.0.0.1:33000/",
    "http://127.0.0.1:330/",
    "http://127.0.0.1:3300.evil.example/",
    "https://127.0.0.1:3300/",
    "http://localhost:3300/",
    "javascript:alert(1)",
  ])("rejects %s", (target) => {
    expect(sameOrigin(target, base)).toBe(false);
  });
});

describe("local backend checks", () => {
  it("accepts only loopback hosts", () => {
    expect(isLoopbackUrl("postgresql://postgres:postgres@127.0.0.1:54432/postgres")).toBe(true);
    expect(isLoopbackUrl("http://localhost:54431")).toBe(true);
    expect(isLoopbackUrl("http://[::1]:54431")).toBe(true);
    expect(isLoopbackUrl("https://abc.supabase.co")).toBe(false);
    expect(isLoopbackUrl("http://127.0.0.1.evil.example")).toBe(false);
    expect(isLoopbackUrl("")).toBe(false);
    expect(isLoopbackUrl(undefined)).toBe(false);
  });

  it("requires http on the configured API port", () => {
    expect(isLocalSupabaseUrl("http://127.0.0.1:54431", 54431)).toBe(true);
    expect(isLocalSupabaseUrl("http://127.0.0.1:54321", 54431)).toBe(false);
    expect(isLocalSupabaseUrl("http://127.0.0.1:544310", 54431)).toBe(false);
    expect(isLocalSupabaseUrl("https://kame.supabase.co:54431", 54431)).toBe(false);
    expect(isLocalSupabaseUrl("", 54431)).toBe(false);
  });

  it("uses the API port from supabase/config.toml", () => {
    const config = fs.readFileSync(fileURLToPath(new URL("../../../supabase/config.toml", import.meta.url)), "utf8");
    expect(config).toMatch(/\[api\][^[]*?\bport\s*=\s*54431/);
  });
});

describe("evidence paths", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "verify-evidence-"));

  it("keeps screenshots under the evidence folder", () => {
    const file = evidenceFile({ root, branch: "sprmke/12-verify", head: "abc123", name: "candidates-1280" });
    expect(file).toBe(path.join(root, "kame-pick-sprmke-12-verify", "abc123", "candidates-1280.png"));
    expect(evidenceFile({ root, branch: "x", head: "abc123", pr: "12", name: "a" })).toBe(
      path.join(root, "kame-pick-12", "abc123", "a.png"),
    );
  });

  it("refuses paths that leave the evidence folder", () => {
    expect(() => evidenceFile({ root, branch: "x", head: "../../..", name: "a" })).toThrow(/outside/);
    expect(insideDir(path.join(root, "a.png"), root)).toBe(true);
    expect(insideDir(root, root)).toBe(false);
    expect(insideDir(`${root}-other/a.png`, root)).toBe(false);
    expect(insideDir(path.join(root, "../a.png"), root)).toBe(false);
  });
});

describe("sameProcess", () => {
  const record = { pid: 42, start: "Mon Dec 21 09:00:00 2026", cwd: "/w" };
  it("matches only the same start time and folder", () => {
    expect(sameProcess(record, { start: record.start, cwd: "/w" })).toBe(true);
    expect(sameProcess(record, { start: "Mon Dec 21 09:00:01 2026", cwd: "/w" })).toBe(false);
    expect(sameProcess(record, { start: record.start, cwd: "/other" })).toBe(false);
    expect(sameProcess(record, null)).toBe(false);
    expect(sameProcess({ pid: 42 }, { start: record.start })).toBe(false);
    expect(sameProcess({ pid: 42, start: record.start }, { start: record.start, cwd: "/w" })).toBe(false);
    expect(sameProcess(null, { start: record.start })).toBe(false);
  });
});

describe("readOnlyQuery", () => {
  it("runs one statement in a read-only transaction over the extended protocol", async () => {
    const calls = [];
    const tx = { unsafe: (...args) => calls.push(["unsafe", ...args]) };
    const sql = { begin: (mode, run) => (calls.push(["begin", mode]), run(tx)) };
    await readOnlyQuery(sql, "select 1; commit; select 2");
    expect(calls).toEqual([
      ["begin", "read only"],
      ["unsafe", "select 1; commit; select 2", [], { simple: false }],
    ]);
  });
});

describe("migrationFailure", () => {
  it("names the recovery when the shared database has another branch's migration", () => {
    const stderr = "Remote migration versions not found in local migrations directory.\n\nsupabase migration repair --status reverted 29990101000000";
    const { message, hint } = migrationFailure(stderr);
    expect(message).toMatch(/has a migration this branch does not have/);
    expect(hint).toMatch(/supabase db reset --local --workdir/);
  });

  it("passes any other failure through", () => {
    expect(migrationFailure("syntax error at or near").message).toBe("supabase migration up failed: syntax error at or near");
  });
});

describe("completeLines", () => {
  it("reads only whole lines and stops before a partial last line", () => {
    const bytes = Buffer.from('{"a":1}\n{"b":2}\n{"c":');
    expect(completeLines(bytes, 0)).toEqual({ lines: ['{"a":1}', '{"b":2}'], end: 16 });
    expect(completeLines(bytes, 8)).toEqual({ lines: ['{"b":2}'], end: 16 });
    expect(completeLines(bytes, 16)).toEqual({ lines: [], end: 16 });
    expect(completeLines(Buffer.alloc(0), 0)).toEqual({ lines: [], end: 0 });
  });
});

describe("hostPending", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-inflight-"));
  const file = path.join(dir, "inflight.json");

  it("reads the browser host's open requests and treats a missing file as none", () => {
    expect(hostPending(file)).toEqual([]);
    fs.writeFileSync(file, JSON.stringify(["http://127.0.0.1:3360/api/x"]));
    expect(hostPending(file)).toEqual(["http://127.0.0.1:3360/api/x"]);
  });

  it("counts an unreadable file as busy", () => {
    fs.writeFileSync(file, '["http://127.0.0.1:3360/a"');
    expect(hostPending(file)).toEqual([`unreadable ${file}`]);
  });
});

describe("spawned", () => {
  it("resolves null once the process starts", async () => {
    const child = spawn(process.execPath, ["-e", ""]);
    expect(await spawned(child)).toBeNull();
  });

  it("resolves the launch error when the binary is missing", async () => {
    const child = spawn(path.join(os.tmpdir(), "no-such-vite-binary"), []);
    expect((await spawned(child))?.code).toBe("ENOENT");
  });
});

describe("seed", () => {
  it("creates the test user control.mjs signs in with", () => {
    const seed = fs.readFileSync(SEED, "utf8");
    expect(seed).toContain(`'${TEST_USER.email}'`);
    expect(seed).toContain(`extensions.crypt('${TEST_USER.password}'`);
    expect(seed).toContain(`'${TEST_USER.id}'`);
  });
});

describe("control CLI", () => {
  it("exits 0 on --help and 1 with a JSON error on a bad command", () => {
    const help = run("--help");
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("Usage: node .cursor/skills/verify-kame-pick/control.mjs");
    const bad = run("deploy");
    expect(bad.status).toBe(1);
    expect(JSON.parse(bad.stdout)).toMatchObject({ ok: false });
  });
});
