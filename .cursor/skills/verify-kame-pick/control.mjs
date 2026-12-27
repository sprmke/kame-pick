#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { worktreePort } from "../../../scripts/dev/local-dev-port.mjs";

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), "../../..");
const DIR = path.join(ROOT, ".local/verify");
const STATE_FILE = path.join(DIR, "state.json");
const PROFILE = path.join(DIR, "chrome-profile");
const EVENTS = path.join(DIR, "events.jsonl");
const INFLIGHT = path.join(DIR, "inflight.json");
const VITE_LOG = path.join(DIR, "vite.log");
const SUPABASE_LOG = path.join(DIR, "supabase.log");
const HOST_LOG = path.join(DIR, "browser.log");
const SEED_FILE = path.join(ROOT, "supabase/seed.sql");
const CONFIG_FILE = path.join(ROOT, "supabase/config.toml");
const EVIDENCE_ROOT = path.join(
  os.homedir(),
  "Projects/personal-projects/kame-ops/state/evidence",
);

export const TEST_USER = {
  email: "verify@kame-pick.test",
  password: "verify-kame-pick-local",
  id: "a11ce000-0000-4000-8000-000000000001",
};
const SEED_CANDIDATE = "Ana Seed";
const WIDTHS = { 375: 812, 768: 1024, 1280: 900 };
const PORTS = { first: 3300, last: 3399 };
const SKIP_CONTAINERS =
  "edge-runtime,imgproxy,logflare,mailpit,postgres-meta,realtime,studio,supavisor,vector";
const UP_WAIT_MS = 600_000;

const HELP = `verify-kame-pick: drive this worktree's Kame Pick on local Supabase and seed data.
Each command prints one JSON object; "ok": false exits 1 with "error" and "hint".

Usage: node .cursor/skills/verify-kame-pick/control.mjs <command> [args] [--flags] [--] [args]

  up                   local Supabase (start if stopped, migrations, seed), Vite on a
                       free port in 3300-3399, signed in as ${TEST_USER.email}.
                       Can take several minutes; a second up waits for the first.
  doctor               read-only: our processes, port, local Supabase, served env, seed
  login                sign in through /login with the seeded recruiter
  open <path>          go to a path on this worktree's origin, e.g. open /candidates
  snapshot             accessibility tree: roles and names for click and fill
  click <role> <name>  e.g. click link "Candidates" (exact name, else unique substring)
  fill <label> <text>  label or placeholder, e.g. fill "Report name" "Seed run"
  select <label> <option>  e.g. select Rows 25 (by visible option text)
  press <keys>         e.g. press Enter
  wait-settle          wait for requests and layout to settle
  console              errors and warnings since the previous console (or the browser start)
  screenshot           PNG in ${EVIDENCE_ROOT}/kame-pick-<pr|branch>/<head>/
                       --width 375|768|1280 (kept for later commands), --full,
                       --name <a-z0-9->, --pr <number>
  sql <select>         read-only query on the local database, e.g. sql "select count(*) from candidates"
  down                 stop the browser and Vite this worktree's up started; leaves
                       the shared local Supabase and the evidence
  browser-host         internal: the headless Chrome keeper the first browser command starts

Example: node .cursor/skills/verify-kame-pick/control.mjs up && node .cursor/skills/verify-kame-pick/control.mjs open /candidates
`;

const COMMANDS = {
  up: [0, 0],
  doctor: [0, 0],
  login: [0, 0],
  open: [1, 1],
  snapshot: [0, 0],
  click: [2, 2],
  fill: [2, 2],
  select: [2, 2],
  press: [1, 1],
  "wait-settle": [0, 0],
  console: [0, 0],
  screenshot: [0, 0],
  sql: [1, 1],
  down: [0, 0],
  "browser-host": [0, 0],
};
const FLAGS = {
  screenshot: { width: "value", full: "boolean", name: "value", pr: "value" },
};

class CliError extends Error {
  constructor(message, hint) {
    super(message);
    this.hint = hint;
  }
}
const fail = (message, hint = "run control.mjs --help") => {
  throw new CliError(message, hint);
};

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function isLoopbackUrl(value) {
  try {
    return LOOPBACK.has(new URL(value).hostname);
  } catch {
    return false;
  }
}

export function isLocalSupabaseUrl(value, apiPort) {
  if (!isLoopbackUrl(value)) return false;
  const url = new URL(value);
  return url.protocol === "http:" && url.port === String(apiPort);
}

export function sameOrigin(target, base) {
  try {
    return new URL(target, base).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

export function insideDir(file, dir) {
  const rel = path.relative(path.resolve(dir), path.resolve(file));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export function sameProcess(record, live) {
  if (!record?.pid || !record.start || !live?.start) return false;
  if (live.start !== record.start) return false;
  return Boolean(record.cwd) && live.cwd === record.cwd;
}

export function evidenceFile({ root, branch, head, pr, name }) {
  const bucket = pr ? `kame-pick-${pr}` : `kame-pick-${slugify(branch)}`;
  const file = path.resolve(root, bucket, head, `${name}.png`);
  if (!insideDir(file, root) || insideDir(file, ROOT)) {
    fail(`${file} is outside ${root} or inside the worktree`);
  }
  return file;
}

const slugify = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "home";

export function parseArgs(argv) {
  const first = argv[0];
  if (!first || first === "--help" || first === "-h" || first === "help") {
    return { command: "help", args: [], flags: {} };
  }
  if (!Object.hasOwn(COMMANDS, first)) fail(`unknown command "${first}"`);
  const command = first;
  const allowed = FLAGS[command] ?? {};
  const args = [];
  const flags = {};
  let flagsDone = false;
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i];
    if (flagsDone || !token.startsWith("--")) {
      args.push(token);
      continue;
    }
    if (token === "--") {
      flagsDone = true;
      continue;
    }
    if (token === "--help") return { command: "help", args: [], flags: {} };
    const [key, inline] = token.slice(2).split(/=(.*)/s);
    if (!Object.hasOwn(allowed, key)) fail(`${command} does not take --${key}`);
    if (allowed[key] === "boolean") {
      if (inline !== undefined) fail(`--${key} takes no value`);
      flags[key] = true;
      continue;
    }
    const value = inline ?? argv[++i];
    if (value === undefined || (inline === undefined && value.startsWith("--"))) {
      fail(`--${key} needs a value`);
    }
    flags[key] = value;
  }
  const [min, max] = COMMANDS[command];
  if (args.length < min || args.length > max) {
    const want = min === max ? min : `${min} to ${max}`;
    fail(`${command} takes ${want} argument(s), got ${args.length}`);
  }
  if (command === "open") {
    const ok = args[0].startsWith("/") && sameOrigin(args[0], "http://127.0.0.1:3300");
    if (!ok) fail(`open takes a path on this origin like /candidates, got "${args[0]}"`);
  }
  if ("width" in flags) {
    flags.width = Number(flags.width);
    if (!WIDTHS[flags.width]) fail("--width must be 375, 768 or 1280");
  }
  if ("name" in flags && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(flags.name)) {
    fail("--name takes lowercase letters, digits and dashes, like candidates-1280");
  }
  if ("pr" in flags && !/^[1-9]\d{0,6}$/.test(flags.pr)) {
    fail("--pr takes a pull request number");
  }
  if (command === "sql" && !/^\s*(select|with)\b/i.test(args[0])) {
    fail("sql takes one read-only select", 'e.g. sql "select slug from candidates"');
  }
  return { command, args, flags };
}

const sh = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: ROOT, stdio: "pipe", ...opts }).toString().trim();

function probe(cmd, args) {
  try {
    return sh(cmd, args);
  } catch {
    return "";
  }
}

function processInfo(pid) {
  if (!pid) return null;
  const start = probe("ps", ["-o", "lstart=", "-p", `${pid}`]);
  if (!start) return null;
  return {
    start,
    pgid: Number(probe("ps", ["-o", "pgid=", "-p", `${pid}`])),
    cwd: probe("lsof", ["-a", "-p", `${pid}`, "-d", "cwd", "-Fn"]).match(/^n(.*)$/m)?.[1],
    command: probe("ps", ["-o", "command=", "-p", `${pid}`]),
  };
}

const owned = (record) => sameProcess(record, processInfo(record?.pid));
function track(pid) {
  const live = processInfo(pid);
  return { pid, start: live?.start, cwd: live?.cwd };
}

function signal(pid, sig) {
  try {
    process.kill(pid, sig);
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
  }
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, ms, every = 500) {
  for (const deadline = Date.now() + ms; Date.now() < deadline; ) {
    const value = await check();
    if (value) return value;
    await sleep(every);
  }
  return null;
}

const readState = () => {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
};
const writeState = (state) =>
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);

function claimState() {
  fs.mkdirSync(DIR, { recursive: true });
  const state = { status: "starting", owner: track(process.pid) };
  try {
    fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`, { flag: "wx" });
    return state;
  } catch (error) {
    if (error.code === "EEXIST") return null;
    throw error;
  }
}

export const spawned = (child) =>
  new Promise((resolve) => {
    child.once("spawn", () => resolve(null));
    child.once("error", resolve);
  });

export function completeLines(bytes, offset) {
  const end = bytes.lastIndexOf(0x0a) + 1;
  if (end <= offset) return { lines: [], end: offset };
  return { lines: bytes.subarray(offset, end).toString().split("\n").filter(Boolean), end };
}

export function migrationFailure(stderr) {
  if (stderr.includes("Remote migration versions not found in local migrations directory")) {
    return {
      message: "the shared local database has a migration this branch does not have (another worktree applied it)",
      hint: `if that branch merged, rebase on origin/main; else rebuild the local database from this branch with supabase db reset --local --workdir ${ROOT} (wipes local data for every kame-pick worktree), then up`,
    };
  }
  return {
    message: `supabase migration up failed: ${stderr}`,
    hint: "this worktree has a migration the shared local database rejects",
  };
}

const head = () => sh("git", ["rev-parse", "--short=12", "HEAD"]);
const branch = () => sh("git", ["rev-parse", "--abbrev-ref", "HEAD"]);

function apiPort() {
  const port = fs.readFileSync(CONFIG_FILE, "utf8").match(/\[api\][^[]*?\bport\s*=\s*(\d+)/)?.[1];
  if (!port) fail(`no [api] port in ${CONFIG_FILE}`);
  return Number(port);
}

function supabaseStatus() {
  const out = probe("supabase", ["status", "-o", "json", "--workdir", ROOT]);
  const json = out.slice(out.indexOf("{"));
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function localSupabase(status) {
  const port = apiPort();
  if (!status) fail("local Supabase is not running", "run up");
  if (!isLocalSupabaseUrl(status.API_URL, port)) {
    fail(`Supabase API ${status.API_URL || "(empty)"} is not http://127.0.0.1:${port}`, "refusing a non-local backend");
  }
  if (!isLoopbackUrl(status.DB_URL)) fail("Supabase DB_URL is not loopback", "refusing a non-local database");
  return { api: status.API_URL, anon: status.ANON_KEY, service: status.SERVICE_ROLE_KEY, db: status.DB_URL };
}

async function withDb(dbUrl, run) {
  if (!isLoopbackUrl(dbUrl)) fail("database is not loopback", "refusing a non-local database");
  const { default: postgres } = await import("postgres");
  const sql = postgres(dbUrl, { max: 1, onnotice: () => {} });
  try {
    return await run(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const seedCount = (sql) =>
  sql`select count(*)::int as n from public.candidates c
      join public.organization_members m using (organization_id)
      where m.user_id = ${TEST_USER.id}`.then(([row]) => row.n);

async function servedSupabaseUrl(origin) {
  try {
    const res = await fetch(`${origin}/src/lib/supabase/client.ts`, { signal: AbortSignal.timeout(15_000) });
    const code = await res.text();
    return code.match(/"VITE_SUPABASE_URL":\s*"([^"]*)"/)?.[1] ?? "";
  } catch {
    return "";
  }
}

async function fixtureSignIn(local) {
  try {
    const res = await fetch(`${local.api}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: local.anon, "content-type": "application/json" },
      body: JSON.stringify({ email: TEST_USER.email, password: TEST_USER.password }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function httpStatus(url) {
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
    return res.status;
  } catch {
    return 0;
  }
}

function listening(port) {
  return Number(probe("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]).split("\n")[0]) || null;
}

function pickPort() {
  const start = worktreePort(ROOT);
  const span = PORTS.last - PORTS.first + 1;
  for (let i = 0; i < span; i++) {
    const port = PORTS.first + ((start - PORTS.first + i) % span);
    if (!listening(port)) return port;
  }
  fail(`no free port in ${PORTS.first}-${PORTS.last}`, "stop an idle dev server you started");
}

function viteEnv(local) {
  return {
    ...process.env,
    SUPABASE_URL: local.api,
    VITE_SUPABASE_URL: local.api,
    SUPABASE_ANON_KEY: local.anon,
    VITE_SUPABASE_ANON_KEY: local.anon,
    SUPABASE_SERVICE_ROLE_KEY: local.service,
    DATABASE_URL: local.db,
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    GOOGLE_OAUTH_CLIENT_ID: "",
    GOOGLE_OAUTH_CLIENT_SECRET: "",
    GITHUB_TOKEN: "",
    ORGANIZATION_ID: "",
  };
}

async function ensureSupabase() {
  let status = supabaseStatus();
  let started = false;
  if (!status) {
    const out = fs.openSync(SUPABASE_LOG, "w");
    try {
      execFileSync(
        "supabase",
        ["start", "--workdir", ROOT, "-x", SKIP_CONTAINERS, "--ignore-health-check"],
        { cwd: ROOT, stdio: ["ignore", out, out] },
      );
    } catch {
      fail("supabase start failed", `read ${SUPABASE_LOG}; is Docker running?`);
    } finally {
      fs.closeSync(out);
    }
    started = true;
    status = await waitFor(async () => {
      const current = supabaseStatus();
      if (!current) return null;
      const db = localSupabase(current).db;
      return (await withDb(db, (sql) => sql`select 1`).catch(() => null)) && current;
    }, 300_000, 3000);
    if (!status) fail("local Supabase did not accept connections in 5 minutes", `read ${SUPABASE_LOG}`);
  }
  const local = localSupabase(status);
  try {
    sh("supabase", ["migration", "up", "--local", "--workdir", ROOT]);
  } catch (error) {
    const { message, hint } = migrationFailure(String(error.stderr ?? error.message));
    fail(message, hint);
  }
  const seeded = await withDb(local.db, async (sql) => {
    await sql.unsafe(fs.readFileSync(SEED_FILE, "utf8"));
    return seedCount(sql);
  });
  if (seeded < 3) fail(`seed wrote ${seeded} candidates for ${TEST_USER.email}, expected 3`, `check ${SEED_FILE}`);
  return { local, started };
}

async function waitForOtherUp() {
  const ready = await waitFor(() => {
    const state = readState();
    if (!state) return { gone: true };
    if (state.status === "ready") return { state };
    return owned(state.owner) ? null : { stale: state };
  }, UP_WAIT_MS, 2000);
  if (!ready) fail("another up is still starting after 10 minutes", "run doctor, or down then up");
  return ready;
}

async function up() {
  let state = claimState();
  if (!state) {
    const existing = readState();
    const found = existing?.status === "starting" && owned(existing.owner) ? await waitForOtherUp() : { state: existing };
    if (found.gone) fail("the other up failed and cleaned up", `read ${VITE_LOG}, then run up again`);
    if (found.state?.status === "ready" && owned(found.state.server)) {
      await ensureSupabase();
      const check = await doctor();
      if (!check.ok) fail("the running instance fails doctor", "run down, then up");
      const signedIn = await drive("login", [], {});
      return { ok: true, reused: true, origin: found.state.origin, port: found.state.port, url: signedIn.url, errors: signedIn.errors, checks: check.checks };
    }
    await down();
    state = claimState();
    if (!state) fail("another up claimed this worktree", "run up again to wait for it");
  }
  try {
    const { local, started } = await ensureSupabase();
    state.supabase = { api: local.api, startedByThisUp: started };
    state.port = pickPort();
    state.origin = `http://127.0.0.1:${state.port}`;
    const out = fs.openSync(VITE_LOG, "w");
    const child = spawn(
      path.join(ROOT, "node_modules/.bin/vite"),
      ["dev", "--host", "127.0.0.1", "--port", String(state.port), "--strictPort"],
      { cwd: ROOT, env: viteEnv(local), detached: true, stdio: ["ignore", out, out] },
    );
    fs.closeSync(out);
    const launchError = await spawned(child);
    if (launchError) fail(`vite did not start: ${launchError.message}`, "run bun install in this worktree");
    child.unref();
    state.server = track(child.pid);
    writeState(state);

    const answered = await waitFor(async () => {
      if (!alive(child.pid)) fail("vite exited", `read ${VITE_LOG}`);
      return (await httpStatus(`${state.origin}/login`)) === 200;
    }, 180_000, 1000);
    if (!answered) fail(`${state.origin}/login did not answer 200 in 3 minutes`, `read ${VITE_LOG}`);

    const served = await servedSupabaseUrl(state.origin);
    if (served !== local.api) {
      fail(`the app serves VITE_SUPABASE_URL=${served || "(empty)"}, not ${local.api}`, "refusing a non-local backend");
    }
    if (!(await fixtureSignIn(local))) fail(`${TEST_USER.email} cannot sign in to local Supabase`, `check ${SEED_FILE}`);

    state.width = 1280;
    state.eventsOffset = 0;
    state.consoleOffset = 0;
    writeState(state);
    const signedIn = await drive("login", [], {});
    const listed = await drive("open", ["/candidates"], {});
    if (!listed.text.includes(SEED_CANDIDATE)) {
      fail(`/candidates does not list ${SEED_CANDIDATE} after sign-in`, `read ${VITE_LOG}`);
    }
    state = { ...readState(), status: "ready" };
    delete state.owner;
    writeState(state);
    return {
      ok: true,
      origin: state.origin,
      port: state.port,
      supabase: state.supabase,
      user: TEST_USER.email,
      url: listed.url,
      errors: [...signedIn.errors, ...listed.errors],
      log: VITE_LOG,
    };
  } catch (error) {
    await stopRecorded(readState() ?? state);
    fs.rmSync(STATE_FILE, { force: true });
    fs.rmSync(EVENTS, { force: true });
    fs.rmSync(INFLIGHT, { force: true });
    fs.rmSync(PROFILE, { recursive: true, force: true });
    throw error;
  }
}

async function doctor() {
  const state = readState();
  if (!state) fail("nothing running for this worktree", "run up");
  const status = supabaseStatus();
  const port = apiPort();
  const listener = state.port ? listening(state.port) : null;
  const served = state.origin ? await servedSupabaseUrl(state.origin) : "";
  const isLocal = status && isLocalSupabaseUrl(status.API_URL, port) && isLoopbackUrl(status.DB_URL);
  const local = isLocal ? localSupabase(status) : null;
  const seeded = local ? await withDb(local.db, seedCount) : 0;
  const checks = [
    ["status", state.status === "ready", `state ${state.status}`],
    ["server process", owned(state.server), `vite pid ${state.server?.pid} started by up in ${ROOT}`],
    [
      "port owner",
      Boolean(listener) && processInfo(listener)?.pgid === state.server?.pid,
      `${state.port}: listener ${listener ?? "none"}, process group ${state.server?.pid}`,
    ],
    ["local supabase", Boolean(local), local ? local.api : `not running on 127.0.0.1:${port}`],
    ["served env", Boolean(local) && served === local.api, `VITE_SUPABASE_URL=${served || "(empty)"}`],
    ["app answers", state.origin ? (await httpStatus(`${state.origin}/login`)) === 200 : false, `GET /login on ${state.origin}`],
    ["test user signs in", Boolean(local) && (await fixtureSignIn(local)), TEST_USER.email],
    ["seed", seeded >= 3, `${seeded} candidates for ${TEST_USER.email}`],
    ["browser", owned(state.browser?.host), state.browser ? `host pid ${state.browser.host.pid}` : "not started"],
  ].map(([name, ok, detail]) => ({ name, ok, detail }));
  const required = checks.filter((c) => c.name !== "browser");
  return { ok: required.every((c) => c.ok), origin: state.origin, head: head(), checks };
}

async function stopProcess(record, owns) {
  if (!record?.pid) return null;
  const live = processInfo(record.pid);
  if (!sameProcess(record, live) || !owns(live)) return null;
  const group = live.pgid === record.pid;
  signal(group ? -record.pid : record.pid, "SIGTERM");
  if (!(await waitFor(() => !alive(record.pid), 10_000, 200))) {
    signal(group ? -record.pid : record.pid, "SIGKILL");
  }
  return record.pid;
}

async function stopRecorded(state) {
  const stopped = [];
  if (!state) return stopped;
  const inRoot = (live) => live.cwd === ROOT;
  const usesProfile = (live) => live.command.includes(`--user-data-dir=${PROFILE}`);
  const isControl = (live) => live.command.includes("control.mjs");
  const targets = [
    ["up", state.owner?.pid !== process.pid ? state.owner : null, isControl],
    ["browser host", state.browser?.host, inRoot],
    ["browser", state.browser?.chrome, usesProfile],
    ["vite", state.server, inRoot],
  ];
  for (const [name, record, owns] of targets) {
    const pid = await stopProcess(record, owns);
    if (pid) stopped.push({ name, pid });
  }
  return stopped;
}

async function down() {
  const state = readState();
  const stopped = await stopRecorded(state);
  fs.rmSync(STATE_FILE, { force: true });
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.rmSync(EVENTS, { force: true });
  fs.rmSync(INFLIGHT, { force: true });
  return {
    ok: true,
    stopped,
    note: state ? undefined : "no state: nothing recorded",
    left: {
      supabase: `shared by every kame-pick worktree; stop it with: supabase stop --workdir ${ROOT}`,
      evidence: EVIDENCE_ROOT,
    },
  };
}

function logEvent(event) {
  fs.appendFileSync(EVENTS, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
}

function watchPage(page) {
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") {
      logEvent({ type: "console", level: m.type(), text: m.text(), url: page.url() });
    }
  });
  page.on("pageerror", (e) => logEvent({ type: "pageerror", text: e.message, url: page.url() }));
  page.on("response", (r) => {
    if (r.status() >= 400) logEvent({ type: "http", status: r.status(), url: r.url() });
  });
  page.on("requestfailed", (r) => {
    const reason = r.failure()?.errorText ?? "";
    if (!reason.includes("ERR_ABORTED")) logEvent({ type: "requestfailed", text: reason, url: r.url() });
  });
}

async function browserHost() {
  const { chromium } = await import("playwright-core");
  const context = await chromium.launchPersistentContext(PROFILE, {
    headless: true,
    viewport: null,
    args: ["--remote-debugging-port=0"],
  });
  context.pages().forEach(watchPage);
  context.on("page", watchPage);
  const pending = new Map();
  const publish = () => {
    fs.writeFileSync(`${INFLIGHT}.tmp`, JSON.stringify([...pending.values()]));
    fs.renameSync(`${INFLIGHT}.tmp`, INFLIGHT);
  };
  const done = (r) => pending.delete(r) && publish();
  context.on("request", (r) => {
    if (r.resourceType() === "eventsource") return;
    pending.set(r, r.url());
    publish();
  });
  context.on("requestfinished", done);
  context.on("requestfailed", done);
  publish();
  if (!context.pages().length) await context.newPage();
  const close = () => context.close().finally(() => process.exit(0));
  process.on("SIGTERM", close);
  process.on("SIGINT", close);
  await new Promise(() => {});
}

function chromeRecord() {
  const line = probe("ps", ["-axo", "pid=,command="])
    .split("\n")
    .find((l) => l.includes(`--user-data-dir=${PROFILE}`) && !l.includes("--type="));
  return line ? track(Number(line.trim().split(/\s+/)[0])) : null;
}

async function startBrowser(state) {
  fs.rmSync(path.join(PROFILE, "DevToolsActivePort"), { force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  const out = fs.openSync(HOST_LOG, "w");
  const child = spawn(process.execPath, [SELF, "browser-host"], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", out, out],
  });
  fs.closeSync(out);
  child.unref();
  const host = track(child.pid);
  state.browser = { host };
  writeState(state);
  const portFile = path.join(PROFILE, "DevToolsActivePort");
  const cdpPort = await waitFor(
    () => fs.existsSync(portFile) && Number(fs.readFileSync(portFile, "utf8").split("\n")[0]),
    30_000,
    200,
  );
  if (!cdpPort) fail("headless Chrome did not start", `read ${HOST_LOG}, then run down`);
  state.browser = { host, chrome: chromeRecord(), cdpPort };
  writeState(state);
}

async function connect(session) {
  const state = readState();
  if (!state?.origin || !owned(state.server)) fail("nothing running for this worktree", "run up");
  if (!owned(state.browser?.host)) await startBrowser(state);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${state.browser.cdpPort}`);
  const context = browser.contexts()[0];
  const page = context.pages()[0];
  const width = state.width;
  await page.setViewportSize({ width, height: WIDTHS[width] });
  const inflight = new Set();
  page.on("request", (r) => r.resourceType() !== "eventsource" && inflight.add(r));
  page.on("requestfinished", (r) => inflight.delete(r));
  page.on("requestfailed", (r) => inflight.delete(r));
  Object.assign(session, { state, page, inflight });
  return session;
}

async function drain(session, cursor = "eventsOffset") {
  const state = readState();
  await sleep(300);
  let bytes = Buffer.alloc(0);
  try {
    bytes = fs.readFileSync(EVENTS);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const { lines, end } = completeLines(bytes, state[cursor]);
  writeState({ ...state, eventsOffset: end, [cursor]: end });
  const events = lines.map((line) => JSON.parse(line));
  const isError = (e) =>
    e.type === "pageerror" || e.type === "requestfailed" || (e.type === "console" && e.level === "error") || (e.type === "http" && e.status >= 500);
  session.drained = true;
  return { errors: events.filter(isError), warnings: events.filter((e) => !isError(e)) };
}

function assertOrigin(page, origin) {
  const at = page.url();
  if (!at.startsWith("http")) fail("no app page is open", "run open <path> or login");
  if (!sameOrigin(at, origin)) fail(`the page is on ${new URL(at).origin}, not ${origin}`, "run open <path> to return");
}

async function layoutSignature(page) {
  try {
    return await page.evaluate(async () => {
      await document.fonts.ready;
      if (!Object.keys(document.body).some((k) => k.startsWith("__reactFiber"))) return null;
      const moving = document
        .getAnimations()
        .some((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity);
      const { scrollHeight } = document.documentElement;
      return moving ? null : `${location.href}|${scrollHeight}|${document.body.innerText.length}`;
    });
  } catch {
    return null;
  }
}

export function hostPending(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    return [`unreadable ${file}`];
  }
}

const pendingUrls = (inflight) => [...new Set([...[...inflight].map((r) => r.url()), ...hostPending(INFLIGHT)])];

async function settle(page, inflight) {
  await page.waitForLoadState("load");
  for (let i = 0, stable = 0, last = null; i < 150; i++) {
    await page.waitForTimeout(100);
    const signature = pendingUrls(inflight).length ? null : await layoutSignature(page);
    stable = signature && signature === last ? stable + 1 : 0;
    if (stable >= 5) return true;
    last = signature;
  }
  return false;
}

async function locate(build, what) {
  for (const exact of [true, false]) {
    const count = await build(exact).count();
    if (count === 1) return build(exact);
    if (count > 1) fail(`${count} elements match ${what}`, "run snapshot; use a longer, unique name");
  }
  fail(`no ${what} on this page`, "run snapshot to see roles and accessible names");
}

async function signIn(page, origin, inflight) {
  const at = page.url();
  if (!sameOrigin(at, origin) || new URL(at).pathname !== "/login") {
    await page.goto(`${origin}/login`, { waitUntil: "load" });
  }
  if (new URL(page.url()).pathname !== "/login") return;
  if (!(await settle(page, inflight))) fail("/login did not finish loading", `read ${VITE_LOG}`);
  await page.getByLabel("Email").fill(TEST_USER.email);
  await page.getByLabel("Password").fill(TEST_USER.password);
  await Promise.all([
    page.waitForURL((u) => u.pathname !== "/login", { timeout: 30_000 }),
    page.getByRole("button", { name: "Sign in" }).click(),
  ]);
}

async function drive(command, args, flags, session = {}) {
  const { state, page, inflight } = await connect(session);
  const result = { ok: true };
  if (command === "open") {
    const response = await page.goto(new URL(args[0], state.origin).href, { waitUntil: "load" });
    result.status = response?.status();
  }
  if (command === "login") {
    await signIn(page, state.origin, inflight);
    result.user = TEST_USER.email;
  }
  assertOrigin(page, state.origin);
  if (command === "click") {
    const target = await locate((exact) => page.getByRole(args[0], { name: args[1], exact }), `${args[0]} "${args[1]}"`);
    await target.click({ timeout: 10_000 });
  }
  if (command === "fill") {
    const target = await locate(
      (exact) => page.getByLabel(args[0], { exact }).or(page.getByPlaceholder(args[0], { exact })),
      `field "${args[0]}"`,
    );
    await target.fill(args[1], { timeout: 10_000 });
  }
  if (command === "select") {
    const target = await locate(
      (exact) => page.getByLabel(args[0], { exact }).or(page.getByRole("combobox", { name: args[0], exact })),
      `select "${args[0]}"`,
    );
    await target.selectOption({ label: args[1] }, { timeout: 10_000 });
  }
  if (command === "press") await page.keyboard.press(args[0]);
  if (flags.width) {
    await page.setViewportSize({ width: flags.width, height: WIDTHS[flags.width] });
    writeState({ ...readState(), width: flags.width });
  }
  result.settled = await settle(page, inflight);
  if (!result.settled) result.pending = pendingUrls(inflight).slice(0, 5);
  assertOrigin(page, state.origin);
  if (command === "snapshot") result.snapshot = await page.locator("body").ariaSnapshot();
  if (command === "screenshot") {
    const width = page.viewportSize().width;
    const file = evidenceFile({
      root: EVIDENCE_ROOT,
      branch: branch(),
      head: head(),
      pr: flags.pr,
      name: flags.name ?? `${slugify(new URL(page.url()).pathname)}-${width}`,
    });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const real = fs.realpathSync(path.dirname(file));
    if (!insideDir(real, fs.realpathSync(EVIDENCE_ROOT)) || insideDir(real, fs.realpathSync(ROOT))) {
      fail(`${real} is outside the evidence folder or inside the worktree`);
    }
    await page.screenshot({ path: file, fullPage: Boolean(flags.full) });
    result.file = file;
  }
  if (command === "open") result.text = await page.locator("body").innerText();
  const { errors, warnings } = await drain(session, command === "console" ? "consoleOffset" : "eventsOffset");
  Object.assign(result, { url: page.url(), title: await page.title(), viewport: page.viewportSize(), errors });
  if (command === "console") Object.assign(result, { warnings, clean: errors.length === 0 });
  return result;
}

export const readOnlyQuery = (sql, text) =>
  sql.begin("read only", (tx) => tx.unsafe(text, [], { simple: false }));

async function sqlQuery(_command, args) {
  const local = localSupabase(supabaseStatus());
  const rows = await withDb(local.db, (sql) => readOnlyQuery(sql, args[0]));
  return { ok: true, rows: [...rows] };
}

async function main(argv) {
  let result;
  let command;
  const session = {};
  try {
    const parsed = parseArgs(argv);
    command = parsed.command;
    if (command === "help") {
      process.stdout.write(HELP);
      return 0;
    }
    if (command === "browser-host") return await browserHost();
    const handler = { up, doctor, down, sql: sqlQuery }[command];
    result = handler
      ? await handler(command, parsed.args, parsed.flags)
      : await drive(command, parsed.args, parsed.flags, session);
    if (command === "open") delete result.text;
  } catch (error) {
    const message = stripVTControlCharacters(error.message).slice(0, 1500);
    result = { ok: false, error: message, hint: error.hint ?? "run control.mjs doctor" };
    if (session.page) {
      try {
        const { errors } = session.drained ? { errors: [] } : await drain(session);
        Object.assign(result, { url: session.page.url(), viewport: session.page.viewportSize(), errors });
      } catch (drainError) {
        result.drainError = stripVTControlCharacters(drainError.message).slice(0, 500);
      }
    }
  }
  process.stdout.write(`${JSON.stringify({ command, ...result }, null, 2)}\n`);
  return result.ok ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === SELF) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
