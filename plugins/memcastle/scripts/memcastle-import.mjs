#!/usr/bin/env node
/* eslint-disable */
// Generated (pnpm gen:import). Do not edit.

// scripts/import-sb/run.mjs
import { realpathSync as realpathSync2 } from "node:fs";
import { basename as basename4, resolve as resolve2 } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// scripts/import-sb/auth.mjs
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
var SCOPES = ["ingest:write", "sb:read"];
var CALLBACK = "/callback";
var CLIENT_PATH = "/oauth/import-client.json";
var SIGN_IN_TIMEOUT_MS = 5 * 6e4;
var authOrigin = (api) => api.replace("//api.", "//auth.").replace("--memcastle-api.", "--memcastle-auth.");
var wantsBrowser = (env = process.env) => (env.BROWSER ?? "").trim().toLowerCase() !== "none";
function openBrowser(url, { platform = process.platform, run = spawn, env = process.env } = {}) {
  if (!wantsBrowser(env)) return;
  const [cmd, args] = platform === "darwin" ? ["open", [url]] : platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
  const child = run(cmd, args, { stdio: "ignore", detached: true });
  child.on?.("error", () => {
  });
  child.unref?.();
}
var page = (title, body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:28rem;margin:20vh auto;padding:0 1.5rem;text-align:center">
<h1 style="font-size:1.25rem">${title}</h1><p>${body}</p>`;
async function listen(state, timeoutMs) {
  let done;
  let fail;
  const code = new Promise((resolve3, reject) => {
    done = resolve3;
    fail = reject;
  });
  code.catch(() => {
  });
  const server = createServer((req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    const send = (status, html) => res.writeHead(status, { "content-type": "text/html; charset=utf-8", connection: "close" }).end(html);
    if (u.pathname !== CALLBACK || u.searchParams.get("state") !== state) return send(404, page("Not found", ""));
    const got = u.searchParams.get("code");
    if (!got) {
      send(200, page("Sign-in cancelled", "Nothing was imported. You can close this tab."));
      return fail(new Error("sign-in was not approved: nothing was sent"));
    }
    send(200, page("Signed in", "You can close this tab and go back to your terminal."));
    done(got);
  });
  await new Promise((resolve3, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve3);
  });
  const timer = setTimeout(() => fail(new Error("nobody approved the sign-in in time: run the command again")), timeoutMs);
  return {
    redirectUri: `http://127.0.0.1:${server.address().port}${CALLBACK}`,
    code,
    close: () => {
      clearTimeout(timer);
      server.close();
      server.closeAllConnections();
    }
  };
}
async function signIn(api, { fetchImpl = fetch, open: open2 = openBrowser, out = console.log, timeoutMs = SIGN_IN_TIMEOUT_MS, team = null, env = process.env } = {}) {
  const issuer = authOrigin(api);
  const resource = `${api}/v1`;
  const clientId = `${api}${CLIENT_PATH}`;
  async function json(step, url, init) {
    const res = await fetchImpl(url, { redirect: "manual", ...init });
    if (res.status !== 200 && res.status !== 201) {
      const code = (await res.json().catch(() => null))?.error;
      throw new Error(`sign-in: ${step} → ${res.status}${typeof code === "string" ? ` ${code}` : ""}`);
    }
    return res.json();
  }
  const meta = await json("discovery", `${issuer}/.well-known/oauth-authorization-server`);
  const endpoint = (name) => {
    const url = meta[name];
    if (typeof url !== "string" || new URL(url).origin !== issuer) throw new Error(`sign-in: ${issuer} has no usable ${name}`);
    return url;
  };
  const [authorization, tokens] = ["authorization_endpoint", "token_endpoint"].map(endpoint);
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const loopback = await listen(state, timeoutMs);
  try {
    const url = `${authorization}?${new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: loopback.redirectUri,
      scope: SCOPES.join(" "),
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      resource,
      ...team ? { import_team: team.to, import_notes: String(team.notes) } : {}
    })}`;
    if (wantsBrowser(env)) {
      out(`Approve the import in your browser. If it did not open, go to:
${url}
`);
      open2(url);
    } else out(`To approve the import, open this link in a browser:
${url}
`);
    const code = await loopback.code;
    const grant = await json("token exchange", tokens, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: clientId,
        redirect_uri: loopback.redirectUri,
        code_verifier: verifier,
        resource
      }).toString()
    });
    let current = grant;
    let inflight = null;
    const refresh = async (used) => {
      if (current.access_token !== used) return;
      if (!current.refresh_token) throw new Error("the sign-in expired and gave no way to renew it: run the same command again to continue");
      inflight ??= json("token refresh", tokens, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: current.refresh_token, client_id: clientId, resource }).toString()
      }).then((g) => {
        current = { ...current, ...g, refresh_token: g.refresh_token ?? current.refresh_token };
      }).finally(() => {
        inflight = null;
      });
      await inflight;
    };
    const revoke = async () => {
      await fetchImpl(typeof meta.revocation_endpoint === "string" ? endpoint("revocation_endpoint") : tokens, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: current.refresh_token ?? current.access_token, client_id: clientId }).toString()
      });
    };
    return { auth: { get: async () => current.access_token, refresh }, revoke };
  } finally {
    loopback.close();
  }
}

// scripts/import-sb/import-run.mjs
import { createHash as createHash3 } from "node:crypto";
import { createReadStream, createWriteStream, existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync as readFileSync2, readdirSync, renameSync as renameSync2, rmSync, writeFileSync as writeFileSync2 } from "node:fs";
import { open, stat } from "node:fs/promises";
import { basename as basename2, extname, join as join3 } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// stub:guard
var SUFFIX = null;
var prodReasons = (base) => {
  const host = new URL(base).hostname;
  return SUFFIX && host.endsWith(SUFFIX) && /^[a-z0-9-]+--[a-z0-9-]+$/.test(host.slice(0, -SUFFIX.length)) ? [] : ["not a dev host"];
};

// scripts/eval/sb-replay/lib/common.mjs
import { createHash as createHash2 } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
var HERE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
var RESULTS_ROOT = process.env.SBR_RESULTS ? resolve(process.env.SBR_RESULTS) : resolve(HERE, "..", "results", "sb-replay");
var sha = (s, n = 16) => createHash2("sha256").update(String(s)).digest("hex").slice(0, n);
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// scripts/eval/sb-replay/lib/mc.mjs
async function spaceGuard(mc) {
  const r = await mc.api.ok("GET", "/v1/buckets");
  const allowed2 = /* @__PURE__ */ new Set([mc.cfg.privateSpace, mc.cfg.sharedSpace]);
  const stray = r.json.buckets.filter((b) => !allowed2.has(b.space?.id));
  if (stray.length) throw new Error(`refusing: the replay token sees ${stray.length} bucket(s) outside its own spaces`);
  const root = r.json.buckets.find((b) => b.space?.kind === "private" && b.kind === "root");
  if (!root || root.space.id !== mc.cfg.privateSpace) throw new Error("refusing: private root is not SBR_PRIVATE_SPACE");
  return { root, buckets: r.json.buckets };
}
function seedPages(docs, maxBytes = 2e5) {
  const pages = [];
  let cur = [];
  let size2 = 0;
  for (const d of docs) {
    const b = Buffer.byteLength(JSON.stringify(d.path)) + Buffer.byteLength(JSON.stringify(d.text)) + Buffer.byteLength(JSON.stringify(d.keep ?? [])) + 80;
    if (cur.length && (cur.length >= 100 || size2 + b > maxBytes)) {
      pages.push(cur);
      cur = [];
      size2 = 0;
    }
    cur.push(d);
    size2 += b;
  }
  if (cur.length) pages.push(cur);
  return pages;
}
async function seedImport(mc, docs, { vaultId, label: label2, bucket, dryRun = false }) {
  const root = bucket ?? (await spaceGuard(mc)).root;
  const run = (await mc.api.ok("POST", "/v1/imports", { bucketId: root.id, source: "obsidian", vaultId, label: label2 })).json;
  const outcome = {};
  const refused = [];
  const masked = [];
  let redactions = 0;
  const post = async (page2) => {
    const r = await mc.api.call("POST", `/v1/imports/${run.runId}/docs`, {
      docs: page2.map((d) => ({ path: d.path, text: d.text, ...d.date ? { date: d.date } : {}, ...d.trust ? { trust: d.trust } : {}, ...d.group ? { group: d.group } : {}, ...d.searchable === false ? { searchable: false } : {}, ...d.keep ? { keep: d.keep } : {} })),
      ...dryRun ? { dryRun: true } : {}
    });
    if (r.status === 413 && page2.length > 1) {
      const mid = Math.ceil(page2.length / 2);
      await post(page2.slice(0, mid));
      await post(page2.slice(mid));
      return;
    }
    if (r.status === 413) {
      outcome.refused = (outcome.refused ?? 0) + 1;
      refused.push({ pathHash: sha(page2[0].path), reason: "too_large" });
      return;
    }
    if (r.status !== 200) throw new Error(`POST /v1/imports/…/docs → ${r.status} ${r.json?.error?.code ?? ""}`);
    for (const d of r.json.docs) {
      outcome[d.outcome] = (outcome[d.outcome] ?? 0) + 1;
      redactions += d.redactions?.length ?? 0;
      if (d.masked?.length) masked.push({ pathHash: sha(d.path), lines: d.masked });
      if (d.outcome === "refused") refused.push({ pathHash: sha(d.path), reason: d.reason });
    }
  };
  let done;
  try {
    for (const page2 of seedPages(docs)) await post(page2);
    done = dryRun ? { counts: null } : (await mc.api.ok("POST", `/v1/imports/${run.runId}/commit`, {})).json;
    if (dryRun) await mc.api.call("POST", `/v1/imports/${run.runId}/undo`, {});
  } catch (e) {
    const u = await mc.api.call("POST", `/v1/imports/${run.runId}/undo`, {}).catch(() => null);
    throw Object.assign(e, { runId: run.runId, undone: u?.status === 200 });
  }
  return { runId: run.runId, docs: docs.length, outcome, refused, masked, serverRedactions: redactions, counts: done.counts, vault: run.vault };
}
async function waitIndexed(mc, { timeoutMs = 20 * 6e4 } = {}) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const st = await mc.lib.indexStatus(mc.api);
    if (mc.lib.indexDone(st)) return { ms: Date.now() - t0 };
    await sleep(5e3);
  }
  throw new Error("index did not drain in time");
}

// scripts/import-sb/vault-id.mjs
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname as dirname2, join as join2 } from "node:path";
var memcastleHome = () => process.env.MEMCASTLE_HOME || join2(homedir(), ".memcastle");
var defaultVaultsFile = () => join2(memcastleHome(), "vaults.json");
var pathVaultId = (real) => `v-${sha(real.normalize("NFC"), 24)}`;
var legacyVaultId = (root) => `folder-${sha(basename(root).normalize("NFC").toLowerCase())}`;
var fileOf = (dir, id) => join2(dir, `${id.replace(/[^\w.-]/g, "_")}.json`);
var readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
var writeJson = (file, value) => {
  mkdirSync(dirname2(file), { recursive: true, mode: 448 });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}
`, { mode: 384 });
  renameSync(tmp, file);
};
var idOf = (real) => {
  try {
    const st = statSync(real);
    return { dev: st.dev, ino: st.ino };
  } catch {
    return null;
  }
};
function loadVaults(file) {
  const j = readJson(file);
  return j?.version === 1 && Array.isArray(j.vaults) ? j.vaults.filter((v) => v && typeof v.id === "string" && typeof v.path === "string") : [];
}
function rememberVault(file, id, real) {
  const at = idOf(real);
  const vaults = loadVaults(file).filter((v) => v.path !== real && v.id !== id);
  vaults.push({ id, path: real, ...at ?? {} });
  writeJson(file, { version: 1, vaults });
}
function legacyFits(real, files) {
  const there = files.filter((f) => f.json);
  if (!there.length) return null;
  const roots = there.map((f) => f.json.root).filter((r) => typeof r === "string");
  if (roots.length) return roots.includes(real) ? "recorded" : false;
  const paths = there.flatMap((f) => f.json.notes && typeof f.json.notes === "object" ? Object.keys(f.json.notes) : []);
  if (!paths.length) return "claim";
  const sample = [...new Set(paths)].sort().slice(0, 20);
  const found = sample.filter((p) => !p.split("/").includes("..") && existsSync(join2(real, p))).length;
  return found * 2 >= sample.length ? "claim" : false;
}
function resolveVault(real, { vault, stateDir, reviewDir, vaultsFile = defaultVaultsFile(), claim = true } = {}) {
  if (vault) return { id: vault, how: "flag" };
  const vaults = loadVaults(vaultsFile);
  const known = vaults.find((v) => v.path === real);
  if (known) return { id: known.id, how: "known" };
  const at = idOf(real);
  const moved = at && vaults.find((v) => v.dev === at.dev && v.ino === at.ino && !existsSync(v.path));
  if (moved) return { id: moved.id, how: "moved", was: moved.path };
  const legacy = legacyVaultId(real);
  const files = [stateDir && fileOf(stateDir, legacy), reviewDir && fileOf(reviewDir, legacy)].filter(Boolean).map((file) => ({ file, json: readJson(file) }));
  const fits2 = legacyFits(real, files);
  if (fits2 === "recorded") return { id: legacy, how: "legacy" };
  if (fits2 === "claim") {
    if (claim) {
      for (const f of files) if (f.json && typeof f.json === "object") writeJson(f.file, { ...f.json, root: real });
    }
    return { id: legacy, how: "legacy" };
  }
  return { id: pathVaultId(real), how: "new" };
}
function vaultLine(v) {
  const how = {
    flag: "given with --vault",
    known: "this folder, imported from this computer before",
    moved: `this folder, imported before from ${v.was}`,
    legacy: "this folder, imported before this computer kept a list of folders",
    new: "a folder not imported from this computer before"
  }[v.how];
  return `Vault id: ${v.id} (${how}). A later run of this folder uses the same id, even if you rename or move it; on another computer, --vault ${v.id} keeps it.`;
}

// scripts/import-sb/import-run.mjs
var PART_SIZE = 50 * 1024 ** 2;
var BATCH = 500;
var CONCURRENCY = 4;
var RECORDS_PAGE = 1e3;
var SERIES_MAX = 100;
var CATALOGS_MAX = 100;
var BUCKETS_MAX = 50;
var TEAM_NOTES_MAX = 500;
var THINGS_PAGE = 50;
var FINISH_TIMEOUT_MS = 30 * 6e4;
var FILE_ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
var MIME = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".opus": "audio/opus",
  ".mp4": "video/mp4",
  ".m4v": "video/x-m4v",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".csv": "text/csv",
  ".txt": "text/plain",
  ".json": "application/json",
  ".html": "text/html",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".zip": "application/zip"
};
var mimeOf = (path) => MIME[extname(path).toLowerCase()];
var mb = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`;
var clock = (ms) => `${Math.floor(ms / 6e4)}m${String(Math.floor(ms / 1e3) % 60).padStart(2, "0")}s`;
var defaultStateDir = () => join3(memcastleHome(), "import-state");
var stateFile = (dir, vaultId) => join3(dir, `${vaultId.replace(/[^\w.-]/g, "_")}.json`);
function loadState(dir, vaultId) {
  try {
    const s = JSON.parse(readFileSync2(stateFile(dir, vaultId), "utf8"));
    return s && typeof s === "object" && s.version === 1 ? s : null;
  } catch {
    return null;
  }
}
function findRun(dir, runId) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  for (const n of names.filter((x) => x.endsWith(".json"))) {
    try {
      const s = JSON.parse(readFileSync2(join3(dir, n), "utf8"));
      if (s?.version === 1 && s.runId === runId) return s;
    } catch {
    }
  }
  return null;
}
function teamPaths(folder) {
  const notes = new Set(folder.docs.map((d) => d.path));
  return new Set((folder.plan.sort ?? []).filter((f) => f.kind === "team" && f.answer === "yes").flatMap((f) => f.paths).filter((p) => notes.has(p)));
}
function stateWriter(dir, vaultId, state, now) {
  let last = 0;
  const write2 = () => {
    mkdirSync2(dir, { recursive: true, mode: 448 });
    const file = stateFile(dir, vaultId);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync2(tmp, JSON.stringify(state), { mode: 384 });
    renameSync2(tmp, file);
    last = now();
  };
  return {
    state,
    flush: write2,
    soon: () => {
      if (now() - last >= 2e3) write2();
    }
  };
}
var NOTE_WEIGHT = 1e5;
var BAR_WIDTH = 12;
var ETA_FROM = 5;
var RATE_WINDOW_MS = 3e4;
var PHASES = { hash: "Checking files", notes: "Sending notes", files: "Sending files", finish: "Finishing", index: "Indexing" };
function percentDone(s) {
  if (s.phase === "done") return 100;
  const total = s.bytes.total + s.notes.total * NOTE_WEIGHT;
  if (total <= 0 || s.phase === "hash") return 0;
  return Math.min(99, Math.floor((s.bytes.done + s.notes.done * NOTE_WEIGHT) / total * 100));
}
var bar = (pct) => {
  const full = Math.round(pct / 100 * BAR_WIDTH);
  return `[${"█".repeat(full)}${"░".repeat(BAR_WIDTH - full)}]`;
};
function progressLine({ tty, write: write2, out, every = 1e4, now = Date.now } = {}) {
  const t0 = now();
  let lastAt = -Infinity;
  let lastText = "";
  let drawn = false;
  let phase = null;
  const samples = [];
  const text = (s, at) => {
    const t = clock(at - t0);
    const pct = percentDone(s);
    const head = `Importing ${bar(pct)} ${pct}%`;
    if (s.phase === "hash") return `${head} · checking files ${s.files.done}/${s.files.total} · ${t}`;
    const files = `files ${s.files.done}/${s.files.total} (${Math.round(s.bytes.done / 1e6)}/${mb(s.bytes.total)})`;
    const tail = s.finish ? ` · finishing: ${s.finish.phase} ${s.finish.done}/${s.finish.total}` : s.phase === "finish" ? " · finishing" : "";
    const work = s.bytes.done + s.notes.done * NOTE_WEIGHT;
    samples.push([at, work]);
    while (samples.length > 2 && at - samples[1][0] >= RATE_WINDOW_MS) samples.shift();
    const [at0, w0] = samples[0];
    const rate = at > at0 ? (work - w0) / (at - at0) : 0;
    const left = s.bytes.total + s.notes.total * NOTE_WEIGHT - work;
    const secs = rate > 0 ? left / rate / 1e3 : null;
    const eta = s.phase !== "done" && pct >= ETA_FROM && secs !== null && left > 0 ? secs < 5 ? ", almost done" : `, about ${clock(secs * 1e3)} left` : "";
    return `${head} · notes ${s.notes.done}/${s.notes.total} · ${files} · ${t}${eta}${tail}`;
  };
  const flushLine = () => {
    if (tty && drawn) write2("\r\x1B[K");
    drawn = false;
  };
  return {
    update(s) {
      const at = now();
      if (s.phase !== phase && PHASES[s.phase]) {
        phase = s.phase;
        flushLine();
        out(`${PHASES[s.phase]}…`);
      }
      lastText = text(s, at);
      if (tty) {
        if (at - lastAt < 200) return;
        lastAt = at;
        write2(`\r${lastText}\x1B[K`);
        drawn = true;
      } else if (at - lastAt >= every) {
        lastAt = at;
        out(lastText);
        drawn = false;
      } else drawn = true;
    },
    /** A phase that has no counts of its own (indexing): its name on a line. */
    phase(name) {
      phase = name;
      flushLine();
      out(`${PHASES[name]}…`);
    },
    /** Ends the line: a newline in a terminal, the last state in a pipe. */
    end() {
      if (tty) {
        if (lastText) write2(`\r${lastText}\x1B[K
`);
      } else if (drawn && lastText) out(lastText);
      drawn = false;
      lastText = "";
    }
  };
}
function hashFile(path) {
  return new Promise((resolve3, reject) => {
    const h = createHash3("sha256");
    createReadStream(path).on("data", (c) => h.update(c)).on("error", reject).on("end", () => resolve3(h.digest("hex")));
  });
}
async function readRange(path, start, length) {
  const fh = await open(path, "r");
  try {
    const buf = Buffer.allocUnsafe(length);
    let got = 0;
    while (got < length) {
      const { bytesRead } = await fh.read(buf, got, length - got, start + got);
      if (bytesRead === 0) break;
      got += bytesRead;
    }
    if (got !== length) throw new Error(`${basename2(path)} changed while it was read`);
    return buf;
  } finally {
    await fh.close();
  }
}
var seriesKey = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
function sortedLines(folder, series, refusedLines, catalogs = []) {
  const spans = new Map(folder.plan.files.filter((f) => f.sorted).map((f) => [f.path, f.sorted]));
  const byNote = /* @__PURE__ */ new Map();
  const add = (path, row) => (byNote.get(path) ?? byNote.set(path, []).get(path)).push(row);
  for (const x of series) for (const r of x.records) add(r.path, { find: x.find, into: x.into, line: r.line, day: r.t.slice(0, 10) });
  for (const x of catalogs) for (const r of x.items) add(r.path, { find: x.find, line: r.line });
  return (path) => {
    const out = [];
    for (const span of spans.get(path) ?? []) {
      const mine = (byNote.get(path) ?? []).filter((r) => r.find === span.find);
      const list2 = catalogs.find((x) => x.find === span.find);
      const names = [...new Set(series.filter((x) => x.find === span.find).map((x) => x.into))];
      if (!names.length && !list2) continue;
      let from = span.from;
      for (let line = span.from; line <= span.to + 1; line++) {
        if (line <= span.to && !refusedLines.has(`${path}
${line}`)) continue;
        if (line > from) {
          const rows = mine.filter((r) => r.line >= from && r.line < line);
          const days = rows.map((r) => r.day).sort();
          const into = [...new Set(rows.map((r) => r.into))];
          const count3 = new Set(rows.map((r) => r.line)).size;
          if (list2) {
            if (count3) out.push({ from, to: line - 1, catalog: list2.into, count: count3 });
          } else out.push({ from, to: line - 1, series: into.length ? into : names, count: count3, ...days.length ? { first: days[0], last: days.at(-1) } : {} });
        }
        from = line + 1;
      }
    }
    return out;
  };
}
function factLists(folder, team = /* @__PURE__ */ new Set()) {
  const find = (folder.plan.sort ?? []).find((f) => f.kind === "facts");
  if (!find || find.answer !== "yes") return [];
  const byCatalog = /* @__PURE__ */ new Map();
  const byThing = /* @__PURE__ */ new Map();
  for (const f of folder.facts?.items ?? []) {
    if (team.has(f.path)) continue;
    if (!byCatalog.has(f.catalog)) byCatalog.set(f.catalog, { name: f.catalog, find: find.id, facts: true, items: [] });
    const key = `${f.catalog}
${f.owner.toLowerCase()}
${f.path}`;
    if (!byThing.has(key)) {
      const thing2 = { name: f.owner, set: {}, path: f.path, line: f.line, facts: [] };
      byThing.set(key, thing2);
      byCatalog.get(f.catalog).items.push(thing2);
    }
    const thing = byThing.get(key);
    thing.set[f.key] = f.value;
    thing.facts.push({ key: f.key, line: f.line, by: f.by, ...f.prompt ? { prompt: f.prompt } : {} });
  }
  return [...byCatalog.values()].map((x) => {
    const keys = [...new Set(x.items.flatMap((t) => Object.keys(t.set)))];
    const number = (k) => x.items.every((t) => !(k in t.set) || typeof t.set[k] === "number");
    return { ...x, fields: keys.map((key) => ({ key, type: number(key) ? "number" : "text" })) };
  });
}
function sortPlan(folder, sortAs = {}, team = /* @__PURE__ */ new Set()) {
  const without = (x, key) => team.size ? { ...x, [key]: x[key].filter((r) => !team.has(r.path)) } : x;
  const series = (folder.series ?? []).map((x) => without(x, "records")).filter((x) => x.records.length);
  const lists = (folder.catalogs ?? []).map((x) => without(x, "items")).filter((x) => x.items.length);
  const facts = factLists(folder, team);
  const named = new Map(Object.entries(sortAs).map(([k, v]) => [seriesKey(k), v]));
  const names = [...new Set([...series, ...lists, ...facts].map((s) => s.name))];
  const unknown = [...named.keys()].filter((k) => !names.some((n) => seriesKey(n) === k));
  if (unknown.length) throw new Error(`--sort-as names no series or list of this folder: ${unknown.join(", ")}. They are: ${names.join(", ") || "none"}.`);
  const into = (s) => ({ ...s, into: named.get(seriesKey(s.name)) ?? s.name, named: named.has(seriesKey(s.name)) });
  const finds = (folder.plan.sort ?? []).filter((f) => f.kind === "bucket" && f.answer === "yes").slice(0, BUCKETS_MAX);
  const bucketOfPath = /* @__PURE__ */ new Map();
  for (const f of finds) for (const path of f.paths) if (!bucketOfPath.has(path) && !team.has(path)) bucketOfPath.set(path, f.id);
  const listBucket = (x) => {
    const keys = new Set(x.items.map((r) => bucketOfPath.get(r.path)));
    return keys.size === 1 ? [...keys][0] : void 0;
  };
  return {
    series: series.slice(0, SERIES_MAX).map(into),
    catalogs: [...lists.slice(0, CATALOGS_MAX).map((x) => ({ ...into(x), bucket: listBucket(x) })), ...facts.map(into)].slice(0, CATALOGS_MAX),
    buckets: finds.map((f) => ({ key: f.id, name: f.name.slice(0, 100), ...f.via === "folder" ? { folder: f.name } : {} })),
    bucketOfPath
  };
}
var sendable = (r) => r.name.length <= 200 && Object.entries(r.set).every(([k, v]) => k.length <= 60 && String(v).length <= 1e3);
var listDeclarations = (catalogs) => {
  const byName = /* @__PURE__ */ new Map();
  for (const c of catalogs) {
    const key = c.into.toLowerCase();
    const was = byName.get(key);
    const fields = [...was?.fields ?? [], ...c.fields.filter((f) => f.key.length <= 60 && !was?.fields.some((w) => w.key === f.key))].slice(0, 40);
    const bucket = was ? was.bucket : c.bucket;
    byName.set(key, { name: was?.name ?? c.into, fields, ...bucket ? { bucket } : {}, ...was?.named || c.named ? { named: true } : {} });
  }
  return [...byName.values()];
};
var sortDeclarations = (series) => series.map((s) => ({ name: s.into, kind: s.kind, ...s.unit ? { unit: s.unit } : {}, ...s.named ? { named: true } : {} }));
function listError(issues, catalogs) {
  const lines = [];
  for (const x of catalogs) {
    for (const issue of issues) {
      if (issue === `refused_catalog:${x.into}`) lines.push(`  “${x.name}” cannot be used as the name of a catalog. Keep its rows in the notes: --sort ${x.find}=no`);
      if (!issue.startsWith(`close_catalog:${x.into}:`)) continue;
      const like = issue.slice(`close_catalog:${x.into}:`.length);
      lines.push(`  You already have the catalog ${like}. Put the ${x.items.length} things of “${x.name}” there?
    yes: --sort-as "${x.name}=${like}"    no, keep it apart: --sort-as "${x.name}=${x.name}"`);
    }
  }
  return lines.length ? new Error(`A catalog found in the notes needs an answer:
${lines.join("\n")}
Answer each and run the command again.`) : null;
}
function closeNameError(r, series, catalogs) {
  const issues = (r.json?.error?.details ?? []).map((d) => d.issue ?? "");
  const close = issues.map((issue) => /^close_series:([^:]+):(.+)$/.exec(issue)).filter(Boolean);
  if (!close.length) return listError(issues, catalogs);
  const lines = close.map(([, name, like]) => {
    const mine = series.find((s) => seriesKey(s.into) === name);
    const said = mine?.name ?? name;
    return `  You already log ${like}. Put the ${mine?.records.length ?? ""} rows of “${said}” there?
    yes: --sort-as "${said}=${like}"    no, keep it apart: --sort-as "${said}=${said}"`;
  });
  return new Error(`A series you already have is named almost like one found in the notes:
${lines.join("\n")}
Answer each and run the command again.`);
}
var errorOf = (method, path, r) => {
  const e = r.json?.error ?? {};
  return Object.assign(new Error(`${method} ${path.replace(/\?.*/, "")} → ${r.status} ${e.code ?? ""}${e.message ? `: ${e.message}` : ""}`), { status: r.status, code: e.code });
};
async function pool(n, list2, fn, stopped) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, list2.length) }, async () => {
      while (!stopped() && i < list2.length) await fn(list2[i++]);
    })
  );
}
var fatal = (e) => !e.status || e.status >= 500 || e.status === 401 || e.status === 403;
function interrupted(e, runId) {
  return Object.assign(e instanceof Error ? e : new Error(String(e)), { runId });
}
async function resumeRun(api, runId) {
  const notes = /* @__PURE__ */ new Map();
  let cursor;
  let run;
  do {
    const r = await api.call("POST", `/v1/imports/${runId}/resume`, { limit: 200, ...cursor ? { notesCursor: cursor } : {} });
    if (r.status === 404) return null;
    if (r.status === 409) {
      const m = r.json?.error?.message ?? "";
      if (/another import is still running/.test(m)) throw new Error(m);
      return null;
    }
    if (r.status !== 200) throw errorOf("POST", `/v1/imports/${runId}/resume`, r);
    run = r.json.run;
    for (const n of r.json.notes) notes.set(n.path, n.outcome);
    cursor = r.json.notesCursor;
  } while (cursor);
  return { run, notes };
}
async function reportOf(api, runId) {
  const refused = [];
  const masked = [];
  let cursor;
  do {
    const r = await api.ok("GET", `/v1/imports/${runId}/report?limit=200${cursor ? `&cursor=${cursor}` : ""}`);
    for (const d of r.json.docs) {
      if (d.outcome === "refused") refused.push({ path: d.path, reason: d.reason ?? "refused" });
      if (d.masked?.length) masked.push({ path: d.path, lines: d.masked });
    }
    cursor = r.json.nextCursor;
  } while (cursor);
  return { refused, masked };
}
function sourceTimes(st) {
  const ok = (ms) => Number.isFinite(ms) && ms > 0 && ms <= Date.now() + 864e5;
  const t = { ...ok(st.mtimeMs) ? { modifiedAt: Math.round(st.mtimeMs) } : {}, ...ok(st.birthtimeMs) ? { createdAt: Math.round(st.birthtimeMs) } : {} };
  return Object.keys(t).length ? t : void 0;
}
async function runImport({ api, bucket, folder, vault, label: label2, origin, out = console.log, io = {}, sortAs = {}, team = null }) {
  const { stateDir = defaultStateDir(), wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, tty = false, write: write2 = () => {
  }, every } = io;
  const progress = progressLine({ tty, write: write2, out, every, now });
  const items = [
    ...folder.plan.files.filter((f) => f.kind === "file" && f.outcome === "store").map((f) => ({ ...f, src: join3(folder.root, f.path) })),
    ...folder.outside?.answer === "bring" ? folder.outside.items.map((f) => ({ path: f.path, size: f.size, group: f.group, kind: "file", outcome: "store", class: "outside", src: f.real })) : []
  ];
  const docs = folder.docs;
  const sum = (a, k) => a.reduce((n, x) => n + x[k], 0);
  const s = { phase: "notes", notes: { done: 0, total: docs.length }, files: { done: 0, total: items.length }, bytes: { done: 0, total: sum(items, "size") }, finish: null };
  const shown = () => progress.update(s);
  s.phase = "hash";
  for (const f of items) {
    try {
      f.sha256 = await hashFile(f.src);
      f.source = sourceTimes(await stat(f.src));
    } catch (e) {
      throw new Error(`cannot read ${f.path}: ${e.code ?? e.message}. Nothing was sent.`, { cause: e });
    }
    s.files.done++;
    shown();
  }
  s.phase = "notes";
  s.files.done = 0;
  const textHash = new Map(docs.map((d) => [d.path, sha(d.text, 16)]));
  const planHash = sha([...items.map((f) => `f ${f.path} ${f.size} ${f.sha256} ${f.group}`), ...docs.map((d) => `n ${d.path} ${textHash.get(d.path)} ${d.group}`)].sort().join("\n"), 32);
  const totals = { notes: docs.length, sections: folder.sections, files: items.length, bytes: s.bytes.total };
  const old = loadState(stateDir, vault.id);
  let toTeam = team ? teamPaths(folder) : /* @__PURE__ */ new Set();
  let runId = null;
  let before = /* @__PURE__ */ new Map();
  let resumed = false;
  let changedPlan = false;
  if (old && old.status === "open" && old.api === origin && old.bucketId === bucket.id && typeof old.runId === "string") {
    const r = await resumeRun(api, old.runId);
    if (r) {
      runId = old.runId;
      before = r.notes;
      resumed = true;
      changedPlan = old.planHash !== planHash;
      if (team) toTeam = /* @__PURE__ */ new Set([...toTeam, ...old.team?.paths ?? []]);
    }
  }
  const { series, catalogs, buckets, bucketOfPath } = sortPlan(folder, sortAs, toTeam);
  let state = { version: 1, api: origin, bucketId: bucket.id, vaultId: vault.id, root: folder.root, status: "open", runId, planHash, startedAt: new Date(now()).toISOString(), notes: {}, handles: {} };
  if (resumed) state = { ...old, root: folder.root, planHash, notes: old.notes ?? {}, handles: old.handles ?? {} };
  if (toTeam.size) state.team = { to: team.to, paths: [...toTeam] };
  let run;
  if (!runId) {
    try {
      const sort = series.length || catalogs.length || buckets.length || toTeam.size ? { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, series: sortDeclarations(series), ...catalogs.length ? { catalogs: listDeclarations(catalogs) } : {}, ...buckets.length ? { buckets } : {}, ...toTeam.size ? { team: {} } : {} } : null;
      const body = { bucketId: bucket.id, source: "obsidian", vaultId: vault.id, label: label2, totals, ...sort ? { sort } : {} };
      const r = await api.call("POST", "/v1/imports", body);
      if (r.status !== 200 && r.status !== 201) throw closeNameError(r, series, catalogs) ?? errorOf("POST", "/v1/imports", r);
      run = r.json;
    } catch (e) {
      throw new Error(`${e.message}
Nothing was sent.`, { cause: e });
    }
    runId = run.runId;
    state.runId = runId;
    for (const b of run.sort?.buckets ?? []) out(`Notes from “${b.name}” go to the bucket ${b.name}${b.status === "new" ? " (new)" : ""}.`);
    if (toTeam.size) out(`${toTeam.size} ${toTeam.size === 1 ? "note goes" : "notes go"} to your team bucket ${team.to}, where your team can read ${toTeam.size === 1 ? "it" : "them"}.`);
  }
  const saved = stateWriter(stateDir, vault.id, state, now);
  saved.flush();
  if (resumed) {
    out(`Continuing import run ${runId}: ${before.size} of ${docs.length} notes are already in${changedPlan ? " (the folder changed since it started: what still matches is kept, the rest is added to the same run)" : ""}.`);
  } else {
    out(`
Import run ${runId} started. If it is interrupted, run the same command to continue it.`);
  }
  out(`Undo it with: memcastle-import --undo ${runId}${origin === "https://api.memcastle.com" ? "" : ` --api ${origin}`}`);
  const result = { runId, resumed, changedPlan, notes: { outcome: {}, refused: [], masked: [], changedAfterSent: 0, alreadyIn: 0 }, files: { items, failed: [], refused: [], changed: [], stored: 0, alreadyIn: 0 } };
  try {
    for (let i = 0; i < items.length; i += BATCH) {
      const chunk = items.slice(i, i + BATCH);
      const r2 = await api.call("POST", "/v1/files/batch", {
        items: chunk.map((f) => ({
          name: basename2(f.path),
          size: f.size,
          sha256: f.sha256,
          ...mimeOf(f.path) ? { mime: mimeOf(f.path) } : {},
          alias: `import/${vault.id}/${sha(f.path, 32)}`,
          origin: { kind: "import", runId, group: f.group },
          process: "none",
          path: f.path,
          ...f.source ? { source: f.source } : {}
        }))
      });
      if (r2.status !== 200) throw errorOf("POST", "/v1/files/batch", r2);
      for (const o of r2.json.items) {
        const f = chunk[o.index];
        f.id = o.id;
        f.handle = o.handle;
        if (o.id) state.handles[f.path] = { id: o.id, handle: o.handle };
        if (o.status === "exists") {
          f.done = true;
          result.files.alreadyIn++;
          s.bytes.done += f.size;
        } else if (o.status === "upload" || o.status === "resume") {
          f.todo = true;
          f.have = o.upload?.parts ?? [];
        } else if (o.status === "skip") {
          f.done = true;
          result.files.refused.push({ path: f.path, reason: o.code ?? "refused" });
        } else {
          f.done = true;
          result.files.changed.push(f.path);
        }
        if (f.done) s.files.done++;
      }
      saved.soon();
      shown();
    }
    s.files.done = items.filter((f) => f.done).length;
    if (resumed) out(`${result.files.alreadyIn} of ${items.length} files are already in.`);
    const over = [...(folder.series ?? []).slice(series.length).flatMap((x) => x.records), ...(folder.catalogs ?? []).slice(catalogs.filter((x) => !x.facts).length).flatMap((x) => x.items)];
    const refusedLines = new Set([...over, ...catalogs.flatMap((x) => x.items.filter((r2) => !sendable(r2)))].map((r2) => `${r2.path}
${r2.line}`));
    const groupOf = new Map(docs.map((d) => [d.path, d.group]));
    if (series.length) {
      result.sort = [];
      for (const x of series) {
        const rows = x.records.filter((rec) => !before.has(rec.path));
        if (!rows.length) continue;
        const sum2 = { name: x.name, into: x.into, rows: rows.length, written: 0, already: 0, refused: 0 };
        const send2 = async (page2) => {
          const body = { records: page2.map(({ path, ...rec }) => ({ ...rec, series: x.into, doc: path, group: groupOf.get(path) ?? "notes" })) };
          const r2 = await api.call("POST", `/v1/imports/${runId}/records`, body);
          if (r2.status === 413 && page2.length > 1) {
            const mid = Math.ceil(page2.length / 2);
            await send2(page2.slice(0, mid));
            return send2(page2.slice(mid));
          }
          if (r2.status !== 200) throw errorOf("POST", `/v1/imports/${runId}/records`, r2);
          sum2.written += r2.json.written;
          sum2.already += r2.json.already;
          sum2.refused += r2.json.refused.length;
          for (const no of r2.json.refused) refusedLines.add(`${page2[no.index].path}
${page2[no.index].line}`);
        };
        for (let i = 0; i < rows.length; i += RECORDS_PAGE) await send2(rows.slice(i, i + RECORDS_PAGE));
        result.sort.push(sum2);
        out(`Series ${x.into}: ${sum2.written} of ${sum2.rows} rows written${sum2.already ? `, ${sum2.already} already there` : ""}${sum2.refused ? `, ${sum2.refused} left in their notes` : ""}.`);
      }
    }
    for (const x of catalogs) {
      const rows = x.items.filter((r2) => !before.has(r2.path) && sendable(r2));
      if (!rows.length) continue;
      const sum2 = { name: x.name, into: x.into, rows: rows.length, written: 0, refused: 0, ...x.facts ? { facts: true, kept: 0 } : {} };
      const send2 = async (group, page2) => {
        const where = `/v1/imports/${runId}/things`;
        const r2 = await api.call("POST", where, { catalog: x.into, group, items: page2.map((t) => ({ name: t.name, set: t.set, doc: t.path, ...t.facts ? { facts: t.facts } : {} })) });
        if (r2.status === 413 && page2.length > 1) {
          const mid = Math.ceil(page2.length / 2);
          await send2(group, page2.slice(0, mid));
          return send2(group, page2.slice(mid));
        }
        const undeclared = resumed && r2.status === 409;
        if (r2.status !== 200 && !undeclared) throw errorOf("POST", where, r2);
        page2.forEach((t, i) => {
          if (undeclared || r2.json.items[i].outcome === "refused") {
            sum2.refused++;
            refusedLines.add(`${t.path}
${t.line}`);
          } else sum2.written++;
        });
        if (x.facts) sum2.kept += r2.json?.kept?.length ?? 0;
      };
      const groupOfRow = (r2) => x.facts ? "facts" : groupOf.get(r2.path) ?? "notes";
      for (const group of new Set(rows.map(groupOfRow))) {
        const of = rows.filter((r2) => groupOfRow(r2) === group);
        for (let i = 0; i < of.length; i += THINGS_PAGE) await send2(group, of.slice(i, i + THINGS_PAGE));
      }
      ;
      (result.lists ??= []).push(sum2);
      if (x.facts) out(`Facts in ${x.into}: ${sum2.written} of ${sum2.rows} things written${sum2.kept ? `, ${sum2.kept} value(s) left as you had said them` : ""}${sum2.refused ? `, ${sum2.refused} not written` : ""}.`);
      else out(`Catalog ${x.into}: ${sum2.written} of ${sum2.rows} things written${sum2.refused ? `, ${sum2.refused} left in their notes` : ""}.`);
    }
    const todo = docs.filter((d) => !before.has(d.path));
    result.notes.alreadyIn = docs.length - todo.length;
    result.notes.changedAfterSent = docs.filter((d) => before.has(d.path) && state.notes[d.path] && state.notes[d.path] !== textHash.get(d.path)).length;
    s.notes.done = result.notes.alreadyIn;
    const sortedOf = sortedLines(folder, series, refusedLines, catalogs);
    let rowsRemoved = 0;
    let thingsRemoved = 0;
    const post = async (page2) => {
      const r2 = await api.call("POST", `/v1/imports/${runId}/docs`, {
        docs: page2.map((d) => ({
          path: d.path,
          text: d.text,
          ...d.date ? { date: d.date } : {},
          ...d.trust ? { trust: d.trust } : {},
          ...d.group ? { group: d.group } : {},
          ...d.searchable === false ? { searchable: false } : {},
          ...d.keep ? { keep: d.keep } : {},
          ...toTeam.has(d.path) ? { space: "team" } : sortedOf(d.path).length ? { sorted: sortedOf(d.path) } : {},
          ...bucketOfPath.has(d.path) ? { bucket: bucketOfPath.get(d.path) } : {}
        }))
      });
      if (r2.status === 413 && page2.length > 1) {
        const mid = Math.ceil(page2.length / 2);
        await post(page2.slice(0, mid));
        return post(page2.slice(mid));
      }
      if (r2.status === 413) {
        result.notes.outcome.refused = (result.notes.outcome.refused ?? 0) + 1;
        result.notes.refused.push({ path: page2[0].path, reason: "too_large" });
        s.notes.done++;
        return;
      }
      if (r2.status !== 200) throw errorOf("POST", `/v1/imports/${runId}/docs`, r2);
      rowsRemoved += r2.json.rowsRemoved ?? 0;
      thingsRemoved += r2.json.thingsRemoved ?? 0;
      for (const d of r2.json.docs) {
        result.notes.outcome[d.outcome] = (result.notes.outcome[d.outcome] ?? 0) + 1;
        if (d.masked?.length) result.notes.masked.push({ path: d.path, lines: d.masked });
        if (d.outcome === "refused") result.notes.refused.push({ path: d.path, reason: d.reason ?? "refused" });
        if (d.reason === "held_private") result.notes.heldPrivate = (result.notes.heldPrivate ?? 0) + 1;
        state.notes[d.path] = textHash.get(d.path);
      }
      s.notes.done += r2.json.docs.length;
      saved.soon();
      shown();
    };
    for (const page2 of seedPages(todo)) await post(page2);
    saved.flush();
    if (rowsRemoved) out(`${rowsRemoved} series ${rowsRemoved === 1 ? "row was" : "rows were"} taken out again: ${rowsRemoved === 1 ? "its note was" : "their notes were"} not imported.`);
    if (thingsRemoved) out(`${thingsRemoved} ${thingsRemoved === 1 ? "thing was" : "things were"} taken off the catalogs again: ${thingsRemoved === 1 ? "its note was" : "their notes were"} not imported.`);
    s.phase = "files";
    shown();
    const queue = items.filter((f) => f.todo);
    let stop = null;
    const send = async (f) => {
      const abs = f.src;
      const where = `/v1/files/${f.id}`;
      if (f.size <= PART_SIZE) {
        const r2 = await api.call("PUT", `${where}/content`, await readRange(abs, 0, f.size));
        if (r2.status !== 200) throw errorOf("PUT", `${where}/content`, r2);
        s.bytes.done += f.size;
      } else {
        const open2 = await api.call("POST", `${where}/upload`);
        if (open2.status === 200 && open2.json?.file) {
          s.bytes.done += f.size;
        } else {
          if (open2.status !== 200 && open2.status !== 201) throw errorOf("POST", `${where}/upload`, open2);
          const { partSize, partCount, parts } = open2.json;
          const have = new Set(parts.map((p) => p.partNumber));
          s.bytes.done += parts.reduce((n, p) => n + p.bytes, 0);
          for (let n = 1; n <= partCount; n++) {
            if (have.has(n)) continue;
            const len = n < partCount ? partSize : f.size - partSize * (partCount - 1);
            const r2 = await api.call("PUT", `${where}/upload/${n}`, await readRange(abs, (n - 1) * partSize, len));
            if (r2.status !== 200) throw errorOf("PUT", `${where}/upload/${n}`, r2);
            s.bytes.done += len;
            shown();
          }
          const done = await api.call("POST", `${where}/upload/complete`);
          if (done.status !== 200) throw errorOf("POST", `${where}/upload/complete`, done);
        }
      }
      f.done = true;
      result.files.stored++;
      s.files.done++;
      state.sent = { files: s.files.done };
      saved.soon();
      shown();
    };
    await pool(
      CONCURRENCY,
      queue,
      async (f) => {
        try {
          await send(f);
        } catch (e) {
          if (fatal(e)) stop ??= e;
          else {
            result.files.failed.push({ path: f.path, reason: e.code ?? String(e.status ?? e.message) });
            s.files.done++;
          }
        }
      },
      () => stop !== null
    );
    saved.flush();
    if (stop) throw stop;
    if (result.files.failed.length) {
      const names = result.files.failed.slice(0, 5).map((x) => `${x.path} (${x.reason})`);
      throw new Error(`${result.files.failed.length} file(s) could not be stored: ${names.join(", ")}${result.files.failed.length > 5 ? ", …" : ""}. Fix or --exclude them`);
    }
    s.phase = "finish";
    shown();
    let r = (await api.ok("POST", `/v1/imports/${runId}/commit`, {})).json;
    const t0 = now();
    while (r.status === "open") {
      if (now() - t0 > FINISH_TIMEOUT_MS) throw new Error("the import is still finishing on the server after 30 minutes");
      s.finish = r.finish;
      shown();
      await wait(1e3);
      r = (await api.ok("GET", `/v1/imports/${runId}`)).json;
    }
    if (r.status !== "committed") throw new Error(`the import ended as ${r.status}`);
    s.finish = null;
    s.phase = "done";
    shown();
    progress.end();
    state.status = "committed";
    saved.flush();
    result.run = r;
    result.counts = r.counts;
    if (toTeam.size || series.length || catalogs.length || buckets.length) {
      const rep = (await api.ok("GET", `/v1/imports/${runId}/report?limit=1`)).json;
      if (rep.sorted) result.sorted = rep.sorted;
      if (toTeam.size) result.team = { to: team.to, written: rep.team?.counts?.written ?? 0 };
    }
    result.notes.outcome = result.notes.outcome ?? {};
    if (resumed && before.size > 0) {
      const rep = await reportOf(api, runId);
      result.notes.refused = rep.refused;
      result.notes.masked = rep.masked;
    }
    return result;
  } catch (e) {
    progress.end();
    saved.flush();
    throw interrupted(e, runId);
  }
}
function findHandle(dir, handle) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  for (const n of names.filter((x) => x.endsWith(".json"))) {
    try {
      const s = JSON.parse(readFileSync2(join3(dir, n), "utf8"));
      for (const [path, h] of Object.entries(s.handles ?? {})) if (h.handle === handle) return { id: h.id, path };
    } catch {
    }
  }
  return null;
}
var nameFromDisposition = (v) => {
  const m = /filename\*=UTF-8''([^;]+)/i.exec(v ?? "");
  try {
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
};
async function getFile(api, { id: ref, to, stateDir = defaultStateDir(), cwd = process.cwd(), out = console.log }) {
  let found = FILE_ID.test(ref) ? { id: ref, path: null } : findHandle(stateDir, ref);
  if (!found) {
    const r = await api.call("POST", "/v1/files/lookup", { handles: [ref] });
    const hit = r.status === 200 ? r.json?.items?.find((x) => x.handle === ref) : null;
    if (hit?.id) found = { id: hit.id, path: null };
  }
  if (!found) throw new Error(`no file with the handle ${ref} that you can read`);
  const res = await api.raw("GET", `/v1/files/${found.id}/content`);
  if (res.status !== 200) {
    const j = await res.json().catch(() => null);
    throw new Error(`GET /v1/files/…/content → ${res.status} ${j?.error?.code ?? ""}${j?.error?.message ? `: ${j.error.message}` : ""}`);
  }
  const name = basename2(found.path ?? nameFromDisposition(res.headers.get("content-disposition")) ?? found.id);
  if (!name || name === "." || name === "..") throw new Error("the file has no usable name: pass --to <file>");
  const target2 = to ?? join3(cwd, name);
  if (existsSync2(target2)) throw new Error(`${target2} already exists: pass --to <another file>`);
  const hash = createHash3("sha256");
  let size2 = 0;
  try {
    await pipeline(
      Readable.fromWeb(res.body),
      async function* (src) {
        for await (const chunk of src) {
          hash.update(chunk);
          size2 += chunk.length;
          yield chunk;
        }
      },
      createWriteStream(target2, { flags: "wx", mode: 384 })
    );
  } catch (e) {
    rmSync(target2, { force: true });
    throw e;
  }
  const want = res.headers.get("x-sha256");
  if (want && hash.digest("hex") !== want) {
    rmSync(target2, { force: true });
    throw new Error("the downloaded bytes do not match the stored sha256: nothing was saved");
  }
  out(`Saved ${target2} (${size2} bytes${want ? ", sha256 checked" : ""}).`);
  return { target: target2, size: size2 };
}

// scripts/import-sb/lib.mjs
import { lstatSync, readFileSync as readFileSync3, readdirSync as readdirSync2, realpathSync, statSync as statSync2 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join5 } from "node:path";

// ../../packages/import/src/path.ts
var basename3 = (p) => {
  const s = p.replace(/\/+$/, "");
  return s.slice(s.lastIndexOf("/") + 1);
};
var extname2 = (p) => {
  const b = basename3(p);
  const i = b.lastIndexOf(".");
  return i <= 0 ? "" : b.slice(i);
};

// ../../packages/import/src/sha256.ts
var K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
var rotr = (x, n) => x >>> n | x << 32 - n;
function sha256(input) {
  const bytes = new TextEncoder().encode(String(input));
  const total = Math.ceil((bytes.length + 9) / 64) * 64;
  const data = new Uint8Array(total);
  data.set(bytes);
  data[bytes.length] = 128;
  const view = new DataView(data.buffer);
  view.setUint32(total - 8, Math.floor(bytes.length * 8 / 2 ** 32));
  view.setUint32(total - 4, bytes.length * 8 >>> 0);
  const h = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225]);
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a2 = w[i - 15];
      const b2 = w[i - 2];
      w[i] = w[i - 16] + (rotr(a2, 7) ^ rotr(a2, 18) ^ a2 >>> 3) + w[i - 7] + (rotr(b2, 17) ^ rotr(b2, 19) ^ b2 >>> 10) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] >>> 0;
      const t2 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + (a & b ^ a & c ^ b & c) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = d + t1 >>> 0;
      d = c;
      c = b;
      b = a;
      a = t1 + t2 >>> 0;
    }
    h[0] = h[0] + a >>> 0;
    h[1] = h[1] + b >>> 0;
    h[2] = h[2] + c >>> 0;
    h[3] = h[3] + d >>> 0;
    h[4] = h[4] + e >>> 0;
    h[5] = h[5] + f >>> 0;
    h[6] = h[6] + g >>> 0;
    h[7] = h[7] + hh >>> 0;
  }
  return [...h].map((x) => x.toString(16).padStart(8, "0")).join("");
}

// ../../packages/import/src/plan.ts
var LIMITS = { fileBytes: 2 * 1024 ** 3, importBytes: 10 * 1024 ** 3, importFiles: 2e4 };
var CHOICES = ["skip", "files", "notes", "later"];
var CODE_EXT = /* @__PURE__ */ new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py", ".pyc", ".sh", ".bash", ".zsh", ".rb", ".go", ".rs", ".java", ".c", ".cc", ".cpp", ".h", ".cs", ".php", ".swift", ".kt", ".css", ".scss", ".vue", ".yml", ".yaml", ".toml", ".ini", ".lock", ".sql", ".mjs", ".pl", ".lua"]);
var MANIFESTS = /* @__PURE__ */ new Set(["package.json", "pyproject.toml", "cargo.toml", "go.mod", "gemfile", "pom.xml", "build.gradle", "requirements.txt", "setup.py", "composer.json", "deno.json", "makefile", "pulumi.yaml", "pulumi.yml", "wrangler.toml", "wrangler.jsonc", "dockerfile", "main.tf"]);
var IMAGE = /* @__PURE__ */ new Set([".png", ".jpg", ".jpeg", ".heic", ".gif", ".webp", ".svg", ".bmp", ".tif", ".tiff"]);
var MEDIA = /* @__PURE__ */ new Set([".mp3", ".m4a", ".wav", ".aac", ".flac", ".ogg", ".opus", ".mp4", ".mov", ".webm", ".mkv", ".m4v", ".avi"]);
var isImage = (path) => IMAGE.has(extname2(path).toLowerCase());
var isMedia = (path) => MEDIA.has(extname2(path).toLowerCase());
var isCodeFile = (path) => CODE_EXT.has(extname2(path).toLowerCase());
var short = (s) => sha256(s).slice(0, 6);
var choiceId = (role, folder) => `${role}-${short(`${role}\0${folder}`)}`;
var lower = (s) => s.normalize("NFC").toLowerCase();
var nonBlank = (text) => text.split("\n").filter((l) => l.trim() !== "");
function isTemplateNote(text) {
  const lines = nonBlank(text);
  if (!lines.length) return false;
  const marked = lines.filter((l) => /\{\{[^}]+\}\}|<%[^%]*%>/.test(l)).length;
  return marked / lines.length >= 0.3;
}
var HAS_LINK = /\[\[|\]\(|https?:\/\//;
var LINK_ONLY = /\[\[[^\]]*\]\]|!?\[[^\]]*\]\([^)]*\)|https?:\/\/\S+/g;
function isGeneratedIndex(text, { loose = false } = {}) {
  const body = bodyLines(text);
  let fenced = false;
  let queries = 0;
  const prose = [];
  for (const l of body) {
    if (/^\s{0,3}(```|~~~)/.test(l)) {
      if (!fenced && /^\s{0,3}(```|~~~)\s*(dataview|dataviewjs|tasks|query|base)\b/i.test(l)) queries++;
      fenced = !fenced;
      continue;
    }
    if (fenced || l.trim() === "" || /^\s{0,3}#{1,6}\s/.test(l)) continue;
    prose.push(l);
  }
  if (queries && prose.length <= 3) return true;
  if (prose.length < 5) return false;
  if (loose) return prose.filter((l) => /^\s*(?:[-*+]|\d+[.)])\s*(?:\[[ xX]\]\s*)?!?(?:\[\[|\[[^\]]*\]\()/.test(l)).length / prose.length >= 0.7;
  const linkLines = prose.filter((l) => {
    const rest = l.replace(/^\s*(?:[-*+]|\d+[.)])\s*(?:\[[ xX]\]\s*)?/, "").replace(LINK_ONLY, "").replace(/[^\p{L}\p{N}]/gu, "");
    return rest.length <= 15 && HAS_LINK.test(l);
  }).length;
  return linkLines / prose.length >= 0.7;
}
function bodyLines(text) {
  const lines = text.split("\n");
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    if (end > 0) return lines.slice(end + 1);
  }
  return lines;
}
var DATED_HEADING = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4}|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\bv?\d+\.\d+(?:\.\d+)?\b/i;
function isChangeLog(path, text) {
  let fenced = false;
  const headings = [];
  for (const l of bodyLines(text)) {
    if (/^\s{0,3}(```|~~~)/.test(l)) fenced = !fenced;
    else if (!fenced && /^#{1,6}\s+\S/.test(l)) headings.push(l);
  }
  const dated2 = headings.filter((h) => DATED_HEADING.test(h)).length;
  const named = /change ?log|release notes|^history$/i.test(basename3(path).replace(/\.md$/i, ""));
  if (named && dated2 >= 3) return true;
  return headings.length >= 5 && dated2 / headings.length >= 0.6;
}
var AGENTISH = /\b(agent|session|worktree|branch|commit|coordinator|pane|resume here|next steps)\b/i;
function isHandoff(path, fm, text) {
  const named = /(^|[\s_./-])hand-?offs?([\s_./-]|$)/i.test(path) || /hand-?off/i.test(String(fm?.type ?? ""));
  return named && AGENTISH.test(text);
}
var dirOf = (p) => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
var stem = (path) => basename3(path).replace(/\.md$/i, "");
function noteRole(path, text, fm) {
  const top = !path.includes("/");
  const dirs = dirOf(path).split("/").filter(Boolean);
  const inDir = (re) => dirs.some((d) => re.test(d));
  const name = stem(path);
  const indexNamed = /^_?(index|indexes|moc|toc|contents|map of content)$/i.test(name);
  if (top && /^readme$/i.test(name)) return "about";
  if (isTemplateNote(text) && (inDir(/templat|boilerplate/i) || top && /templat/i.test(name))) return "template";
  if (isHandoff(path, fm, text) && (inDir(/hand-?offs?/i) || top && /hand-?off/i.test(name))) return "handoff";
  if (isChangeLog(path, text) && (inDir(/^(change ?logs?|release[ -]?notes)$/i) || top && /^_?(change ?logs?|logs?|history|release[ -]?notes)$/i.test(name))) return "log";
  if (isGeneratedIndex(text, { loose: top || indexNamed }) && (top || indexNamed || inDir(/^(index|indexes|indices|moc|maps?)$/i))) return "index";
  return null;
}
function looksLike(path, text, fm) {
  if (isTemplateNote(text)) return "template";
  if (isHandoff(path, fm, text)) return "handoff";
  if (isChangeLog(path, text)) return "log";
  if (isGeneratedIndex(text)) return "index";
  return null;
}
function codeFolders(dirFiles) {
  const found = [];
  const dirs = [...dirFiles.keys()].filter(Boolean);
  for (const dir of dirs) {
    let manifest = null;
    let code = 0;
    let other = 0;
    for (const [d, names] of dirFiles) {
      if (d !== dir && !d.startsWith(`${dir}/`)) continue;
      for (const n of names) {
        const ext = extname2(n).toLowerCase();
        if (MANIFESTS.has(n.toLowerCase())) {
          manifest ??= n;
          code++;
        } else if (CODE_EXT.has(ext)) code++;
        else if (ext !== ".md") other++;
      }
    }
    if (code >= 1 && code >= other && (manifest || code >= 2)) found.push({ dir, manifest });
  }
  found.sort((a, b) => a.dir.length - b.dir.length);
  const top = [];
  for (const f of found) if (!top.some((t) => f.dir === t.dir || f.dir.startsWith(`${t.dir}/`))) top.push(f);
  return top;
}
function readSettings(read) {
  const json = (p) => {
    try {
      const v = JSON.parse(read(p));
      return v && typeof v === "object" ? v : {};
    } catch {
      return {};
    }
  };
  const app = json(".obsidian/app.json");
  const clean = (v) => typeof v === "string" ? v.normalize("NFC").replace(/^\.?\/+|\/+$/g, "") : "";
  const attach = clean(app.attachmentFolderPath);
  return {
    ignore: (Array.isArray(app.userIgnoreFilters) ? app.userIgnoreFilters : []).filter((s) => typeof s === "string" && s.trim()),
    templates: [clean(json(".obsidian/templates.json").folder), clean(json(".obsidian/plugins/templater-obsidian/data.json").templates_folder)].filter(Boolean),
    // `./name` means "next to the note", which is not one folder
    attachments: attach && !String(app.attachmentFolderPath).startsWith("./") && attach !== "." ? attach : ""
  };
}
function ignoredBy(path, filters) {
  for (const raw of filters) {
    const f = raw.normalize("NFC");
    const re = /^\/(.+)\/$/.exec(f);
    if (re) {
      try {
        if (new RegExp(re[1], "i").test(path)) return f;
      } catch {
      }
    } else {
      const p = f.replace(/^\/+|\/+$/g, "");
      if (p && (lower(path) === lower(p) || lower(path).startsWith(`${lower(p)}/`))) return f;
    }
  }
  return null;
}
var PROVENANCE = ["source", "url", "source_url", "author", "authors", "published", "attendees", "link", "origin", "clipped", "extracted", "synced", "captured", "retrieved", "imported"];
var OWN_KEYS = /* @__PURE__ */ new Set(["title", "type", "status", "tags", "tag", "updated", "created", "date", "aliases", "alias", "summary", "description", "cssclasses", "publish", "permalink", "id"]);
var SYNC_KEY = /(^|_)(id|url|uri|path|mime|hash|checksum|etag|ingested|synced|saved|modified|extracted|source|session|chunks)(_|$)/i;
var machineKeys = (fm) => Object.keys(fm).filter((k) => !OWN_KEYS.has(k.toLowerCase())).sort();
var SOURCE_DIR = /^_?(sources|raw|exports|clippings|research)$/i;
var saysSourceKey = (fm) => ["type", "kind", "category"].some((k) => /^source$/i.test(String(fm[k] ?? "").trim()));
var inSourceDir = (path) => path.split("/").slice(0, -1).some((d) => SOURCE_DIR.test(d));
function noteGroups(notes) {
  const shape = (n) => PROVENANCE.filter((k) => k in n.fm).sort().join(",");
  const byDir = /* @__PURE__ */ new Map();
  for (const n of notes) {
    const d = dirOf(n.path);
    byDir.set(d, [...byDir.get(d) ?? [], n]);
  }
  const extraction = /* @__PURE__ */ new Set();
  for (const list2 of byDir.values()) {
    const shapes = /* @__PURE__ */ new Map();
    for (const n of list2) if (n.source && shape(n).split(",").length >= 2) shapes.set(shape(n), (shapes.get(shape(n)) ?? 0) + 1);
    for (const [s, count3] of shapes) if (count3 >= 10 && count3 / list2.length >= 0.6) {
      for (const n of list2) if (n.source && shape(n) === s) extraction.add(n.path);
    }
  }
  const vaultShapes = /* @__PURE__ */ new Map();
  for (const n of notes) {
    const keys = machineKeys(n.fm);
    if (keys.length >= 3 && keys.filter((k) => SYNC_KEY.test(k)).length >= 2) vaultShapes.set(keys.join(","), [...vaultShapes.get(keys.join(",")) ?? [], n.path]);
  }
  for (const paths of vaultShapes.values()) if (paths.length >= 10) for (const p of paths) extraction.add(p);
  return new Map(notes.map((n) => [n.path, extraction.has(n.path) ? "extractions" : n.trust || n.source || saysSourceKey(n.fm) || inSourceDir(n.path) && PROVENANCE.some((k) => k in n.fm) ? "sources" : "notes"]));
}
function dataSets(files, noteCount) {
  const dirs = /* @__PURE__ */ new Set();
  for (const f of files) {
    let d = dirOf(f.path);
    while (d) {
      dirs.add(d);
      d = dirOf(d);
    }
  }
  const inDir = (d) => files.filter((f) => f.path.startsWith(`${d}/`));
  const sets = /* @__PURE__ */ new Map();
  for (const d of [...dirs].sort((a, b) => a.length - b.length)) {
    if ([...sets.keys()].some((s) => d.startsWith(`${s}/`))) continue;
    const mine = inDir(d);
    const plain = mine.filter((f) => !isImage(f.path));
    if (plain.length < 20 || plain.length * 2 < mine.length) continue;
    const loose = plain.filter((f) => !(f.link && f.link.kind !== "mention")).length;
    if (loose * 2 < plain.length) continue;
    if (noteCount(d) * 10 > plain.length) continue;
    sets.set(d, mine.map((f) => f.path));
  }
  return sets;
}
var LOOKS = {
  code: (e) => `mostly scripts and tool files${e.readmes ? " with a README" : ""}${e.manifest ? ` (${e.manifest})` : ""}`,
  about: () => "the README that describes this vault (for people or agents)",
  template: () => "templates",
  index: () => "a generated index (mostly links or query blocks)",
  log: () => "a change log (many dated or versioned headings)",
  handoff: () => "agent handoffs (session notes for an AI agent)",
  ignored: () => "a folder you hide from Obsidian search (ignore filter)"
};

// ../../packages/import/src/outside.ts
var OUTSIDE_ANSWERS = ["leave", "bring"];
var AUDIO = /* @__PURE__ */ new Set([".mp3", ".m4a", ".wav", ".aac", ".flac", ".ogg", ".opus"]);
var VIDEO = /* @__PURE__ */ new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v", ".avi"]);
var kindOf = (p) => AUDIO.has(extname2(p).toLowerCase()) ? "audio" : VIDEO.has(extname2(p).toLowerCase()) ? "video" : "other";
function normal(abs) {
  const out = [];
  for (const seg of abs.split("/")) {
    if (seg === "..") {
      if (!out.length) return null;
      out.pop();
    } else if (seg && seg !== ".") out.push(seg);
  }
  return `/${out.join("/")}`;
}
var within = (path, dir) => path === dir || path.startsWith(`${dir.replace(/\/+$/, "")}/`);
function absoluteTarget(target2, notePath, root, home) {
  const t = target2.replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();
  if (!t || t.length > 300 || /^[a-z][a-z0-9+.-]*:/i.test(t) || t.includes("://") || /\.md$/i.test(t) || !/\.[a-z0-9]{1,8}$/i.test(t)) return null;
  if (t.startsWith("~/")) return normal(`${home}/${t.slice(2)}`);
  if (t.startsWith("/")) return normal(t);
  const dir = notePath.includes("/") ? notePath.slice(0, notePath.lastIndexOf("/")) : "";
  return normal(`${root}/${dir ? `${dir}/` : ""}${t}`);
}
var never = (abs) => abs.split("/").some((s) => s.startsWith(".")) || CODE_EXT.has(extname2(abs).toLowerCase()) || /\.md$/i.test(abs);
var tilde = (abs, home) => within(abs, home) ? `~${abs.slice(home.replace(/\/+$/, "").length)}` : abs;
function findOutside(notes, { root, home, look, answer = "leave", names = [] }) {
  const named = /* @__PURE__ */ new Map();
  const recordings = /* @__PURE__ */ new Map();
  const groupOf = new Map(notes.map((n) => [n.path, n.group]));
  for (const n of [...notes].sort((a, b) => a.path < b.path ? -1 : 1)) {
    const targets = [
      ...Object.values(n.frontmatter).flat().map((v) => String(v).replace(/^\[\[|\]\]$/g, "").split("|")[0].trim()).filter((t) => /\.[a-z][a-z0-9]{1,4}$/i.test(t)),
      ...n.links.filter((l) => l.kind === "markdown").map((l) => l.target)
    ];
    for (const t of targets) {
      const abs = absoluteTarget(t, n.path, root, home);
      if (!abs || within(abs, root) || never(abs)) continue;
      named.set(abs, (named.get(abs) ?? /* @__PURE__ */ new Set()).add(n.path));
      if (kindOf(abs) !== "other") recordings.set(n.path, (recordings.get(n.path) ?? /* @__PURE__ */ new Set()).add(abs));
    }
  }
  const several = new Set([...recordings].filter(([, r]) => r.size > 1).map(([n]) => n));
  const files = /* @__PURE__ */ new Map();
  const missing = [];
  const notBrought = [];
  const linking = /* @__PURE__ */ new Set();
  for (const [abs, by] of [...named].sort((a, b) => a[0] < b[0] ? -1 : 1)) {
    const at = look(abs);
    const notesOf = [...by];
    if (!at) {
      missing.push({ path: tilde(abs, home), notes: notesOf });
      notesOf.forEach((p) => linking.add(p));
      continue;
    }
    if (!at.file || within(at.real, root) || never(at.real)) continue;
    notesOf.forEach((p) => linking.add(p));
    if (!within(at.real, home)) {
      notBrought.push({ path: at.real, reason: "outsideHome", notes: notesOf });
      continue;
    }
    if (at.size > LIMITS.fileBytes) {
      notBrought.push({ path: tilde(at.real, home), reason: "overFileLimit", notes: notesOf });
      continue;
    }
    const chunked = notesOf.filter((p) => several.has(p));
    if (kindOf(at.real) !== "other" && chunked.length) {
      notBrought.push({ path: tilde(at.real, home), reason: "severalRecordings", notes: chunked });
      continue;
    }
    const path = tilde(at.real, home);
    const had = files.get(at.real);
    if (had) had.notes = [.../* @__PURE__ */ new Set([...had.notes, ...notesOf])].sort();
    else files.set(at.real, { path, real: at.real, size: at.size, group: groupOf.get(notesOf[0]) ?? "notes", notes: notesOf, kind: kindOf(path) });
  }
  const count3 = /* @__PURE__ */ new Map();
  for (const n of names) count3.set(n.toLowerCase(), (count3.get(n.toLowerCase()) ?? 0) + 1);
  for (const f of files.values()) count3.set(basename3(f.path).toLowerCase(), (count3.get(basename3(f.path).toLowerCase()) ?? 0) + 1);
  for (const [real, f] of files) {
    if (count3.get(basename3(f.path).toLowerCase()) < 2) continue;
    notBrought.push({ path: f.path, reason: "sameName", notes: f.notes });
    files.delete(real);
  }
  notBrought.sort((a, b) => a.path < b.path ? -1 : 1);
  const items = [...files.values()].sort((a, b) => a.path < b.path ? -1 : 1);
  const folders = /* @__PURE__ */ new Map();
  for (const f of items) {
    const folder = f.path.slice(0, f.path.length - basename3(f.path).length - 1);
    const x = folders.get(folder) ?? { folder, files: 0, bytes: 0 };
    x.files++;
    x.bytes += f.size;
    folders.set(folder, x);
  }
  const kinds = { audio: 0, video: 0, other: 0 };
  for (const f of items) kinds[f.kind]++;
  return {
    answer,
    notes: linking.size,
    files: items.length,
    bytes: items.reduce((a, f) => a + f.size, 0),
    kinds,
    folders: [...folders.values()],
    missing,
    notBrought,
    several: [...several].sort().map((note) => ({ note, files: [...recordings.get(note)].sort().map((a) => tilde(a, home)) })),
    items
  };
}
function outsideLines(o, mb4) {
  if (!o || o.notes === 0) return [];
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const out = [
    `Outside this folder: ${n(o.notes, "note links", "notes link")} to ${n(o.files, "file", "files")} (${mb4(o.bytes)}) elsewhere on this computer${o.missing.length ? `, and to ${o.missing.length} that ${o.missing.length === 1 ? "is" : "are"} missing` : ""}. Now: ${o.answer}${o.answer === "leave" ? " (--outside bring brings them)" : ""}.`
  ];
  for (const f of o.folders.slice(0, 10)) out.push(`  ${f.folder}: ${n(f.files, "file", "files")} (${mb4(f.bytes)})`);
  if (o.folders.length > 10) out.push(`  … and ${o.folders.length - 10} more folders`);
  for (const m of o.missing.slice(0, 10)) out.push(`  missing: ${m.path} (named in ${m.notes[0]}${m.notes.length > 1 ? ` and ${m.notes.length - 1} more` : ""})`);
  if (o.missing.length > 10) out.push(`  … and ${o.missing.length - 10} more missing`);
  for (const { note, files: paths } of o.several.slice(0, 20))
    out.push(`  not brought: ${note} points to ${paths.length} recordings (${paths.slice(0, 3).join(", ")}${paths.length > 3 ? ", …" : ""}); a note keeps one, so point it to the joined file and run again`);
  const why = { outsideHome: "outside your home folder", overFileLimit: "over the 2 GiB file limit", sameName: "another file has the same name", severalRecordings: "" };
  for (const x of o.notBrought.filter((y) => y.reason !== "severalRecordings").slice(0, 20)) out.push(`  not brought: ${x.path} (${why[x.reason]})`);
  return out;
}

// ../../packages/import/src/classify.ts
var OWN_DATE_KEYS = ["updated", "modified", "date", "created", "date_modified", "date-modified", "modified_at", "updated_at", "last_modified", "created_at"];
var SOURCE_DATE_KEYS = ["date", "published", "pubdate", "published_date", "meeting_date", "meeting", "statement_date", "period_end"];
var PROCESSING_KEYS = ["clipped", "extracted", "synced", "captured", "retrieved", "imported"];
var PROVENANCE_KEYS = ["source", "url", "source_url", "author", "authors", "published", "attendees", "link", "origin", ...PROCESSING_KEYS];
var MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
var DAY = 864e5;
function toDay(y, m, d, now) {
  const t = Date.UTC(y, m - 1, d);
  const dt = new Date(t);
  if (y < 1990 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (t > now + DAY) return null;
  return dt.toISOString().slice(0, 10);
}
function parseDate(value, now) {
  const raw = (Array.isArray(value) ? value[0] : value) ?? "";
  const v = String(raw).replace(/[[\]"']/g, "").trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/.exec(v);
  if (m) return toDay(+m[1], +m[2], +m[3], now);
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (m) return toDay(+m[1], +m[2], +m[3], now);
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/.exec(v);
  if (m) return toDay(+m[3], MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2], now);
  m = /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(v);
  if (m) return toDay(+m[3], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1], now);
  return null;
}
function dateFromName(path, now) {
  const name = basename3(path).replace(/\.md$/i, "");
  let m = /(?<!\d)(\d{4})[-._](\d{2})[-._](\d{2})(?!\d)/.exec(name);
  if (m) return toDay(+m[1], +m[2], +m[3], now);
  m = /(?<!\d)(\d{4})(\d{2})(\d{2})(?!\d)/.exec(name);
  return m ? toDay(+m[1], +m[2], +m[3], now) : null;
}
function isSourceNote(fm) {
  if (PROCESSING_KEYS.some((k) => k in fm)) return true;
  return PROVENANCE_KEYS.filter((k) => k in fm).length >= 2;
}
function syntheticTimes(mtimes) {
  if (mtimes.length < 4) return false;
  const days = /* @__PURE__ */ new Map();
  for (const t of mtimes) days.set(Math.floor(t / DAY), (days.get(Math.floor(t / DAY)) ?? 0) + 1);
  return Math.max(...days.values()) / mtimes.length > 0.5;
}
function resolveDate({ fm, path, mtimeMs }, { now, synthetic }) {
  const source = isSourceNote(fm);
  for (const k of source ? SOURCE_DATE_KEYS : OWN_DATE_KEYS) {
    if (!(k in fm)) continue;
    const d = parseDate(fm[k], now);
    if (d) return { date: d, key: k };
  }
  const n = dateFromName(path, now);
  if (n) return { date: n, key: "filename" };
  if (!source && !synthetic && Number.isFinite(mtimeMs)) {
    const d = new Date(mtimeMs);
    const day = toDay(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), now);
    if (day) return { date: day, key: "filetime" };
  }
  return { date: null, key: null };
}
var WIKI = /(!?)\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;
var MDLINK = /(!?)\[[^\]\n]*\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g;
var DATA = /* @__PURE__ */ new Set([".csv", ".tsv", ".json", ".jsonl", ".ndjson", ".parquet", ".sqlite", ".db", ".xml", ".arrow", ".feather", ".xls", ".xlsx"]);
var ATTACH_FOLDER = /(^|\/)(attachments?|assets|files|images|media|_attachments|resources\/files)(\/|$)/i;
var decode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
function linkTargets(text, base = null) {
  const out = [];
  for (const m of text.matchAll(WIKI)) out.push({ embed: !!m[1], target: m[2].trim() });
  for (const m of text.matchAll(MDLINK)) {
    const t = decode(m[2]);
    if (/^[a-z][a-z0-9+.-]*:/i.test(t) || t.startsWith("#")) continue;
    if (t.startsWith("/") || t.startsWith("~/")) {
      const rel = base ? fromRoot(t.replace(/#.*$/, ""), base) : null;
      if (rel) out.push({ embed: !!m[1], target: rel, fromRoot: true });
      continue;
    }
    out.push({ embed: !!m[1], target: t.replace(/#.*$/, "") });
  }
  return out.filter((l) => l.target);
}
function fromRoot(t, { root, home }) {
  if (!root) return null;
  const abs = t.startsWith("~/") ? home ? `${home.replace(/\/+$/, "")}/${t.slice(2)}` : null : t;
  return abs && within(abs, root) ? join4("", abs.slice(root.replace(/\/+$/, "").length + 1)) || null : null;
}
var lower2 = (s) => s.normalize("NFC").toLowerCase();
var dirOf2 = (p) => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
function join4(dir, rel) {
  const out = dir ? dir.split("/") : [];
  for (const seg of rel.split("/")) {
    if (seg === "..") {
      if (!out.length) return null;
      out.pop();
    } else if (seg && seg !== ".") out.push(seg);
  }
  return out.join("/");
}
var unitOf = (path, depth) => {
  const segs = dirOf2(path).split("/").filter(Boolean).slice(0, depth);
  return segs.length ? segs.join("/") : "(top level)";
};
var KIND_ORDER = ["pair", "transcript", "embed", "attachment", "mention"];
function classifyFiles(notes, files, { attachments = "", root = null, home = null } = {}) {
  const notePaths = new Set(notes.map((n) => lower2(n.path)));
  const noteName2 = new Map(notes.map((n) => [lower2(n.path), n]));
  const noteNames = new Set(notes.map((n) => lower2(basename3(n.path).replace(/\.md$/i, ""))));
  const byPath = new Map(files.map((f) => [lower2(f.path), f]));
  const byName = /* @__PURE__ */ new Map();
  for (const f of files) {
    const k = lower2(basename3(f.path));
    byName.set(k, [...byName.get(k) ?? [], f]);
  }
  const links = /* @__PURE__ */ new Map();
  const addLink = (f, kind, note) => {
    const m = links.get(f.path) ?? /* @__PURE__ */ new Map();
    m.set(kind, (m.get(kind) ?? /* @__PURE__ */ new Set()).add(note));
    links.set(f.path, m);
  };
  const missing = { files: 0, notes: 0 };
  let linksOut = 0;
  let linksResolved = 0;
  for (const n of notes) {
    n.linksOut = 0;
    n.linksMissing = 0;
    for (const l of linkTargets(n.text, { root, home })) {
      const ext = extname2(l.target).toLowerCase();
      linksOut++;
      n.linksOut++;
      if (ext === "" || ext === ".md") {
        const name = lower2(basename3(l.target).replace(/\.md$/i, ""));
        if (noteNames.has(name)) linksResolved++;
        else {
          missing.notes++;
          n.linksMissing++;
        }
        continue;
      }
      const rel = l.fromRoot ? l.target : join4(dirOf2(n.path), l.target);
      const hit = (rel && byPath.get(lower2(rel))) ?? byPath.get(lower2(join4("", l.target) ?? "")) ?? byName.get(lower2(basename3(l.target)))?.[0];
      if (hit) {
        addLink(hit, l.embed ? "embed" : "attachment", n.path);
        linksResolved++;
      } else {
        missing.files++;
        n.linksMissing++;
      }
    }
    for (const v of Object.values(n.fm ?? {}).flat()) {
      const t = String(v).replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();
      if (!extname2(t) || /\.md$/i.test(t) || t.length > 300) continue;
      if (t.startsWith("/") || t.startsWith("~/")) {
        const own = fromRoot(t, { root, home });
        const hit2 = own ? byPath.get(lower2(own)) : null;
        if (hit2) addLink(hit2, isMedia(hit2.path) ? "transcript" : "attachment", n.path);
        continue;
      }
      const rel = join4(dirOf2(n.path), t);
      const hit = (rel && byPath.get(lower2(rel))) ?? byPath.get(lower2(join4("", t) ?? "")) ?? (byName.get(lower2(basename3(t))) ?? []).find((_, __, all2) => all2.length === 1);
      if (hit) addLink(hit, isMedia(hit.path) ? "transcript" : "attachment", n.path);
    }
  }
  const all = notes.map((n) => n.text.toLowerCase()).join("\n");
  for (const f of files) {
    const ext = extname2(f.path).toLowerCase();
    const name = basename3(f.path);
    const stem2 = f.path.slice(0, f.path.length - ext.length);
    const besides = [`${f.path}.md`, ext ? `${stem2}.md` : null].filter((p) => p && notePaths.has(lower2(p)));
    for (const p of besides.slice(0, 1)) addLink(f, isMedia(f.path) ? "transcript" : "pair", noteName2.get(lower2(p)).path);
    const m = links.get(f.path);
    if (CODE_EXT.has(ext)) f.class = "code";
    else if (m && (m.has("embed") || m.has("attachment"))) f.class = "linked";
    else if (besides.length) f.class = "beside";
    else if (name.length >= 6 && all.includes(name.toLowerCase())) {
      f.class = "named";
      for (const n of notes) if (n.text.toLowerCase().includes(name.toLowerCase())) addLink(f, "mention", n.path);
    } else if (DATA.has(ext)) f.class = "data";
    else if (ATTACH_FOLDER.test(f.path) || attachments && lower2(f.path).startsWith(`${lower2(attachments)}/`)) f.class = "attachmentsFolder";
    else f.class = "other";
    const have = links.get(f.path);
    if (have && f.class !== "code") {
      const kind = KIND_ORDER.find((k) => have.has(k));
      const notesFor = [...have.get(kind)];
      f.link = { kind, notes: notesFor.slice(0, 3), count: notesFor.length };
    }
  }
  return { missing, linksOut, linksResolved };
}
var inc = (o, k, n = 1) => o[k] = (o[k] ?? 0) + n;
function buildEvidence(notes, files, { depth = 2 } = {}) {
  const units = /* @__PURE__ */ new Map();
  const unit = (path) => {
    const k = unitOf(path, depth);
    if (!units.has(k))
      units.set(k, { folder: k, notes: 0, sections: 0, untrusted: 0, placeholders: 0, provenance: {}, dates: {}, undated: 0, linksOut: 0, linksMissing: 0, files: {}, secrets: {}, secretLabels: {} });
    return units.get(k);
  };
  for (const n of notes) {
    const u = unit(n.path);
    u.notes++;
    u.sections += n.sections;
    if (n.trust === "untrusted") u.untrusted++;
    if (/\{\{[^}]+\}\}|<%/.test(n.text)) u.placeholders++;
    for (const k of PROVENANCE_KEYS) if (k in n.fm) inc(u.provenance, k);
    if (n.dateKey) inc(u.dates, n.dateKey);
    else u.undated++;
    u.linksOut += n.linksOut ?? 0;
    u.linksMissing += n.linksMissing ?? 0;
    for (const h of n.secretHits ?? []) {
      inc(u.secrets, h.type);
      if (h.label) inc(u.secretLabels, h.label);
    }
  }
  const classes = {};
  for (const f of files) {
    const u = unit(f.path);
    inc(u.files, f.class);
    const c = classes[f.class] ??= { n: 0, bytes: 0, types: {} };
    c.n++;
    c.bytes += f.size;
    inc(c.types, extname2(f.path).toLowerCase() || "(none)");
  }
  const folders = [...units.values()].sort((a, b) => b.notes - a.notes || (a.folder < b.folder ? -1 : 1));
  return { depth, folders, fileClasses: classes };
}
var mb2 = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
var pairs = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ");
function evidenceLines(ev) {
  const out = [`Evidence by folder (first ${ev.depth} levels; what each folder looks like, from counts only):`];
  for (const f of ev.folders) {
    const bits = [`${f.notes} notes, ${f.sections} sections`];
    if (f.untrusted) bits.push(`${f.untrusted} sent as untrusted`);
    if (f.placeholders) bits.push(`${f.placeholders} with {{ }} or <% %> placeholders`);
    if (Object.keys(f.provenance).length) bits.push(`source keys: ${pairs(f.provenance)}`);
    if (f.notes) bits.push(`dates from: ${pairs({ ...f.dates, ...f.undated ? { undated: f.undated } : {} })}`);
    if (f.linksOut) bits.push(`links out ${f.linksOut}${f.linksMissing ? `, ${f.linksMissing} to something not in the folder` : ""}`);
    if (Object.keys(f.files).length) bits.push(`files: ${pairs(f.files)}`);
    if (Object.keys(f.secrets).length) bits.push(`secret hits: ${pairs(f.secrets)}${Object.keys(f.secretLabels).length ? ` (labels: ${pairs(f.secretLabels)})` : ""}`);
    out.push(`  ${f.folder}: ${bits.join("; ")}`);
  }
  const classes = Object.entries(ev.fileClasses);
  if (classes.length) {
    out.push("Non-note files, by class (the plan says which are stored, which are skipped):");
    for (const [c, v] of classes) out.push(`  ${c}: ${v.n} files, ${mb2(v.bytes)} (${pairs(v.types)})`);
  }
  return out;
}

// ../../packages/import/src/sort.ts
var THRESHOLDS = {
  parse: 0.9,
  /** A block where more rows than this hold a secret, a masked line or a link is not sorted. */
  keptShare: 0.25,
  readings: { rows: 8, dates: 3, spanDays: 14 },
  logs: { rows: 10, dates: 5, entryChars: 120, dailyHeadingNotes: 10 },
  /** A log with no unit is offered as yes only when it was kept over time. */
  textLogDefault: { dates: 10, spanDays: 30 },
  inventories: { rows: 5, maxPerCatalog: 2e3, distinctNames: 0.8, moneyShare: 0.3 },
  checklists: { items: 5, listShare: 0.7, checkboxShare: 0.5, itemChars: 100 },
  bucketTagNotes: 10
};
var LEARN = { series: "import.sort.series", catalog: "import.sort.catalog", facts: "import.sort.facts", bucket: "import.sort.bucket", team: "import.sort.team-space" };
var DAY_MS = 864e5;
var UNITS = [
  { family: "mass", unit: "kg", re: "kgs?|kilos?" },
  { family: "mass", unit: "lb", re: "lbs?|pounds?" },
  { family: "mass", unit: "g", re: "g" },
  { family: "mass", unit: "st", re: "st" },
  { family: "length", unit: "cm", re: "cm" },
  { family: "length", unit: "mm", re: "mm" },
  { family: "length", unit: "ft", re: "ft" },
  { family: "distance", unit: "km", re: "km" },
  { family: "distance", unit: "mi", re: "mi|miles?" },
  { family: "temperature", unit: "°C", re: "°\\s?C|℃" },
  { family: "temperature", unit: "°F", re: "°\\s?F|℉" },
  { family: "pressure", unit: "mmHg", re: "mmHg" },
  { family: "pressure", unit: "kPa", re: "kPa" },
  { family: "pressure", unit: "hPa", re: "hPa" },
  { family: "rate", unit: "bpm", re: "bpm" },
  { family: "energy", unit: "kcal", re: "kcal|cals?" },
  { family: "energy", unit: "kJ", re: "kJ" },
  { family: "count", unit: "steps", re: "steps" },
  { family: "duration", unit: "h", re: "h|hrs?|hours?" },
  { family: "duration", unit: "min", re: "mins?|minutes?" },
  { family: "volume", unit: "ml", re: "ml" },
  { family: "volume", unit: "l", re: "l|litres?|liters?" },
  { family: "glucose", unit: "mg/dL", re: "mg\\s?/\\s?dL" },
  { family: "glucose", unit: "mmol/L", re: "mmol\\s?/\\s?L" },
  { family: "mass", unit: "mg", re: "mg" },
  { family: "mass", unit: "µg", re: "mcg|µg" }
];
var PCT = { family: "ratio", unit: "%" };
var MONEY = /[$€£¥₹]|\b(?:USD|EUR|GBP|CAD|AUD|NZD|CHF|JPY|SEK|NOK|DKK|INR)\b|^\s*[+−-]\s?\d|\d[.,]\d\d(?!\d)/;
var NUM = "(-?\\d{1,5}(?:[.,]\\d{1,3})?)";
var UNIT_RE = new RegExp(`(?<![\\w.])${NUM}\\s?(${UNITS.map((u) => `(?:${u.re})`).join("|")})(?![A-Za-z0-9])`, "i");
var UNIT_EACH = UNITS.map((u) => ({ ...u, test: new RegExp(`^(?:${u.re})$`, "i") }));
var PCT_RE = new RegExp(`(?<![\\w.])${NUM}\\s?%`);
var BP_RE = /(?<![\w.])(\d{2,3})\s?\/\s?(\d{2,3})\s?mmHg/i;
function readingIn(text) {
  const bp = BP_RE.exec(text);
  if (bp) return { value: Number(bp[1]), unit: "mmHg", family: "pressure", index: bp.index, length: bp[0].length };
  const m = UNIT_RE.exec(text);
  const p = PCT_RE.exec(text);
  const pick = m && p ? m.index <= p.index ? "unit" : "pct" : m ? "unit" : p ? "pct" : null;
  if (pick === "pct" && p) return { value: Number(p[1].replace(",", ".")), unit: PCT.unit, family: PCT.family, index: p.index, length: p[0].length };
  if (pick === "unit" && m) {
    const written = m[2].replace(/\s+/g, "");
    const def = UNIT_EACH.find((u) => u.test.test(written) || u.test.test(m[2]));
    if (!def) return null;
    return { value: Number(m[1].replace(",", ".")), unit: def.unit, family: def.family, index: m.index, length: m[0].length };
  }
  return null;
}
var MON = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
var DATE_RES = [/(?<!\d)\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?!\d)/, new RegExp(`(?<![\\w])${MON}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}`, "i"), new RegExp(`(?<![\\w])\\d{1,2}(?:st|nd|rd|th)?\\s+${MON},?\\s+\\d{4}`, "i")];
var TIME_RE = /(?<![\d:])([01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?![\d:])/;
function findDate(text, now) {
  for (const re of DATE_RES) {
    const m = re.exec(text);
    if (!m) continue;
    const day = parseDate(m[0], now);
    if (day) return { day, index: m.index, length: m[0].length };
  }
  return null;
}
var YEARLESS = new RegExp(`^(?:(\\d{1,2})/(\\d{1,2})|(${MON})\\s+(\\d{1,2})(?:st|nd|rd|th)?|(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MON}))$`, "i");
var MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
var isDateCell = (c, now) => c.length <= 25 && (findDate(c, now) !== null || YEARLESS.test(c));
function dayFirstIn(notes) {
  let first2 = false;
  let second = false;
  for (const n of notes) {
    for (const m of n.text.matchAll(/(?<![\d/])(\d{1,2})\/(\d{1,2})\/\d{4}(?!\d)/g)) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (a > 12 && a <= 31 && b <= 12) first2 = true;
      if (b > 12 && b <= 31 && a <= 12) second = true;
    }
  }
  return first2 === second ? null : first2;
}
function blockDays(cells, when, now) {
  const iso = (year2, month, day) => parseDate(`${year2}-${month}-${day}`, now) ?? "bad";
  const year = when.year;
  if (year === null) return null;
  const fits2 = [];
  for (const dayFirst of when.dayFirst === null ? [false, true] : [when.dayFirst]) {
    const days = cells.map((c) => {
      const full = findDate(c, now);
      if (full) return full.day;
      const m = YEARLESS.exec(c);
      if (!m) return null;
      const month = m[1] ? Number(dayFirst ? m[2] : m[1]) : MONTH_NAMES.indexOf((m[3] ?? m[6]).slice(0, 3).toLowerCase()) + 1;
      return iso(year, month, m[1] ? Number(dayFirst ? m[1] : m[2]) : Number(m[4] ?? m[5]));
    });
    const real = days.filter((d) => d !== null);
    if (real.includes("bad")) continue;
    const up = real.every((d, i) => i === 0 || d >= real[i - 1]);
    if (up || real.every((d, i) => i === 0 || d <= real[i - 1])) fits2.push(days);
  }
  if (fits2.length === 2 && fits2[0].join() !== fits2[1].join()) return null;
  return fits2[0] ?? null;
}
var MONTH = "(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\b\\.?";
var ANY_DATE = new RegExp(`\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|(?<!\\d)\\d{4}-\\d{2}(?!\\d)|(?<![\\d/])\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?(?![\\d/])|(?<!\\d)\\d{1,2}\\.\\d{1,2}\\.\\d{2,4}(?!\\d)|\\b${MONTH} ?\\d{1,2}(?!\\d)|(?<!\\d)\\d{1,2}(?:st|nd|rd|th)? ${MONTH}`, "i");
var dated = (b) => (b.header?.some((h) => /\bdate\b/i.test(h)) ?? false) || b.rows.some((r) => ANY_DATE.test(r.text));
var cut = (text, index, length) => `${text.slice(0, index)} ${text.slice(index + length)}`;
var HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
var LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;
var FENCE = /^\s{0,3}(```|~~~)/;
var SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
var LINKISH = /\[\[|\]\(|https?:\/\/|\[REDACTED:/i;
var cellsOf = (line) => {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
};
var BOLD = /^(\*\*|__)/;
function isSummary(cells, header) {
  if (BOLD.test(cells.find((c) => c !== "") ?? "")) return true;
  const amounts = cells.filter((c, i) => !MISSING.test(c) && headerUnit(header[i] ?? "").unit !== null);
  return amounts.length > 0 && amounts.every((c) => BOLD.test(c));
}
var unbold = (cell) => cell.replace(/^(\*\*|__)(.*)\1$/, "$2").trim();
function bodyLines2(text) {
  const all = text.split(/\r?\n/);
  let start = 0;
  if (/^---\s*$/.test(all[0] ?? "")) {
    for (let i = 1; i < all.length; i++) {
      if (/^---\s*$/.test(all[i])) {
        start = i + 1;
        break;
      }
    }
  }
  return all.slice(start).map((s, i) => ({ n: start + i + 1, s }));
}
function blocksOf(text, now) {
  const lines = bodyLines2(text);
  const blocks = [];
  const headings = [];
  let heading = "";
  let level = 0;
  let headingDate = null;
  let title = "";
  let fenced = false;
  let i = 0;
  const mk = (kind) => ({ kind, rows: [], header: null, headerLines: [], heading, headingLevel: level, ordered: false });
  while (i < lines.length) {
    const { n, s } = lines[i];
    if (FENCE.test(s)) {
      fenced = !fenced;
      i++;
      continue;
    }
    if (fenced || s.trim() === "") {
      i++;
      continue;
    }
    const h = HEADING.exec(s);
    if (h) {
      heading = h[2].trim();
      level = h[1].length;
      headingDate = parseDate(heading, now);
      headings.push({ text: heading, level, line: n });
      if (!title && level === 1) title = heading;
      i++;
      continue;
    }
    const row = (line, t, cells) => ({ line, text: t, cells, heading, headingDate });
    if (s.trim().startsWith("|") && i + 1 < lines.length && SEPARATOR.test(lines[i + 1].s) && lines[i + 1].s.includes("-")) {
      const b2 = mk("table");
      b2.header = cellsOf(s);
      b2.headerLines = [n, lines[i + 1].n];
      i += 2;
      while (i < lines.length && lines[i].s.trim().startsWith("|")) {
        const cells = cellsOf(lines[i].s);
        if (!isSummary(cells, b2.header)) b2.rows.push(row(lines[i].n, lines[i].s, cells));
        i++;
      }
      blocks.push(b2);
      continue;
    }
    if (LIST_ITEM.test(s)) {
      const b2 = mk("list");
      b2.ordered = /^\s*\d+[.)]/.test(s);
      while (i < lines.length && LIST_ITEM.test(lines[i].s) && !FENCE.test(lines[i].s)) {
        b2.rows.push(row(lines[i].n, LIST_ITEM.exec(lines[i].s)[1], null));
        i++;
      }
      blocks.push(b2);
      continue;
    }
    const b = mk("lines");
    b.rows.push(row(n, s.trim(), null));
    i++;
    while (i < lines.length && lines[i].s.trim() !== "" && !HEADING.test(lines[i].s) && !LIST_ITEM.test(lines[i].s) && !lines[i].s.trim().startsWith("|") && !FENCE.test(lines[i].s)) {
      b.rows.push(row(lines[i].n, lines[i].s.trim(), null));
      i++;
    }
    blocks.push(b);
  }
  return { blocks, title, headings };
}
var GENERIC_HEADER = /^(date|day|time|when|value|values|notes?|comments?|remarks?|unit|units|#|no\.?|id)$/i;
var label = (s) => s.replace(/\[\[|\]\]|[*_`]/g, "").replace(/[:=\-–—]+\s*$/, "").replace(/^\s*[-*+]\s+/, "").replace(/\s+/g, " ").trim();
var singular = (s) => /ies$/i.test(s) ? s.replace(/ies$/i, "y") : /(ss|us)$/i.test(s) ? s : s.replace(/s$/i, "");
var nameKey = (s) => label(s).toLowerCase().normalize("NFC");
function amountOf(written) {
  const pair = /(\d{2,3})\s?\/\s?(\d{2,3})/.exec(written);
  if (pair) return `${pair[1]}/${pair[2]}`;
  const n = /-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:[.,]\d+)?/.exec(written)?.[0] ?? "";
  return String(Number(/^-?\d{1,3}(,\d{3})+/.test(n) ? n.replace(/,/g, "") : n.replace(",", ".")));
}
function parseReadingRow(row, b, note, now) {
  let text = row.text;
  const cells = row.cells;
  let header = null;
  if (cells && b.header) {
    for (let c = 0; c < cells.length; c++) {
      if (readingIn(cells[c])) {
        const hd = b.header[c];
        if (hd && !GENERIC_HEADER.test(hd.trim()) && hd.trim() !== "") header = hd;
        break;
      }
    }
    text = cells.join(" | ");
  }
  const d = findDate(text, now);
  const day = d?.day ?? row.headingDate ?? note.daily;
  if (!day) return null;
  const rest0 = d ? cut(text, d.index, d.length) : text;
  const t = TIME_RE.exec(rest0);
  const rest1 = t ? cut(rest0, t.index, t[0].length) : rest0;
  const r = readingIn(rest1);
  if (!r) return null;
  const before = label(rest1.slice(0, r.index).replace(/\|/g, " ").replace(/^\W+/, ""));
  let name = header ? label(header) : /^[A-Za-z\p{L}][\p{L}\w ()/-]{0,40}$/u.test(before) ? before : "";
  if (!name && row.heading) name = label(row.heading);
  if (!name) return null;
  const after = rest1.slice(r.index + r.length).replace(/[|]/g, " ").replace(/^[\s,;:()\-–—]+|[\s,;:()\-–—]+$/g, "");
  return { day, time: t?.[0] ?? null, amount: amountOf(rest1.slice(r.index, r.index + r.length)), name, reading: r, comment: after.length > 0, remark: after, approx: APPROX.test(rest1.slice(0, r.index)) };
}
function parseLogRow(row, note, now) {
  const text = row.cells ? row.cells.join(" · ") : row.text;
  const d = findDate(text, now);
  let rest = d ? cut(text, d.index, d.length) : text;
  const t = TIME_RE.exec(rest);
  if (t) rest = cut(rest, t.index, t[0].length);
  const day = d?.day ?? (t ? row.headingDate ?? note.daily : null);
  if (!day) return null;
  const entry = rest.replace(/\s*[|·]\s*/g, " · ").replace(/^[\s·,;:\-–—]+|[\s·,;:\-–—]+$/g, "").replace(/\s+/g, " ").trim();
  if (!entry || !new RegExp("\\p{L}", "u").test(entry) || entry.length > THRESHOLDS.logs.entryChars) return null;
  return { day, time: t?.[0] ?? null, entry, slot: new RegExp("^\\p{L}[\\p{L} ]{1,20}:\\s+\\S", "u").test(entry), severity: /(?<!\d)\d{1,2}\/(?:10|5)(?!\d)/.test(entry) };
}
var QTY_UNIT = "(?:kg|g|ml|l|oz|lb|lbs|tins?|cans?|packs?|packets?|bottles?|jars?|boxes|box|bags?|pcs|pieces?|loaves|loaf)";
var NUMERIC_CELL = /^\d+(?:[.,]\d+)?\s*[A-Za-z%]{0,8}$/;
var COUNT_HEADER = /^(qty|quantity|count|#|no\.?|units|pcs|pieces|stock|on hand)$/i;
var PLACE_HEADER = /^(location|place|where|room|shelf|bin)$/i;
var AMOUNT_UNIT = `(?:${QTY_UNIT}|${UNITS.filter((u) => u.unit !== "st").map((u) => u.re).join("|")})(?![A-Za-z])`;
var counted = (name, amount, unit) => ({
  name: name.trim(),
  set: { quantity: Number(amountOf(amount)), ...unit ? { unit: unit.trim() } : {} }
});
function bulletItem(text) {
  const num = "\\d+(?:[.,]\\d+)?";
  const front = new RegExp(`^(?<n>${num})\\s*(?:[×xX](?![A-Za-z])\\s*(?:(?<u1>${AMOUNT_UNIT})\\s*(?:of\\s+)?)?|(?<u2>${AMOUNT_UNIT})\\s*(?:of\\s+)?)(?<name>.{2,60})$`, "i").exec(text)?.groups;
  if (front && new RegExp("\\p{L}", "u").test(front.name)) return counted(front.name, front.n, front.u1 ?? front.u2);
  const back = new RegExp(`^(?<name>.{2,60}?)\\s*(?:[:\\-–—]\\s*|\\(\\s*)?(?:(?<![A-Za-z])[×xX]\\s*(?<n1>\\d+)|(?<![\\w.,])(?<n2>${num})\\s*(?:[×xX](?![A-Za-z])|(?<u>${AMOUNT_UNIT})))\\s*\\)?$`, "i").exec(text)?.groups;
  if (back && new RegExp("\\p{L}", "u").test(back.name)) return counted(back.name, back.n1 ?? back.n2, back.u);
  return null;
}
var cellText = (c) => (c ?? "").replace(/[*_`]/g, "").trim();
function tableItem(row, b, qtyCol) {
  const c = row.cells ?? [];
  const name = cellText(c[0]);
  if (!name || NUMERIC_CELL.test(name) || !new RegExp("\\p{L}", "u").test(name) || name.length > 60) return null;
  const q = (c[qtyCol] ?? "").trim();
  if (!NUMERIC_CELL.test(q)) return null;
  const head = headerUnit(b.header?.[qtyCol] ?? "");
  const written = /[A-Za-z%]+$/.exec(q)?.[0] ?? (head.unit ? /[([]([^)\]]*)[)\]]/.exec(b.header[qtyCol])?.[1] ?? b.header[qtyCol] : void 0);
  const item = counted(name, q, written === void 0 ? void 0 : cellText(written));
  for (let i = 1; i < (b.header?.length ?? 0); i++) {
    if (i === qtyCol) continue;
    const header = cellText(b.header[i]);
    const value = cellText(c[i]);
    if (!header || !value) continue;
    const key = PLACE_HEADER.test(header) ? "location" : label(header).toLowerCase();
    if (key && item.set[key] === void 0) item.set[key] = value.slice(0, 1e3);
  }
  return item;
}
function parseItemRow(row, b, qtyCol) {
  if (/^\[[ xX]\]/.test(row.text)) return null;
  if (b.kind === "table") return tableItem(row, b, qtyCol);
  return bulletItem(row.text.replace(/[*_`]/g, "").trim());
}
var MISSING = /^(?:|-|–|—|n\/a|\?)$/i;
var COMMENT_HEADER = /^(notes?|comments?|remarks?)$/i;
var CURRENCY_HEADER = /[$€£¥₹]|\b(?:USD|EUR|GBP|CAD|AUD|NZD|CHF|JPY|SEK|NOK|DKK|INR)\b/;
var LIMITS2 = { item: 120, text: 500, dated: 1e3 };
var unitRef = (written) => {
  const w = written.trim();
  if (w === "%") return PCT;
  return UNIT_EACH.find((u) => u.test.test(w)) ?? null;
};
function headerUnit(header) {
  const h = header.replace(/[*_`]/g, "").trim();
  const m = /^(.*?)\s*[([]([^)\]]*)[)\]]$/.exec(h);
  const inner = m ? unitRef(m[2]) : null;
  if (m && inner) return { name: label(m[1]) || label(m[2]), unit: inner };
  return { name: label(h), unit: unitRef(h) };
}
function numberIn(cell) {
  const m = /^[≈~]?\s*(?:(\d{2,3}\s?\/\s?\d{2,3})|-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:[.,]\d+)?)\s*(.*)$/.exec(cell.trim());
  if (!m) return null;
  const pair = m[1] !== void 0;
  const rest = m[2].trim();
  if (!rest) return { unit: null, pair };
  const unit = unitRef(rest);
  return unit && (!pair || unit.family === "pressure") ? { unit, pair } : null;
}
function valueIn(cell, col) {
  const n = numberIn(cell);
  if (!n) return null;
  const unit = n.unit ?? col.headerUnit;
  if (!unit || unit.family !== col.family) return null;
  return n.pair && unit.family !== "pressure" ? null : unit;
}
function datedTable(b, now) {
  if (b.kind !== "table" || !b.header || b.rows.length === 0) return null;
  const header = b.header.map((h) => h.replace(/[*_`]/g, "").trim());
  const column = (i) => b.rows.map((r) => unbold((r.cells?.[i] ?? "").trim())).filter((c) => !MISSING.test(c));
  const most = (cells, test, share) => cells.length > 0 && cells.filter(test).length >= cells.length * share;
  let date = header.findIndex((_, i) => {
    const cells = column(i);
    return !cells.every((c) => /^\d{1,2}\/(?:5|10)$/.test(c)) && most(cells, (c) => isDateCell(c, now), 0.9);
  });
  if (date < 0) date = header.findIndex((h) => /^(date|day)\b/i.test(h));
  const money = header.some((h, i) => {
    if (i === date) return false;
    if (CURRENCY_HEADER.test(h)) return true;
    if (headerUnit(h).unit) return false;
    const cells = column(i);
    return most(cells, (c) => MONEY.test(c) && !numberIn(c)?.unit, THRESHOLDS.inventories.moneyShare);
  });
  if (money) return "money";
  if (date < 0) return null;
  const cols = [];
  let time = -1;
  for (let i = 0; i < header.length; i++) {
    const h = header[i];
    const cells = column(i);
    if (i === date) continue;
    if (/^time\b/i.test(h) || most(cells, (c) => new RegExp(`^(?:${TIME_RE.source})$`).test(c), 0.8)) {
      time = i;
      continue;
    }
    const { name, unit } = headerUnit(h);
    const own = /* @__PURE__ */ new Map();
    for (const c of cells) {
      const f = numberIn(c)?.unit?.family;
      if (f) own.set(f, (own.get(f) ?? 0) + 1);
    }
    const top = [...own].sort((a, b2) => b2[1] - a[1])[0];
    let role = "text";
    let family = unit?.family ?? "";
    if (COMMENT_HEADER.test(h)) role = "comment";
    else if (unit) role = "measure";
    else if (top && top[1] >= cells.length * 0.5) {
      role = "measure";
      family = top[0];
    } else if (most(cells, (c) => numberIn(c) !== null || /^\d+\s?\/\s?(?:10|5)$/.test(c), 0.5)) role = "number";
    cols.push({ i, name: GENERIC_HEADER.test(name) || !name ? label(b.heading) : name, role, headerUnit: unit, family, whole: unit !== null || top !== void 0 && top[1] === cells.length });
  }
  const lead = cols.findIndex((c) => c.role === "measure" && c.whole);
  if (lead >= 0) {
    for (const c of cols.slice(lead + 1)) if (c.role === "text") c.role = "comment";
  }
  return { date, time, cols };
}
var FIELD_MAX = 1e3;
var APPROX = /[≈~]\s*$/;
var slug = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/%/g, " pct ").replace(/[µμ]/g, "u").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
var fieldName = (s, fields) => {
  const at = slug(s).replace(/^(?=\d)/, "f_").slice(0, 60) || "detail";
  let name = at;
  for (let n = 2; name in fields; n++) name = `${at}_${n}`;
  return name;
};
function entryFields(entry) {
  const m = new RegExp("^(\\p{L}[\\p{L} ]{1,20}):\\s+(\\S.*)$", "u").exec(entry);
  return m ? { slot: m[1].trim().toLowerCase(), item: m[2].trim() } : { item: entry };
}
var severityOf = (text) => {
  const m = /(?<![\d/])(\d{1,2})\/(10|5)(?![\d/])/.exec(text);
  return m ? { value: Number(m[1]), unit: `/${m[2]}` } : null;
};
function measured(written) {
  const [a, b] = amountOf(written).split("/").map(Number);
  if (a === void 0 || !Number.isFinite(a)) return null;
  return b === void 0 || !Number.isFinite(b) ? { value: a } : { value: a, second: b };
}
var clock2 = (t) => t ? `T${t.padStart(t.indexOf(":") === 1 ? t.length + 1 : t.length, "0")}` : "";
var newAgg = (kind, name, family) => ({ kind, name, family, units: /* @__PURE__ */ new Map(), rows: 0, notes: /* @__PURE__ */ new Set(), daily: /* @__PURE__ */ new Set(), days: /* @__PURE__ */ new Set(), comment: 0, slot: 0, severity: 0, locations: /* @__PURE__ */ new Set(), lines: /* @__PURE__ */ new Map(), heads: /* @__PURE__ */ new Map(), commented: /* @__PURE__ */ new Set(), with: /* @__PURE__ */ new Set(), names: /* @__PURE__ */ new Set(), placed: false, items: /* @__PURE__ */ new Map(), recs: [], taken: /* @__PURE__ */ new Map(), already: 0 });
function addLines(agg, path, lines, headers = []) {
  const at = agg.lines.get(path) ?? /* @__PURE__ */ new Set();
  for (const l of lines) at.add(l);
  agg.lines.set(path, at);
  const h = agg.heads.get(path) ?? /* @__PURE__ */ new Set();
  for (const l of headers) h.add(l);
  agg.heads.set(path, h);
}
function runs(lines) {
  const out = [];
  for (const l of [...new Set(lines)].sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && l === last.to + 1) last.to = l;
    else out.push({ from: l, to: l });
  }
  return out;
}
function isCopy(a, path, day, time, amount, unit) {
  const key = `${day}|${amount}|${unit}`;
  const had = a.taken.get(key);
  if (had && had.path !== path && (!had.time || !time || had.time === time)) {
    a.already++;
    return true;
  }
  if (!had) a.taken.set(key, { path, time });
  return false;
}
var daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
var short2 = (s) => sha256(s).slice(0, 6);
var baseName = (p) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "");
function detectSort(notes, files, opts) {
  const now = opts.now;
  const answers = opts.answers ?? {};
  const notSorted = /* @__PURE__ */ new Map();
  const miss = (kind, reason, rows = 3) => {
    if (rows < 3) return;
    const k = `${kind}|${reason}`;
    const e = notSorted.get(k) ?? { kind, reason, blocks: 0 };
    e.blocks++;
    notSorted.set(k, e);
  };
  const stats = [];
  const series = /* @__PURE__ */ new Map();
  const logs = /* @__PURE__ */ new Map();
  const catalogs = /* @__PURE__ */ new Map();
  const checklistNotes = [];
  const dailyHeads = /* @__PURE__ */ new Map();
  const readTable = (note, b, t, ctx) => {
    const log = t.cols.some((c) => c.role === "text");
    const measures = t.cols.filter((c) => c.role === "measure");
    if (!log && measures.length === 0) return;
    const texts = t.cols.filter((c) => c.role === "text");
    const rows = [];
    let kept = 0;
    let gaps = 0;
    const written = b.rows.map((r) => unbold((r.cells?.[t.date] ?? "").trim()));
    const days = written.some((c) => YEARLESS.test(c)) ? blockDays(written, ctx.when(b.headerLines[0]), now) : null;
    const full = log && written.filter((c) => findDate(c, now) !== null).length >= written.length * THRESHOLDS.parse;
    const max = full ? { item: LIMITS2.dated, text: LIMITS2.dated } : LIMITS2;
    for (const [n, row] of b.rows.entries()) {
      if (ctx.keep(row)) {
        kept++;
        continue;
      }
      const cells = (row.cells ?? []).map((c) => unbold(c.trim()));
      const day = findDate(cells[t.date] ?? "", now)?.day ?? days?.[n];
      if (!day) continue;
      const blank = (cols) => cols.every((c) => MISSING.test(cells[c.i] ?? ""));
      if (log ? measures.length === 0 && blank(t.cols) : blank(measures)) {
        gaps++;
        continue;
      }
      const values = [];
      let ok = !t.cols.some((c) => c.role === "comment" && (cells[c.i] ?? "").length > max.text);
      for (const col of measures) {
        const cell = cells[col.i] ?? "";
        if (MISSING.test(cell)) continue;
        const unit = valueIn(cell, col);
        if (unit) values.push({ col, unit });
        else if (!log || col.headerUnit) ok = false;
      }
      if (log) {
        const said = texts.filter((c) => !MISSING.test(cells[c.i] ?? ""));
        if (said.some((c, n2) => (cells[c.i] ?? "").length > (n2 === 0 ? max.item : max.text))) ok = false;
        if (measures.length === 0 ? said.length === 0 && blank(t.cols.filter((c) => c.role === "comment")) : blank(t.cols)) ok = false;
      }
      if (ok) rows.push({ row, day, cells, values });
    }
    const sparse = gaps > 0 && kept + gaps > b.rows.length * THRESHOLDS.keptShare;
    const need = Math.ceil((b.rows.length - kept - gaps) * THRESHOLDS.parse);
    if (sparse || rows.length < need || rows.length === 0) {
      if (rows.length >= 3) miss(log ? "logs" : "readings", "under90");
      return;
    }
    const mark = (a, day) => {
      a.notes.add(note.path);
      if (ctx.daily) a.daily.add(note.path);
      a.days.add(day);
    };
    if (log) {
      const name = singular(label(b.heading || b.header[texts[0].i] || ctx.noteTitle));
      const key = nameKey(name);
      const a = logs.get(key) ?? newAgg("series", name);
      logs.set(key, a);
      const lead = measures.find((c) => c.whole);
      a.valueUnit ??= lead?.headerUnit?.unit ?? rows.flatMap((r) => r.values).find((v) => v.col === lead)?.unit.unit;
      for (const r of rows) {
        const item = texts.find((c) => !MISSING.test(r.cells[c.i] ?? ""));
        const fields = item ? entryFields(r.cells[item.i]) : {};
        const rec = { path: note.path, line: r.row.line, day: r.day, time: TIME_RE.exec(r.cells[t.date] ?? "")?.[0] ?? TIME_RE.exec(r.cells[t.time] ?? "")?.[0] ?? null, fields, remarks: [] };
        for (const c of t.cols) {
          const cell = r.cells[c.i] ?? "";
          if (c === item || MISSING.test(cell)) continue;
          const v = r.values.find((x) => x.col === c);
          const n = v ? measured(cell) : null;
          if (c.role === "comment") rec.remarks.push(cell);
          else if (v && n) {
            fields[fieldName(c.headerUnit ? `${c.name} ${v.unit.unit}` : c.name, fields)] = n.value;
            if (n.second !== void 0) fields[fieldName(`${c.name} diastolic`, fields)] = n.second;
            if (c === lead) Object.assign(rec, { value: n.value, unit: v.unit.unit });
            if (/^[≈~]/.test(cell)) fields.approx = true;
          } else fields[fieldName(c.name || "detail", fields)] = cell;
        }
        if (rec.value === void 0) Object.assign(rec, severityOf(t.cols.map((c) => r.cells[c.i] ?? "").join(" | ")) ?? {});
        a.recs.push(rec);
        a.rows++;
        mark(a, r.day);
        if (new RegExp("^\\p{L}[\\p{L} ]{1,20}:\\s+\\S", "u").test(r.cells[texts.find((c) => !MISSING.test(r.cells[c.i] ?? ""))?.i ?? -1] ?? "")) a.slot++;
        if (t.cols.some((c) => /(?<!\d)\d{1,2}\/(?:10|5)(?!\d)/.test(r.cells[c.i] ?? ""))) a.severity++;
      }
      addLines(a, note.path, rows.map((r) => r.row.line), b.headerLines);
      return;
    }
    const comments = t.cols.filter((c) => c.role === "comment" || c.role === "number");
    const fed = /* @__PURE__ */ new Map();
    for (const r of rows) {
      const commented = comments.some((c) => !MISSING.test(r.cells[c.i] ?? ""));
      const time = TIME_RE.exec(r.cells[t.date] ?? "")?.[0] ?? TIME_RE.exec(r.cells[t.time] ?? "")?.[0] ?? null;
      for (const { col, unit } of r.values) {
        if (!col.name) continue;
        const key = `${nameKey(col.name)}|${unit.family}`;
        const a = series.get(key) ?? newAgg("series", label(col.name), unit.family);
        series.set(key, a);
        fed.set(key, a);
        if (isCopy(a, note.path, r.day, time, amountOf(r.cells[col.i] ?? ""), unit.unit)) continue;
        a.rows++;
        mark(a, r.day);
        a.units.set(unit.unit, (a.units.get(unit.unit) ?? 0) + 1);
        if (commented) a.commented.add(`${note.path}
${r.row.line}`);
        addLines(a, note.path, [r.row.line], b.headerLines);
        const cell = r.cells[col.i] ?? "";
        const n = measured(cell);
        if (!n) continue;
        const fields = {};
        if (n.second !== void 0) fields.diastolic = n.second;
        if (/^[≈~]/.test(cell)) fields.approx = true;
        const said = (c) => !MISSING.test(r.cells[c.i] ?? "");
        a.recs.push({
          path: note.path,
          line: r.row.line,
          day: r.day,
          time,
          value: n.value,
          unit: unit.unit,
          fields,
          remarks: comments.filter(said).map((c) => c.role === "comment" ? r.cells[c.i] : `${c.name}: ${r.cells[c.i]}`),
          others: r.values.filter((v) => v.col !== col && v.col.name).map((v) => ({ key: `${nameKey(v.col.name)}|${v.unit.family}`, text: `${v.col.name}: ${r.cells[v.col.i]}` }))
        });
      }
    }
    for (const [key, a] of fed) for (const other of fed.keys()) if (other !== key) a.with.add(other);
  };
  const dayFirst = dayFirstIn(notes);
  for (const note of notes) {
    if (!note.whole) continue;
    const dailyDay = dateFromName(note.path, now);
    const nd = { daily: dailyDay };
    const hit = new Set(note.hitLines);
    const { blocks, title, headings } = blocksOf(note.text, now);
    const noteTitle = title || baseName(note.path);
    const body = bodyLines2(note.text).filter((l) => l.s.trim() !== "" && !HEADING.test(l.s) && !FENCE.test(l.s));
    const items = body.filter((l) => LIST_ITEM.test(l.s));
    const boxes = items.filter((l) => /^\s*[-*+]\s+\[[ xX]\]/.test(l.s));
    if (items.length >= THRESHOLDS.checklists.items && items.length / Math.max(1, body.length) >= THRESHOLDS.checklists.listShare && boxes.length / items.length > THRESHOLDS.checklists.checkboxShare) {
      if (items.filter((l) => l.s.length <= THRESHOLDS.checklists.itemChars).length / items.length >= THRESHOLDS.parse) {
        checklistNotes.push(note);
        continue;
      }
      miss("checklists", "under90");
    }
    if (note.group !== "notes" || saysSource(note)) continue;
    const keep = (r) => hit.has(r.line) || LINKISH.test(r.text);
    const inv = [];
    const when = (line) => {
      const above = headings.filter((h) => h.line < line).map((h) => h.text).reverse();
      const own = [dailyDay, ...["date", "created", "updated"].map((k) => parseDate(note.fm[k], now))].find(Boolean);
      const first2 = (read) => above.map(read).find((v) => v !== null) ?? null;
      const year = first2((t) => Number(/(?<!\d)(?:19|20)\d\d(?!\d)/.exec(t)?.[0]) || null);
      return { year: year ?? (own ? Number(own.slice(0, 4)) : null), dayFirst };
    };
    const tables = /* @__PURE__ */ new Set();
    for (const b of blocks) {
      if (b.rows.length === 0) continue;
      const total = b.rows.length;
      const kept = b.rows.filter(keep).length;
      if (kept > total * THRESHOLDS.keptShare) continue;
      const need = Math.ceil((total - kept) * THRESHOLDS.parse);
      if (need === 0) continue;
      const table = datedTable(b, now);
      if (table === "money") continue;
      if (table) {
        tables.add(b);
        readTable(note, b, table, { keep, daily: dailyDay, noteTitle, when });
        continue;
      }
      const reads = [];
      for (const row of b.rows) {
        if (keep(row) || /^\[[ xX]\]/.test(row.text)) continue;
        const r = parseReadingRow(row, b, nd, now);
        if (r) reads.push({ row, r });
      }
      if (reads.length >= need && reads.length > 0) {
        const moved = /* @__PURE__ */ new Map();
        for (const { row, r } of reads) {
          const key = `${nameKey(r.name)}|${r.reading.family}`;
          const a = series.get(key) ?? newAgg("series", label(r.name), r.reading.family);
          series.set(key, a);
          if (isCopy(a, note.path, r.day, r.time, r.amount, r.reading.unit)) continue;
          a.rows++;
          a.notes.add(note.path);
          if (dailyDay) a.daily.add(note.path);
          a.days.add(r.day);
          a.units.set(r.reading.unit, (a.units.get(r.reading.unit) ?? 0) + 1);
          if (r.comment) a.commented.add(`${note.path}
${row.line}`);
          const [first2, second] = r.amount.split("/").map(Number);
          a.recs.push({
            path: note.path,
            line: row.line,
            day: r.day,
            time: r.time,
            value: first2,
            unit: r.reading.unit,
            fields: { ...second === void 0 ? {} : { diastolic: second }, ...r.approx ? { approx: true } : {} },
            remarks: r.remark ? [r.remark] : []
          });
          moved.set(a, [...moved.get(a) ?? [], row.line]);
        }
        for (const [a, ls] of moved) addLines(a, note.path, ls, b.headerLines);
        continue;
      }
      if (reads.length >= 3) {
        miss("readings", "under90");
        continue;
      }
      const entries = [];
      for (const row of b.rows) {
        if (keep(row)) continue;
        const l = parseLogRow(row, nd, now);
        if (l) entries.push({ row, l });
      }
      if (entries.length >= need && entries.length > 0) {
        const name = singular(label(b.header?.find((h) => !GENERIC_HEADER.test(h.trim()) && h.trim() !== "") ?? (b.heading || noteTitle)));
        const key = nameKey(name);
        const a = logs.get(key) ?? newAgg("series", name);
        logs.set(key, a);
        const lines = [];
        for (const { row, l } of entries) {
          a.rows++;
          a.notes.add(note.path);
          if (dailyDay) a.daily.add(note.path);
          a.days.add(l.day);
          if (l.slot) a.slot++;
          if (l.severity) a.severity++;
          lines.push(row.line);
          a.recs.push({ path: note.path, line: row.line, day: l.day, time: l.time, fields: entryFields(l.entry), ...severityOf(l.entry) ?? {} });
        }
        addLines(a, note.path, lines, b.headerLines);
        continue;
      }
      if (entries.length >= 3) miss("logs", "under90");
      if (dated(b)) continue;
      let qtyCol = -1;
      if (b.kind === "table" && b.header) {
        const cols = b.header.length;
        for (let c = 1; c < cols; c++) {
          const money = b.rows.filter((r) => MONEY.test((r.cells?.[c] ?? "").trim())).length;
          if (money >= b.rows.length * THRESHOLDS.inventories.moneyShare) continue;
          const head = b.header[c].replace(/[*_`]/g, "").trim();
          const { unit } = headerUnit(head);
          const counted2 = COUNT_HEADER.test(head) || unit !== null && unit !== PCT;
          const amount = new RegExp(`^\\d+(?:[.,]\\d+)?\\s*${AMOUNT_UNIT}$`, "i");
          const ok = b.rows.filter((r) => (counted2 ? NUMERIC_CELL : amount).test((r.cells?.[c] ?? "").trim())).length;
          if (ok >= need) {
            qtyCol = c;
            break;
          }
        }
        if (qtyCol < 0) continue;
      }
      const its = [];
      for (const row of b.rows) {
        if (keep(row)) continue;
        const item = parseItemRow(row, b, qtyCol);
        if (item) its.push({ row, ...item });
      }
      if (b.kind === "list" && its.length > 0 && its.filter((x) => MONEY.test(x.row.text)).length >= its.length * THRESHOLDS.inventories.moneyShare) continue;
      const place = b.header?.some((h) => PLACE_HEADER.test(cellText(h))) ?? false;
      if (its.length >= need && its.length > 0 && !b.ordered) inv.push({ b, items: its, place });
      else if (its.length >= 3) miss("inventories", "under90");
    }
    if (inv.length) {
      const name = noteTitle;
      const key = nameKey(name);
      const a = catalogs.get(key) ?? newAgg("catalog", label(name));
      catalogs.set(key, a);
      a.notes.add(note.path);
      const heads = new Set(inv.map((x) => x.b.heading).filter(Boolean));
      for (const { b, items: its, place } of inv) {
        a.rows += its.length;
        if (place || heads.size >= 2 && b.heading) a.placed = true;
        const where = heads.size >= 2 && b.heading ? label(b.heading) : null;
        if (where) a.locations.add(where);
        const first2 = [];
        for (const x of its) {
          const key2 = nameKey(x.name);
          a.names.add(key2);
          if (a.items.has(key2)) continue;
          a.items.set(key2, { path: note.path, line: x.row.line, name: x.name, set: { ...where ? { location: where } : {}, ...x.set } });
          first2.push(x.row.line);
        }
        if (first2.length) addLines(a, note.path, first2, b.headerLines);
      }
    }
    if (dailyDay) {
      for (const b of blocks) {
        if (!b.heading || b.headingLevel < 2 || tables.has(b)) continue;
        const key = nameKey(b.heading);
        const e = dailyHeads.get(key) ?? { name: singular(label(b.heading)), notes: /* @__PURE__ */ new Set(), rows: [], parsed: 0, total: 0 };
        dailyHeads.set(key, e);
        e.notes.add(note.path);
        for (const row of b.rows) {
          if (b.kind === "lines") {
            e.total++;
            continue;
          }
          e.total++;
          if (keep(row) || /^\[[ xX]\]/.test(row.text)) continue;
          const t = row.text.trim();
          if (!t || t.length > THRESHOLDS.logs.entryChars || !new RegExp("\\p{L}", "u").test(t)) continue;
          if (readingIn(t)) continue;
          const entry = t.replace(/^\s*[-*+]\s+/, "");
          e.rows.push({ path: note.path, line: row.line, day: dailyDay, entry, slot: new RegExp("^\\p{L}[\\p{L} ]{1,20}:\\s+\\S", "u").test(entry), severity: /(?<!\d)\d{1,2}\/(?:10|5)(?!\d)/.test(entry) });
          e.parsed++;
        }
      }
    }
  }
  const finds = [];
  const taken = [];
  const spans = /* @__PURE__ */ new Map();
  const takeSeries = (find, a, kind, unit, fed = /* @__PURE__ */ new Set()) => {
    const records = [];
    const seen = /* @__PURE__ */ new Map();
    for (const r of a.recs) {
      const note = [...r.remarks ?? [], ...(r.others ?? []).filter((o) => !fed.has(o.key)).map((o) => o.text)].join(" · ");
      const fields = note ? { ...r.fields, note } : r.fields;
      if (Object.values(fields).some((v) => typeof v === "string" && v.length > FIELD_MAX)) {
        a.lines.get(r.path)?.delete(r.line);
        continue;
      }
      const at = `${r.path}
${r.line}`;
      const n = seen.get(at) ?? 0;
      seen.set(at, n + 1);
      records.push({ path: r.path, line: r.line, n, t: `${r.day}${clock2(r.time)}`, ...r.value === void 0 ? {} : { value: r.value }, ...r.unit ? { unit: r.unit } : {}, fields });
    }
    if (records.length) taken.push({ find, name: a.name, kind, ...unit ? { unit } : {}, records });
  };
  const answerFor = (id, def) => answers[id] ?? def;
  const takeSpans = (id, aggs, answer) => {
    if (answer !== "yes") return;
    for (const path of new Set(aggs.flatMap((a) => [...a.lines.keys()]))) {
      const lines = aggs.flatMap((a) => [...a.lines.get(path) ?? [], ...a.heads.get(path) ?? []]);
      spans.set(path, [...spans.get(path) ?? [], ...runs(lines).map((s) => ({ ...s, find: id }))]);
    }
  };
  const range = (days) => {
    const d = [...days].sort();
    return d.length ? [d[0], d.at(-1)] : null;
  };
  const topUnit = (a) => [...a.units.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]?.[0];
  const passing = /* @__PURE__ */ new Map();
  for (const [key, a] of series) {
    const r = range(a.days);
    const t = THRESHOLDS.readings;
    const ok = !(a.rows < t.rows || a.days.size < t.dates || daysBetween(r[0], r[1]) < t.spanDays);
    stats.push({ kind: "readings", rows: a.rows, dates: a.days.size, spanDays: daysBetween(r[0], r[1]), notes: a.notes.size, passed: ok });
    if (ok) passing.set(key, a);
    else miss("readings", "tooFew", a.rows);
  }
  const grouped = /* @__PURE__ */ new Set();
  for (const first2 of passing.keys()) {
    if (grouped.has(first2)) continue;
    const keys = [first2];
    grouped.add(first2);
    for (let i = 0; i < keys.length; i++) {
      for (const other of passing.get(keys[i]).with) {
        if (grouped.has(other) || !passing.has(other)) continue;
        grouped.add(other);
        keys.push(other);
      }
    }
    const aggs = keys.map((k) => passing.get(k));
    const id = `series-${short2(`series|${keys.map((k) => `${nameKey(passing.get(k).name)}|${passing.get(k).family}`).sort().join("+")}`)}`;
    const answer = answerFor(id, "yes");
    if (answer === "yes") for (const a of aggs) takeSeries(id, a, "metric", topUnit(a), new Set(keys));
    takeSpans(id, aggs, answer);
    const union = (f) => new Set(aggs.flatMap((a) => [...f(a)]));
    const notesIn = union((a) => a.notes);
    const rowsIn = union((a) => [...a.lines].flatMap(([path, ls]) => [...ls].map((l) => `${path}
${l}`)));
    const one = aggs.length === 1;
    const unit = one ? topUnit(aggs[0]) : void 0;
    finds.push({ id, kind: "series", shape: "readings", name: aggs.map((a) => a.name).join(", "), ...unit ? { unit } : {}, ...one ? {} : { series: aggs.map((a) => ({ name: a.name, unit: topUnit(a), rows: a.rows })) }, rows: rowsIn.size, notes: notesIn.size, daily: union((a) => a.daily).size, dates: range(union((a) => a.days)), withComment: union((a) => a.commented).size, ...aggs.some((a) => a.already) ? { already: aggs.reduce((n, a) => n + a.already, 0) } : {}, paths: [...notesIn].sort(), answer, learn: LEARN.series });
  }
  const seenLog = /* @__PURE__ */ new Set();
  const projects = new Set(notes.filter((n) => ["type", "kind", "category"].some((k) => /^project$/i.test(String(n.fm[k] ?? "").trim()))).map((n) => n.path));
  const logDefault = (unit, days, paths) => {
    if ([...paths].some((p) => projects.has(p))) return "no";
    if (unit) return "yes";
    const r = range(days);
    return r && days.size >= THRESHOLDS.textLogDefault.dates && daysBetween(r[0], r[1]) >= THRESHOLDS.textLogDefault.spanDays ? "yes" : "no";
  };
  for (const [key, a] of logs) {
    const t = THRESHOLDS.logs;
    const lr = range(a.days);
    const lok = !(a.rows < t.rows || a.days.size < t.dates);
    stats.push({ kind: "logs", rows: a.rows, dates: a.days.size, spanDays: lr ? daysBetween(lr[0], lr[1]) : 0, notes: a.notes.size, passed: lok });
    if (!lok) {
      miss("logs", "tooFew", a.rows);
      continue;
    }
    seenLog.add(key);
    const id = `series-${short2(`log|${key}`)}`;
    const answer = answerFor(id, logDefault(a.valueUnit, a.days, a.notes));
    if (answer === "yes") takeSeries(id, a, "event", a.valueUnit);
    takeSpans(id, [a], answer);
    finds.push({ id, kind: "series", shape: "log", name: a.name, ...a.valueUnit ? { unit: a.valueUnit } : {}, rows: a.rows, notes: a.notes.size, daily: a.daily.size, dates: range(a.days), withSlot: a.slot, withSeverity: a.severity, paths: [...a.notes].sort(), answer, learn: LEARN.series });
  }
  for (const [key, e] of dailyHeads) {
    const t = THRESHOLDS.logs;
    if (e.notes.size < t.dailyHeadingNotes) continue;
    if (e.total === 0 || e.parsed / e.total < THRESHOLDS.parse) {
      miss("logs", "under90");
      continue;
    }
    const days = new Set(e.rows.map((r) => r.day));
    const hr = range(days);
    const hok = !(e.rows.length < t.rows || days.size < t.dates);
    stats.push({ kind: "logsByHeading", rows: e.rows.length, dates: days.size, spanDays: hr ? daysBetween(hr[0], hr[1]) : 0, notes: e.notes.size, passed: hok });
    if (!hok) {
      miss("logs", "tooFew", e.rows.length);
      continue;
    }
    if (seenLog.has(key)) continue;
    const id = `series-${short2(`log|${key}`)}`;
    const answer = answerFor(id, logDefault(void 0, days, e.notes));
    const a = newAgg("series", e.name);
    for (const r of e.rows) {
      addLines(a, r.path, [r.line]);
      a.recs.push({ path: r.path, line: r.line, day: r.day, time: null, fields: entryFields(r.entry), ...severityOf(r.entry) ?? {} });
    }
    if (answer === "yes") takeSeries(id, a, "event", void 0);
    takeSpans(id, [a], answer);
    finds.push({ id, kind: "series", shape: "log", name: e.name, rows: e.rows.length, notes: e.notes.size, daily: e.notes.size, dates: range(days), withSlot: e.rows.filter((r) => r.slot).length, withSeverity: e.rows.filter((r) => r.severity).length, paths: [...e.notes].sort(), answer, learn: LEARN.series });
  }
  const lists = [];
  for (const a of catalogs.values()) {
    const t = THRESHOLDS.inventories;
    const repeated = a.names.size < a.rows * t.distinctNames;
    const iok = !(a.rows < t.rows || a.rows > t.maxPerCatalog || repeated);
    stats.push({ kind: "inventories", rows: a.rows, dates: 0, spanDays: 0, notes: a.notes.size, passed: iok });
    if (!iok) {
      miss("inventories", repeated && a.rows >= t.rows ? "repeatedNames" : "tooFew", a.rows);
      continue;
    }
    const id = `catalog-${short2(`catalog|${nameKey(a.name)}`)}`;
    const answer = answerFor(id, a.placed ? "yes" : "no");
    takeSpans(id, [a], answer);
    if (answer === "yes") {
      const items = [...a.items.values()];
      const keys = [...new Set(items.flatMap((x) => Object.keys(x.set)))];
      lists.push({ find: id, name: a.name, fields: keys.map((key) => ({ key, type: key === "quantity" ? "number" : "text" })), items });
    }
    finds.push({ id, kind: "catalog", name: a.name, rows: a.items.size, notes: a.notes.size, daily: 0, dates: null, ...a.locations.size ? { locations: [...a.locations].sort() } : {}, paths: [...a.notes].sort(), answer, learn: LEARN.catalog });
  }
  if (checklistNotes.length) {
    const id = `team-${short2("team|checklists")}`;
    const answer = answerFor(id, "no");
    finds.push({ id, kind: "team", name: "checklists", rows: 0, notes: checklistNotes.length, daily: 0, dates: null, paths: checklistNotes.map((n) => n.path).sort(), answer, learn: LEARN.team, ...opts.team ? { destination: opts.team } : {} });
  }
  const norm3 = (s) => s.toLowerCase().normalize("NFC").replace(/s$/, "");
  const existing = new Set((opts.buckets ?? []).map(norm3));
  const named = new Set((opts.bucketBy ?? []).map(norm3));
  const byFolder = /* @__PURE__ */ new Map();
  const byTag = /* @__PURE__ */ new Map();
  for (const n of notes) {
    const top = n.path.includes("/") ? n.path.slice(0, n.path.indexOf("/")) : "";
    if (top) byFolder.set(top, [...byFolder.get(top) ?? [], n.path]);
    for (const t of tagsOf(n)) byTag.set(t, [...byTag.get(t) ?? [], n.path]);
  }
  const claimed = /* @__PURE__ */ new Set();
  const offer = (name, paths, via) => {
    const id = `bucket-${short2(`bucket|${via}|${norm3(name)}`)}`;
    const answer = answerFor(id, "yes");
    const set = new Set(paths);
    const fileCount = files.filter((f) => via === "folder" && f.path.startsWith(`${name}/`) || f.note !== null && set.has(f.note)).length;
    finds.push({ id, kind: "bucket", name, via, rows: 0, notes: paths.length, daily: 0, dates: null, files: fileCount, paths: paths.sort(), answer, learn: LEARN.bucket });
    for (const p of paths) claimed.add(p);
  };
  for (const [name, paths] of [...byFolder].sort((a, b) => a[0] < b[0] ? -1 : 1)) if (existing.has(norm3(name)) || named.has(norm3(name))) offer(name, paths, "folder");
  for (const [name, paths] of [...byTag].sort((a, b) => a[0] < b[0] ? -1 : 1)) {
    if (!(existing.has(norm3(name)) || named.has(norm3(name)))) continue;
    const rest = paths.filter((p) => !claimed.has(p));
    if (rest.length >= THRESHOLDS.bucketTagNotes || named.has(norm3(name)) && rest.length > 0) offer(name, rest, "tag");
  }
  for (const id of Object.keys(answers)) if (!id.startsWith("facts-") && !finds.some((f) => f.id === id)) throw new Error(`no sort find ${id} in this folder: use an id from the dry run`);
  const order = { series: 0, catalog: 1, facts: 2, bucket: 3, team: 4 };
  finds.sort((a, b) => order[a.kind] - order[b.kind] || b.rows - a.rows || (a.id < b.id ? -1 : 1));
  for (const list2 of spans.values()) list2.sort((a, b) => a.from - b.from);
  const names = /* @__PURE__ */ new Map();
  for (const x of taken) names.set(slug(x.name), (names.get(slug(x.name)) ?? 0) + 1);
  const used = /* @__PURE__ */ new Set();
  for (const x of taken) {
    const base = names.get(slug(x.name)) > 1 ? `${x.name} ${x.kind === "event" ? "log" : slug(x.unit ?? "")}`.trim() : x.name;
    let name = base;
    for (let n = 2; used.has(slug(name)); n++) name = `${base} ${n}`;
    used.add(slug(name));
    x.name = name;
  }
  return { stats, finds, series: taken, catalogs: lists, spans, notSorted: [...notSorted.values()].sort((a, b) => a.kind + a.reason < b.kind + b.reason ? -1 : 1) };
}
var SOURCE_TYPE = /^(source|export|research|clipping|extraction)$/i;
function saysSource(n) {
  return isSourceNote(n.fm) || SOURCE_TYPE.test(String(n.fm.type ?? "").trim()) || n.path.split("/").slice(0, -1).some((d) => SOURCE_DIR.test(d));
}
function tagsOf(n) {
  const out = /* @__PURE__ */ new Set();
  const raw = n.fm.tags ?? n.fm.tag;
  const list2 = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,\s]+/) : [];
  for (const t of list2) {
    const v = t.replace(/^#/, "").trim();
    if (v) out.add(v.split("/")[0]);
  }
  for (const l of bodyLines2(n.text)) {
    if (HEADING.test(l.s)) continue;
    for (const m of l.s.matchAll(/(?<![\w/&#])#([A-Za-z][\w-]*)/g)) out.add(m[1]);
  }
  return [...out];
}

// ../../packages/import/src/facts.ts
var SUGGEST_CAP = { perCall: 50, perRun: 100 };
var CONFIDENCE = { rule: 1, person: 1, model: 0.8 };
var IDENTIFIERS = /* @__PURE__ */ new Set([
  "vin",
  "plate",
  "serial_number",
  "model_number",
  "policy_number",
  "member_number",
  "account_number",
  "routing_number",
  "card_number",
  "order_number",
  "confirmation_number",
  "passport_number",
  "licence_number",
  "health_card_number",
  "sin",
  "permit_number",
  "rin"
]);
var UNIQUE = new Set([...IDENTIFIERS].filter((a) => a !== "model_number"));
var LOCAL = {
  permit_number: { id: "permit_number", cardinality: "one", valueType: "text", label: "permit number" },
  rin: { id: "rin", cardinality: "one", valueType: "text", label: "RIN" }
};
var KEYWORD_LABEL = [
  [/^(?:policy|policy no|policy id)$/, "policy_number"],
  [/^(?:member|membership|member no|membership no)$/, "member_number"],
  [/^(?:account|acct|account no|account id)$/, "account_number"],
  [/^(?:permit|permit number|permit no|vehicle permit|vehicle permit number)$/, "permit_number"],
  [/^(?:rin|rin number|rin no|registrant identification number)$/, "rin"],
  [/^(?:licen[cs]e|driver'?s licen[cs]e|drivers licen[cs]e)$/, "licence_number"],
  [/^(?:plate no|plate number|plate #)$/, "plate"]
];
var THING_PROPERTIES = /* @__PURE__ */ new Set(["make", "model", "color", "insurance", "model_year", "odometer"]);
var PERSON_PROPERTIES = /* @__PURE__ */ new Set(["eye_color", "hair_color", "height", "blood_type", "shoe_size", "clothing_size", "birthday"]);
var FAMILIES = [
  { catalog: "Vehicles", attributes: ["vin", "plate", "odometer"] },
  { catalog: "Devices", attributes: ["serial_number", "model_number"] },
  {
    catalog: "IDs",
    attributes: ["passport_number", "licence_number", "health_card_number", "sin", "permit_number", "rin"],
    private: true,
    noun: { passport_number: "passport", licence_number: "licence", health_card_number: "health card", sin: "SIN", permit_number: "permit", rin: "RIN" }
  },
  {
    catalog: "Accounts",
    attributes: ["account_number", "routing_number", "card_number"],
    private: true,
    noun: { account_number: "account", routing_number: "account", card_number: "card" }
  },
  { catalog: "Policies", attributes: ["policy_number"] },
  { catalog: "Memberships", attributes: ["member_number"] },
  { catalog: "Orders", attributes: ["order_number", "confirmation_number"] }
];
var NOTE_KEYS = /^(title|aliases?|tags?|type|status|created|updated|modified|date|dates?|cssclass(es)?|publish|permalink|source|url|link|author|id|uid|category|categories|related|up|parent|kind|summary|description|banner|cover|icon|template|draft|lang|language)$/i;
var GENERIC_TITLE = /^(cars?|vehicles?|devices?|insurance|policies|accounts?|ids?|documents?|cards?|notes?|info|information|details|misc|inbox|todo|home|index|readme|untitled)$/i;
var MISSING2 = /^(?:|-|–|—|n\/?a|\?+|tbd|tba|unknown|none|x+|\*+|•+)$/i;
var ME = /^(?:my|me|i|mine)$/i;
var LEADING = /^(?:the|my|our|your|his|her|their)\s+/i;
var NO_OWNER = /^(?:it|its|this|that|these|those|a|an|the|my|our|your|his|her|their|new|old|same|current|vehicle|car|truck|device|card|account|policy|x)$/i;
var VIN_CHARS = /^[A-HJ-NPR-Z0-9]{17}$/;
var VIN_VALUE = {
  A: 1,
  B: 2,
  C: 3,
  D: 4,
  E: 5,
  F: 6,
  G: 7,
  H: 8,
  J: 1,
  K: 2,
  L: 3,
  M: 4,
  N: 5,
  P: 7,
  R: 9,
  S: 2,
  T: 3,
  U: 4,
  V: 5,
  W: 6,
  X: 7,
  Y: 8,
  Z: 9
};
var VIN_WEIGHT = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
function isVin(v) {
  const s = v.toUpperCase();
  if (!VIN_CHARS.test(s) || !/[A-Z]/.test(s) || !/\d/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const c = s[i];
    sum += (/\d/.test(c) ? Number(c) : VIN_VALUE[c]) * VIN_WEIGHT[i];
  }
  const check = sum % 11;
  return s[8] === (check === 10 ? "X" : String(check));
}
function isCardNumber(v) {
  if (!/^\d[\d -]{11,22}\d$/.test(v)) return false;
  const d = v.replace(/[ -]/g, "");
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}
function valueFor(attr, raw) {
  const v = raw.replace(/^(\*\*|__|`)(.*)\1$/, "$2").replace(/\s+/g, " ").trim();
  if (MISSING2.test(v) || v.length > 200 || LINKISH.test(v)) return null;
  if (attr.id === "vin") {
    const s = v.replace(/\s/g, "").toUpperCase();
    return isVin(s) ? s : null;
  }
  if (attr.id === "card_number") return isCardNumber(v) ? v.replace(/[ -]/g, "") : null;
  if (attr.valueType === "number") {
    const m = /^(\d{1,3}(?:[ ,]\d{3})+|\d+(?:\.\d+)?)\s*(?:km|kms|kilometres|kilometers|mi|miles)?\.?$/i.exec(v);
    if (!m) return null;
    const n = Number(m[1].replace(/[ ,]/g, ""));
    if (attr.id === "model_year" && !(Number.isInteger(n) && n >= 1886 && n <= 2100)) return null;
    return n;
  }
  if (attr.valueType !== "text") return null;
  return v.replace(/[.;,]$/, "");
}
var MASKED_RUN = /[xX*•#]{3,}/;
var NOT_ID = /^(?:\d{4}-\d{1,2}(?:-\d{1,2})?|\d{1,2}-\d{1,2}-\d{2,4}|\d{4}-\d{2,4}|\d+(?:st|nd|rd|th)|\d+(?:gb|tb|mb|kb|km|kms|kg|lb|lbs|mah|mm|cm|hz|ghz|mhz|w|kw|kwh|v|ml|l))$/i;
var ENDS = /^(?:$|[\s,;!?()[\]{}*_`'"”’]|[.:](?:\s|$))/;
var ID_TOKEN = /^#?([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)/;
var ID_GROUP = /^ ([A-Z0-9]*\d[A-Z0-9]*)(?![A-Za-z0-9])/;
function leadingId(raw) {
  let s = raw.replace(/\s+/g, " ").trim().replace(/^[`*_"'“‘]+/, "");
  const m = ID_TOKEN.exec(s);
  if (!m) return null;
  let id = m[1];
  s = s.slice(m[0].length);
  for (let g = ID_GROUP.exec(s); g && id.length < 40; g = ID_GROUP.exec(s)) {
    id += ` ${g[1]}`;
    s = s.slice(g[0].length);
  }
  return ENDS.test(s) ? { id, rest: s.replace(/^[`*_"'”’]+/, "").trim() } : null;
}
function idShaped(id, min, capitals) {
  const bare = id.replace(/[\s-]/g, "");
  if (bare.length < min || MASKED_RUN.test(id) || NOT_ID.test(id)) return false;
  return /\d/.test(id) || capitals && /^[A-Z]{5,}$/.test(bare);
}
function idValue(attr, raw) {
  if (MISSING2.test(raw.trim())) return null;
  const m = leadingId(raw);
  if (!m || !idShaped(m.id, 4, true)) return null;
  const value = valueFor(attr, m.id);
  return value === null ? null : { value: String(value), raw: m.id, rest: m.rest };
}
var MASKED = new Set(FAMILIES.filter((f) => f.private).flatMap((f) => f.attributes));
var shownValue = (attribute, v) => MASKED.has(attribute) ? `••••${String(v).slice(-4)}` : String(v);
var short3 = (s) => sha256(s).slice(0, 8);
var ownerKey = (s) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
var maskIn = (text, raw) => raw.trim() ? text.split(raw.trim()).join("[value]") : text;
function cleanOwner(raw) {
  const o = raw.replace(/[*_`[\]]/g, "").replace(/[’']s$/i, "").replace(/[\s:,–—-]+$/, "").replace(LEADING, "").trim();
  return NO_OWNER.test(o) ? "" : o;
}
var normLabel = (s) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(/\s+/g, " ").trim();
var attrById = (id, vocab) => vocab.byLabel(id, "thing") ?? LOCAL[id];
var keywordAttr = (label2, vocab) => {
  const l = normLabel(label2);
  const hit = KEYWORD_LABEL.find(([re]) => re.test(l));
  return hit ? attrById(hit[1], vocab) : void 0;
};
function splitLabel(label2, vocab) {
  const tokens = label2.replace(/[*_`]/g, "").trim().split(/\s+/).filter(Boolean);
  for (let j = 0; j < tokens.length && j < 6; j++) {
    const tail = tokens.slice(j).join(" ");
    const own = vocab.byLabel(tail, "thing");
    const word = keywordAttr(tail, vocab);
    const attrs = own && IDENTIFIERS.has(own.id) ? [own] : [word, own].filter((a) => !!a);
    if (attrs.length) {
      const before = tokens.slice(0, j).join(" ");
      return { attrs, owner: before ? before : null };
    }
  }
  return null;
}
var LIST_MARK = /^(?:[-*+]|\d+[.)])\s+/;
var CHECKBOX = /^\[[ xX/-]\]\s+/;
function pairOf(text) {
  const t = text.trim().replace(/^>\s*/, "").replace(LIST_MARK, "").replace(CHECKBOX, "");
  const m = /^(\*\*|__)?([^:|]{1,64}?)::?(?=\s|\*\*|__)/.exec(t);
  if (!m) return null;
  const open2 = m[1] ?? "";
  let label2 = m[2];
  const rest = t.slice(m[0].length);
  let value = rest;
  let after = "";
  if (open2 && label2.includes(open2)) label2 = label2.replace(open2, "");
  else if (open2 && rest.startsWith(open2)) value = rest.slice(open2.length);
  else if (open2) {
    const end = rest.indexOf(open2);
    if (end >= 0) [value, after] = [rest.slice(0, end), rest.slice(end + open2.length)];
  }
  value = value.trim();
  const bold = /^(\*\*|__)(.+?)\1/.exec(value);
  if (bold) [value, after] = [bold[2].trim(), value.slice(bold[0].length)];
  label2 = label2.replace(/[*_`]/g, "").trim();
  if (!label2 || !value || /https?$/i.test(label2)) return null;
  return { label: label2, value, after: after.trim(), long: text.length > 120 };
}
var KEYWORD_RE = /(?<![\w/-])(licen[cs]e plate|plate|serial(?: number| no\.?)?|s\/n|sn|policy|membership|member|account|acct|permit|rin|(?:driver'?s )?licen[cs]e)(?![\w/-])/gi;
var KEYWORD_ID = [
  [/plate$/i, "plate"],
  [/^(?:serial|s\/n|sn)/i, "serial_number"],
  [/^policy/i, "policy_number"],
  [/^member/i, "member_number"],
  [/^(?:account|acct)/i, "account_number"],
  [/^permit/i, "permit_number"],
  [/^rin$/i, "rin"],
  [/licen[cs]e$/i, "licence_number"]
];
var CONNECT = /^[*_`]*(?:\s*(?:number|num|no\.?|nr|id|#)(?![\w]))?[*_`]*\s*(?:(?:is|was)(?=\s)|[=:#\-–—])?[\s*_`"'“”‘’#]*/i;
var PROSE_TOKEN = /^([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)(?=$|[\s,;!?()[\]{}*_`'"”’]|[.:](?:\s|$))/;
var NAME_WORD = String.raw`(?=[\w-]*[A-Za-z])[A-Z0-9][\w-]*`;
var OWNER_NAME = String.raw`${NAME_WORD}(?:\s+${NAME_WORD}){0,2}`;
var NAME_BEFORE = new RegExp(String.raw`(?<![\w’'-])(${OWNER_NAME})([’']s)?\s+$`);
var FOR_OWNER = new RegExp(String.raw`^\s+(?:for|of|on)\s+(?:the\s+|my\s+|our\s+)?(${OWNER_NAME})(?:[’']s)?\s*(?:(?:is|was)\s+)?[:=\-–—]?\s*`);
function ownerBefore(before) {
  const m = NAME_BEFORE.exec(before);
  if (!m) return null;
  const lead = before.slice(0, m.index).replace(/^\s*(?:[-*+]\s+)?(?:\[[ xX/-]\]\s*)?/, "").replace(/[\s*_`"'“‘(]+$/, "");
  const name = m[1];
  const starts = lead === "" || /[.!?:;]$/.test(lead);
  if (starts && !m[2] && !/\s/.test(name) && !/\d/.test(name) && !/^[A-Z]{2,}$/.test(name)) return null;
  return cleanOwner(name) || null;
}
function keywordHits(text) {
  const out = [];
  for (const k of text.matchAll(KEYWORD_RE)) {
    const word = k[1];
    if (/^(?:sn|rin)$/i.test(word) && word !== word.toUpperCase()) continue;
    const id = KEYWORD_ID.find(([re]) => re.test(word))?.[1];
    if (!id) continue;
    let at = text.slice(k.index + k[0].length);
    let owner = null;
    const forOwner = FOR_OWNER.exec(at);
    if (forOwner && forOwner[0].length <= 40) {
      owner = cleanOwner(forOwner[1]) || null;
      at = at.slice(forOwner[0].length);
    } else {
      const c = CONNECT.exec(at);
      if (c[0].length > 14) continue;
      at = at.slice(c[0].length);
    }
    const t = PROSE_TOKEN.exec(at);
    if (!t || !idShaped(t[1], 6, false)) continue;
    out.push({ id, token: t[1], owner: owner ?? ownerBefore(text.slice(0, k.index)) });
  }
  return out;
}
var tellsIn = (s) => {
  const m = /\(([^()]{1,60})\)/.exec(s);
  return m ? [{ col: "", text: m[1] }] : [];
};
var TELL_COL = /^(?:notes?|location|where|place|room|status|condition|state|use|used for|purpose|comments?|remarks?|kept|stored|in)$/i;
var tellText = (s) => {
  const t = s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/[*_`]/g, "").replace(/^\(|\)$/g, "").replace(/[.;,:]+$/, "").replace(/\s+/g, " ").trim();
  return t.length <= 40 && !LINKISH.test(t) && !MISSING2.test(t) ? t : "";
};
var VIN_IN_TEXT = /(?<![A-Za-z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Za-z0-9])/g;
var NAME = String.raw`[A-Z0-9][\w-]*(?:\s+[A-Z0-9][\w-]*){0,2}`;
var VIN_WORD = String.raw`(?:VIN|Vin|vin)(?:\s+[Nn]umber)?`;
var OWNER_BEFORE_VIN = new RegExp(String.raw`(${NAME})(?:[’']s)?\s+${VIN_WORD}(?:\s+is)?\s*[:\-–—]?\s*$`);
var VIN_FOR_OWNER = new RegExp(String.raw`\b${VIN_WORD}\s+(?:for|of)\s+(?:the\s+|my\s+|our\s+)?(${NAME})\s*(?:is\s*)?[:\-–—]?\s*$`);
function frontmatterLines(text) {
  const out = /* @__PURE__ */ new Map();
  const lines = text.split(/\r?\n/);
  if (!/^---\s*$/.test(lines[0] ?? "")) return out;
  for (let i = 1; i < lines.length; i++) {
    if (/^---\s*$/.test(lines[i])) break;
    const m = /^([^\s:#][^:]*):/.exec(lines[i]);
    if (m) out.set(m[1].trim(), i + 1);
  }
  return out;
}
var titleOf = (path, h1) => (h1 || path.slice(path.lastIndexOf("/") + 1).replace(/\.(md|markdown)$/i, "")).trim();
var thingTitle = (title) => title.length > 0 && title.split(/\s+/).length <= 6 && !/^\d{4}-\d{2}(-\d{2})?/.test(title) && !GENERIC_TITLE.test(title);
var rowOwner = (cell) => {
  const o = cleanOwner(cell);
  return o && !LINKISH.test(o) && new RegExp("\\p{L}", "u").test(o) && !/^\d{4}-\d{2}/.test(o) ? o : null;
};
var nameCell = (cell) => cell.length <= 60 && !keywordHits(cell).length ? rowOwner(cell) : null;
function candidatesOf(n, vocab, now, taken) {
  const hit = new Set(n.hitLines);
  const { blocks, title: h1, headings } = blocksOf(n.text, now);
  const title = titleOf(n.path, h1);
  const out = [];
  const textLines = n.text.split(/\r?\n/);
  const above = (line) => headings.filter((h) => h.line < line);
  const context = (line) => {
    const hs = above(line);
    const sub = [...hs].reverse().find((h) => h.level >= 2);
    return { underHeading: sub ? sub.text : null, headings: hs.slice(-3).map((h) => h.text) };
  };
  const push = (c) => {
    if (hit.has(c.line) || taken.has(c.line)) return;
    const twin = c.attr ? out.findIndex((o) => o.line === c.line && o.attr?.id === c.attr.id && o.value === c.value) : -1;
    if (twin >= 0) {
      if (out[twin].owner === null && c.owner !== null) out[twin] = { ...out[twin], owner: c.owner, ownRow: c.ownRow ?? false };
      return;
    }
    out.push({ ...c, path: n.path, title, text: (textLines[c.line - 1] ?? "").trim(), ...context(c.line) });
  };
  const pair = (line, label2, raw, how) => {
    const split = splitLabel(label2, vocab);
    if (split) {
      for (const attr of split.attrs) {
        if (IDENTIFIERS.has(attr.id)) {
          const v = idValue(attr, raw);
          if (!v) continue;
          const others = tellsIn(`${v.rest} ${how.after ?? ""}`);
          push({ line, attr, label: label2, value: v.value, raw: v.raw, owner: split.owner, declared: true, ownRow: split.owner !== null, ...others.length ? { others } : {} });
          return;
        }
        if (how.long) continue;
        const value = valueFor(attr, raw);
        if (value === null) continue;
        push({ line, attr, label: label2, value, raw, owner: split.owner, declared: true });
        return;
      }
      return;
    }
    const card = /^(.*?)\s*\b(?:credit |debit )?card$/i.exec(label2.replace(/[*_`]/g, "").trim());
    const cardAttr = card ? vocab.byLabel("card number", "thing") : void 0;
    const cardValue = cardAttr ? idValue(cardAttr, raw) : null;
    if (cardAttr && cardValue) {
      push({ line, attr: cardAttr, label: label2, value: cardValue.value, raw: cardValue.raw, owner: card[1] || null, declared: true });
      return;
    }
    if (how.table && label2.split(/\s+/).length <= 4 && label2.length <= 60 && /^[\p{L}][\p{L}\p{N} '’-]*$/u.test(label2)) {
      const v = raw.replace(/\s+/g, " ").trim();
      if (!MISSING2.test(v) && v.length <= 200 && !LINKISH.test(v)) push({ line, attr: null, label: label2, value: v, raw, owner: null, declared: true });
    }
  };
  const keyword = (line, text, owner, declared, others) => {
    for (const h of keywordHits(text)) {
      const attr = attrById(h.id, vocab);
      const value = attr ? valueFor(attr, h.token) : null;
      if (!attr || value === null) continue;
      if (out.some((o) => o.line === line && o.declared && o.attr?.id === attr.id)) continue;
      push({ line, attr, label: attr.id, value, raw: h.token, owner: owner ?? h.owner, declared, ownRow: owner !== null, ...others?.length ? { others } : {} });
    }
  };
  const fmLines = frontmatterLines(n.text);
  for (const [key, raw] of Object.entries(n.fm)) {
    if (typeof raw !== "string" || NOTE_KEYS.test(key)) continue;
    const line = fmLines.get(key);
    if (!line) continue;
    const label2 = key.replace(/[_-]+/g, " ").trim();
    const own = vocab.byLabel(label2, "thing");
    const attrs = own && IDENTIFIERS.has(own.id) ? [own] : [keywordAttr(label2, vocab), own].filter((a) => !!a);
    const found = attrs.map((attr) => {
      if (!IDENTIFIERS.has(attr.id)) return { attr, value: valueFor(attr, raw), raw };
      const v = idValue(attr, raw);
      return { attr, value: v?.value ?? null, raw: v?.raw ?? raw };
    }).find((f) => f.value !== null);
    if (found) push({ line, attr: found.attr, label: label2, value: found.value, raw: found.raw, owner: null, declared: true });
    else if (!attrs.length && label2.split(/\s+/).length <= 4 && label2.length <= 60) {
      const v = raw.trim();
      if (!MISSING2.test(v) && v.length <= 200 && !LINKISH.test(v)) push({ line, attr: null, label: label2, value: v, raw, owner: null, declared: true });
    }
  }
  for (const b of blocks) {
    if (b.kind === "table") tableCandidates(b, vocab, pair, push, keyword);
    else
      for (const r of b.rows) {
        const p = pairOf(r.text);
        if (p) pair(r.line, p.label, p.value, { table: false, long: p.long, after: p.after });
        keyword(r.line, r.text, null, false);
      }
    for (const r of b.rows) {
      for (const m of r.text.matchAll(VIN_IN_TEXT)) {
        const vin = m[0].toUpperCase();
        if (!isVin(vin) || out.some((c) => c.line === r.line && c.value === vin)) continue;
        const before = r.text.slice(0, m.index);
        const owner = OWNER_BEFORE_VIN.exec(before)?.[1] ?? VIN_FOR_OWNER.exec(before)?.[1] ?? null;
        push({ line: r.line, attr: vocab.byLabel("vin", "thing") ?? { id: "vin", cardinality: "one", valueType: "text" }, label: "vin", value: vin, raw: m[0], owner, declared: false });
      }
    }
  }
  return out;
}
function columnAttrs(header, vocab) {
  const own = vocab.byLabel(header, "thing");
  if (own && IDENTIFIERS.has(own.id)) return [own];
  return [keywordAttr(header, vocab), own].filter((a) => !!a);
}
function tableCandidates(b, vocab, pair, push, keyword) {
  const header = b.header ?? [];
  const cols = header.map((h, i) => i === 0 ? [] : columnAttrs(h, vocab));
  const idColumns = cols.some((as) => as.some((a) => IDENTIFIERS.has(a.id)));
  if (!idColumns && header.length === 2) {
    if (splitLabel(header[0], vocab)) pair(b.headerLines[0], header[0], header[1], { table: false, long: false });
    for (const r of b.rows) {
      if (!r.cells || r.cells.length < 2) continue;
      pair(r.line, r.cells[0], r.cells[1], { table: true, long: false });
      const label2 = splitLabel(r.cells[0], vocab) !== null;
      keyword(r.line, r.cells[1], label2 ? null : nameCell(r.cells[0]), label2);
    }
    return;
  }
  for (const r of b.rows) {
    const cells = r.cells ?? [];
    const owner = rowOwner(cells[0] ?? "");
    if (LINKISH.test(cells[0] ?? "")) continue;
    const tells = [];
    const used = /* @__PURE__ */ new Set();
    if (owner)
      cols.forEach((attrs, i) => {
        const cell = cells[i] ?? "";
        for (const attr of attrs) {
          if (IDENTIFIERS.has(attr.id)) {
            const v = idValue(attr, cell);
            if (!v) continue;
            push({ line: r.line, attr, label: header[i], value: v.value, raw: v.raw, owner, declared: true, ownRow: true, others: tells });
            used.add(i);
            return;
          }
          const value = valueFor(attr, cell);
          if (value === null) continue;
          push({ line: r.line, attr, label: header[i], value, raw: cell, owner, declared: true, ownRow: true, others: tells });
          used.add(i);
          return;
        }
      });
    const name = nameCell(cells[0] ?? "");
    cells.forEach((text, i) => {
      if (i > 0 && !used.has(i) && !keywordHits(text).length) tells.push({ col: header[i] ?? "", text });
    });
    cells.forEach((cell, i) => {
      if ((i > 0 || !name) && !cols[i]?.length) keyword(r.line, cell, name, false, tells);
    });
  }
}
function splitUnits(settled) {
  const groups = /* @__PURE__ */ new Map();
  for (const s of settled) {
    if (s.status !== "yes" || s.by !== "rule" || !s.c.ownRow) continue;
    const k = ownerKey(s.owner);
    groups.set(k, [...groups.get(k) ?? [], s]);
  }
  const at = (s) => `${s.c.path}\0${String(s.c.line).padStart(8, "0")}`;
  for (const group of groups.values()) {
    if (new Set(group.map(at)).size < 2) continue;
    const perRow = (id2) => {
      const per = /* @__PURE__ */ new Map();
      for (const s of group) if (s.c.attr?.id === id2) per.set(at(s), (per.get(at(s)) ?? /* @__PURE__ */ new Set()).add(String(s.c.value).toLowerCase()));
      return per;
    };
    const ids = [...new Set(group.flatMap((s) => s.c.attr && UNIQUE.has(s.c.attr.id) ? [s.c.attr.id] : []))];
    const id = ids.find((a) => {
      const per = perRow(a);
      return [...per.values()].every((v) => v.size === 1) && new Set([...per.values()].flatMap((v) => [...v])).size >= 2;
    });
    if (!id) continue;
    const units = /* @__PURE__ */ new Map();
    for (const [row, v] of [...perRow(id)].sort((a, b) => a[0] < b[0] ? -1 : 1)) units.set([...v][0], [...units.get([...v][0]) ?? [], row]);
    const rows = [...units.values()];
    const othersOf = (rs) => group.find((s) => rs.includes(at(s)) && s.c.others?.length)?.c.others ?? [];
    const byTell = (os) => [...os].sort((a, b) => Number(!TELL_COL.test(a.col)) - Number(!TELL_COL.test(b.col)));
    const distinct = (texts) => texts.every(Boolean) && new Set(texts.map((t) => t.toLowerCase())).size === texts.length;
    const cols = [...new Set(rows.flatMap((rs) => byTell(othersOf(rs)).map((o) => o.col)))];
    let tells = null;
    for (const col of cols) {
      const texts = rows.map((rs) => tellText(othersOf(rs).find((o) => o.col === col)?.text ?? ""));
      if (distinct(texts)) {
        tells = texts;
        break;
      }
    }
    if (!tells) {
      const texts = rows.map((rs) => byTell(othersOf(rs)).map((o) => tellText(o.text)).find(Boolean) ?? "");
      if (distinct(texts)) tells = texts;
    }
    const owner = group[0].owner;
    rows.forEach((rs, k) => {
      const name = tells ? `${owner}, ${tells[k]}` : `${owner} #${k + 1}`;
      for (const s of group) if (rs.includes(at(s))) s.owner = name;
    });
  }
}
function adoptOwners(settled) {
  const key = (s) => `${s.c.attr.id}\0${String(s.c.value).toLowerCase()}`;
  const owners = /* @__PURE__ */ new Map();
  for (const s of settled) {
    if (s.status !== "yes" || s.by !== "rule" || !s.c.declared || !s.c.attr || !UNIQUE.has(s.c.attr.id)) continue;
    owners.set(key(s), (owners.get(key(s)) ?? /* @__PURE__ */ new Map()).set(ownerKey(s.owner), s.owner));
  }
  for (const s of settled) {
    if (s.c.declared || !s.c.attr || !UNIQUE.has(s.c.attr.id) || s.by === "person") continue;
    if (s.status !== "open" && s.status !== "yes") continue;
    const named = owners.get(key(s));
    if (named?.size !== 1) continue;
    Object.assign(s, { owner: [...named.values()][0], by: "rule", status: "yes" });
    delete s.prompt;
  }
}
function detectFacts(notes, opts) {
  const answers = opts.answers ?? {};
  const findId = `facts-${sha256("facts").slice(0, 6)}`;
  const all = [];
  for (const n of notes) {
    if (n.group !== "notes" || !n.whole || saysSource(n)) continue;
    const taken = /* @__PURE__ */ new Set();
    for (const s of opts.taken?.get(n.path) ?? []) for (let l = s.from; l <= s.to; l++) taken.add(l);
    for (const c of candidatesOf(n, opts.vocab, opts.now, taken)) {
      const key = c.attr ? c.attr.id : `custom:${c.label.toLowerCase()}`;
      all.push({ ...c, id: `fa-${short3(`${c.path}\0${key}\0${String(c.value).toLowerCase()}`)}` });
    }
  }
  const seen = /* @__PURE__ */ new Set();
  const cands = all.filter((c) => seen.has(c.id) ? false : (seen.add(c.id), true));
  const settled = cands.map((c) => {
    const a = answers[c.id];
    if (a?.by === "person") return a.owner === null ? { c, owner: null, by: "person", status: "no" } : { c, owner: cleanOwner(a.owner), by: "person", status: "yes" };
    const ruled = (c.owner !== null ? cleanOwner(c.owner) : "") || (c.declared && !c.underHeading && thingTitle(c.title) ? c.title : "");
    if (ruled) return { c, owner: ruled, by: "rule", status: "yes" };
    if (a?.by === "model" && a.owner) return { c, owner: cleanOwner(a.owner), by: "model", ...a.prompt ? { prompt: a.prompt } : {}, status: "yes" };
    return { c, owner: null, by: null, status: "open" };
  });
  for (const s of settled) {
    if (s.status !== "yes") continue;
    if (ME.test(s.owner ?? "") || s.c.attr && PERSON_PROPERTIES.has(s.c.attr.id)) s.status = "person";
  }
  for (const s of settled) if (s.status === "open" && s.c.attr && PERSON_PROPERTIES.has(s.c.attr.id)) s.status = "person";
  const usable = settled.filter((s) => !s.c.attr || IDENTIFIERS.has(s.c.attr.id) || THING_PROPERTIES.has(s.c.attr.id) || PERSON_PROPERTIES.has(s.c.attr.id));
  splitUnits(usable);
  adoptOwners(usable);
  const anchored = new Set(usable.filter((s) => s.status === "yes" && s.c.attr && IDENTIFIERS.has(s.c.attr.id)).map((s) => ownerKey(s.owner)));
  const kept = usable.filter((s) => s.status !== "yes" || anchored.has(ownerKey(s.owner)) || s.c.attr && IDENTIFIERS.has(s.c.attr.id));
  const facts = kept.filter((s) => s.status !== "open" || s.c.attr && IDENTIFIERS.has(s.c.attr.id));
  const attrKey = (s) => s.c.attr ? s.c.attr.id : s.c.label.toLowerCase();
  const byOwnerAttr = /* @__PURE__ */ new Map();
  const byValue = /* @__PURE__ */ new Map();
  for (const s of facts) {
    if (s.status !== "yes") continue;
    const one = !s.c.attr || s.c.attr.cardinality === "one";
    const k = `${ownerKey(s.owner)}\0${attrKey(s)}`;
    if (one) byOwnerAttr.set(k, (byOwnerAttr.get(k) ?? /* @__PURE__ */ new Set()).add(String(s.c.value).toLowerCase()));
    if (s.c.attr && IDENTIFIERS.has(s.c.attr.id)) {
      const vk = `${attrKey(s)}\0${String(s.c.value).toLowerCase()}`;
      byValue.set(vk, (byValue.get(vk) ?? /* @__PURE__ */ new Set()).add(ownerKey(s.owner)));
    }
  }
  for (const s of facts) {
    if (s.status !== "yes") continue;
    const k = `${ownerKey(s.owner)}\0${attrKey(s)}`;
    const vk = `${attrKey(s)}\0${String(s.c.value).toLowerCase()}`;
    if ((byOwnerAttr.get(k)?.size ?? 0) > 1 || (byValue.get(vk)?.size ?? 0) > 1) s.status = "conflict";
  }
  const attrsOf = /* @__PURE__ */ new Map();
  for (const s of facts) if (s.status === "yes" && s.c.attr) attrsOf.set(ownerKey(s.owner), (attrsOf.get(ownerKey(s.owner)) ?? /* @__PURE__ */ new Set()).add(s.c.attr.id));
  const familyOf = (owner, attr) => {
    if (attr && MASKED.has(attr)) return FAMILIES.find((f) => f.attributes.includes(attr)) ?? null;
    const has = attrsOf.get(ownerKey(owner)) ?? /* @__PURE__ */ new Set();
    const fams = FAMILIES.filter((f) => f.attributes.some((a) => has.has(a)));
    return fams.find((f) => !f.private) ?? fams[0] ?? null;
  };
  const thingName = (owner, fam, attr) => {
    if (!fam?.noun) return owner;
    const has = [...attrsOf.get(ownerKey(owner)) ?? []].filter((a) => fam.noun[a]);
    const noun = fam.noun[attr && fam.noun[attr] ? attr : has[0] ?? ""] ?? "";
    return noun && !ownerKey(owner).includes(noun.toLowerCase()) ? `${owner} ${noun}` : owner;
  };
  const answer = opts.answer ?? "yes";
  const lines = [];
  const items = [];
  const open2 = [];
  const itemSeen = /* @__PURE__ */ new Set();
  for (const s of facts) {
    const fam = s.owner ? familyOf(s.owner, s.c.attr?.id ?? null) : null;
    const status = answer === "no" && (s.status === "yes" || s.status === "open") ? "no" : s.status;
    const attribute = s.c.attr ? s.c.attr.id : s.c.label;
    const name = s.owner && status === "yes" ? thingName(s.owner, fam, s.c.attr?.id ?? null) : s.owner;
    lines.push({
      id: s.c.id,
      path: s.c.path,
      line: s.c.line,
      owner: name,
      attribute,
      shown: shownValue(attribute, s.c.value),
      by: s.by,
      catalog: status === "yes" && fam ? fam.catalog : null,
      status
    });
    if (status === "open") open2.push({ id: s.c.id, path: s.c.path, line: s.c.line, text: maskIn(s.c.text, s.c.raw), headings: s.c.headings, title: s.c.title, attribute });
    if (status !== "yes" || !fam || !name) continue;
    const k = `${ownerKey(name)}\0${attribute}\0${s.c.path}`;
    if (itemSeen.has(k)) continue;
    itemSeen.add(k);
    items.push({
      id: s.c.id,
      path: s.c.path,
      line: s.c.line,
      owner: name,
      // an identifier of ours goes by its label ("permit number"), as a field the person named
      key: LOCAL[attribute]?.label ?? attribute,
      value: s.c.value,
      by: s.by,
      ...s.prompt ? { prompt: s.prompt } : {},
      confidence: CONFIDENCE[s.by],
      catalog: fam.catalog,
      private: fam.private === true
    });
  }
  lines.sort((a, b) => a.path === b.path ? a.line - b.line : a.path < b.path ? -1 : 1);
  const notSorted = [];
  const count3 = (st) => lines.filter((l) => l.status === st).length;
  if (count3("conflict")) notSorted.push({ kind: "facts", reason: "conflict", blocks: count3("conflict") });
  if (count3("person")) notSorted.push({ kind: "facts", reason: "person", blocks: count3("person") });
  const listed = lines.filter((l) => l.status === "yes" || l.status === "open" || l.status === "no");
  if (!listed.length) return { find: null, lines, items, open: open2, notSorted };
  const things = new Set(listed.filter((l) => l.owner).map((l) => ownerKey(l.owner)));
  const first2 = items[0] ?? null;
  const find = {
    id: findId,
    kind: "facts",
    name: "facts",
    rows: answer === "no" ? listed.length : items.length,
    notes: new Set(listed.map((l) => l.path)).size,
    daily: 0,
    dates: null,
    things: things.size,
    open: open2.length,
    ...first2 ? { example: `${first2.owner}’s ${first2.key.replace(/_/g, " ").replace(/^(vin|sin)$/, (m) => m.toUpperCase())}` } : {},
    paths: [...new Set(listed.map((l) => l.path))].sort(),
    answer,
    learn: "import.sort.facts"
  };
  return { find, lines, items, open: open2, notSorted };
}
function checkSuggestion(f, s, prompt) {
  if (typeof s.owner !== "string" || /\[value\]/i.test(s.owner)) return null;
  const owner = cleanOwner(s.owner);
  if (!owner || owner.length > 120) return null;
  const where = [f.text.replace(/\[value\]/gi, " "), ...f.headings, f.title].join("\n").toLowerCase();
  if (!ME.test(owner) && !where.includes(owner.toLowerCase())) return null;
  return { owner: ME.test(owner) ? "me" : owner, by: "model", prompt };
}

// ../../packages/import/src/split.ts
var SECTION_MAX = 2400;
var TABLE_ROWS_MAX = 40;
var lineList = (text) => text.split("\n").map((l) => l.endsWith("\r") ? l.slice(0, -1) : l);
function frontmatter(lines) {
  if (lines[0]?.trim() !== "---") return { fm: {}, bodyStart: 0 };
  let end = -1;
  for (let i = 1; i < lines.length; i++)
    if (lines[i].trim() === "---") {
      end = i;
      break;
    }
  if (end < 0) return { fm: {}, bodyStart: 0 };
  const fm = {};
  let listKey = null;
  for (const l of lines.slice(1, end)) {
    const item = /^\s+-\s+(.*)$/.exec(l) ?? /^-\s+(.*)$/.exec(l);
    if (item && listKey) {
      const v = unquote(item[1]);
      const cur = fm[listKey];
      fm[listKey] = Array.isArray(cur) ? [...cur, v] : [v];
      continue;
    }
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(l);
    if (!m) continue;
    const [, key, raw] = m;
    if (raw.trim() === "") {
      listKey = key;
      fm[key] = [];
    } else {
      listKey = null;
      const inline = /^\[(.*)\]$/.exec(raw.trim());
      fm[key] = inline ? inline[1].split(",").map((x) => unquote(x)).filter((x) => x.length > 0) : unquote(raw);
    }
  }
  return { fm, bodyStart: end + 1 };
}
var unquote = (v) => v.trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
var isTable = (l) => /^\|.*\|\s*$/.test(l);
var isSep = (l) => /^\|(\s*:?-+:?\s*\|)+\s*$/.test(l);
var HEADING2 = /^(#{1,6})\s+(.*)$/;
var FENCE2 = /^\s*(```|~~~)/;
function sectionsOf(lines, bodyStart, opts = {}) {
  const maxChars = opts.maxChars ?? SECTION_MAX;
  const maxRows = opts.maxRows ?? TABLE_ROWS_MAX;
  const out = [];
  const stack = [];
  let cur = null;
  let fenced = false;
  const flush = () => {
    if (!cur) return;
    const body = cur.idx.filter((i) => lines[i].trim() !== "");
    if (body.length && !(body.length === 1 && HEADING2.test(lines[body[0]]))) out.push(...splitLong(cur, lines, maxChars, maxRows));
    cur = null;
  };
  for (let i = bodyStart; i < lines.length; i++) {
    const l = lines[i];
    if (FENCE2.test(l)) fenced = !fenced;
    const m = fenced ? null : HEADING2.exec(l);
    if (m) {
      flush();
      const level = m[1].length;
      while (stack.length && stack.at(-1).level >= level) stack.pop();
      stack.push({ level, text: m[2].trim() });
      cur = { headingPath: stack.map((s) => s.text), idx: [i] };
    } else {
      cur ??= { headingPath: [], idx: [] };
      cur.idx.push(i);
    }
  }
  flush();
  return out.map((s, ord) => ({ ...s, ord }));
}
function splitLong(cur, lines, maxChars, maxRows) {
  const parts = [];
  let buf = [];
  let header = null;
  let partHeader = null;
  let rows = 0;
  const len = () => buf.reduce((n, i) => n + lines[i].length + 1, 0);
  const emit = () => {
    const real = buf.filter((i) => lines[i].trim() !== "");
    if (real.length) {
      const text = [...partHeader && !real.includes(partHeader[0]) ? partHeader.map((i) => lines[i]) : [], ...buf.map((i) => lines[i])].join("\n").trim();
      parts.push({ headingPath: cur.headingPath, lineStart: real[0] + 1, lineEnd: real.at(-1) + 1, text });
    }
    buf = [];
    partHeader = null;
    rows = 0;
  };
  for (let k = 0; k < cur.idx.length; k++) {
    const i = cur.idx[k];
    const l = lines[i];
    const next = cur.idx[k + 1];
    if (isTable(l) && next !== void 0 && isSep(lines[next]) && !isTable(lines[i - 1] ?? "")) header = [i, next];
    if (!isTable(l)) header = header && isTable(lines[i - 1] ?? "") && l.trim() === "" ? null : header;
    const inRows = header !== null && isTable(l) && !header.includes(i);
    if (inRows) rows++;
    const tooLong = len() + l.length > maxChars || inRows && rows > maxRows;
    const boundary = !(header && header.includes(i));
    if (tooLong && boundary && buf.some((j) => lines[j].trim() !== "")) {
      emit();
      if (inRows) rows++;
    }
    if (inRows && !partHeader) partHeader = header;
    buf.push(i);
  }
  emit();
  return parts;
}
var linkName = (target2) => (target2.split("/").at(-1) ?? target2).replace(/\.md$/i, "").trim().toLowerCase();
function linksOf(lines, bodyStart) {
  const out = [];
  let fenced = false;
  for (let i = bodyStart; i < lines.length; i++) {
    const l = lines[i];
    if (FENCE2.test(l)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    for (const m of l.matchAll(/(!?)\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g)) {
      const target2 = m[2].trim();
      if (target2) out.push({ ord: out.length, kind: m[1] ? "embed" : "wikilink", target: target2, name: linkName(target2), line: i + 1 });
    }
    for (const m of l.matchAll(/(?<!!)\[[^\]\n]*\]\(([^)\s]+\.[A-Za-z0-9]{1,8})(?:#[^)\s]*)?\)/g)) {
      const href = m[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) continue;
      let target2 = href;
      try {
        target2 = decodeURIComponent(href);
      } catch {
      }
      out.push({ ord: out.length, kind: "markdown", target: target2, name: linkName(target2), line: i + 1 });
    }
  }
  return out;
}
function pointersOf(fm, firstOrd) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const v of Object.values(fm).flat()) {
    const t = String(v).replace(/^\[\[|\]\]$/g, "").split("|")[0].trim();
    if (!t || t.length > 300 || t.includes("://") || /\.md$/i.test(t) || !/\.[a-z][a-z0-9]{1,4}$/i.test(t)) continue;
    const name = linkName(t);
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ ord: firstOrd + out.length, kind: "wikilink", target: t, name, line: 0 });
  }
  return out;
}
var first = (v) => (Array.isArray(v) ? v[0] : v)?.trim() || void 0;
function titleOf2(fm, lines, bodyStart, path) {
  const t = first(fm.title);
  if (t) return t;
  let fenced = false;
  for (let i = bodyStart; i < lines.length; i++) {
    if (FENCE2.test(lines[i])) fenced = !fenced;
    const m = fenced ? null : /^#\s+(.*)$/.exec(lines[i]);
    if (m?.[1]?.trim()) return m[1].trim();
  }
  return (path.split("/").at(-1) ?? path).replace(/\.md$/i, "") || path;
}
function splitDoc(text, path, opts = {}) {
  const lines = lineList(text);
  const { fm, bodyStart } = frontmatter(lines);
  const links = linksOf(lines, bodyStart);
  return {
    frontmatter: fm,
    title: titleOf2(fm, lines, bodyStart, path),
    sections: sectionsOf(lines, bodyStart, opts),
    links: [...links, ...pointersOf(fm, links.length)],
    lines: lines.length
  };
}

// ../../packages/import/src/oversize.ts
var FENCE3 = /^\s{0,3}(```|~~~)/;
var HEADING3 = /^(#{1,6})\s+\S/;
function levels(lines) {
  let fenced = false;
  return lines.map((l) => {
    if (FENCE3.test(l)) {
      fenced = !fenced;
      return 0;
    }
    if (fenced) return 0;
    const m = HEADING3.exec(l);
    return m ? m[1].length : 0;
  });
}
var size = (lines) => lines.reduce((a, l) => a + l.length + 1, 0);
function cutAtHeadings(lines, level) {
  const lv = levels(lines);
  const pieces2 = [];
  let cur = [];
  lines.forEach((l, i) => {
    if (lv[i] > 0 && lv[i] <= level && cur.length) {
      pieces2.push(cur);
      cur = [];
    }
    cur.push(l);
  });
  if (cur.length) pieces2.push(cur);
  return pieces2;
}
function cutAtParagraphs(lines) {
  let fenced = false;
  const pieces2 = [];
  let cur = [];
  for (const l of lines) {
    if (FENCE3.test(l)) fenced = !fenced;
    cur.push(l);
    if (!fenced && l.trim() === "" && cur.some((x) => x.trim() !== "")) {
      pieces2.push(cur);
      cur = [];
    }
  }
  if (cur.length) pieces2.push(cur);
  return pieces2;
}
function cutLine(line, max) {
  const out = [];
  let rest = line;
  while (rest.length > max) {
    let at = rest.lastIndexOf(" ", max);
    if (at < max / 2) at = max;
    out.push(rest.slice(0, at));
    rest = rest.slice(at).replace(/^ /, "");
  }
  out.push(rest);
  return out;
}
function pieces(lines, max, cap, path, level = 1) {
  const ok = (ls) => size(ls) <= max && splitDoc(ls.join("\n"), path).sections.length <= cap;
  if (ok(lines)) return [lines];
  if (level <= 6) {
    const cut2 = cutAtHeadings(lines, level);
    if (cut2.length > 1) return cut2.flatMap((p) => pieces(p, max, cap, path, level + 1));
    return pieces(lines, max, cap, path, level + 1);
  }
  const paras = cutAtParagraphs(lines);
  if (paras.length > 1) return paras.flatMap((p) => ok(p) ? [p] : cutLines(p, max));
  return cutLines(lines, max);
}
function cutLines(lines, max) {
  const out = [];
  let cur = [];
  const flush = () => {
    if (cur.length) out.push(cur);
    cur = [];
  };
  for (const l of lines) {
    if (l.length + 1 > max) {
      flush();
      for (const w of cutLine(l, max - 1)) out.push([w]);
    } else {
      if (size(cur) + l.length + 1 > max) flush();
      cur.push(l);
    }
  }
  flush();
  return out;
}
function fmWith(fmLines, title) {
  const body = fmLines.length ? fmLines.slice(1, -1).filter((l) => !/^title\s*:/i.test(l)) : [];
  return ["---", `title: ${JSON.stringify(title)}`, ...body, "---"];
}
var lineList2 = (text) => text.split("\n").map((l) => l.endsWith("\r") ? l.slice(0, -1) : l);
function fits(text, path, { maxChars, maxSections }) {
  return text.length <= maxChars && splitDoc(text, path).sections.length <= maxSections;
}
function splitOversize(text, path, { maxChars, maxSections }) {
  if (fits(text, path, { maxChars, maxSections })) return null;
  const lines = lineList2(text);
  const { bodyStart } = frontmatter(lines);
  const fmLines = lines.slice(0, bodyStart);
  const body = lines.slice(bodyStart);
  const baseTitle = splitDoc(text, path).title;
  const stem2 = path.replace(/\.md$/i, "");
  const fmChars = size(fmWith(fmLines, `${baseTitle} (part 99 of 99)`)) + 2;
  for (let budget = maxChars - fmChars - 200, share = 1; budget > 500; budget = Math.floor(budget * 0.85), share *= 0.85) {
    const packed = [];
    let cur = [];
    let curSections = 0;
    for (const p of pieces(body, budget, Math.max(1, Math.floor(maxSections * share)), path)) {
      const n = Math.max(1, splitDoc(p.join("\n"), path).sections.length);
      if (cur.length && (size(cur) + size(p) > budget || curSections + n > maxSections * share)) {
        packed.push(cur);
        cur = [];
        curSections = 0;
      }
      cur.push(...p);
      curSections += n;
    }
    if (cur.length) packed.push(cur);
    const of = packed.length;
    const parts = packed.map((p, i) => {
      const title = `${baseTitle} (part ${i + 1} of ${of})`;
      return {
        path: i === 0 ? path : `${stem2} (part ${i + 1} of ${of}).md`,
        text: `${fmWith(fmLines, title).join("\n")}
${p.join("\n")}`,
        part: i + 1,
        of
      };
    });
    if (parts.every((x) => fits(x.text, x.path, { maxChars, maxSections }))) return parts;
  }
  throw new Error(`could not split ${path} into parts under the limits`);
}

// ../../packages/import/src/secrets.ts
function labelBefore(prefix) {
  const m = /([A-Za-z_][\w.-]{0,40})["']?\s*[:=]\s*["']?[^\s"'&?]*$/.exec(prefix);
  return m ? m[1].toLowerCase() : "";
}
var maskValue = (v) => v.length <= 6 ? "•".repeat(Math.max(3, v.length)) : `${v.slice(0, 2)}${"•".repeat(6)}`;
var lineStarts = (text) => {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
};
function hitsOf(find, text, path) {
  const found = find(text);
  if (!found.length) return [];
  const starts = lineStarts(text);
  const lineOf = (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = lo + hi + 1 >> 1;
      if (starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const fmEnd = (() => {
    if (!/^---\r?\n/.test(text)) return -1;
    const m = /\n---\s*(\r?\n|$)/.exec(text.slice(3));
    return m ? lineOf(3 + m.index + 1) : -1;
  })();
  const byLine = /* @__PURE__ */ new Map();
  for (const f of found) {
    const li = lineOf(f.start);
    byLine.set(li, [...byLine.get(li) ?? [], f]);
  }
  return found.map((f) => {
    const li = lineOf(f.start);
    const ls = starts[li];
    const le = li + 1 < starts.length ? starts[li + 1] - 1 : text.length;
    const value = text.slice(f.start, f.end);
    let line = "";
    let at = ls;
    let col = 0;
    for (const o of byLine.get(li)) {
      line += text.slice(at, o.start);
      if (o === f) col = line.length;
      line += maskValue(text.slice(o.start, o.end));
      at = o.end;
    }
    line += text.slice(at, le);
    const shown = maskValue(value);
    const a = Math.max(0, col - 24);
    const b = Math.min(line.length, col + shown.length + 12);
    const hash = sha256(value);
    return {
      path,
      type: f.type,
      label: labelBefore(text.slice(ls, f.start)),
      line: li + 1,
      inFrontmatter: fmEnd >= 0 && li <= fmEnd,
      start: f.start,
      end: f.end,
      hash,
      key: sha256(`${hash}\0${path}\0${f.type}`),
      preview: `${a > 0 ? "…" : ""}${line.slice(a, b).trim()}${b < line.length ? "…" : ""}`.replace(/\s+/g, " ")
    };
  });
}
var hitId = (h) => `h-${h.key.slice(0, 8)}`;
var groupKey = (h) => `${h.type}|${h.label}`;
var groupId = (h) => `g-${sha256(groupKey(h)).slice(0, 8)}`;
function groupHits(hits, decide2, { samples = 3 } = {}) {
  const groups = /* @__PURE__ */ new Map();
  for (const h of hits) {
    const id = groupId(h);
    if (!groups.has(id)) groups.set(id, { id, type: h.type, label: h.label, count: 0, notes: /* @__PURE__ */ new Set(), decided: { keep: 0, remove: 0, undecided: 0 }, samples: [] });
    const g = groups.get(id);
    g.count++;
    g.notes.add(h.path);
    g.decided[decide2(h) ?? "undecided"]++;
    if (g.samples.length < samples && !g.samples.some((s) => s.path === h.path)) g.samples.push(h);
  }
  return [...groups.values()].map((g) => ({ ...g, notes: g.notes.size })).sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1));
}
function decide(review, hits, { keep = [], remove = [] }) {
  let n = 0;
  const apply = (ids, value) => {
    for (const id of ids) {
      const hit = hits.filter((h) => id === groupId(h) || id === hitId(h));
      if (!hit.length) throw new Error(`no secret hit or group ${id} in this folder: use an id from the dry run`);
      for (const h of hit) {
        review.decisions[h.key] = value;
        n++;
      }
    }
  };
  apply(keep, "keep");
  apply(remove, "remove");
  return n;
}

// ../../packages/import/src/passwords.ts
var PW_WORD = String.raw`(?:password|passwd|passcode|passphrase|pwd|pw|pin(?:[ _-]?(?:code|number))?)`;
var KEYED = String.raw`(?:wi[ _-]?fi|wireless|wlan|network|wpa2?|wep|security)[ _-]*(?:key|pass|pw)`;
var LABEL = String.raw`(?:(?:[\p{L}\p{N}]+[ _-]+){0,2}${PW_WORD}|${KEYED})`;
var ON_A_LINE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])${LABEL}(?:\*\*|__)?\s*(?:[:=]|\s[-–—]\s|\sis\s)\s*(?:\*\*|__)?\s*(?<value>[^|\n]*[^|\s*_])`,
  "giud"
);
var A_LABEL = new RegExp(String.raw`^(?:\*\*|__)?${LABEL}(?:\*\*|__)?:?$`, "iu");
var SEPARATOR2 = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
var COLUMN_WORD = /^(?:value|values|notes?|details?|comments?|description|info|where|what|which|site|service|account|user(?:name)?|login|e-?mail|network|device|room|location|type|kind|name|date|updated|changed)$/i;
var NOT_A_VALUE = /^(?:-|–|—|n\/?a|none|no|tbd|\?+|\*+|•+|x+|\[redacted:[^\]]*\]|see .*|in (?:my |the )?(?:password|secrets?) manager.*)$/i;
function cellSpans(line) {
  const out = [];
  let at = line.indexOf("|");
  if (at < 0) return out;
  while (at < line.length) {
    const next = line.indexOf("|", at + 1);
    const stop = next < 0 ? line.length : next;
    const raw = line.slice(at + 1, stop);
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (next < 0 && text === "") break;
    out.push({ text, start: at + 1 + lead, end: at + 1 + lead + text.length });
    if (next < 0) break;
    at = next;
  }
  return out;
}
function passwordFindings(text) {
  const out = [];
  const lines = text.split("\n");
  let offset = 0;
  let pwColumns = null;
  const add = (start, value) => {
    const v = value.replace(/^(\*\*|__|`|"|')(.*)\1$/, "$2").trim();
    if (!v || NOT_A_VALUE.test(v)) return;
    out.push({ type: "password", start, end: start + value.length });
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, "");
    const isRow = line.trim().startsWith("|");
    if (isRow && i + 1 < lines.length && SEPARATOR2.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const cells = cellSpans(line);
      const cols = cells.map((c, n) => A_LABEL.test(c.text) ? n : -1).filter((n) => n >= 0);
      pwColumns = cols.length ? cols : null;
      if (cells.length === 2 && A_LABEL.test(cells[0].text) && !A_LABEL.test(cells[1].text) && !COLUMN_WORD.test(cells[1].text)) {
        add(offset + cells[1].start, cells[1].text);
        pwColumns = null;
      }
    } else if (isRow && !SEPARATOR2.test(line)) {
      const cells = cellSpans(line);
      for (const n of pwColumns ?? []) if (cells[n]) add(offset + cells[n].start, cells[n].text);
      for (let n = 0; n + 1 < cells.length; n++) if (A_LABEL.test(cells[n].text)) add(offset + cells[n + 1].start, cells[n + 1].text);
    } else if (!isRow) {
      pwColumns = null;
      for (const m of line.matchAll(ON_A_LINE)) {
        const [s] = m.indices.groups.value;
        add(offset + s, m.groups.value);
      }
    }
    offset += lines[i].length + 1;
  }
  return out;
}
function withPasswords(find) {
  return (text) => {
    const found = find(text);
    const extra = passwordFindings(text).filter((p) => !found.some((f) => f.start < p.end && p.start < f.end));
    return [...found, ...extra].sort((a, b) => a.start - b.start);
  };
}
var isPasswordHit = (h) => h.type === "password" || /pass|pwd|^pin/i.test(h.label ?? "");

// ../../packages/import/src/folder.ts
var DOC_MAX_CHARS = 2e5;
var DOC_MAX_SECTIONS = 500;
var count = (obj, key) => obj[key] = (obj[key] ?? 0) + 1;
var under = (path, prefix) => path === prefix || path.startsWith(`${prefix}/`);
var norm = (list2) => list2.map((e) => e.normalize("NFC").replace(/^\.?\/+|\/+$/g, ""));
var ROLE_REASON = { code: "code", template: "templates", index: "indexes", log: "logs", handoff: "handoffs", ignored: "ignored", about: "about" };
function planFolder(walk, { untrusted = [], review = { decisions: {} }, depth = 2, now = Date.now(), choose = {}, trusted = [], sort = {}, buckets = [], bucketBy = [], team = null, outside: outsideAnswer = "leave", home = null, vocab = null, facts: factAnswers = {} } = {}, find, look = null) {
  const { root, entries, dirFiles, hidden, skipped, seen, settings, hasObsidian } = walk;
  const dark = norm(untrusted);
  const light = norm(trusted);
  const findAll = withPasswords(find);
  const hitsOf_ = (text, path) => hitsOf(findAll, text, path);
  for (const e of entries) {
    if (e.md && !e.agent) {
      e.split = splitDoc(e.raw, e.path);
    }
  }
  const codeDirs = codeFolders(dirFiles);
  const roleOf = /* @__PURE__ */ new Map();
  for (const e of entries) {
    if (e.agent) continue;
    const code = codeDirs.find((c) => under(e.path, c.dir));
    const tpl = settings.templates.find((t) => under(e.path, t));
    if (e.ignored) roleOf.set(e.path, { role: "ignored", folder: e.ignored.replace(/^\/+|\/+$/g, "") });
    else if (code) roleOf.set(e.path, { role: "code", folder: code.dir });
    else if (tpl) roleOf.set(e.path, { role: "template", folder: tpl });
    else if (e.md) {
      const role = noteRole(e.path, e.raw, e.split.frontmatter);
      if (role) roleOf.set(e.path, { role, folder: e.dir || "(top level)" });
    }
  }
  const notesIn = /* @__PURE__ */ new Map();
  for (const e of entries) if (e.md && !e.agent) notesIn.set(e.dir || "(top level)", (notesIn.get(e.dir || "(top level)") ?? 0) + 1);
  const items = /* @__PURE__ */ new Map();
  for (const e of entries) {
    const r = roleOf.get(e.path);
    if (!r) continue;
    const id = choiceId(r.role, r.folder);
    const it = items.get(id) ?? { id, role: r.role, path: r.folder, members: [] };
    it.members.push(e);
    items.set(id, it);
  }
  for (const id of Object.keys(choose)) {
    if (!items.has(id)) throw new Error(`no wizard choice ${id} in this folder: use an id from the dry run`);
    if (!CHOICES.includes(choose[id])) throw new Error(`wizard choice ${id}: pick one of ${CHOICES.join(", ")}`);
  }
  const wizard = [...items.values()].map((it) => {
    const md = it.members.filter((m) => m.md);
    const evidence2 = { notes: md.length, files: it.members.length - md.length, bytes: it.members.reduce((a, m) => a + m.size, 0) };
    if (it.role === "code") {
      const c = codeDirs.find((x) => x.dir === it.path);
      Object.assign(evidence2, { codeFiles: it.members.filter((m) => isCodeFile(m.path)).length, readmes: md.length, manifest: c?.manifest ?? null });
    } else if (it.role !== "ignored") evidence2.notesInFolder = notesIn.get(it.path) ?? md.length;
    return { id: it.id, role: it.role, path: it.path, looks: LOOKS[it.role](evidence2), evidence: evidence2, default: "skip", choices: [...CHOICES], choice: choose[it.id] ?? "skip" };
  }).sort((a, b) => a.role < b.role ? -1 : a.role > b.role ? 1 : a.path < b.path ? -1 : 1);
  const choiceFor = (e) => {
    const r = roleOf.get(e.path);
    return r ? choose[choiceId(r.role, r.folder)] ?? "skip" : null;
  };
  const notes = [];
  const hits = [];
  const folders = {};
  for (const e of entries) {
    if (!e.md || e.agent) continue;
    const c = choiceFor(e);
    if (c !== null && c !== "notes") continue;
    const found = hitsOf_(e.raw, e.path);
    const decision = (h) => review.decisions[h.key];
    let text = e.raw;
    for (const h of [...found].reverse()) if (decision(h) !== "keep") text = `${text.slice(0, h.start)}[REDACTED:${h.type}]${text.slice(h.end)}`;
    const split = splitDoc(text, e.path);
    const parts = splitOversize(text, e.path, { maxChars: DOC_MAX_CHARS, maxSections: DOC_MAX_SECTIONS });
    for (const h of found) hits.push({ ...h, decision: decision(h) });
    count(folders, e.path.includes("/") ? e.path.slice(0, e.path.indexOf("/")) : "(top level)");
    notes.push({
      path: e.path,
      text,
      fm: split.frontmatter,
      parts,
      sections: parts ? parts.reduce((a, p) => a + splitDoc(p.text, p.path).sections.length, 0) : split.sections.length,
      size: e.size,
      mtimeMs: e.mtimeMs,
      role: c === "notes" ? roleOf.get(e.path).role : null,
      looksLike: roleOf.has(e.path) ? null : looksLike(e.path, e.raw, e.split.frontmatter),
      trust: dark.some((d) => under(e.path, d)) ? "untrusted" : void 0,
      hitLines: found.map((h) => h.line),
      keep: found.filter((h) => decision(h) === "keep").map((h) => h.hash),
      secretHits: found.map((h) => ({ type: h.type, label: h.label, removed: decision(h) !== "keep" }))
    });
  }
  const synthetic = syntheticTimes(notes.map((n) => n.mtimeMs));
  for (const n of notes) {
    const r = resolveDate(n, { now, synthetic });
    n.date = r.date;
    n.dateKey = r.key;
    n.source = isSourceNote(n.fm);
  }
  const groupOf = noteGroups(notes);
  for (const n of notes) {
    n.group = n.role === "code" ? "tools" : groupOf.get(n.path) ?? "notes";
    if (!n.trust && (n.group === "sources" || n.group === "extractions") && !light.some((d) => under(n.path, d))) {
      n.trust = "untrusted";
      n.trustBy = n.group;
    }
  }
  const candidates = [];
  for (const e of entries) if (!e.md && !e.agent && choiceFor(e) === null) candidates.push({ path: e.path, size: e.size });
  const links = classifyFiles(notes, candidates, { attachments: settings.attachments, root, home });
  const noteGroup = new Map(notes.map((n) => [n.path, n.group]));
  const sets = dataSets(candidates.filter((f) => f.class !== "code"), (d) => notes.filter((n) => n.path.startsWith(`${d}/`)).length);
  const setOf = /* @__PURE__ */ new Map();
  for (const [d, paths] of sets) for (const p of paths) setOf.set(p, d);
  const sortNotes = notes.map((n) => ({ path: n.path, text: n.text, hitLines: n.hitLines, fm: n.fm, whole: !n.parts, group: n.group }));
  const sortResult = detectSort(
    sortNotes,
    candidates.map((f) => ({ path: f.path, note: f.link && f.link.kind !== "mention" ? f.link.notes[0] ?? null : null })),
    { now, answers: sort, buckets, bucketBy, team }
  );
  const factsAnswer = Object.entries(sort).find(([id]) => id.startsWith("facts-"));
  const factsResult = vocab ? detectFacts(sortNotes, { now, vocab, answer: factsAnswer?.[1], answers: factAnswers, taken: sortResult.spans }) : { find: null, lines: [], items: [], open: [], notSorted: [] };
  if (factsAnswer && (!factsResult.find || factsResult.find.id !== factsAnswer[0])) throw new Error(`no sort find ${factsAnswer[0]} in this folder: use an id from the dry run`);
  const sortFinds = factsResult.find ? [...sortResult.finds.filter((f) => f.kind === "series" || f.kind === "catalog"), factsResult.find, ...sortResult.finds.filter((f) => f.kind === "bucket" || f.kind === "team")] : sortResult.finds;
  const planFiles = [];
  const skip = (e, reason, extra = {}) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
    planFiles.push({ path: e.path, size: e.size, kind: e.md ? "note" : "file", outcome: "skip", reason, ...extra });
  };
  const bringLater = [];
  const store = (e, group, card, extra = {}) => {
    if (e.size > LIMITS.fileBytes) {
      bringLater.push(e.path);
      return skip(e, "overFileLimit", extra.wizard ? { wizard: extra.wizard } : {});
    }
    planFiles.push({ path: e.path, size: e.size, kind: "file", outcome: "store", group, card, ...extra });
  };
  const byPath = new Map(candidates.map((f) => [f.path, f]));
  const noteByPath = new Map(notes.map((n) => [n.path, n]));
  for (const e of entries) {
    if (e.agent) {
      skip(e, "agentFiles");
      continue;
    }
    const n = noteByPath.get(e.path);
    if (n) {
      const role = n.role ? { wizard: choiceId(n.role, roleOf.get(e.path).folder) } : {};
      planFiles.push({ path: e.path, size: e.size, kind: "note", outcome: "import", group: n.group, sections: n.sections, ...sortResult.spans.has(e.path) ? { sorted: sortResult.spans.get(e.path) } : {}, ...n.trust ? { trust: n.trust, ...n.trustBy ? { trustBy: n.trustBy } : {} } : {}, ...n.looksLike ? { looksLike: n.looksLike } : {}, ...n.parts ? { parts: n.parts.length } : {}, ...role });
      continue;
    }
    const r = roleOf.get(e.path);
    if (r) {
      const id = choiceId(r.role, r.folder);
      if (choose[id] === "files") store(e, "files", "folder", { wizard: id });
      else skip(e, choose[id] === "later" ? "later" : ROLE_REASON[r.role], { role: r.role, wizard: id });
      continue;
    }
    const f = byPath.get(e.path);
    const link = f.link;
    if (f.class === "code") skip(e, "code");
    else if (link && link.kind !== "mention") store(e, noteGroup.get(link.notes[0]) ?? "notes", "none", { class: f.class, link });
    else if (setOf.has(e.path)) store(e, "datasets", "set", { class: f.class, set: setOf.get(e.path), ...link ? { link } : {} });
    else store(e, "files", f.class === "attachmentsFolder" && isImage(e.path) ? "folder" : "file", { class: f.class, ...link ? { link } : {} });
  }
  const storedFiles = planFiles.filter((f) => f.kind === "file" && f.outcome === "store");
  const entryOf = new Map(entries.map((e) => [e.path, e]));
  const outside = look && home ? findOutside(
    notes.map((n) => ({ path: n.path, group: n.group, frontmatter: n.fm ?? {}, links: entryOf.get(n.path)?.split?.links ?? [] })),
    { root, home, look, answer: outsideAnswer, names: storedFiles.map((f) => f.path.slice(f.path.lastIndexOf("/") + 1).toLowerCase()) }
  ) : null;
  const brought = outside?.answer === "bring" ? outside.items : [];
  const storedCount = storedFiles.length + brought.length;
  const folderBytes = storedFiles.reduce((a, f) => a + f.size, 0);
  const storedBytes = folderBytes + brought.reduce((a, f) => a + f.size, 0);
  const problems = [];
  if (storedCount > LIMITS.importFiles) problems.push(`${storedCount} files to store is over the limit of ${LIMITS.importFiles} files per import`);
  if (storedBytes > LIMITS.importBytes) problems.push(`${storedBytes} bytes to store is over the limit of ${LIMITS.importBytes} bytes (10 GiB) per import`);
  const limits = { perFileBytes: LIMITS.fileBytes, importBytes: LIMITS.importBytes, importFiles: LIMITS.importFiles, storedFiles: storedCount, storedBytes, overFileLimit: bringLater.length, bringLater, ok: problems.length === 0, problems };
  const evidence = { ...buildEvidence(notes, candidates, { depth }), synthetic, links };
  const secrets = {};
  let redactedNotes = 0;
  for (const n of notes) {
    const removed = n.secretHits.filter((h) => h.removed);
    for (const h of removed) count(secrets, h.type);
    if (removed.length) redactedNotes++;
  }
  const docs = notes.flatMap((n) => {
    const base = { ...n.date ? { date: n.date } : {}, ...n.trust ? { trust: n.trust } : {}, group: n.group, ...n.group === "reference" ? { searchable: false } : {} };
    if (!n.parts) return [{ path: n.path, text: n.text, ...base, ...n.keep.length ? { keep: n.keep } : {} }];
    const kept = new Set(n.keep);
    return n.parts.map((p) => {
      const keep = kept.size ? hitsOf_(p.text, p.path).filter((h) => kept.has(h.hash)).map((h) => h.hash) : [];
      return { path: p.path, text: p.text, ...base, ...keep.length ? { keep } : {} };
    });
  });
  const sections = notes.reduce((a, n) => a + n.sections, 0);
  const skippedTotal = Object.values(skipped).reduce((a, n) => a + n, 0);
  const groups = {};
  for (const f of planFiles) {
    if (f.outcome === "skip") continue;
    const g = groups[f.group] ??= { notes: 0, sections: 0, files: 0, bytes: 0 };
    if (f.kind === "note") {
      g.notes++;
      g.sections += f.sections;
    } else {
      g.files++;
      g.bytes += f.size;
    }
  }
  const accounting = {
    files: seen,
    imported: notes.length,
    stored: storedFiles.length,
    skipped: { ...skipped },
    skippedTotal,
    hiddenSkipped: hidden,
    balanced: notes.length + storedFiles.length + skippedTotal === seen
  };
  const plan = {
    totals: { notes: notes.length, docs: docs.length, sections, filesStored: storedFiles.length, bytesStored: folderBytes, skipped: skippedTotal, split: notes.filter((n) => n.parts).length, untrusted: notes.filter((n) => n.trust).length, untrustedAuto: notes.filter((n) => n.trustBy).length, looksLikeRole: notes.filter((n) => n.looksLike).length },
    groups,
    wizard,
    limits,
    sort: sortFinds,
    notSorted: [...sortResult.notSorted, ...factsResult.notSorted],
    // One line per fact (bank, card and government numbers masked); the values to write stay in `facts`.
    facts: factsResult.lines,
    // Passwords the secret review removes (answered remove): the summary points to a password manager.
    passwords: hits.filter((h) => isPasswordHit(h) && h.decision === "remove").length,
    files: planFiles.sort((a, b) => a.path < b.path ? -1 : 1)
  };
  return {
    root,
    docs,
    sections,
    folders,
    // The dated rows of the answered-yes series: sent with the run, never part of the plan.
    series: sortResult.series,
    catalogs: sortResult.catalogs,
    // The facts to write (with values) and the open ones a preview may ask about: never part of the plan.
    facts: { items: factsResult.items, open: factsResult.open },
    skipped,
    secrets,
    redactedNotes,
    evidence,
    hits,
    accounting,
    plan,
    wizard,
    limits,
    agentFiles: planFiles.filter((f) => f.reason === "agentFiles").map((f) => f.path),
    outside,
    obsidian: hasObsidian,
    undated: notes.filter((n) => !n.date).length
  };
}

// ../../packages/import/src/import-questions.json
var import_questions_default = {
  sort: {
    title: "Sort it",
    intro: "Some notes hold data with a regular shape: readings with dates, a diary of meals, a list of what is in the cupboard. As note text, your agent can find a line in it but cannot reliably add the lines up, chart them or filter them. Sorting lets it. Nothing is copied, your folder is never changed, and each answer is undone with the import.",
    learn: "import.sort"
  },
  pointer: {
    one: "{name}: 1 dated row moved to the series {series}{range}. Ask for the series to see it.",
    many: "{name}: {rows} dated rows moved to the series {series}{range}. Ask for the series to see them."
  },
  pointerList: {
    one: "{name}: 1 item moved to the catalog {catalog}. Ask what is in the catalog to see it.",
    many: "{name}: {rows} items moved to the catalog {catalog}. Ask what is in the catalog to see them."
  },
  heldPrivate: {
    one: "1 note stayed private because it was already imported, so it was not copied to the team. To put it in the team space, undo the earlier import, then import again and answer yes for the team.",
    many: "{n} notes stayed private because they were already imported, so they were not copied to the team. To put them in the team space, undo the earlier import, then import again and answer yes for the team."
  },
  questions: [
    {
      id: "sort.series",
      question: "Keep dated readings or entries as a series?",
      ask: "{rows} {what} “{name}”{unit} in {notes} note(s){range}. Keep them as a series?",
      default: "yes",
      defaultNote: "A short or patchy log, and a plan in a project note, start as no. The plan shows the answer for each one.",
      options: [
        {
          answer: "yes",
          label: "Keep them as a series",
          gain: "Your agent answers “what was my weight in March?”, averages and lows from the numbers themselves. You keep adding by telling it, and an app can feed the same series later. A reading written down twice for the same day counts once.",
          lose: "The rows are no longer part of the note, so you ask for them by the series, not by looking for words in your notes. The note keeps the rest of its words and says where the rows went. A comment beside a reading stays with that reading."
        },
        {
          answer: "no",
          label: "Keep them as note text",
          gain: "The note stays exactly as you wrote it.",
          lose: "No reliable totals, averages or ranges: your agent can miss or misread rows. New readings you log later can start a series, but these stay as text."
        }
      ],
      learn: "import.sort.series"
    },
    {
      id: "sort.catalog",
      question: "Keep a list of things as a catalog?",
      ask: "List “{name}”: {rows} items in {notes} note(s){locations}. Keep it as a catalog?",
      default: "yes",
      defaultNote: "A list with no places or clear columns starts as no. The plan shows the answer for each one.",
      options: [
        {
          answer: "yes",
          label: "Keep it as a catalog",
          gain: "Each item is one thing with its own details (quantity, place, expiry). Your agent answers “do I have rice?” or “what is in the freezer?” and changes one item when you say you used it up. Each item keeps its history.",
          lose: "The rows are no longer part of the note, which says where they went. A catalog shows what is there now; it is not a dated diary."
        },
        {
          answer: "no",
          label: "Keep it as note text",
          gain: "The list stays as you wrote it.",
          lose: "Your agent cannot filter it or keep it current: “I bought rice” becomes a new note beside the old list."
        }
      ],
      learn: "import.sort.catalog"
    },
    {
      id: "sort.facts",
      question: "Save the facts found in your notes?",
      ask: "{rows} fact(s) about {things} thing(s) in {notes} note(s){example}{open}. Save them as facts?",
      default: "yes",
      defaultNote: "Facts are found only in your own notes: identifiers such as a VIN, a serial or a policy number, and what a note declares about the same thing. A value whose owner isn't clear is asked about, not guessed.",
      options: [
        {
          answer: "yes",
          label: "Save them",
          gain: "Ask for a VIN, plate or policy number and get the exact value, with the note and line it came from. Bank, card and government numbers stay in your own Personal bucket, never a team's.",
          lose: "Nothing. Undo removes the facts on their own and leaves your notes."
        },
        {
          answer: "no",
          label: "Leave them in the notes",
          gain: "Nothing extra is saved.",
          lose: "Exact values are found only by searching the note text."
        }
      ],
      learn: "import.sort.facts"
    },
    {
      id: "sort.bucket",
      question: "Give a group of notes its own bucket?",
      ask: "“{name}”: {notes} notes and {files} files. Give them their own bucket?",
      default: "yes",
      options: [
        {
          answer: "yes",
          label: "Its own bucket",
          gain: "The notes and files sit apart, with their own purpose, so agents file new things there. You can give an agent access to this bucket and not the rest, and it can be moved into a team space later.",
          lose: "One more bucket to look after. Your agents still find everything in every bucket they can read."
        },
        {
          answer: "no",
          label: "Keep them with everything else",
          gain: "One place for everything.",
          lose: "No separate access or purpose for them. Moving them later is one note at a time."
        }
      ],
      learn: "import.sort.bucket"
    },
    {
      id: "sort.team-space",
      question: "Put shared checklists in your team space?",
      ask: "{notes} checklist(s){names}{destination}. Put them in the team space?",
      default: "no",
      options: [
        {
          answer: "yes",
          label: "Put them in the team space",
          gain: "Everyone who can read that bucket, and their agents, sees and updates the same list, so there is one list instead of one per person.",
          lose: "They are no longer private. Who reads and writes them is set by the bucket, and your private space keeps no copy."
        },
        {
          answer: "no",
          label: "Keep them private",
          gain: "Only you and your agents see them.",
          lose: "Others cannot see or change them. Sharing later means moving each note."
        }
      ],
      learn: "import.sort.team-space"
    },
    {
      id: "secrets",
      question: "A note holds what looks like a password or a key. Remove it, or keep the note as written?",
      default: "remove",
      defaultNote: "Nothing is sent until you have answered.",
      options: [
        {
          answer: "remove",
          label: "Remove the value, keep the note",
          gain: "The value never leaves your computer. The rest of the note comes in.",
          lose: "If it was not a secret (part of a link, say), that piece is missing from the imported note. Your folder still has it."
        },
        {
          answer: "keep",
          label: "It is not a secret: keep it as written",
          gain: "The note comes in complete.",
          lose: "If it was a real secret, it is now stored in your memory, where your agents can read it."
        }
      ],
      learn: "import.secrets"
    },
    {
      id: "extractions",
      question: "A folder holds many notes a tool made from other content. Bring them in as sources, or leave them out?",
      default: "sources",
      options: [
        {
          answer: "sources",
          label: "Bring them in as sources",
          gain: "Your agent can answer from them, knows they are not your own words, and you can undo them as a group without touching your notes.",
          lose: "There is much more for a search to go through, and they use room in your space."
        },
        {
          answer: "leave",
          label: "Leave them out",
          gain: "Your own notes are not crowded by them, and they use no room.",
          lose: "Your agent cannot answer from them. You can import them later."
        }
      ],
      learn: "import.extractions"
    },
    {
      id: "work-folders",
      question: "A folder looks like work. Should it go in your Personal space?",
      default: "include",
      options: [
        {
          answer: "include",
          label: "Bring it into Personal",
          gain: "Everything is in one place and your agent can answer from it.",
          lose: "Work material is then in your personal memory. Check what your work allows."
        },
        {
          answer: "leave",
          label: "Leave it out",
          gain: "Work stays out of your personal memory.",
          lose: "Your agent cannot answer from it. You can import it later."
        }
      ],
      learn: "import.work-folders"
    },
    {
      id: "undated-notes",
      question: "Some notes have no date that can be trusted. Import them without one?",
      default: "undated",
      options: [
        {
          answer: "undated",
          label: "Import them without a date",
          gain: "They come in now and your agent can answer from them.",
          lose: "Your agent cannot tell when they were written, or which of two is newer."
        },
        {
          answer: "leave",
          label: "Leave their folder out and add dates first",
          gain: "When you import them later, their dates come with them.",
          lose: "They are not in your memory until you add the dates and import them."
        }
      ],
      learn: "import.undated-notes"
    },
    {
      id: "not-notes",
      question: "A folder does not look like notes. What should happen to it?",
      default: "skip",
      defaultNote: "The plan shows the usual answer for each folder.",
      options: [
        {
          answer: "skip",
          label: "Leave it out",
          gain: "Your memory holds notes, not tooling and generated pages.",
          lose: "Your agent cannot answer from anything in it."
        },
        {
          answer: "files",
          label: "Store it as files",
          gain: "The files are kept and you can get them back.",
          lose: "They use room, and your agent does not read them as notes."
        },
        {
          answer: "notes",
          label: "Read it as notes",
          gain: "Your agent can answer from the text, including README files.",
          lose: "It can crowd your own notes when your agent looks things up."
        },
        {
          answer: "later",
          label: "Decide later",
          gain: "Nothing is decided now, and the summary reminds you of it.",
          lose: "It is not in your memory until you import it."
        }
      ],
      learn: "import.not-notes"
    },
    {
      id: "outside-files",
      question: "Some notes link to files outside this folder. Bring those files in too?",
      default: "leave",
      defaultNote: "Nothing outside the folder is read or sent unless you answer bring.",
      options: [
        {
          answer: "bring",
          label: "Bring them in with their notes",
          gain: "Each note links to its file, and you can get the file back from Memcastle. A recording comes in as a file, and the note you already have stays its transcript, so nothing is transcribed again.",
          lose: "They use room in your space. Some files are named and left out: missing ones, two files with the same name, and the recordings of a note that points to more than one (a note keeps one recording, so point it to the joined file and run again)."
        },
        {
          answer: "leave",
          label: "Leave them where they are",
          gain: "Nothing outside this folder is read or sent.",
          lose: "The notes still name the files, but you can't get them back from Memcastle. Running the import again with bring adds them and links them to these notes."
        }
      ],
      learn: "import.files"
    }
  ],
  facts: {
    open: ", {n} whose owner isn't clear",
    openHelp: "Say whose each one is with --fact <id>=<name>, or --fact <id>=no to leave it out. --preview can suggest owners first.",
    suggest: "{n} line(s) whose owner isn't clear go to Memcastle for a suggestion: only those lines, their headings and the note's title. Nothing is saved until you write, and you can change any suggestion with --fact.",
    capped: "Owner suggestions: up to {cap} per import; {n} more are yours to answer with --fact.",
    conflict: "had two different values, or one value for two things",
    person: "are about a person, not a thing (saved as facts in a later version)"
  },
  passwords: {
    one: "1 password is left out of the import. Keep passwords in a password or secrets manager, not in your notes or your memory.",
    many: "{n} passwords are left out of the import. Keep passwords in a password or secrets manager, not in your notes or your memory."
  }
};

// ../../packages/import/src/questions.ts
var IMPORT_QUESTIONS = import_questions_default.questions;
var SORT_HEADING = import_questions_default.sort;
var SORT_QUESTION = {
  series: "sort.series",
  catalog: "sort.catalog",
  facts: "sort.facts",
  bucket: "sort.bucket",
  team: "sort.team-space"
};
var heldPrivateLine = (n) => n === 1 ? import_questions_default.heldPrivate.one : import_questions_default.heldPrivate.many.replace("{n}", String(n));
var passwordsLine = (n) => n <= 0 ? "" : n === 1 ? import_questions_default.passwords.one : import_questions_default.passwords.many.replace("{n}", String(n));
var FACTS_TEXT = import_questions_default.facts;
var fill = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
var factsSuggestLine = (n) => fill(import_questions_default.facts.suggest, { n });
var factsCappedLine = (cap, n) => fill(import_questions_default.facts.capped, { cap, n });
function factLines(lines) {
  if (!lines.length) return [];
  const out = ["Facts (answer an open one with --fact <id>=<name>, or --fact <id>=no):"];
  for (const l of lines) {
    const owner = l.owner ?? "?";
    const where = `${l.path}:${l.line}`;
    const state = l.status === "yes" ? `→ ${l.catalog}${l.by && l.by !== "rule" ? ` (${l.by === "model" ? "suggested" : "yours"})` : ""}` : l.status;
    out.push(`  ${l.id}  ${owner}: ${l.attribute.replace(/_/g, " ")} ${l.shown}  ${state}  ${where}`);
  }
  if (lines.some((l) => l.status === "open")) out.push(`  ${import_questions_default.facts.openHelp}`);
  return out;
}
function askedQuestion(id, url) {
  const q = IMPORT_QUESTIONS.find((x) => x.id === id);
  return { question: q.question, default: q.default, options: q.options, learn: url(q.learn) };
}
function askedLines(q) {
  return [`  ${q.question}`, ...q.options.map((o) => `    ${o.answer}: ${o.label}. Gain: ${o.gain} Lose: ${o.lose}`), `  learn: ${q.learn}`];
}
function sortQuestion(kind) {
  return IMPORT_QUESTIONS.find((q) => q.id === SORT_QUESTION[kind]);
}
var noteName = (path) => path.slice(path.lastIndexOf("/") + 1).replace(/\.(md|markdown)$/i, "");
function askLine(f) {
  const values = {
    rows: String(f.rows),
    what: f.shape === "readings" ? "readings" : "entries",
    name: f.name,
    unit: f.unit ? ` (${f.unit})` : "",
    notes: String(f.notes),
    files: String(f.files ?? 0),
    range: (f.dates ? `, ${f.dates[0]} → ${f.dates[1]}` : "") + (f.already ? `, ${f.already} more written twice` : ""),
    locations: f.locations ? ` (${f.locations.join(", ")})` : "",
    names: f.kind === "team" ? ` (${f.paths.map(noteName).join(", ")})` : "",
    destination: f.kind !== "team" ? "" : f.destination ? ` → ${f.destination}` : ", which team? (--team <space>/<bucket>)",
    things: String(f.things ?? 0),
    example: f.example ? ` (such as ${f.example})` : "",
    open: f.open ? fill(import_questions_default.facts.open, { n: f.open }) : ""
  };
  return sortQuestion(f.kind).ask.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? "");
}
var NOT_SORTED_KIND = { readings: "set(s) of readings", logs: "log(s)", inventories: "list(s)", facts: "fact(s)" };
var NOT_SORTED_WHY = {
  under90: "looked like data, but too many lines did not fit",
  repeatedNames: "repeated the same names, like a history rather than a list of things",
  conflict: import_questions_default.facts.conflict,
  person: import_questions_default.facts.person
};
function sortBlock(finds, notSorted, url) {
  if (!finds.length && !notSorted.length) return null;
  return {
    title: SORT_HEADING.title,
    intro: SORT_HEADING.intro,
    learn: url(SORT_HEADING.learn),
    items: finds.map((f) => ({ id: f.id, kind: f.kind, line: askLine(f), answer: f.answer, learn: url(f.learn) })),
    answers: [...new Set(finds.map((f) => f.kind))].map((kind) => {
      const q = sortQuestion(kind);
      return { kind, question: q.question, learn: url(q.learn), options: q.options };
    }),
    notSorted: notSorted.map(
      (n) => `Not sorted: ${n.blocks} ${NOT_SORTED_KIND[n.kind] ?? "checklist(s)"} ${NOT_SORTED_WHY[n.reason] ?? "were too small to be worth sorting"}, so they stay as notes.`
    )
  };
}
function sortBlockLines(b) {
  if (!b) return [];
  const out = [];
  if (b.items.length) {
    out.push(`${b.title} (each one is yes or no; answer with --sort <id>=<yes|no>):`);
    out.push(`  Learn more: ${b.learn}`);
    for (const i of b.items) out.push(`  ${i.id}  ${i.line} Now: ${i.answer}.  ${i.learn}`);
    out.push("What each answer means:");
    for (const a of b.answers) {
      out.push(`  ${a.question}`);
      for (const o of a.options) out.push(`    ${o.answer}: ${o.label}. Gain: ${o.gain} Lose: ${o.lose}`);
    }
  }
  out.push(...b.notSorted.map((l) => `  ${l}`));
  return out;
}

// src/brain/builtins.ts
var BUILTIN_ATTRIBUTES = [
  { id: "color", cardinality: "one", valueType: "text", synonyms: ["colour", "paint color", "paint colour"] },
  { id: "shoe_size", cardinality: "one", valueType: "text", synonyms: ["shoe size", "shoes", "shoe"] },
  { id: "clothing_size", cardinality: "one", valueType: "text", synonyms: ["clothing size", "clothes size", "shirt size"] },
  { id: "birthday", cardinality: "one", valueType: "date", synonyms: ["birth date", "date of birth", "dob", "born"] },
  { id: "age", cardinality: "one", valueType: "number", synonyms: ["years old"] },
  { id: "allergy", cardinality: "many", valueType: "text", synonyms: ["allergies", "allergic to", "allergic"] },
  { id: "medication", cardinality: "many", valueType: "text", synonyms: ["medications", "medicine", "meds", "takes"] },
  { id: "condition", cardinality: "many", valueType: "text", synonyms: ["diagnosis", "medical condition"] },
  { id: "blood_type", cardinality: "one", valueType: "text", synonyms: ["blood group", "blood type"] },
  { id: "doctor", cardinality: "one", valueType: "entity", synonyms: ["gp", "physician", "pediatrician", "paediatrician"] },
  { id: "dentist", cardinality: "one", valueType: "entity", synonyms: ["dental"] },
  { id: "school", cardinality: "one", valueType: "entity", synonyms: ["attends", "goes to school", "school name"], typicalDays: 365 },
  { id: "grade", cardinality: "one", valueType: "text", synonyms: ["class", "school year"], kindSynonyms: { kinds: ["person"], words: ["year"] }, typicalDays: 365 },
  { id: "teacher", cardinality: "one", valueType: "entity", synonyms: ["homeroom teacher"], typicalDays: 365 },
  { id: "works_at", cardinality: "many", valueType: "entity", synonyms: ["employer", "job", "works for", "company"] },
  { id: "works_on", cardinality: "many", valueType: "entity", synonyms: ["project", "working on"], typicalDays: 180 },
  { id: "role", cardinality: "one", valueType: "text", synonyms: ["job title", "title", "position"] },
  { id: "lives_at", cardinality: "one", valueType: "entity", synonyms: ["address", "home", "lives in", "residence"] },
  { id: "phone", cardinality: "many", valueType: "text", synonyms: ["phone number", "mobile", "cell"] },
  { id: "email", cardinality: "many", valueType: "text", synonyms: ["email address", "e-mail"] },
  { id: "married_to", cardinality: "one", valueType: "entity", synonyms: ["spouse", "husband", "wife", "partner"] },
  { id: "parent_of", cardinality: "many", valueType: "entity", synonyms: ["child", "children", "son", "daughter", "kid"] },
  { id: "sibling_of", cardinality: "many", valueType: "entity", synonyms: ["brother", "sister", "sibling"] },
  { id: "owns", cardinality: "many", valueType: "entity", synonyms: ["has", "owner of"] },
  { id: "pet", cardinality: "many", valueType: "entity", synonyms: ["pets", "dog", "cat"] },
  { id: "breed", cardinality: "one", valueType: "text", synonyms: ["dog breed", "cat breed"] },
  { id: "vet", cardinality: "one", valueType: "entity", synonyms: ["veterinarian"] },
  { id: "make", cardinality: "one", valueType: "text", synonyms: ["brand", "manufacturer"] },
  { id: "model", cardinality: "one", valueType: "text", synonyms: ["model name"] },
  { id: "plate", cardinality: "one", valueType: "text", synonyms: ["license plate", "licence plate", "registration", "number plate"] },
  { id: "insurance", cardinality: "one", valueType: "text", synonyms: ["insurer", "insurance provider", "policy"] },
  { id: "favorite_food", cardinality: "many", valueType: "text", synonyms: ["favourite food", "likes to eat", "favorite meal"] },
  { id: "dislikes", cardinality: "many", valueType: "text", synonyms: ["doesn't like", "does not like", "hates"] },
  { id: "favorite_color", cardinality: "one", valueType: "text", synonyms: ["favourite colour", "favorite colour", "favourite color"] },
  { id: "hobby", cardinality: "many", valueType: "text", synonyms: ["hobbies", "interest", "activity", "sport"] },
  { id: "diet", cardinality: "many", valueType: "text", synonyms: ["dietary", "vegetarian", "vegan", "diet restriction"] },
  { id: "bedtime", cardinality: "one", valueType: "text", synonyms: ["bed time", "goes to bed"] },
  { id: "nickname", cardinality: "many", valueType: "text", synonyms: ["also called", "goes by"] },
  { id: "location", cardinality: "one", valueType: "entity", synonyms: ["located at", "kept in", "stored in", "where"] },
  { id: "staying_at", cardinality: "one", valueType: "entity", synonyms: ["staying with", "visiting"], typicalDays: 30 },
  { id: "trip", cardinality: "many", valueType: "entity", synonyms: ["travelling to", "traveling to", "vacation"], typicalDays: 30 },
  { id: "appointment", cardinality: "many", valueType: "text", synonyms: ["appt", "booking"], typicalDays: 1 },
  // Identifiers: printed on a thing or its paperwork; one value per thing.
  { id: "vin", cardinality: "one", valueType: "text", synonyms: ["vehicle identification number", "vin number", "vin no", "chassis number"] },
  { id: "serial_number", cardinality: "one", valueType: "text", synonyms: ["serial", "serial no", "s n", "sn"] },
  { id: "model_number", cardinality: "one", valueType: "text", synonyms: ["model no", "part number", "part no"] },
  { id: "model_year", cardinality: "one", valueType: "number", synonyms: ["model year", "year made", "year built", "build year"], kindSynonyms: { kinds: ["thing"], words: ["year"] } },
  { id: "odometer", cardinality: "one", valueType: "number", synonyms: ["mileage", "odometer reading", "kilometres", "kilometers", "km"] },
  { id: "policy_number", cardinality: "one", valueType: "text", synonyms: ["policy no", "policy id", "insurance policy number"] },
  { id: "member_number", cardinality: "one", valueType: "text", synonyms: ["membership number", "member id", "member no", "membership no", "membership id", "loyalty number", "customer number"] },
  { id: "account_number", cardinality: "one", valueType: "text", synonyms: ["bank account number", "account no", "acct number", "acct no"] },
  { id: "routing_number", cardinality: "one", valueType: "text", synonyms: ["routing no", "transit number", "aba number", "sort code"] },
  { id: "card_number", cardinality: "one", valueType: "text", synonyms: ["credit card number", "debit card number", "card no"] },
  { id: "order_number", cardinality: "one", valueType: "text", synonyms: ["order no", "order id"] },
  { id: "confirmation_number", cardinality: "one", valueType: "text", synonyms: ["confirmation no", "confirmation code", "booking reference", "booking number", "reservation number"] },
  // Government ids: saved in full as private facts (fact-sheet.md, the owner's answer 4).
  { id: "passport_number", cardinality: "one", valueType: "text", synonyms: ["passport no"] },
  { id: "licence_number", cardinality: "one", valueType: "text", synonyms: ["driver's licence number", "driver's license number", "drivers licence number", "drivers license number", "license number", "licence no", "license no"] },
  { id: "health_card_number", cardinality: "one", valueType: "text", synonyms: ["health card", "health card no", "health number", "ohip number"] },
  { id: "sin", cardinality: "one", valueType: "text", synonyms: ["social insurance number", "sin number", "ssn", "social security number"] },
  // A person's properties.
  { id: "eye_color", cardinality: "one", valueType: "text", synonyms: ["eye colour", "eyes"] },
  { id: "hair_color", cardinality: "one", valueType: "text", synonyms: ["hair colour", "hair"] },
  { id: "height", cardinality: "one", valueType: "text", synonyms: ["how tall", "tall"] }
];
var BUILTIN = new Map(BUILTIN_ATTRIBUTES.map((a) => [a.id, a]));
function norm2(s) {
  return s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}' -]+/gu, " ").replace(/\s+/g, " ").trim();
}
function builtinByLabel(label2, kind = null) {
  const l = norm2(label2);
  return BUILTIN.get(l.replace(/[ -]+/g, "_")) ?? BUILTIN_ATTRIBUTES.find((a) => a.synonyms.includes(l)) ?? (kind ? BUILTIN_ATTRIBUTES.find((a) => a.kindSynonyms?.kinds.includes(kind) && a.kindSynonyms.words.includes(l)) : void 0);
}

// ../../packages/hub-shield/src/detectors.ts
var PLACEHOLDER = /^(?:x{3,}|X{3,}|\*{3,}|\.{3,}|<[^>]*>|\{\{[^}]*\}\}|\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|%[A-Za-z_][A-Za-z0-9_]*%|redacted|null|undefined|none|true|false|example|changeme|placeholder|your[-_]?\w*|string|number|boolean|required|optional|hidden|empty)$/i;
function isPlaceholder(value) {
  if (!value) return true;
  if (PLACEHOLDER.test(value)) return true;
  return value.includes("[REDACTED");
}
function regexDetector({ type, re, group, accept }) {
  const flags = re.flags.includes("d") ? re.flags : `${re.flags}d`;
  const source = new RegExp(re.source, flags.includes("g") ? flags : `${flags}g`);
  return {
    type,
    find(text) {
      const spans = [];
      const rx = new RegExp(source);
      for (let m = rx.exec(text); m; m = rx.exec(text)) {
        if (m[0].length === 0) {
          rx.lastIndex += 1;
          continue;
        }
        const range = group ? m.indices?.[group] : m.indices?.[0];
        if (!range) continue;
        const value = text.slice(range[0], range[1]);
        if (accept && !accept(value)) continue;
        spans.push({ start: range[0], end: range[1] });
      }
      return spans;
    }
  };
}
var hasClasses = (value, min) => [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length >= min;
var AWS_KEY_ID = /\b(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}\b/g;
var AWS_SECRET_CANDIDATE = /(?<![A-Za-z0-9/+])[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+=])/g;
var AWS_PAIR_WINDOW = 200;
var awsSecretNearKeyId = {
  type: "aws_secret_key",
  find(text) {
    const spans = [];
    for (const id of text.matchAll(AWS_KEY_ID)) {
      const idStart = id.index ?? 0;
      const from = Math.max(0, idStart - AWS_PAIR_WINDOW);
      const to = Math.min(text.length, idStart + id[0].length + AWS_PAIR_WINDOW);
      const window = text.slice(from, to);
      for (const c of window.matchAll(AWS_SECRET_CANDIDATE)) {
        if (!hasClasses(c[0], 3)) continue;
        const start = from + (c.index ?? 0);
        spans.push({ start, end: start + c[0].length });
      }
    }
    return spans;
  }
};
var SECRET_KEYWORDS = [
  "password",
  "passwd",
  "passphrase",
  "pwd",
  "secret",
  "client[_-]?secret",
  "secret[_-]?key",
  "api[_-]?key",
  "access[_-]?key",
  "access[_-]?token",
  "auth[_-]?token",
  "refresh[_-]?token",
  "id[_-]?token",
  "session[_-]?token",
  "bearer[_-]?token",
  "private[_-]?key",
  "token"
].join("|");
var CAMEL_SECRET_KEYS = "apiKey|accessKey|accessToken|authToken|refreshToken|idToken|sessionToken|clientSecret|secretKey|privateKey";
var SECRET_ASSIGNMENT = new RegExp(
  `(?<![A-Za-z0-9])(?:(?:[A-Za-z0-9]{1,32}[_-]){0,6}(?:${SECRET_KEYWORDS})(?:[_-][A-Za-z0-9]{1,32}){0,6}|${CAMEL_SECRET_KEYS})["']?\\s*[:=](?![=>])\\s*["']?([^\\s"'\`,;&(){}\\[\\]<>]+)`,
  "gi"
);
function acceptAssignedValue(value) {
  if (value.length < 6 || isPlaceholder(value)) return false;
  if (/^[A-Za-z]+$/.test(value)) return false;
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(value)) return false;
  if (/^(?:process\.env|env|import\.meta\.env|secrets|vars)\b/i.test(value)) return false;
  return true;
}
var CONNECTION_STRING = /\b[a-z][a-z0-9+.-]{0,31}:\/\/[^\s:/@?#"'<>]{1,256}:([^\s@/?#"'<>]+)@[^\s/?#"'<>]+/gi;
var DETECTORS = [
  regexDetector({
    type: "private_key",
    re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----|$)/g
  }),
  regexDetector({ type: "aws_access_key", re: AWS_KEY_ID }),
  regexDetector({
    type: "aws_secret_key",
    re: /aws_?secret_?(?:access_?)?key["']?\s*[:=]\s*["']?([A-Za-z0-9/+]{40})(?![A-Za-z0-9/+])/gi,
    group: 1
  }),
  awsSecretNearKeyId,
  regexDetector({ type: "github_token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g }),
  regexDetector({ type: "github_token", re: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g }),
  regexDetector({
    type: "slack_webhook",
    re: /https:\/\/hooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9/+_-]{20,}/g
  }),
  regexDetector({ type: "slack_token", re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/g }),
  regexDetector({ type: "stripe_key", re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g }),
  regexDetector({ type: "anthropic_key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g }),
  regexDetector({ type: "openai_key", re: /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}/g }),
  regexDetector({
    type: "openai_key",
    re: /\bsk-[A-Za-z0-9]{32,}\b/g,
    accept: (v) => /[0-9]/.test(v)
  }),
  regexDetector({ type: "google_api_key", re: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g }),
  regexDetector({ type: "notion_token", re: /\bsecret_[A-Za-z0-9]{43}\b/g }),
  regexDetector({ type: "notion_token", re: /\bntn_[A-Za-z0-9]{40,}\b/g }),
  regexDetector({ type: "cloudflare_token", re: /\bcf(?:ut|at|k)_[A-Za-z0-9_-]{30,}/g }),
  regexDetector({
    type: "doppler_token",
    re: /\bdp\.(?:st|pt|sa|ct|scim|audit)\.[A-Za-z0-9._-]{14,}[A-Za-z0-9_-]/g
  }),
  regexDetector({
    type: "memcastle_token",
    re: /\bmc_(?:pat_[a-z0-9]{8}_[A-Za-z0-9_-]{43}|run_[A-Za-z0-9_-]{32,})(?![A-Za-z0-9_-])/g
  }),
  regexDetector({ type: "pulumi_token", re: /\bpul-[0-9a-f]{40}\b/g }),
  regexDetector({
    type: "azure_storage_key",
    re: /AccountKey=([A-Za-z0-9+/]{40,}={0,2})/g,
    group: 1
  }),
  regexDetector({
    type: "jwt",
    re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g
  }),
  regexDetector({
    type: "connection_string",
    re: CONNECTION_STRING,
    group: 1,
    accept: (v) => !isPlaceholder(v)
  }),
  regexDetector({
    type: "secret_assignment",
    re: SECRET_ASSIGNMENT,
    group: 1,
    accept: acceptAssignedValue
  })
];
function firstEndingAfter(sorted, pos) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = lo + hi >>> 1;
    if (sorted[mid].end <= pos) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function mergeFindings(accepted, type, spans) {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  for (const span of sorted) {
    if (span.end <= span.start) continue;
    const i = firstEndingAfter(accepted, span.start);
    if (i < accepted.length && accepted[i].start < span.end) continue;
    accepted.splice(i, 0, { type, start: span.start, end: span.end });
  }
}

// ../../packages/hub-shield/src/entropy.ts
var ENTROPY_MIN_LENGTH = 24;
var ENTROPY_MAX_LENGTH = 256;
var ENTROPY_THRESHOLD = 3.6;
var CANDIDATE = /[A-Za-z0-9+/=_-]{24,}/g;
var URL2 = /\b[a-z][a-z0-9+.-]{0,31}:\/\/[^\s"'<>`]+/gi;
var BARE_LINK = /\b(?:[a-z0-9][a-z0-9-]{0,62}\.){1,6}[a-z]{2,24}\/[^\s"'<>`]*/gi;
var DATA_IMAGE = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+/gi;
var ID_SEGMENT = /\/(?:folders|d|file|files|design|document|spreadsheets|presentation|forms|board|proto|embed|page|pages|u\/\d+)\/$/i;
var ID_PATH_TAIL = /\/(?:folders|d|file|files|design|document|spreadsheets|presentation|forms|board|proto|embed|page|pages)\/[A-Za-z0-9_-]{16,}\/?$/i;
var SECRET_CONTEXT = /(?:key|token|secret|passw|pwd|auth|credential|creds|bearer|signature|private)/i;
var CONTEXT_WINDOW = 40;
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var HEX = /^[0-9a-f]+$/i;
var BENIGN_PIECE = [
  /^$/,
  /^[0-9]+$/,
  /^[0-9a-f]+$/i,
  /^[a-z]+[0-9]{0,4}$/,
  /^[A-Z][a-z]+[0-9]{0,4}$/,
  /^[A-Z]{1,8}[0-9]{0,4}$/,
  /^[a-z]+(?:[A-Z][a-z]+)+[0-9]{0,4}$/,
  /^(?:[A-Z][a-z]+){2,}[0-9]{0,4}$/,
  /^v?[0-9]+(?:\.[0-9]+)*$/
];
function shannonEntropy(value) {
  if (!value) return 0;
  const counts = /* @__PURE__ */ new Map();
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let bits = 0;
  for (const n of counts.values()) {
    const p = n / value.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}
function charClasses(value) {
  return [/[a-z]/, /[A-Z]/, /[0-9]/, /[+/=_-]/].filter((re) => re.test(value)).length;
}
function isHighEntropyToken(token) {
  if (token.length < ENTROPY_MIN_LENGTH || token.length > ENTROPY_MAX_LENGTH) return false;
  if (UUID.test(token)) return false;
  if (HEX.test(token) && token.length <= 64) return false;
  if (token.split(/[-_/]/).every((piece) => BENIGN_PIECE.some((re) => re.test(piece)))) return false;
  if (!/[A-Za-z]/.test(token) || !/[0-9]/.test(token)) return false;
  const classes = charClasses(token);
  if (classes < 3 && !(token.length >= 32 && classes >= 2)) return false;
  return shannonEntropy(token) >= ENTROPY_THRESHOLD;
}
function excludedRanges(text) {
  const ranges = [];
  for (const re of [URL2, BARE_LINK, DATA_IMAGE]) {
    for (const m of text.matchAll(re)) {
      const start = m.index ?? 0;
      ranges.push({ start, end: start + m[0].length });
    }
  }
  return ranges.sort((a, b) => a.start - b.start);
}
function hasSecretContext(text, start) {
  const window = text.slice(Math.max(0, start - CONTEXT_WINDOW), start);
  return SECRET_CONTEXT.test(window.slice(window.lastIndexOf("\n") + 1));
}
function findHighEntropy(text) {
  const excluded = excludedRanges(text);
  let maxEnd = 0;
  let next = 0;
  const hits = [];
  for (const m of text.matchAll(CANDIDATE)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    while (next < excluded.length && excluded[next].start < end) {
      maxEnd = Math.max(maxEnd, excluded[next].end);
      next += 1;
    }
    if (maxEnd > start) continue;
    const token = m[0].replace(/^[=/+_-]+|[/+_-]+$/g, "");
    if (!isHighEntropyToken(token)) continue;
    const offset = m[0].indexOf(token);
    const tokenStart = start + offset;
    if (ID_PATH_TAIL.test(m[0]) || ID_SEGMENT.test(text.slice(Math.max(0, tokenStart - 12), tokenStart))) continue;
    hits.push({ start: tokenStart, end: tokenStart + token.length, keyword: hasSecretContext(text, tokenStart) });
  }
  return hits;
}

// ../../packages/hub-shield/src/rules.generated.ts
var GITLEAKS_GLOBAL_ALLOWLIST = {
  "regexes": [
    {
      "source": "^[tT][rR][uU][eE]|[fF][aA][lL][sS][eE]|[nN][uU][lL][lL]$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^(?:[aA]+|[bB]+|[cC]+|[dD]+|[eE]+|[fF]+|[gG]+|[hH]+|[iI]+|[jJ]+|[kK]+|[lL]+|[mM]+|[nN]+|[oO]+|[pP]+|[qQ]+|[rR]+|[sS]+|[tT]+|[uU]+|[vV]+|[wW]+|[xX]+|[yY]+|[zZ]+|\\*+|\\.+)$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^\\$(?:\\d+|{\\d+})$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^\\$(?:[A-Z_]+|[a-z_]+)$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^\\${(?:[A-Z_]+|[a-z_]+)}$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^\\{\\{[ \\t]*[\\w ().|]+[ \\t]*}}$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": `^\\$\\{\\{[ \\t]*(?:(?:env|github|secrets|vars)(?:\\.[A-Za-z]\\w+)+[\\w "'&./=|]*)[ \\t]*}}$`, // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^%(?:[A-Z_]+|[a-z_]+)%$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^%[+\\-# 0]?[bcdeEfFgGoOpqstTUvxX]$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^\\{\\d{0,2}}$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^@(?:[A-Z_]+|[a-z_]+)@$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^\/Users\/[A-Za-z0-9]+/[\\w .-/]+$", // gitleaks:allow
      "flags": ""
    },
    {
      "source": "^/(?:bin|etc|home|opt|tmp|usr|var)/[\\w ./-]+$", // gitleaks:allow
      "flags": ""
    }
  ],
  "stopwords": [
    "014df517-39d1-4453-b7b3-9930c563627c",
    "abcdefghijklmnopqrstuvwxyz"
  ]
};
var GITLEAKS_RULES = [
  {
    "id": "1password-secret-key",
    "description": "Uncovered a possible 1Password secret key, potentially compromising access to secrets in vaults.",
    "source": "\\bA3-[A-Z0-9]{6}-(?:(?:[A-Z0-9]{11})|(?:[A-Z0-9]{6}-[A-Z0-9]{5}))-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}\\b", // gitleaks:allow
    "flags": "",
    "keywords": [
      "a3-"
    ],
    "entropy": 3.8,
    "allowlists": []
  },
  {
    "id": "1password-service-account-token",
    "description": "Uncovered a possible 1Password service account token, potentially compromising access to secrets in vaults.",
    "source": "ops_eyJ[a-zA-Z0-9+/]{250,}={0,3}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "ops_"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "adafruit-api-key",
    "description": "Identified a potential Adafruit API Key, which could lead to unauthorized access to Adafruit services and sensitive data exposure.",
    "source": `[\\w.-]{0,50}?(?:[aA][dD][aA][fF][rR][uU][iI][tT])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9_-]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "adafruit"
    ],
    "allowlists": []
  },
  {
    "id": "adobe-client-id",
    "description": "Detected a pattern that resembles an Adobe OAuth Web Client ID, posing a risk of compromised Adobe integrations and data breaches.",
    "source": `[\\w.-]{0,50}?(?:[aA][dD][oO][bB][eE])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "adobe"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "adobe-client-secret",
    "description": "Discovered a potential Adobe Client Secret, which, if exposed, could allow unauthorized Adobe service access and data manipulation.",
    "source": `\\b(p8e-[A-Za-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "p8e-"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "age-secret-key",
    "description": "Discovered a potential Age encryption tool secret key, risking data decryption and unauthorized access to sensitive information.",
    "source": "AGE-SECRET-KEY-1[QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L]{58}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "age-secret-key-1"
    ],
    "allowlists": []
  },
  {
    "id": "airtable-api-key",
    "description": "Uncovered a possible Airtable API Key, potentially compromising database access and leading to data leakage or alteration.",
    "source": `[\\w.-]{0,50}?(?:[aA][iI][rR][tT][aA][bB][lL][eE])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{17})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "airtable"
    ],
    "allowlists": []
  },
  {
    "id": "airtable-personnal-access-token",
    "description": "Uncovered a possible Airtable Personal AccessToken, potentially compromising database access and leading to data leakage or alteration.",
    "source": "\\b(pat[A-Za-z0-9]{14}\\.[a-f0-9]{64})\\b", // gitleaks:allow
    "flags": "",
    "keywords": [
      "airtable"
    ],
    "allowlists": []
  },
  {
    "id": "algolia-api-key",
    "description": "Identified an Algolia API Key, which could result in unauthorized search operations and data exposure on Algolia-managed platforms.",
    "source": `[\\w.-]{0,50}?(?:[aA][lL][gG][oO][lL][iI][aA])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "algolia"
    ],
    "allowlists": []
  },
  {
    "id": "alibaba-access-key-id",
    "description": "Detected an Alibaba Cloud AccessKey ID, posing a risk of unauthorized cloud resource access and potential data compromise.",
    "source": `\\b(LTAI[A-Za-z0-9]{20})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "ltai"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "alibaba-secret-key",
    "description": "Discovered a potential Alibaba Cloud Secret Key, potentially allowing unauthorized operations and data access within Alibaba Cloud.",
    "source": `[\\w.-]{0,50}?(?:[aA][lL][iI][bB][aA][bB][aA])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{30})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "alibaba"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "artifactory-api-key",
    "description": "Detected an Artifactory api key, posing a risk unauthorized access to the central repository.",
    "source": "\\bAKCp[A-Za-z0-9]{69}\\b", // gitleaks:allow
    "flags": "",
    "keywords": [
      "akcp"
    ],
    "entropy": 4.5,
    "allowlists": []
  },
  {
    "id": "artifactory-reference-token",
    "description": "Detected an Artifactory reference token, posing a risk of impersonation and unauthorized access to the central repository.",
    "source": "\\bcmVmd[A-Za-z0-9]{59}\\b", // gitleaks:allow
    "flags": "",
    "keywords": [
      "cmvmd"
    ],
    "entropy": 4.5,
    "allowlists": []
  },
  {
    "id": "asana-client-id",
    "description": "Discovered a potential Asana Client ID, risking unauthorized access to Asana projects and sensitive task information.",
    "source": `[\\w.-]{0,50}?(?:[aA][sS][aA][nN][aA])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([0-9]{16})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "asana"
    ],
    "allowlists": []
  },
  {
    "id": "asana-client-secret",
    "description": "Identified an Asana Client Secret, which could lead to compromised project management integrity and unauthorized access.",
    "source": `[\\w.-]{0,50}?(?:[aA][sS][aA][nN][aA])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "asana"
    ],
    "allowlists": []
  },
  {
    "id": "atlassian-api-token",
    "description": "Detected an Atlassian API token, posing a threat to project management and collaboration tool security and data confidentiality.",
    "source": `[\\w.-]{0,50}?(?:(?:ATLASSIAN|[Aa]tlassian)|(?:CONFLUENCE|[Cc]onfluence)|(?:JIRA|[Jj]ira))(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{20}[A-Fa-f0-9]{4})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)|\\b([Aa][Tt][Aa][Tt][Tt]3[a-zA-ZA-Za-z0-9_\\-=]{186})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "atlassian",
      "confluence",
      "jira",
      "atatt3"
    ],
    "entropy": 3.5,
    "allowlists": []
  },
  {
    "id": "authress-service-client-access-key",
    "description": "Uncovered a possible Authress Service Client Access Key, which may compromise access control services and sensitive data.",
    "source": `\\b((?:sc|ext|scauth|authress)_[A-Za-z0-9]{5,30}\\.[A-Za-z0-9]{4,6}\\.(?:acc)[_-][A-Za-z0-9-]{10,32}\\.[A-Za-z0-9+/_=-]{30,120})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sc_",
      "ext_",
      "scauth_",
      "authress_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "aws-amazon-bedrock-api-key-long-lived",
    "description": "Identified a pattern that may indicate long-lived Amazon Bedrock API keys, risking unauthorized Amazon Bedrock usage",
    "source": `\\b(ABSK[A-Za-z0-9+/]{109,269}={0,2})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "absk"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "aws-amazon-bedrock-api-key-short-lived",
    "description": "Identified a pattern that may indicate short-lived Amazon Bedrock API keys, risking unauthorized Amazon Bedrock usage",
    "source": "bedrock-api-key-YmVkcm9jay5hbWF6b25hd3MuY29t", // gitleaks:allow
    "flags": "",
    "keywords": [
      "bedrock-api-key-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "azure-ad-client-secret",
    "description": "Azure AD Client Secret",
    "source": `(?:^|[\\\\'"\\x60\\s>=:(,)])([a-zA-Z0-9_~.]{3}\\dQ~[a-zA-Z0-9_~.-]{31,34})(?:$|[\\\\'"\\x60\\s<),])`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "q~"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "beamer-api-token",
    "description": "Detected a Beamer API token, potentially compromising content management and exposing sensitive notifications and updates.",
    "source": `[\\w.-]{0,50}?(?:[bB][eE][aA][mM][eE][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([bB]_[A-Za-z0-9=_\\-]{44})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "beamer"
    ],
    "allowlists": []
  },
  {
    "id": "bitbucket-client-id",
    "description": "Discovered a potential Bitbucket Client ID, risking unauthorized repository access and potential codebase exposure.",
    "source": `[\\w.-]{0,50}?(?:[bB][iI][tT][bB][uU][cC][kK][eE][tT])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "bitbucket"
    ],
    "allowlists": []
  },
  {
    "id": "bitbucket-client-secret",
    "description": "Discovered a potential Bitbucket Client Secret, posing a risk of compromised code repositories and unauthorized access.",
    "source": `[\\w.-]{0,50}?(?:[bB][iI][tT][bB][uU][cC][kK][eE][tT])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9=_\\-]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "bitbucket"
    ],
    "allowlists": []
  },
  {
    "id": "bittrex-access-key",
    "description": "Identified a Bittrex Access Key, which could lead to unauthorized access to cryptocurrency trading accounts and financial loss.",
    "source": `[\\w.-]{0,50}?(?:[bB][iI][tT][tT][rR][eE][xX])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "bittrex"
    ],
    "allowlists": []
  },
  {
    "id": "bittrex-secret-key",
    "description": "Detected a Bittrex Secret Key, potentially compromising cryptocurrency transactions and financial security.",
    "source": `[\\w.-]{0,50}?(?:[bB][iI][tT][tT][rR][eE][xX])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "bittrex"
    ],
    "allowlists": []
  },
  {
    "id": "cisco-meraki-api-key",
    "description": "Cisco Meraki is a cloud-managed IT solution that provides networking, security, and device management through an easy-to-use interface.",
    "source": `[\\w.-]{0,50}?(?:[\\w.-]{0,50}?(?:(?:[Mm]eraki|MERAKI))(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3})(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([0-9a-f]{40})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "meraki"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "clickhouse-cloud-api-secret-key",
    "description": "Identified a pattern that may indicate clickhouse cloud API secret key, risking unauthorized clickhouse cloud api access and data breaches on ClickHouse Cloud platforms.",
    "source": "\\b(4b1d[A-Za-z0-9]{38})\\b", // gitleaks:allow
    "flags": "",
    "keywords": [
      "4b1d"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "clojars-api-token",
    "description": "Uncovered a possible Clojars API token, risking unauthorized access to Clojure libraries and potential code manipulation.",
    "source": "[Cc][Ll][Oo][Jj][Aa][Rr][Ss]_[A-Za-z0-9]{60}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "clojars_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "cloudflare-api-key",
    "description": "Detected a Cloudflare API Key, potentially compromising cloud application deployments and operational security.",
    "source": `[\\w.-]{0,50}?(?:[cC][lL][oO][uU][dD][fF][lL][aA][rR][eE])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9_-]{40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "cloudflare"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "cloudflare-global-api-key",
    "description": "Detected a Cloudflare Global API Key, potentially compromising cloud application deployments and operational security.",
    "source": `[\\w.-]{0,50}?(?:[cC][lL][oO][uU][dD][fF][lL][aA][rR][eE])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{37})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "cloudflare"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "cloudflare-origin-ca-key",
    "description": "Detected a Cloudflare Origin CA Key, potentially compromising cloud application deployments and operational security.",
    "source": `\\b(v1\\.0-[a-f0-9]{24}-[a-f0-9]{146})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "cloudflare",
      "v1.0-"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "codecov-access-token",
    "description": "Found a pattern resembling a Codecov Access Token, posing a risk of unauthorized access to code coverage reports and sensitive data.",
    "source": `[\\w.-]{0,50}?(?:[cC][oO][dD][eE][cC][oO][vV])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "codecov"
    ],
    "allowlists": []
  },
  {
    "id": "cohere-api-token",
    "description": "Identified a Cohere Token, posing a risk of unauthorized access to AI services and data manipulation.",
    "source": `[\\w.-]{0,50}?(?:[\\w.-]{0,50}?(?:[cC][oO][hH][eE][rR][eE]|[Cc][Oo]_[Aa][Pp][Ii]_[Kk][Ee][Yy])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3})(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([a-zA-Z0-9]{40})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "cohere",
      "co_api_key"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "coinbase-access-token",
    "description": "Detected a Coinbase Access Token, posing a risk of unauthorized access to cryptocurrency accounts and financial transactions.",
    "source": `[\\w.-]{0,50}?(?:[cC][oO][iI][nN][bB][aA][sS][eE])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9_-]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "coinbase"
    ],
    "allowlists": []
  },
  {
    "id": "confluent-access-token",
    "description": "Identified a Confluent Access Token, which could compromise access to streaming data platforms and sensitive data flow.",
    "source": `[\\w.-]{0,50}?(?:[cC][oO][nN][fF][lL][uU][eE][nN][tT])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{16})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "confluent"
    ],
    "allowlists": []
  },
  {
    "id": "confluent-secret-key",
    "description": "Found a Confluent Secret Key, potentially risking unauthorized operations and data access within Confluent services.",
    "source": `[\\w.-]{0,50}?(?:[cC][oO][nN][fF][lL][uU][eE][nN][tT])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "confluent"
    ],
    "allowlists": []
  },
  {
    "id": "contentful-delivery-api-token",
    "description": "Discovered a Contentful delivery API token, posing a risk to content management systems and data integrity.",
    "source": `[\\w.-]{0,50}?(?:[cC][oO][nN][tT][eE][nN][tT][fF][uU][lL])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9=_\\-]{43})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "contentful"
    ],
    "allowlists": []
  },
  {
    "id": "curl-auth-header",
    "description": "Discovered a potential authorization token provided in a curl command header, which could compromise the curl accessed resource.",
    "source": `\\bcurl\\b(?:.*?|.*?(?:[\\r\\n]{1,2}.*?){1,5})[ \\t\\n\\r](?:-H|--header)(?:=|[ \\t]{0,5})(?:"(?:[Aa][uU][tT][hH][oO][rR][iI][zZ][aA][tT][iI][oO][nN]:[ \\t]{0,5}(?:[Bb][aA][sS][iI][cC][ \\t]([A-Za-z0-9+/]{8,}={0,3})|(?:[Bb][eE][aA][rR][eE][rR]|(?:[Aa][pP][iI]-)?[Tt][oO][kK][eE][nN])[ \\t]([\\w=~@.+/-]{8,})|([\\w=~@.+/-]{8,}))|(?:(?:[Xx]-(?:[A-Za-z]+-)?)?(?:[Aa][pP][iI]-?)?(?:[Kk][eE][yY]|[Tt][oO][kK][eE][nN])):[ \\t]{0,5}([\\w=~@.+/-]{8,}))"|'(?:[Aa][uU][tT][hH][oO][rR][iI][zZ][aA][tT][iI][oO][nN]:[ \\t]{0,5}(?:[Bb][aA][sS][iI][cC][ \\t]([A-Za-z0-9+/]{8,}={0,3})|(?:[Bb][eE][aA][rR][eE][rR]|(?:[Aa][pP][iI]-)?[Tt][oO][kK][eE][nN])[ \\t]([\\w=~@.+/-]{8,})|([\\w=~@.+/-]{8,}))|(?:(?:[Xx]-(?:[A-Za-z]+-)?)?(?:[Aa][pP][iI]-?)?(?:[Kk][eE][yY]|[Tt][oO][kK][eE][nN])):[ \\t]{0,5}([\\w=~@.+/-]{8,}))')(?:\\B|\\s|(?![\\s\\S]))`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "curl"
    ],
    "entropy": 2.75,
    "allowlists": []
  },
  {
    "id": "curl-auth-user",
    "description": "Discovered a potential basic authorization token provided in a curl command, which could compromise the curl accessed resource.",
    "source": `\\bcurl\\b(?:.*|.*(?:[\\r\\n]{1,2}.*){1,5})[ \\t\\n\\r](?:-u|--user)(?:=|[ \\t]{0,5})("(:[^"]{3,}|[^:"]{3,}:|[^:"]{3,}:[^"]{3,})"|'([^:']{3,}:[^']{3,})'|((?:"[^"]{3,}"|'[^']{3,}'|[\\w$@.-]+):(?:"[^"]{3,}"|'[^']{3,}'|[\\w\${}@.-]+)))(?:\\s|(?![\\s\\S]))`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "curl"
    ],
    "entropy": 2,
    "allowlists": [
      {
        "target": "secret",
        "regexes": [
          {
            "source": "[^:]+:(?:change(?:it|me)|pass(?:word)?|pwd|test|token|\\*+|x+)", // gitleaks:allow
            "flags": ""
          },
          {
            "source": `['"]?<[^>]+>['"]?:['"]?<[^>]+>|<[^:]+:[^>]+>['"]?`, // gitleaks:allow
            "flags": ""
          },
          {
            "source": "[^:]+:\\[[^\\]]+]", // gitleaks:allow
            "flags": ""
          },
          {
            "source": `['"]?[^:]+['"]?:['"]?\\$(?:\\d|\\w+|\\{(?:\\d|\\w+)})['"]?`, // gitleaks:allow
            "flags": ""
          },
          {
            "source": "\\$\\([^)]+\\):\\$\\([^)]+\\)", // gitleaks:allow
            "flags": ""
          },
          {
            "source": `['"]?\\$?{{[^}]+}}['"]?:['"]?\\$?{{[^}]+}}['"]?`, // gitleaks:allow
            "flags": ""
          }
        ],
        "stopwords": []
      }
    ]
  },
  {
    "id": "databricks-api-token",
    "description": "Uncovered a Databricks API token, which may compromise big data analytics platforms and sensitive data processing.",
    "source": `\\b(dapi[a-f0-9]{32}(?:-\\d)?)(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "dapi"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "datadog-access-token",
    "description": "Detected a Datadog Access Token, potentially risking monitoring and analytics data exposure and manipulation.",
    "source": `[\\w.-]{0,50}?(?:[dD][aA][tT][aA][dD][oO][gG])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "datadog"
    ],
    "allowlists": []
  },
  {
    "id": "defined-networking-api-token",
    "description": "Identified a Defined Networking API token, which could lead to unauthorized network operations and data breaches.",
    "source": `[\\w.-]{0,50}?(?:[dD][nN][kK][eE][yY])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([dD][nN][kK][eE][yY]-[A-Za-z0-9=_\\-]{26}-[A-Za-z0-9=_\\-]{52})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "dnkey"
    ],
    "allowlists": []
  },
  {
    "id": "digitalocean-access-token",
    "description": "Found a DigitalOcean OAuth Access Token, risking unauthorized cloud resource access and data compromise.",
    "source": `\\b(doo_v1_[a-f0-9]{64})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "doo_v1_"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "digitalocean-pat",
    "description": "Discovered a DigitalOcean Personal Access Token, posing a threat to cloud infrastructure security and data privacy.",
    "source": `\\b(dop_v1_[a-f0-9]{64})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "dop_v1_"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "digitalocean-refresh-token",
    "description": "Uncovered a DigitalOcean OAuth Refresh Token, which could allow prolonged unauthorized access and resource manipulation.",
    "source": `\\b([dD][oO][rR]_[vV]1_[A-Fa-f0-9]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "dor_v1_"
    ],
    "allowlists": []
  },
  {
    "id": "discord-api-token",
    "description": "Detected a Discord API key, potentially compromising communication channels and user data privacy on Discord.",
    "source": `[\\w.-]{0,50}?(?:[dD][iI][sS][cC][oO][rR][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "discord"
    ],
    "allowlists": []
  },
  {
    "id": "discord-client-id",
    "description": "Identified a Discord client ID, which may lead to unauthorized integrations and data exposure in Discord applications.",
    "source": `[\\w.-]{0,50}?(?:[dD][iI][sS][cC][oO][rR][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([0-9]{18})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "discord"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "discord-client-secret",
    "description": "Discovered a potential Discord client secret, risking compromised Discord bot integrations and data leaks.",
    "source": `[\\w.-]{0,50}?(?:[dD][iI][sS][cC][oO][rR][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9=_\\-]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "discord"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "droneci-access-token",
    "description": "Detected a Droneci Access Token, potentially compromising continuous integration and deployment workflows.",
    "source": `[\\w.-]{0,50}?(?:[dD][rR][oO][nN][eE][cC][iI])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "droneci"
    ],
    "allowlists": []
  },
  {
    "id": "dropbox-api-token",
    "description": "Identified a Dropbox API secret, which could lead to unauthorized file access and data breaches in Dropbox storage.",
    "source": `[\\w.-]{0,50}?(?:[dD][rR][oO][pP][bB][oO][xX])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{15})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "dropbox"
    ],
    "allowlists": []
  },
  {
    "id": "dropbox-long-lived-api-token",
    "description": "Found a Dropbox long-lived API token, risking prolonged unauthorized access to cloud storage and sensitive data.",
    "source": `[\\w.-]{0,50}?(?:[dD][rR][oO][pP][bB][oO][xX])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{11}([Aa][Aa][Aa][Aa][Aa][Aa][Aa][Aa][Aa][Aa])[A-Za-z0-9\\-_=]{43})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "dropbox"
    ],
    "allowlists": []
  },
  {
    "id": "dropbox-short-lived-api-token",
    "description": "Discovered a Dropbox short-lived API token, posing a risk of temporary but potentially harmful data access and manipulation.",
    "source": `[\\w.-]{0,50}?(?:[dD][rR][oO][pP][bB][oO][xX])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([sS][lL]\\.[A-Za-z0-9\\-=_]{135})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "dropbox"
    ],
    "allowlists": []
  },
  {
    "id": "duffel-api-token",
    "description": "Uncovered a Duffel API token, which may compromise travel platform integrations and sensitive customer data.",
    "source": "duffel_(?:test|live)_[A-Za-z0-9_\\-=]{43}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "duffel_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "dynatrace-api-token",
    "description": "Detected a Dynatrace API token, potentially risking application performance monitoring and data exposure.",
    "source": "dt0c01\\.[A-Za-z0-9]{24}\\.[A-Za-z0-9]{64}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "dt0c01."
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "easypost-api-token",
    "description": "Identified an EasyPost API token, which could lead to unauthorized postal and shipment service access and data exposure.",
    "source": "\\bEZAK[A-Za-z0-9]{54}\\b", // gitleaks:allow
    "flags": "",
    "keywords": [
      "ezak"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "easypost-test-api-token",
    "description": "Detected an EasyPost test API token, risking exposure of test environments and potentially sensitive shipment data.",
    "source": "\\bEZTK[A-Za-z0-9]{54}\\b", // gitleaks:allow
    "flags": "",
    "keywords": [
      "eztk"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "etsy-access-token",
    "description": "Found an Etsy Access Token, potentially compromising Etsy shop management and customer data.",
    "source": `[\\w.-]{0,50}?(?:(?:ETSY|[Ee]tsy))(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{24})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "etsy"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "facebook-access-token",
    "description": "Discovered a Facebook Access Token, posing a risk of unauthorized access to Facebook accounts and personal data exposure.",
    "source": `\\b(\\d{15,16}(\\||%)[A-Z0-9a-z\\-_]{27,40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "facebook"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "facebook-page-access-token",
    "description": "Discovered a Facebook Page Access Token, posing a risk of unauthorized access to Facebook accounts and personal data exposure.",
    "source": `\\b(EAA[MC][A-Za-z0-9]{100,})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "eaam",
      "eaac"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "facebook-secret",
    "description": "Discovered a Facebook Application secret, posing a risk of unauthorized access to Facebook accounts and personal data exposure.",
    "source": `[\\w.-]{0,50}?(?:[fF][aA][cC][eE][bB][oO][oO][kK])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "facebook"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "fastly-api-token",
    "description": "Uncovered a Fastly API key, which may compromise CDN and edge cloud services, leading to content delivery and security issues.",
    "source": `[\\w.-]{0,50}?(?:[fF][aA][sS][tT][lL][yY])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9=_\\-]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "fastly"
    ],
    "allowlists": []
  },
  {
    "id": "finicity-api-token",
    "description": "Detected a Finicity API token, potentially risking financial data access and unauthorized financial operations.",
    "source": `[\\w.-]{0,50}?(?:[fF][iI][nN][iI][cC][iI][tT][yY])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "finicity"
    ],
    "allowlists": []
  },
  {
    "id": "finicity-client-secret",
    "description": "Identified a Finicity Client Secret, which could lead to compromised financial service integrations and data breaches.",
    "source": `[\\w.-]{0,50}?(?:[fF][iI][nN][iI][cC][iI][tT][yY])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{20})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "finicity"
    ],
    "allowlists": []
  },
  {
    "id": "finnhub-access-token",
    "description": "Found a Finnhub Access Token, risking unauthorized access to financial market data and analytics.",
    "source": `[\\w.-]{0,50}?(?:[fF][iI][nN][nN][hH][uU][bB])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{20})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "finnhub"
    ],
    "allowlists": []
  },
  {
    "id": "flickr-access-token",
    "description": "Discovered a Flickr Access Token, posing a risk of unauthorized photo management and potential data leakage.",
    "source": `[\\w.-]{0,50}?(?:[fF][lL][iI][cC][kK][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "flickr"
    ],
    "allowlists": []
  },
  {
    "id": "flutterwave-encryption-key",
    "description": "Uncovered a Flutterwave Encryption Key, which may compromise payment processing and sensitive financial information.",
    "source": "FLWSECK_TEST-[A-Ha-h0-9]{12}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "flwseck_test"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "flutterwave-public-key",
    "description": "Detected a Finicity Public Key, potentially exposing public cryptographic operations and integrations.",
    "source": "FLWPUBK_TEST-[A-Ha-h0-9]{32}-[Xx]", // gitleaks:allow
    "flags": "",
    "keywords": [
      "flwpubk_test"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "flutterwave-secret-key",
    "description": "Identified a Flutterwave Secret Key, risking unauthorized financial transactions and data breaches.",
    "source": "FLWSECK_TEST-[A-Ha-h0-9]{32}-[Xx]", // gitleaks:allow
    "flags": "",
    "keywords": [
      "flwseck_test"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "flyio-access-token",
    "description": "Uncovered a Fly.io API key",
    "source": `\\b((?:fo1_[\\w-]{43}|fm1[ar]_[a-zA-Z0-9+\\/]{100,}={0,3}|fm2_[a-zA-Z0-9+\\/]{100,}={0,3}))(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "fo1_",
      "fm1",
      "fm2_"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "frameio-api-token",
    "description": "Found a Frame.io API token, potentially compromising video collaboration and project management.",
    "source": "fio-u-[A-Za-z0-9\\-_=]{64}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "fio-u-"
    ],
    "allowlists": []
  },
  {
    "id": "freshbooks-access-token",
    "description": "Discovered a Freshbooks Access Token, posing a risk to accounting software access and sensitive financial data exposure.",
    "source": `[\\w.-]{0,50}?(?:[fF][rR][eE][sS][hH][bB][oO][oO][kK][sS])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "freshbooks"
    ],
    "allowlists": []
  },
  {
    "id": "generic-api-key",
    "description": "Detected a Generic API Key, potentially exposing access to various services and sensitive operations.",
    "source": `[\\w.-]{0,50}?(?:[aA][cC][cC][eE][sS][sS]|[aA][uU][tT][hH]|(?:[Aa]pi|API)|[cC][rR][eE][dD][eE][nN][tT][iI][aA][lL]|[cC][rR][eE][dD][sS]|[kK][eE][yY]|[pP][aA][sS][sS][wW](?:[oO][rR])?[dD]|[sS][eE][cC][rR][eE][tT]|[tT][oO][kK][eE][nN])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([\\w.=-]{10,150}|[A-Za-z0-9][A-Za-z0-9+/]{11,}={0,3})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "access",
      "api",
      "auth",
      "key",
      "credential",
      "creds",
      "passwd",
      "password",
      "secret",
      "token"
    ],
    "entropy": 3.5,
    "allowlists": [
      {
        "target": "secret",
        "regexes": [
          {
            "source": "^[a-zA-Z_.-]+$", // gitleaks:allow
            "flags": ""
          }
        ],
        "stopwords": []
      },
      {
        "target": "match",
        "regexes": [
          {
            "source": "(?:[aA][cC][cC][eE][sS][sS](?:[iI][bB][iI][lL][iI][tT][yY]|[oO][rR])|[aA][cC][cC][eE][sS][sS][_.-]?[iI][dD]|[rR][aA][nN][dD][oO][mM][_.-]?[aA][cC][cC][eE][sS][sS]|[aA][pP][iI][_.-]?(?:[iI][dD]|[nN][aA][mM][eE]|[vV][eE][rR][sS][iI][oO][nN])|[rR][aA][pP][iI][dD]|[cC][aA][pP][iI][tT][aA][lL]|[A-Za-z0-9-]*?[aA][pP][iI][A-Za-z0-9-]*?:[jJ][aA][rR]:|[aA][uU][tT][hH][oO][rR]|[Xx]-[Mm][Ss]-[Ee][xX][cC][hH][aA][nN][gG][eE]-[Oo][rR][gG][aA][nN][iI][zZ][aA][tT][iI][oO][nN]-[Aa][uU][tT][hH]|[Aa][uU][tT][hH][eE][nN][tT][iI][cC][aA][tT][iI][oO][nN]-[Rr][eE][sS][uU][lL][tT][sS]|(?:[cC][rR][eE][dD][eE][nN][tT][iI][aA][lL][sS]?[_.-]?[iI][dD]|[wW][iI][tT][hH][Cc][rR][eE][dD][eE][nN][tT][iI][aA][lL][sS])|(?:[bB][uU][cC][kK][eE][tT]|[fF][oO][rR][eE][iI][gG][nN]|[hH][oO][tT]|[iI][dD][xX]|[nN][aA][tT][uU][rR][aA][lL]|[pP][rR][iI][mM][aA][rR][yY]|[pP][uU][bB](?:[lL][iI][cC])?|[sS][cC][hH][eE][mM][aA]|[sS][eE][qQ][uU][eE][nN][cC][eE])[_.-]?[kK][eE][yY]|(?:[tT][uU][rR][kK][eE][yY])|[kK][eE][yY][_.-]?(?:[aA][lL][iI][aA][sS]|[bB][oO][aA][rR][dD]|[cC][oO][dD][eE]|[fF][rR][aA][mM][eE]|[iI][dD]|[lL][eE][nN][gG][tT][hH]|[mM][eE][sS][hH]|[nN][aA][mM][eE]|[pP][aA][iI][rR]|[pP][rR][eE][sS][sS](?:[eE][dD])?|[rR][iI][nN][gG]|[sS][eE][lL][eE][cC][tT][oO][rR]|[sS][iI][gG][nN][aA][tT][uU][rR][eE]|[sS][iI][zZ][eE]|[sS][tT][oO][nN][eE]|[sS][tT][oO][rR][eE][tT][yY][pP][eE]|[wW][oO][rR][dD]|[uU][pP]|[dD][oO][wW][nN]|[lL][eE][fF][tT]|[rR][iI][gG][hH][tT])|[kK][eE][yY][_.-]?[vV][aA][uU][lL][tT][_.-]?(?:[iI][dD]|[nN][aA][mM][eE])|[kK][eE][yY][Vv][aA][uU][lL][tT][Tt][oO][Ss][tT][oO][rR][eE][Ss][eE][cC][rR][eE][tT][sS]|[kK][eE][yY](?:[sS][tT][oO][rR][eE]|[tT][aA][bB])[_.-]?(?:[fF][iI][lL][eE]|[pP][aA][tT][hH])|[iI][sS][sS][uU][eE][rR][kK][eE][yY][hH][aA][sS][hH]|(?:[DdMm]onkey|[DM]ONKEY)|[kK][eE][yY][iI][nN][gG]|(?:[sS][eE][cC][rR][eE][tT])[_.-]?(?:[lL][eE][nN][gG][tT][hH]|[nN][aA][mM][eE]|[sS][iI][zZ][eE])|[Uu][sS][eE][rR][Ss][eE][cC][rR][eE][tT][sS][Ii][dD]|(?:[cC][sS][rR][fF])[_.-]?[tT][oO][kK][eE][nN]|(?:[iI][oO]\\.[jJ][sS][oO][nN][wW][eE][bB][tT][oO][kK][eE][nN][ \\t]?:[ \\t]?[\\w-]+)|(?:[aA][pP][iI]|[cC][rR][eE][dD][eE][nN][tT][iI][aA][lL][sS]|[tT][oO][kK][eE][nN])[_.-]?(?:[eE][nN][dD][pP][oO][iI][nN][tT]|[uU][rR][ILil])|[pP][uU][bB][lL][iI][cC][_.-]?[tT][oO][kK][eE][nN]|(?:[kK][eE][yY]|[tT][oO][kK][eE][nN])[_.-]?[fF][iI][lL][eE]|(?:(?:[A-Z_]+=\\n[A-Z_]+=|[a-z_]+=\\n[a-z_]+=)(?:\\n|(?![\\s\\S])))|(?:(?:[A-Z.]+=\\n[A-Z.]+=|[a-z.]+=\\n[a-z.]+=)(?:\\n|(?![\\s\\S]))))", // gitleaks:allow
            "flags": ""
          }
        ],
        "stopwords": [
          "000000",
          "6fe4476ee5a18328\x382e326b506d14126",
          "_ec2_",
          "aaaaaa",
          "about",
          "abstract",
          "academy",
          "acces",
          "account",
          "act-",
          "act.",
          "act_",
          "action",
          "active",
          "actively",
          "activity",
          "adapter",
          "add-",
          "add-on",
          "add.",
          "add_",
          "addon",
          "addres",
          "admin",
          "adobe",
          "advanced",
          "adventure",
          "agent",
          "agile",
          "air-",
          "air.",
          "air_",
          "ajax",
          "akka",
          "alert",
          "alfred",
          "algorithm",
          "all-",
          "all.",
          "all_",
          "alloy",
          "alpha",
          "amazon",
          "amqp",
          "analysi",
          "analytic",
          "analyzer",
          "android",
          "angular",
          "angularj",
          "animate",
          "animation",
          "another",
          "ansible",
          "answer",
          "ant-",
          "ant.",
          "ant_",
          "any-",
          "any.",
          "any_",
          "apache",
          "app-",
          "app.",
          "app_",
          "apple",
          "arch",
          "archive",
          "archived",
          "arduino",
          "array",
          "art-",
          "art.",
          "art_",
          "article",
          "asp-",
          "asp.",
          "asp_",
          "asset",
          "async",
          "atom",
          "attention",
          "audio",
          "audit",
          "aura",
          "auth",
          "author",
          "authorize",
          "auto",
          "automated",
          "automatic",
          "awesome",
          "aws_",
          "azure",
          "back",
          "backbone",
          "backend",
          "backup",
          "bar-",
          "bar.",
          "bar_",
          "base",
          "based",
          "bash",
          "basic",
          "batch",
          "been",
          "beer",
          "behavior",
          "being",
          "benchmark",
          "best",
          "beta",
          "better",
          "big-",
          "big.",
          "big_",
          "binary",
          "binding",
          "bit-",
          "bit.",
          "bit_",
          "bitcoin",
          "block",
          "blog",
          "board",
          "book",
          "bookmark",
          "boost",
          "boot",
          "bootstrap",
          "bosh",
          "bot-",
          "bot.",
          "bot_",
          "bower",
          "box-",
          "box.",
          "box_",
          "boxen",
          "bracket",
          "branch",
          "bridge",
          "browser",
          "brunch",
          "buffer",
          "bug-",
          "bug.",
          "bug_",
          "build",
          "builder",
          "building",
          "buildout",
          "buildpack",
          "built",
          "bundle",
          "busines",
          "but-",
          "but.",
          "but_",
          "button",
          "cache",
          "caching",
          "cakephp",
          "calendar",
          "call",
          "camera",
          "campfire",
          "can-",
          "can.",
          "can_",
          "canva",
          "captcha",
          "capture",
          "card",
          "carousel",
          "case",
          "cassandra",
          "cat-",
          "cat.",
          "cat_",
          "category",
          "center",
          "cento",
          "challenge",
          "change",
          "changelog",
          "channel",
          "chart",
          "chat",
          "cheat",
          "check",
          "checker",
          "chef",
          "ches",
          "chinese",
          "chosen",
          "chrome",
          "ckeditor",
          "clas",
          "classe",
          "classic",
          "clean",
          "cli-",
          "cli.",
          "cli_",
          "client",
          "clojure",
          "clone",
          "closure",
          "cloud",
          "club",
          "cluster",
          "cms-",
          "cms_",
          "coco",
          "code",
          "coding",
          "coffee",
          "color",
          "combination",
          "combo",
          "command",
          "commander",
          "comment",
          "commit",
          "common",
          "community",
          "compas",
          "compiler",
          "complete",
          "component",
          "composer",
          "computer",
          "computing",
          "con-",
          "con.",
          "con_",
          "concept",
          "conf",
          "config",
          "connect",
          "connector",
          "console",
          "contact",
          "container",
          "contao",
          "content",
          "contest",
          "context",
          "control",
          "convert",
          "converter",
          "conway'",
          "cookbook",
          "cookie",
          "cool",
          "copy",
          "cordova",
          "core",
          "couchbase",
          "couchdb",
          "countdown",
          "counter",
          "course",
          "craft",
          "crawler",
          "create",
          "creating",
          "creator",
          "credential",
          "crm-",
          "crm.",
          "crm_",
          "cros",
          "crud",
          "csv-",
          "csv.",
          "csv_",
          "cube",
          "cucumber",
          "cuda",
          "current",
          "currently",
          "custom",
          "daemon",
          "dark",
          "dart",
          "dash",
          "dashboard",
          "data",
          "database",
          "date",
          "day-",
          "day.",
          "day_",
          "dead",
          "debian",
          "debug",
          "debugger",
          "deck",
          "define",
          "del-",
          "del.",
          "del_",
          "delete",
          "demo",
          "deploy",
          "design",
          "designer",
          "desktop",
          "detection",
          "detector",
          "dev-",
          "dev.",
          "dev_",
          "develop",
          "developer",
          "device",
          "devise",
          "diff",
          "digital",
          "directive",
          "directory",
          "discovery",
          "display",
          "django",
          "dns-",
          "dns_",
          "doc-",
          "doc.",
          "doc_",
          "docker",
          "docpad",
          "doctrine",
          "document",
          "doe-",
          "doe.",
          "doe_",
          "dojo",
          "dom-",
          "dom.",
          "dom_",
          "domain",
          "don't",
          "done",
          "dot-",
          "dot.",
          "dot_",
          "dotfile",
          "download",
          "draft",
          "drag",
          "drill",
          "drive",
          "driven",
          "driver",
          "drop",
          "dropbox",
          "drupal",
          "dsl-",
          "dsl.",
          "dsl_",
          "dynamic",
          "easy",
          "ecdsa",
          "eclipse",
          "edit",
          "editing",
          "edition",
          "editor",
          "element",
          "emac",
          "email",
          "embed",
          "embedded",
          "ember",
          "emitter",
          "emulator",
          "encoding",
          "endpoint",
          "engine",
          "english",
          "enhanced",
          "entity",
          "entry",
          "env_",
          "episode",
          "erlang",
          "error",
          "espresso",
          "event",
          "evented",
          "example",
          "exchange",
          "exercise",
          "experiment",
          "expire",
          "exploit",
          "explorer",
          "export",
          "exporter",
          "expres",
          "ext-",
          "ext.",
          "ext_",
          "extended",
          "extension",
          "external",
          "extra",
          "extractor",
          "fabric",
          "facebook",
          "factory",
          "fake",
          "fast",
          "feature",
          "feed",
          "fewfwef",
          "ffmpeg",
          "field",
          "file",
          "filter",
          "find",
          "finder",
          "firefox",
          "firmware",
          "first",
          "fish",
          "fix-",
          "fix_",
          "flash",
          "flask",
          "flat",
          "flex",
          "flexible",
          "flickr",
          "flow",
          "fluent",
          "fluentd",
          "fluid",
          "folder",
          "font",
          "force",
          "foreman",
          "fork",
          "form",
          "format",
          "formatter",
          "forum",
          "foundry",
          "framework",
          "free",
          "friend",
          "friendly",
          "front-end",
          "frontend",
          "ftp-",
          "ftp.",
          "ftp_",
          "fuel",
          "full",
          "fun-",
          "fun.",
          "fun_",
          "func",
          "future",
          "gaia",
          "gallery",
          "game",
          "gateway",
          "gem-",
          "gem.",
          "gem_",
          "gen-",
          "gen.",
          "gen_",
          "general",
          "generator",
          "generic",
          "genetic",
          "get-",
          "get.",
          "get_",
          "getenv",
          "getting",
          "ghost",
          "gist",
          "git-",
          "git.",
          "git_",
          "github",
          "gitignore",
          "gitlab",
          "glas",
          "gmail",
          "gnome",
          "gnu-",
          "gnu.",
          "gnu_",
          "goal",
          "golang",
          "gollum",
          "good",
          "google",
          "gpu-",
          "gpu.",
          "gpu_",
          "gradle",
          "grail",
          "graph",
          "graphic",
          "great",
          "grid",
          "groovy",
          "group",
          "grunt",
          "guard",
          "gui-",
          "gui.",
          "gui_",
          "guide",
          "guideline",
          "gulp",
          "gwt-",
          "gwt.",
          "gwt_",
          "hack",
          "hackathon",
          "hacker",
          "hacking",
          "hadoop",
          "haml",
          "handler",
          "hardware",
          "has-",
          "has_",
          "hash",
          "haskell",
          "have",
          "haxe",
          "hello",
          "help",
          "helper",
          "here",
          "hero",
          "heroku",
          "high",
          "hipchat",
          "history",
          "home",
          "homebrew",
          "homepage",
          "hook",
          "host",
          "hosting",
          "hot-",
          "hot.",
          "hot_",
          "house",
          "how-",
          "how.",
          "how_",
          "html",
          "http",
          "hub-",
          "hub.",
          "hub_",
          "hubot",
          "human",
          "icon",
          "ide-",
          "ide.",
          "ide_",
          "idea",
          "identity",
          "idiomatic",
          "image",
          "impact",
          "import",
          "important",
          "importer",
          "impres",
          "index",
          "infinite",
          "info",
          "injection",
          "inline",
          "input",
          "inside",
          "inspector",
          "instagram",
          "install",
          "installer",
          "instant",
          "intellij",
          "interface",
          "internet",
          "interview",
          "into",
          "intro",
          "ionic",
          "iphone",
          "ipython",
          "irc-",
          "irc_",
          "iso-",
          "iso.",
          "iso_",
          "issue",
          "jade",
          "jasmine",
          "java",
          "jbos",
          "jekyll",
          "jenkin",
          "jetbrains",
          "job-",
          "job.",
          "job_",
          "joomla",
          "jpa-",
          "jpa.",
          "jpa_",
          "jquery",
          "json",
          "just",
          "kafka",
          "karma",
          "kata",
          "kernel",
          "keyboard",
          "kindle",
          "kit-",
          "kit.",
          "kit_",
          "kitchen",
          "knife",
          "koan",
          "kohana",
          "lab-",
          "lab.",
          "lab_",
          "lambda",
          "lamp",
          "language",
          "laravel",
          "last",
          "latest",
          "latex",
          "launcher",
          "layer",
          "layout",
          "lazy",
          "ldap",
          "leaflet",
          "league",
          "learn",
          "learning",
          "led-",
          "led.",
          "led_",
          "leetcode",
          "les-",
          "les.",
          "les_",
          "level",
          "leveldb",
          "lib-",
          "lib.",
          "lib_",
          "librarie",
          "library",
          "license",
          "life",
          "liferay",
          "light",
          "lightbox",
          "like",
          "line",
          "link",
          "linked",
          "linkedin",
          "linux",
          "lisp",
          "list",
          "lite",
          "little",
          "load",
          "loader",
          "local",
          "location",
          "lock",
          "log-",
          "log.",
          "log_",
          "logger",
          "logging",
          "logic",
          "login",
          "logstash",
          "longer",
          "look",
          "love",
          "lua-",
          "lua.",
          "lua_",
          "mac-",
          "mac.",
          "mac_",
          "machine",
          "made",
          "magento",
          "magic",
          "mail",
          "make",
          "maker",
          "making",
          "man-",
          "man.",
          "man_",
          "manage",
          "manager",
          "manifest",
          "manual",
          "map-",
          "map.",
          "map_",
          "mapper",
          "mapping",
          "markdown",
          "markup",
          "master",
          "math",
          "matrix",
          "maven",
          "md5",
          "mean",
          "media",
          "mediawiki",
          "meetup",
          "memcached",
          "memory",
          "menu",
          "merchant",
          "message",
          "messaging",
          "meta",
          "metadata",
          "meteor",
          "method",
          "metric",
          "micro",
          "middleman",
          "migration",
          "minecraft",
          "miner",
          "mini",
          "minimal",
          "mirror",
          "mit-",
          "mit.",
          "mit_",
          "mobile",
          "mocha",
          "mock",
          "mod-",
          "mod.",
          "mod_",
          "mode",
          "model",
          "modern",
          "modular",
          "module",
          "modx",
          "money",
          "mongo",
          "mongodb",
          "mongoid",
          "mongoose",
          "monitor",
          "monkey",
          "more",
          "motion",
          "moved",
          "movie",
          "mozilla",
          "mqtt",
          "mule",
          "multi",
          "multiple",
          "music",
          "mustache",
          "mvc-",
          "mvc.",
          "mvc_",
          "mysql",
          "nagio",
          "name",
          "native",
          "need",
          "neo-",
          "neo.",
          "neo_",
          "nest",
          "nested",
          "net-",
          "net.",
          "net_",
          "nette",
          "network",
          "new-",
          "new.",
          "new_",
          "next",
          "nginx",
          "ninja",
          "nlp-",
          "nlp.",
          "nlp_",
          "node",
          "nodej",
          "nosql",
          "not-",
          "not.",
          "not_",
          "note",
          "notebook",
          "notepad",
          "notice",
          "notifier",
          "now-",
          "now.",
          "now_",
          "number",
          "oauth",
          "object",
          "objective",
          "obsolete",
          "ocaml",
          "octopres",
          "official",
          "old-",
          "old.",
          "old_",
          "onboard",
          "online",
          "only",
          "open",
          "opencv",
          "opengl",
          "openshift",
          "openwrt",
          "option",
          "oracle",
          "org-",
          "org.",
          "org_",
          "origin",
          "original",
          "orm-",
          "orm.",
          "orm_",
          "osx-",
          "osx_",
          "our-",
          "our.",
          "our_",
          "out-",
          "out.",
          "out_",
          "output",
          "over",
          "overview",
          "own-",
          "own.",
          "own_",
          "pack",
          "package",
          "packet",
          "page",
          "panel",
          "paper",
          "paperclip",
          "para",
          "parallax",
          "parallel",
          "parse",
          "parser",
          "parsing",
          "particle",
          "party",
          "password",
          "patch",
          "path",
          "pattern",
          "payment",
          "paypal",
          "pdf-",
          "pdf.",
          "pdf_",
          "pebble",
          "people",
          "perl",
          "personal",
          "phalcon",
          "phoenix",
          "phone",
          "phonegap",
          "photo",
          "php-",
          "php.",
          "php_",
          "physic",
          "picker",
          "pipeline",
          "platform",
          "play",
          "player",
          "please",
          "plu-",
          "plu.",
          "plu_",
          "plug-in",
          "plugin",
          "plupload",
          "png-",
          "png.",
          "png_",
          "poker",
          "polyfill",
          "polymer",
          "pool",
          "pop-",
          "pop.",
          "pop_",
          "popcorn",
          "popup",
          "port",
          "portable",
          "portal",
          "portfolio",
          "post",
          "power",
          "powered",
          "powerful",
          "prelude",
          "pretty",
          "preview",
          "principle",
          "print",
          "pro-",
          "pro.",
          "pro_",
          "problem",
          "proc",
          "product",
          "profile",
          "profiler",
          "program",
          "progres",
          "project",
          "protocol",
          "prototype",
          "provider",
          "proxy",
          "public",
          "pull",
          "puppet",
          "pure",
          "purpose",
          "push",
          "pusher",
          "pyramid",
          "python",
          "quality",
          "query",
          "queue",
          "quick",
          "rabbitmq",
          "rack",
          "radio",
          "rail",
          "railscast",
          "random",
          "range",
          "raspberry",
          "rdf-",
          "rdf.",
          "rdf_",
          "react",
          "reactive",
          "read",
          "reader",
          "readme",
          "ready",
          "real",
          "real-time",
          "reality",
          "realtime",
          "recipe",
          "recorder",
          "red-",
          "red.",
          "red_",
          "reddit",
          "redi",
          "redmine",
          "reference",
          "refinery",
          "refresh",
          "registry",
          "related",
          "release",
          "remote",
          "rendering",
          "repo",
          "report",
          "request",
          "require",
          "required",
          "requirej",
          "research",
          "resource",
          "response",
          "resque",
          "rest",
          "restful",
          "resume",
          "reveal",
          "reverse",
          "review",
          "riak",
          "rich",
          "right",
          "ring",
          "robot",
          "role",
          "room",
          "router",
          "routing",
          "rpc-",
          "rpc.",
          "rpc_",
          "rpg-",
          "rpg.",
          "rpg_",
          "rspec",
          "ruby-",
          "ruby.",
          "ruby_",
          "rule",
          "run-",
          "run.",
          "run_",
          "runner",
          "running",
          "runtime",
          "rust",
          "rvm-",
          "rvm.",
          "rvm_",
          "salt",
          "sample",
          "sandbox",
          "sas-",
          "sas.",
          "sas_",
          "sbt-",
          "sbt.",
          "sbt_",
          "scala",
          "scalable",
          "scanner",
          "schema",
          "scheme",
          "school",
          "science",
          "scraper",
          "scratch",
          "screen",
          "script",
          "scroll",
          "scs-",
          "scs.",
          "scs_",
          "sdk-",
          "sdk.",
          "sdk_",
          "sdl-",
          "sdl.",
          "sdl_",
          "search",
          "secure",
          "security",
          "see-",
          "see.",
          "see_",
          "seed",
          "select",
          "selector",
          "selenium",
          "semantic",
          "sencha",
          "send",
          "sentiment",
          "serie",
          "server",
          "service",
          "session",
          "set-",
          "set.",
          "set_",
          "setting",
          "setup",
          "sha1",
          "sha2",
          "sha256",
          "share",
          "shared",
          "sharing",
          "sheet",
          "shell",
          "shield",
          "shipping",
          "shop",
          "shopify",
          "shortener",
          "should",
          "show",
          "showcase",
          "side",
          "silex",
          "simple",
          "simulator",
          "single",
          "site",
          "skeleton",
          "sketch",
          "skin",
          "slack",
          "slide",
          "slider",
          "slim",
          "small",
          "smart",
          "smtp",
          "snake",
          "snapshot",
          "snippet",
          "soap",
          "social",
          "socket",
          "software",
          "solarized",
          "solr",
          "solution",
          "solver",
          "some",
          "soon",
          "source",
          "space",
          "spark",
          "spatial",
          "spec",
          "sphinx",
          "spine",
          "spotify",
          "spree",
          "spring",
          "sprite",
          "sql-",
          "sql.",
          "sql_",
          "sqlite",
          "ssh-",
          "ssh.",
          "ssh_",
          "stack",
          "staging",
          "standard",
          "stanford",
          "start",
          "started",
          "starter",
          "startup",
          "stat",
          "statamic",
          "state",
          "static",
          "statistic",
          "statsd",
          "statu",
          "steam",
          "step",
          "still",
          "stm-",
          "stm.",
          "stm_",
          "storage",
          "store",
          "storm",
          "story",
          "strategy",
          "stream",
          "streaming",
          "string",
          "stripe",
          "structure",
          "studio",
          "study",
          "stuff",
          "style",
          "sublime",
          "sugar",
          "suite",
          "summary",
          "super",
          "support",
          "supported",
          "svg-",
          "svg.",
          "svg_",
          "svn-",
          "svn.",
          "svn_",
          "swagger",
          "swift",
          "switch",
          "switcher",
          "symfony",
          "symphony",
          "sync",
          "synopsi",
          "syntax",
          "system",
          "tab-",
          "tab.",
          "tab_",
          "table",
          "tag-",
          "tag.",
          "tag_",
          "talk",
          "target",
          "task",
          "tcp-",
          "tcp.",
          "tcp_",
          "tdd-",
          "tdd.",
          "tdd_",
          "team",
          "tech",
          "template",
          "term",
          "terminal",
          "testing",
          "tetri",
          "text",
          "textmate",
          "theme",
          "theory",
          "three",
          "thrift",
          "time",
          "timeline",
          "timer",
          "tiny",
          "tinymce",
          "tip-",
          "tip.",
          "tip_",
          "title",
          "todo",
          "todomvc",
          "token",
          "tool",
          "toolbox",
          "toolkit",
          "top-",
          "top.",
          "top_",
          "tornado",
          "touch",
          "tower",
          "tracker",
          "tracking",
          "traffic",
          "training",
          "transfer",
          "translate",
          "transport",
          "tree",
          "trello",
          "try-",
          "try.",
          "try_",
          "tumblr",
          "tut-",
          "tut.",
          "tut_",
          "tutorial",
          "tweet",
          "twig",
          "twitter",
          "type",
          "typo",
          "ubuntu",
          "uiview",
          "ultimate",
          "under",
          "unit",
          "unity",
          "universal",
          "unix",
          "update",
          "updated",
          "upgrade",
          "upload",
          "uploader",
          "uri-",
          "uri.",
          "uri_",
          "url-",
          "url.",
          "url_",
          "usage",
          "usb-",
          "usb.",
          "usb_",
          "use-",
          "use.",
          "use_",
          "used",
          "useful",
          "user",
          "using",
          "util",
          "utilitie",
          "utility",
          "vagrant",
          "validator",
          "value",
          "variou",
          "varnish",
          "version",
          "via-",
          "via.",
          "via_",
          "video",
          "view",
          "viewer",
          "vim-",
          "vim.",
          "vim_",
          "vimrc",
          "virtual",
          "vision",
          "visual",
          "vpn",
          "want",
          "warning",
          "watch",
          "watcher",
          "wave",
          "way-",
          "way.",
          "way_",
          "weather",
          "web-",
          "web_",
          "webapp",
          "webgl",
          "webhook",
          "webkit",
          "webrtc",
          "website",
          "websocket",
          "welcome",
          "what",
          "what'",
          "when",
          "where",
          "which",
          "why-",
          "why.",
          "why_",
          "widget",
          "wifi",
          "wiki",
          "win-",
          "win.",
          "win_",
          "window",
          "wip-",
          "wip.",
          "wip_",
          "within",
          "without",
          "wizard",
          "word",
          "wordpres",
          "work",
          "worker",
          "workflow",
          "working",
          "workshop",
          "world",
          "wrapper",
          "write",
          "writer",
          "writing",
          "written",
          "www-",
          "www.",
          "www_",
          "xamarin",
          "xcode",
          "xml-",
          "xml.",
          "xml_",
          "xmpp",
          "xxxxxx",
          "yahoo",
          "yaml",
          "yandex",
          "yeoman",
          "yet-",
          "yet.",
          "yet_",
          "yii-",
          "yii.",
          "yii_",
          "youtube",
          "yui-",
          "yui.",
          "yui_",
          "zend",
          "zero",
          "zip-",
          "zip.",
          "zip_",
          "zsh-",
          "zsh.",
          "zsh_"
        ]
      },
      {
        "target": "line",
        "regexes": [
          {
            "source": "--mount=type=secret,", // gitleaks:allow
            "flags": ""
          },
          {
            "source": `import[ \\t]+{[ \\t\\w,]+}[ \\t]+from[ \\t]+['"][^'"]+['"]`, // gitleaks:allow
            "flags": ""
          }
        ],
        "stopwords": []
      }
    ]
  },
  {
    "id": "gitlab-cicd-job-token",
    "description": "Identified a GitLab CI/CD Job Token, potential access to projects and some APIs on behalf of a user while the CI job is running.",
    "source": "glcbt-[0-9a-zA-Z]{1,5}_[0-9a-zA-Z_-]{20}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glcbt-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-deploy-token",
    "description": "Identified a GitLab Deploy Token, risking access to repositories, packages and containers with write access.",
    "source": "gldt-[0-9a-zA-Z_\\-]{20}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "gldt-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-feature-flag-client-token",
    "description": "Identified a GitLab feature flag client token, risks exposing user lists and features flags used by an application.",
    "source": "glffct-[0-9a-zA-Z_\\-]{20}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glffct-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-feed-token",
    "description": "Identified a GitLab feed token, risking exposure of user data.",
    "source": "glft-[0-9a-zA-Z_\\-]{20}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glft-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-incoming-mail-token",
    "description": "Identified a GitLab incoming mail token, risking manipulation of data sent by mail.",
    "source": "glimt-[0-9a-zA-Z_\\-]{25}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glimt-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-kubernetes-agent-token",
    "description": "Identified a GitLab Kubernetes Agent token, risking access to repos and registry of projects connected via agent.",
    "source": "glagent-[0-9a-zA-Z_\\-]{50}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glagent-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-oauth-app-secret",
    "description": "Identified a GitLab OIDC Application Secret, risking access to apps using GitLab as authentication provider.",
    "source": "gloas-[0-9a-zA-Z_\\-]{64}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "gloas-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-pat",
    "description": "Identified a GitLab Personal Access Token, risking unauthorized access to GitLab repositories and codebase exposure.",
    "source": "glpat-[\\w-]{20}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glpat-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-pat-routable",
    "description": "Identified a GitLab Personal Access Token (routable), risking unauthorized access to GitLab repositories and codebase exposure.",
    "source": "\\bglpat-[0-9a-zA-Z_-]{27,300}\\.[0-9a-z]{2}[0-9a-z]{7}\\b", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glpat-"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "gitlab-ptt",
    "description": "Found a GitLab Pipeline Trigger Token, potentially compromising continuous integration workflows and project security.",
    "source": "glptt-[0-9a-f]{40}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glptt-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-rrt",
    "description": "Discovered a GitLab Runner Registration Token, posing a risk to CI/CD pipeline integrity and unauthorized access.",
    "source": "GR1348941[\\w-]{20}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "gr1348941"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-runner-authentication-token",
    "description": "Discovered a GitLab Runner Authentication Token, posing a risk to CI/CD pipeline integrity and unauthorized access.",
    "source": "glrt-[0-9a-zA-Z_\\-]{20}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glrt-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-runner-authentication-token-routable",
    "description": "Discovered a GitLab Runner Authentication Token (Routable), posing a risk to CI/CD pipeline integrity and unauthorized access.",
    "source": "\\bglrt-t\\d_[0-9a-zA-Z_\\-]{27,300}\\.[0-9a-z]{2}[0-9a-z]{7}\\b", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glrt-"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "gitlab-scim-token",
    "description": "Discovered a GitLab SCIM Token, posing a risk to unauthorized access for a organization or instance.",
    "source": "glsoat-[0-9a-zA-Z_\\-]{20}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "glsoat-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitlab-session-cookie",
    "description": "Discovered a GitLab Session Cookie, posing a risk to unauthorized access to a user account.",
    "source": "_gitlab_session=[0-9a-z]{32}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "_gitlab_session="
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "gitter-access-token",
    "description": "Uncovered a Gitter Access Token, which may lead to unauthorized access to chat and communication services.",
    "source": `[\\w.-]{0,50}?(?:[gG][iI][tT][tT][eE][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9_-]{40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "gitter"
    ],
    "allowlists": []
  },
  {
    "id": "gocardless-api-token",
    "description": "Detected a GoCardless API token, potentially risking unauthorized direct debit payment operations and financial data exposure.",
    "source": `[\\w.-]{0,50}?(?:[gG][oO][cC][aA][rR][dD][lL][eE][sS][sS])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([lL][iI][vV][eE]_[A-Za-z0-9\\-_=]{40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "live_",
      "gocardless"
    ],
    "allowlists": []
  },
  {
    "id": "grafana-api-key",
    "description": "Identified a Grafana API key, which could compromise monitoring dashboards and sensitive data analytics.",
    "source": `\\b([eE][yY][Jj][rR][Ii][jJ][oO][iI][a-zA-ZA-Za-z0-9]{70,400}={0,3})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "eyjrijoi"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "grafana-cloud-api-token",
    "description": "Found a Grafana cloud API token, risking unauthorized access to cloud-based monitoring services and data exposure.",
    "source": `\\b([gG][lL][cC]_[a-zA-ZA-Za-z0-9+/]{32,400}={0,3})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "glc_"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "grafana-service-account-token",
    "description": "Discovered a Grafana service account token, posing a risk of compromised monitoring services and data integrity.",
    "source": `\\b([gG][lL][sS][aA]_[a-zA-ZA-Za-z0-9]{32}_[a-fA-FA-Fa-f0-9]{8})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "glsa_"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "harness-api-key",
    "description": "Identified a Harness Access Token (PAT or SAT), risking unauthorized access to a Harness account.",
    "source": "(?:pat|sat)\\.[a-zA-Z0-9_-]{22}\\.[a-zA-Z0-9]{24}\\.[a-zA-Z0-9]{20}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "pat.",
      "sat."
    ],
    "allowlists": []
  },
  {
    "id": "hashicorp-tf-api-token",
    "description": "Uncovered a HashiCorp Terraform user/org API token, which may lead to unauthorized infrastructure management and security breaches.",
    "source": "[A-Za-z0-9]{14}\\.(?:atlasv1)\\.[A-Za-z0-9\\-_=]{60,70}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "atlasv1"
    ],
    "entropy": 3.5,
    "allowlists": []
  },
  {
    "id": "heroku-api-key",
    "description": "Detected a Heroku API Key, potentially compromising cloud application deployments and operational security.",
    "source": `[\\w.-]{0,50}?(?:[hH][eE][rR][oO][kK][uU])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-F0-9a-f]{8}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{12})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "heroku"
    ],
    "allowlists": []
  },
  {
    "id": "heroku-api-key-v2",
    "description": "Detected a Heroku API Key, potentially compromising cloud application deployments and operational security.",
    "source": `\\b((HRKU-AA[0-9a-zA-Z_-]{58}))(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "hrku-aa"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "hubspot-api-key",
    "description": "Found a HubSpot API Token, posing a risk to CRM data integrity and unauthorized marketing operations.",
    "source": `[\\w.-]{0,50}?(?:[hH][uU][bB][sS][pP][oO][tT])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([a-f0-9A-F]{8}-[a-f0-9A-F]{4}-[a-f0-9A-F]{4}-[a-f0-9A-F]{4}-[a-f0-9A-F]{12})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "hubspot"
    ],
    "allowlists": []
  },
  {
    "id": "huggingface-access-token",
    "description": "Discovered a Hugging Face Access token, which could lead to unauthorized access to AI models and sensitive data.",
    "source": `\\b(hf_(?:[A-Za-z]{34}))(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "hf_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "huggingface-organization-api-token",
    "description": "Uncovered a Hugging Face Organization API token, potentially compromising AI organization accounts and associated data.",
    "source": `\\b(api_org_(?:[A-Za-z]{34}))(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "api_org_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "infracost-api-token",
    "description": "Detected an Infracost API Token, risking unauthorized access to cloud cost estimation tools and financial data.",
    "source": `\\b(ico-[a-zA-Z0-9]{32})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "ico-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "intercom-api-key",
    "description": "Identified an Intercom API Token, which could compromise customer communication channels and data privacy.",
    "source": `[\\w.-]{0,50}?(?:[iI][nN][tT][eE][rR][cC][oO][mM])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9=_\\-]{60})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "intercom"
    ],
    "allowlists": []
  },
  {
    "id": "intra42-client-secret",
    "description": "Found a Intra42 client secret, which could lead to unauthorized access to the 42School API and sensitive data.",
    "source": `\\b(s-s4t2(?:ud|af)-[ABCDEFabcdef0123456789]{64})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "intra",
      "s-s4t2ud-",
      "s-s4t2af-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "jfrog-api-key",
    "description": "Found a JFrog API Key, posing a risk of unauthorized access to software artifact repositories and build pipelines.",
    "source": `[\\w.-]{0,50}?(?:[jJ][fF][rR][oO][gG]|[aA][rR][tT][iI][fF][aA][cC][tT][oO][rR][yY]|[bB][iI][nN][tT][rR][aA][yY]|[xX][rR][aA][yY])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{73})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "jfrog",
      "artifactory",
      "bintray",
      "xray"
    ],
    "allowlists": []
  },
  {
    "id": "jfrog-identity-token",
    "description": "Discovered a JFrog Identity Token, potentially compromising access to JFrog services and sensitive software artifacts.",
    "source": `[\\w.-]{0,50}?(?:[jJ][fF][rR][oO][gG]|[aA][rR][tT][iI][fF][aA][cC][tT][oO][rR][yY]|[bB][iI][nN][tT][rR][aA][yY]|[xX][rR][aA][yY])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "jfrog",
      "artifactory",
      "bintray",
      "xray"
    ],
    "allowlists": []
  },
  {
    "id": "jwt-base64",
    "description": "Detected a Base64-encoded JSON Web Token, posing a risk of exposing encoded authentication and data exchange information.",
    "source": "\\bZXlK(?:(?<alg>aGJHY2lPaU)|(?<apu>aGNIVWlPaU)|(?<apv>aGNIWWlPaU)|(?<aud>aGRXUWlPaU)|(?<b64>aU5qUWlP)|(?<crit>amNtbDBJanBi)|(?<cty>amRIa2lPaU)|(?<epk>bGNHc2lPbn)|(?<enc>bGJtTWlPaU)|(?<jku>cWEzVWlPaU)|(?<jwk>cWQyc2lPb)|(?<iss>cGMzTWlPaU)|(?<iv>cGRpSTZJ)|(?<kid>cmFXUWlP)|(?<key_ops>clpYbGZiM0J6SWpwY)|(?<kty>cmRIa2lPaUp)|(?<nonce>dWIyNWpaU0k2)|(?<p2c>d01tTWlP)|(?<p2s>d01uTWlPaU)|(?<ppt>d2NIUWlPaU)|(?<sub>emRXSWlPaU)|(?<svt>emRuUWlP)|(?<tag>MFlXY2lPaU)|(?<typ>MGVYQWlPaUp)|(?<url>MWNtd2l)|(?<use>MWMyVWlPaUp)|(?<ver>MlpYSWlPaU)|(?<version>MlpYSnphVzl1SWpv)|(?<x>NElqb2)|(?<x5c>NE5XTWlP)|(?<x5t>NE5YUWlPaU)|(?<x5ts256>NE5YUWpVekkxTmlJNkl)|(?<x5u>NE5YVWlPaU)|(?<zip>NmFYQWlPaU))[a-zA-Z0-9\\/\\\\_+\\-\\r\\n]{40,}={0,2}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "zxlk"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "kraken-access-token",
    "description": "Identified a Kraken Access Token, potentially compromising cryptocurrency trading accounts and financial security.",
    "source": `[\\w.-]{0,50}?(?:[kK][rR][aA][kK][eE][nN])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9\\/=_\\+\\-]{80,90})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "kraken"
    ],
    "allowlists": []
  },
  {
    "id": "kucoin-access-token",
    "description": "Found a Kucoin Access Token, risking unauthorized access to cryptocurrency exchange services and transactions.",
    "source": `[\\w.-]{0,50}?(?:[kK][uU][cC][oO][iI][nN])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{24})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "kucoin"
    ],
    "allowlists": []
  },
  {
    "id": "kucoin-secret-key",
    "description": "Discovered a Kucoin Secret Key, which could lead to compromised cryptocurrency operations and financial data breaches.",
    "source": `[\\w.-]{0,50}?(?:[kK][uU][cC][oO][iI][nN])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-F0-9a-f]{8}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{12})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "kucoin"
    ],
    "allowlists": []
  },
  {
    "id": "launchdarkly-access-token",
    "description": "Uncovered a Launchdarkly Access Token, potentially compromising feature flag management and application functionality.",
    "source": `[\\w.-]{0,50}?(?:[lL][aA][uU][nN][cC][hH][dD][aA][rR][kK][lL][yY])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9=_\\-]{40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "launchdarkly"
    ],
    "allowlists": []
  },
  {
    "id": "linear-api-key",
    "description": "Detected a Linear API Token, posing a risk to project management tools and sensitive task data.",
    "source": "lin_api_[A-Za-z0-9]{40}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "lin_api_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "linear-client-secret",
    "description": "Identified a Linear Client Secret, which may compromise secure integrations and sensitive project management data.",
    "source": `[\\w.-]{0,50}?(?:[lL][iI][nN][eE][aA][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "linear"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "linkedin-client-id",
    "description": "Found a LinkedIn Client ID, risking unauthorized access to LinkedIn integrations and professional data exposure.",
    "source": `[\\w.-]{0,50}?(?:[lL][iI][nN][kK][eE][dD][_-]?[iI][nN])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{14})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "linkedin",
      "linked_in",
      "linked-in"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "linkedin-client-secret",
    "description": "Discovered a LinkedIn Client secret, potentially compromising LinkedIn application integrations and user data.",
    "source": `[\\w.-]{0,50}?(?:[lL][iI][nN][kK][eE][dD][_-]?[iI][nN])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{16})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "linkedin",
      "linked_in",
      "linked-in"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "lob-api-key",
    "description": "Uncovered a Lob API Key, which could lead to unauthorized access to mailing and address verification services.",
    "source": `[\\w.-]{0,50}?(?:[lL][oO][bB])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}(([lL][iI][vV][eE]|[tT][eE][sS][tT])_[A-Fa-f0-9]{35})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "test_",
      "live_"
    ],
    "allowlists": []
  },
  {
    "id": "lob-pub-api-key",
    "description": "Detected a Lob Publishable API Key, posing a risk of exposing mail and print service integrations.",
    "source": `[\\w.-]{0,50}?(?:[lL][oO][bB])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}(([tT][eE][sS][tT]|[lL][iI][vV][eE])_[pP][uU][bB]_[A-Fa-f0-9]{31})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "test_pub",
      "live_pub",
      "_pub"
    ],
    "allowlists": []
  },
  {
    "id": "looker-client-id",
    "description": "Found a Looker Client ID, risking unauthorized access to a Looker account and exposing sensitive data.",
    "source": `[\\w.-]{0,50}?(?:[lL][oO][oO][kK][eE][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{20})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "looker"
    ],
    "allowlists": []
  },
  {
    "id": "looker-client-secret",
    "description": "Found a Looker Client Secret, risking unauthorized access to a Looker account and exposing sensitive data.",
    "source": `[\\w.-]{0,50}?(?:[lL][oO][oO][kK][eE][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{24})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "looker"
    ],
    "allowlists": []
  },
  {
    "id": "mailchimp-api-key",
    "description": "Identified a Mailchimp API key, potentially compromising email marketing campaigns and subscriber data.",
    "source": `[\\w.-]{0,50}?(?:[Mm][aA][iI][lL][cC][hH][iI][mM][pP][Ss][Dd][Kk].[iI][nN][iI][tT][iI][aA][lL][iI][zZ][eE]|[mM][aA][iI][lL][cC][hH][iI][mM][pP])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{32}-[uU][sS]\\d\\d)(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "mailchimp"
    ],
    "allowlists": []
  },
  {
    "id": "mailgun-private-api-token",
    "description": "Found a Mailgun private API token, risking unauthorized email service operations and data breaches.",
    "source": `[\\w.-]{0,50}?(?:[mM][aA][iI][lL][gG][uU][nN])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([kK][eE][yY]-[A-Fa-f0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "mailgun"
    ],
    "allowlists": []
  },
  {
    "id": "mailgun-pub-key",
    "description": "Discovered a Mailgun public validation key, which could expose email verification processes and associated data.",
    "source": `[\\w.-]{0,50}?(?:[mM][aA][iI][lL][gG][uU][nN])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([pP][uU][bB][kK][eE][yY]-[A-Fa-f0-9]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "mailgun"
    ],
    "allowlists": []
  },
  {
    "id": "mailgun-signing-key",
    "description": "Uncovered a Mailgun webhook signing key, potentially compromising email automation and data integrity.",
    "source": `[\\w.-]{0,50}?(?:[mM][aA][iI][lL][gG][uU][nN])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Ha-h0-9]{32}-[A-Ha-h0-9]{8}-[A-Ha-h0-9]{8})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "mailgun"
    ],
    "allowlists": []
  },
  {
    "id": "mapbox-api-token",
    "description": "Detected a MapBox API token, posing a risk to geospatial services and sensitive location data exposure.",
    "source": `[\\w.-]{0,50}?(?:[mM][aA][pP][bB][oO][xX])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([pP][kK]\\.[A-Za-z0-9]{60}\\.[A-Za-z0-9]{22})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "mapbox"
    ],
    "allowlists": []
  },
  {
    "id": "mattermost-access-token",
    "description": "Identified a Mattermost Access Token, which may compromise team communication channels and data privacy.",
    "source": `[\\w.-]{0,50}?(?:[mM][aA][tT][tT][eE][rR][mM][oO][sS][tT])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{26})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "mattermost"
    ],
    "allowlists": []
  },
  {
    "id": "maxmind-license-key",
    "description": "Discovered a potential MaxMind license key.",
    "source": `\\b([A-Za-z0-9]{6}_[A-Za-z0-9]{29}_mmk)(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "_mmk"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "messagebird-api-token",
    "description": "Found a MessageBird API token, risking unauthorized access to communication platforms and message data.",
    "source": `[\\w.-]{0,50}?(?:[mM][eE][sS][sS][aA][gG][eE][_-]?[bB][iI][rR][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{25})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "messagebird",
      "message-bird",
      "message_bird"
    ],
    "allowlists": []
  },
  {
    "id": "messagebird-client-id",
    "description": "Discovered a MessageBird client ID, potentially compromising API integrations and sensitive communication data.",
    "source": `[\\w.-]{0,50}?(?:[mM][eE][sS][sS][aA][gG][eE][_-]?[bB][iI][rR][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-F0-9a-f]{8}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{12})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "messagebird",
      "message-bird",
      "message_bird"
    ],
    "allowlists": []
  },
  {
    "id": "microsoft-teams-webhook",
    "description": "Uncovered a Microsoft Teams Webhook, which could lead to unauthorized access to team collaboration tools and data leaks.",
    "source": "https://[a-z0-9]+\\.webhook\\.office\\.com/webhookb2/[a-z0-9]{8}-([a-z0-9]{4}-){3}[a-z0-9]{12}@[a-z0-9]{8}-([a-z0-9]{4}-){3}[a-z0-9]{12}/IncomingWebhook/[a-z0-9]{32}/[a-z0-9]{8}-([a-z0-9]{4}-){3}[a-z0-9]{12}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "webhook.office.com",
      "webhookb2",
      "incomingwebhook"
    ],
    "allowlists": []
  },
  {
    "id": "netlify-access-token",
    "description": "Detected a Netlify Access Token, potentially compromising web hosting services and site management.",
    "source": `[\\w.-]{0,50}?(?:[nN][eE][tT][lL][iI][fF][yY])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9=_\\-]{40,46})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "netlify"
    ],
    "allowlists": []
  },
  {
    "id": "new-relic-browser-api-token",
    "description": "Identified a New Relic ingest browser API token, risking unauthorized access to application performance data and analytics.",
    "source": `[\\w.-]{0,50}?(?:[nN][eE][wW]-[rR][eE][lL][iI][cC]|[nN][eE][wW][rR][eE][lL][iI][cC]|[nN][eE][wW]_[rR][eE][lL][iI][cC])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([Nn][Rr][Jj][Ss]-[A-Fa-f0-9]{19})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "nrjs-"
    ],
    "allowlists": []
  },
  {
    "id": "new-relic-insert-key",
    "description": "Discovered a New Relic insight insert key, compromising data injection into the platform.",
    "source": `[\\w.-]{0,50}?(?:[nN][eE][wW]-[rR][eE][lL][iI][cC]|[nN][eE][wW][rR][eE][lL][iI][cC]|[nN][eE][wW]_[rR][eE][lL][iI][cC])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([Nn][Rr][Ii][Ii]-[A-Za-z0-9-]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "nrii-"
    ],
    "allowlists": []
  },
  {
    "id": "new-relic-user-api-id",
    "description": "Found a New Relic user API ID, posing a risk to application monitoring services and data integrity.",
    "source": `[\\w.-]{0,50}?(?:[nN][eE][wW]-[rR][eE][lL][iI][cC]|[nN][eE][wW][rR][eE][lL][iI][cC]|[nN][eE][wW]_[rR][eE][lL][iI][cC])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "new-relic",
      "newrelic",
      "new_relic"
    ],
    "allowlists": []
  },
  {
    "id": "new-relic-user-api-key",
    "description": "Discovered a New Relic user API Key, which could lead to compromised application insights and performance monitoring.",
    "source": `[\\w.-]{0,50}?(?:[nN][eE][wW]-[rR][eE][lL][iI][cC]|[nN][eE][wW][rR][eE][lL][iI][cC]|[nN][eE][wW]_[rR][eE][lL][iI][cC])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([Nn][Rr][Aa][Kk]-[A-Za-z0-9]{27})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "nrak"
    ],
    "allowlists": []
  },
  {
    "id": "notion-api-token",
    "description": "Notion API token",
    "source": `\\b(ntn_[0-9]{11}[A-Za-z0-9]{32}[A-Za-z0-9]{3})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "ntn_"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "npm-access-token",
    "description": "Uncovered an npm access token, potentially compromising package management and code repository access.",
    "source": `\\b([nN][pP][mM]_[A-Za-z0-9]{36})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "npm_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "nytimes-access-token",
    "description": "Detected a Nytimes Access Token, risking unauthorized access to New York Times APIs and content services.",
    "source": `[\\w.-]{0,50}?(?:[nN][yY][tT][iI][mM][eE][sS]|[nN][eE][wW]-[yY][oO][rR][kK]-[tT][iI][mM][eE][sS],|[nN][eE][wW][yY][oO][rR][kK][tT][iI][mM][eE][sS])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9=_\\-]{32})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "nytimes",
      "new-york-times",
      "newyorktimes"
    ],
    "allowlists": []
  },
  {
    "id": "octopus-deploy-api-key",
    "description": "Discovered a potential Octopus Deploy API key, risking application deployments and operational security.",
    "source": `\\b(API-[A-Z0-9]{26})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "api-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "okta-access-token",
    "description": "Identified an Okta Access Token, which may compromise identity management services and user authentication data.",
    "source": `[\\w.-]{0,50}?(?:[\\w.-]{0,50}?(?:(?:[Oo]kta|OKTA))(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3})(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}(00[\\w=\\-]{40})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "okta"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "openshift-user-token",
    "description": "Found an OpenShift user token, potentially compromising an OpenShift/Kubernetes cluster.",
    "source": "\\b(sha256~[\\w-]{43})(?:[^\\w-]|(?![\\s\\S]))", // gitleaks:allow
    "flags": "",
    "keywords": [
      "sha256~"
    ],
    "entropy": 3.5,
    "allowlists": []
  },
  {
    "id": "perplexity-api-key",
    "description": "Detected a Perplexity API key, which could lead to unauthorized access to Perplexity AI services and data exposure.",
    "source": `\\b(pplx-[a-zA-Z0-9]{48})(?:[\\x60'"\\s;]|\\\\[nr]|$|\\b)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "pplx-"
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "plaid-api-token",
    "description": "Discovered a Plaid API Token, potentially compromising financial data aggregation and banking services.",
    "source": `[\\w.-]{0,50}?(?:[pP][lL][aA][iI][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([aA][cC][cC][eE][sS][sS]-(?:[sS][aA][nN][dD][bB][oO][xX]|[dD][eE][vV][eE][lL][oO][pP][mM][eE][nN][tT]|[pP][rR][oO][dD][uU][cC][tT][iI][oO][nN])-[A-F0-9a-f]{8}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{12})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "plaid"
    ],
    "allowlists": []
  },
  {
    "id": "plaid-client-id",
    "description": "Uncovered a Plaid Client ID, which could lead to unauthorized financial service integrations and data breaches.",
    "source": `[\\w.-]{0,50}?(?:[pP][lL][aA][iI][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{24})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "plaid"
    ],
    "entropy": 3.5,
    "allowlists": []
  },
  {
    "id": "plaid-secret-key",
    "description": "Detected a Plaid Secret key, risking unauthorized access to financial accounts and sensitive transaction data.",
    "source": `[\\w.-]{0,50}?(?:[pP][lL][aA][iI][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{30})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "plaid"
    ],
    "entropy": 3.5,
    "allowlists": []
  },
  {
    "id": "planetscale-api-token",
    "description": "Identified a PlanetScale API token, potentially compromising database management and operations.",
    "source": `\\b(pscale_tkn_[\\w=\\.-]{32,64})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "pscale_tkn_"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "planetscale-oauth-token",
    "description": "Found a PlanetScale OAuth token, posing a risk to database access control and sensitive data integrity.",
    "source": `\\b(pscale_oauth_[\\w=\\.-]{32,64})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "pscale_oauth_"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "planetscale-password",
    "description": "Discovered a PlanetScale password, which could lead to unauthorized database operations and data breaches.",
    "source": `\\b([pP][sS][cC][aA][lL][eE]_[pP][wW]_[\\w=\\.-]{32,64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "pscale_pw_"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "postman-api-token",
    "description": "Uncovered a Postman API token, potentially compromising API testing and development workflows.",
    "source": `\\b(PMAK-[A-Fa-f0-9]{24}\\-[A-Fa-f0-9]{34})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "pmak-"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "prefect-api-token",
    "description": "Detected a Prefect API token, risking unauthorized access to workflow management and automation services.",
    "source": `\\b(pnu_[a-zA-Z0-9]{36})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "pnu_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "privateai-api-token",
    "description": "Identified a PrivateAI Token, posing a risk of unauthorized access to AI services and data manipulation.",
    "source": `[\\w.-]{0,50}?(?:[\\w.-]{0,50}?(?:[pP][rR][iI][vV][aA][tT][eE][_-]?[aA][iI])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3})(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([a-z0-9]{32})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "privateai",
      "private_ai",
      "private-ai"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "pypi-upload-token",
    "description": "Discovered a PyPI upload token, potentially compromising Python package distribution and repository integrity.",
    "source": "pypi-AgEIcHlwaS5vcmc[\\w-]{50,1000}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "pypi-ageichlwas5vcmc"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "rapidapi-access-token",
    "description": "Uncovered a RapidAPI Access Token, which could lead to unauthorized access to various APIs and data services.",
    "source": `[\\w.-]{0,50}?(?:[rR][aA][pP][iI][dD][aA][pP][iI])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9_-]{50})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "rapidapi"
    ],
    "allowlists": []
  },
  {
    "id": "readme-api-token",
    "description": "Detected a Readme API token, risking unauthorized documentation management and content exposure.",
    "source": `\\b(rdme_[a-z0-9]{70})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "rdme_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "rubygems-api-token",
    "description": "Identified a Rubygem API token, potentially compromising Ruby library distribution and package management.",
    "source": `\\b(rubygems_[a-f0-9]{48})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "rubygems_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "scalingo-api-token",
    "description": "Found a Scalingo API token, posing a risk to cloud platform services and application deployment security.",
    "source": `\\b(tk-us-[\\w-]{48})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "tk-us-"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "sendbird-access-id",
    "description": "Discovered a Sendbird Access ID, which could compromise chat and messaging platform integrations.",
    "source": `[\\w.-]{0,50}?(?:[sS][eE][nN][dD][bB][iI][rR][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-F0-9a-f]{8}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{12})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sendbird"
    ],
    "allowlists": []
  },
  {
    "id": "sendbird-access-token",
    "description": "Uncovered a Sendbird Access Token, potentially risking unauthorized access to communication services and user data.",
    "source": `[\\w.-]{0,50}?(?:[sS][eE][nN][dD][bB][iI][rR][dD])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sendbird"
    ],
    "allowlists": []
  },
  {
    "id": "sendgrid-api-token",
    "description": "Detected a SendGrid API token, posing a risk of unauthorized email service operations and data exposure.",
    "source": `\\b(SG\\.[A-Za-z0-9=_\\-\\.]{66})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sg."
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "sendinblue-api-token",
    "description": "Identified a Sendinblue API token, which may compromise email marketing services and subscriber data privacy.",
    "source": `\\b(xkeysib-[a-f0-9]{64}\\-[A-Za-z0-9]{16})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "xkeysib-"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "sentry-access-token",
    "description": "Found a Sentry.io Access Token (old format), risking unauthorized access to error tracking services and sensitive application data.",
    "source": `[\\w.-]{0,50}?(?:[sS][eE][nN][tT][rR][yY])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sentry"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "sentry-org-token",
    "description": "Found a Sentry.io Organization Token, risking unauthorized access to error tracking services and sensitive application data.",
    "source": "\\bsntrys_eyJpYXQiO[a-zA-Z0-9+/]{10,200}(?:LCJyZWdpb25fdXJs|InJlZ2lvbl91cmwi|cmVnaW9uX3VybCI6)[a-zA-Z0-9+/]{10,200}={0,2}_[a-zA-Z0-9+/]{43}(?:[^a-zA-Z0-9+/]|(?![\\s\\S]))", // gitleaks:allow
    "flags": "",
    "keywords": [
      "sntrys_eyjpyxqio"
    ],
    "entropy": 4.5,
    "allowlists": []
  },
  {
    "id": "sentry-user-token",
    "description": "Found a Sentry.io User Token, risking unauthorized access to error tracking services and sensitive application data.",
    "source": `\\b(sntryu_[a-f0-9]{64})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sntryu_"
    ],
    "entropy": 3.5,
    "allowlists": []
  },
  {
    "id": "settlemint-application-access-token",
    "description": "Found a Settlemint Application Access Token.",
    "source": `\\b(sm_aat_[a-zA-Z0-9]{16})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sm_aat"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "settlemint-personal-access-token",
    "description": "Found a Settlemint Personal Access Token.",
    "source": `\\b(sm_pat_[a-zA-Z0-9]{16})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sm_pat"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "settlemint-service-access-token",
    "description": "Found a Settlemint Service Access Token.",
    "source": `\\b(sm_sat_[a-zA-Z0-9]{16})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sm_sat"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "shippo-api-token",
    "description": "Discovered a Shippo API token, potentially compromising shipping services and customer order data.",
    "source": `\\b(shippo_(?:live|test)_[a-fA-F0-9]{40})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "shippo_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "shopify-access-token",
    "description": "Uncovered a Shopify access token, which could lead to unauthorized e-commerce platform access and data breaches.",
    "source": "shpat_[a-fA-F0-9]{32}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "shpat_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "shopify-custom-access-token",
    "description": "Detected a Shopify custom access token, potentially compromising custom app integrations and e-commerce data security.",
    "source": "shpca_[a-fA-F0-9]{32}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "shpca_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "shopify-private-app-access-token",
    "description": "Identified a Shopify private app access token, risking unauthorized access to private app data and store operations.",
    "source": "shppa_[a-fA-F0-9]{32}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "shppa_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "shopify-shared-secret",
    "description": "Found a Shopify shared secret, posing a risk to application authentication and e-commerce platform security.",
    "source": "shpss_[a-fA-F0-9]{32}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "shpss_"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "sidekiq-secret",
    "description": "Discovered a Sidekiq Secret, which could lead to compromised background job processing and application data breaches.",
    "source": `[\\w.-]{0,50}?(?:[Bb][Uu][Nn][Dd][Ll][Ee]_[Ee][Nn][Tt][Ee][Rr][Pp][Rr][Ii][Ss][Ee]__[Cc][Oo][Nn][Tt][Rr][Ii][Bb][Ss][Yy][Ss]__[Cc][Oo][Mm]|[Bb][Uu][Nn][Dd][Ll][Ee]_[Gg][Ee][Mm][Ss]__[Cc][Oo][Nn][Tt][Rr][Ii][Bb][Ss][Yy][Ss]__[Cc][Oo][Mm])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Fa-f0-9]{8}:[A-Fa-f0-9]{8})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "bundle_enterprise__contribsys__com",
      "bundle_gems__contribsys__com"
    ],
    "allowlists": []
  },
  {
    "id": "sidekiq-sensitive-url",
    "description": "Uncovered a Sidekiq Sensitive URL, potentially exposing internal job queues and sensitive operation details.",
    "source": "\\b[hH][tT][tT][pP][sS]?://([A-Fa-f0-9]{8}:[A-Fa-f0-9]{8})@(?:[gG][eE][mM][sS].[cC][oO][nN][tT][rR][iI][bB][sS][yY][sS].[cC][oO][mM]|[eE][nN][tT][eE][rR][pP][rR][iI][sS][eE].[cC][oO][nN][tT][rR][iI][bB][sS][yY][sS].[cC][oO][mM])(?:[\\/|\\#|\\?|:]|$)", // gitleaks:allow
    "flags": "",
    "keywords": [
      "gems.contribsys.com",
      "enterprise.contribsys.com"
    ],
    "allowlists": []
  },
  {
    "id": "snyk-api-token",
    "description": "Uncovered a Snyk API token, potentially compromising software vulnerability scanning and code security.",
    "source": `[\\w.-]{0,50}?(?:[sS][nN][yY][kK][_.-]?(?:(?:[aA][pP][iI]|[oO][aA][uU][tT][hH])[_.-]?)?(?:[kK][eE][yY]|[tT][oO][kK][eE][nN]))(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-F0-9a-f]{8}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{12})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "snyk"
    ],
    "allowlists": []
  },
  {
    "id": "sonar-api-token",
    "description": "Uncovered a Sonar API token, potentially compromising software vulnerability scanning and code security.",
    "source": `[\\w.-]{0,50}?(?:[sS][oO][nN][aA][rR][_.-]?([lL][oO][gG][iI][nN]|[tT][oO][kK][eE][nN]))(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}((?:[sS][qQ][uU]_|[sS][qQ][pP]_|[sS][qQ][aA]_)?[A-Za-z0-9=_\\-]{40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sonar"
    ],
    "secretGroup": 2,
    "allowlists": []
  },
  {
    "id": "sourcegraph-access-token",
    "description": "Sourcegraph is a code search and navigation engine.",
    "source": `\\b(\\b([sS][gG][pP]_(?:[A-Fa-fa-fA-F0-9]{16}|[lL][oO][cC][aA][lL])_[A-Fa-fa-fA-F0-9]{40}|[sS][gG][pP]_[A-Fa-fa-fA-F0-9]{40}|[A-Fa-fa-fA-F0-9]{40})\\b)(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sgp_",
      "sourcegraph"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "square-access-token",
    "description": "Detected a Square Access Token, risking unauthorized payment processing and financial transaction exposure.",
    "source": `\\b((?:EAAA|sq0atp-)[\\w-]{22,60})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sq0atp-",
      "eaaa"
    ],
    "entropy": 2,
    "allowlists": []
  },
  {
    "id": "squarespace-access-token",
    "description": "Identified a Squarespace Access Token, which may compromise website management and content control on Squarespace.",
    "source": `[\\w.-]{0,50}?(?:[sS][qQ][uU][aA][rR][eE][sS][pP][aA][cC][eE])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-F0-9a-f]{8}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{4}-[A-F0-9a-f]{12})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "squarespace"
    ],
    "allowlists": []
  },
  {
    "id": "sumologic-access-id",
    "description": "Discovered a SumoLogic Access ID, potentially compromising log management services and data analytics integrity.",
    "source": `[\\w.-]{0,50}?(?:[\\w.-]{0,50}?(?:(?:[Ss]umo|SUMO))(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3})(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}(su[a-zA-Z0-9]{12})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sumo"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "sumologic-access-token",
    "description": "Uncovered a SumoLogic Access Token, which could lead to unauthorized access to log data and analytics insights.",
    "source": `[\\w.-]{0,50}?(?:(?:[Ss]umo|SUMO))(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{64})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "sumo"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "telegram-bot-api-token",
    "description": "Detected a Telegram Bot API Token, risking unauthorized bot operations and message interception on Telegram.",
    "source": `[\\w.-]{0,50}?(?:[tT][eE][lL][eE][gG][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([0-9]{5,16}:(?:A)[A-Za-z0-9_\\-]{34})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "telegr"
    ],
    "allowlists": []
  },
  {
    "id": "travisci-access-token",
    "description": "Identified a Travis CI Access Token, potentially compromising continuous integration services and codebase security.",
    "source": `[\\w.-]{0,50}?(?:[tT][rR][aA][vV][iI][sS])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{22})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "travis"
    ],
    "allowlists": []
  },
  {
    "id": "twilio-api-key",
    "description": "Found a Twilio API Key, posing a risk to communication services and sensitive customer interaction data.",
    "source": "SK[0-9a-fA-F]{32}", // gitleaks:allow
    "flags": "",
    "keywords": [
      "sk"
    ],
    "entropy": 3,
    "allowlists": []
  },
  {
    "id": "twitch-api-token",
    "description": "Discovered a Twitch API token, which could compromise streaming services and account integrations.",
    "source": `[\\w.-]{0,50}?(?:[tT][wW][iI][tT][cC][hH])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{30})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "twitch"
    ],
    "allowlists": []
  },
  {
    "id": "twitter-access-secret",
    "description": "Uncovered a Twitter Access Secret, potentially risking unauthorized Twitter integrations and data breaches.",
    "source": `[\\w.-]{0,50}?(?:[tT][wW][iI][tT][tT][eE][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{45})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "twitter"
    ],
    "allowlists": []
  },
  {
    "id": "twitter-access-token",
    "description": "Detected a Twitter Access Token, posing a risk of unauthorized account operations and social media data exposure.",
    "source": `[\\w.-]{0,50}?(?:[tT][wW][iI][tT][tT][eE][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([0-9]{15,25}-[A-Za-za-zA-Z0-9]{20,40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "twitter"
    ],
    "allowlists": []
  },
  {
    "id": "twitter-api-key",
    "description": "Identified a Twitter API Key, which may compromise Twitter application integrations and user data security.",
    "source": `[\\w.-]{0,50}?(?:[tT][wW][iI][tT][tT][eE][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{25})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "twitter"
    ],
    "allowlists": []
  },
  {
    "id": "twitter-api-secret",
    "description": "Found a Twitter API Secret, risking the security of Twitter app integrations and sensitive data access.",
    "source": `[\\w.-]{0,50}?(?:[tT][wW][iI][tT][tT][eE][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{50})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "twitter"
    ],
    "allowlists": []
  },
  {
    "id": "twitter-bearer-token",
    "description": "Discovered a Twitter Bearer Token, potentially compromising API access and data retrieval from Twitter.",
    "source": `[\\w.-]{0,50}?(?:[tT][wW][iI][tT][tT][eE][rR])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([Aa]{22}[A-Za-za-zA-Z0-9%]{80,100})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "twitter"
    ],
    "allowlists": []
  },
  {
    "id": "typeform-api-token",
    "description": "Uncovered a Typeform API token, which could lead to unauthorized survey management and data collection.",
    "source": `[\\w.-]{0,50}?(?:[tT][yY][pP][eE][fF][oO][rR][mM])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([tT][fF][pP]_[A-Za-z0-9\\-_\\.=]{59})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "tfp_"
    ],
    "allowlists": []
  },
  {
    "id": "vault-batch-token",
    "description": "Detected a Vault Batch Token, risking unauthorized access to secret management services and sensitive data.",
    "source": `\\b(hvb\\.[\\w-]{138,300})(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "hvb."
    ],
    "entropy": 4,
    "allowlists": []
  },
  {
    "id": "vault-service-token",
    "description": "Identified a Vault Service Token, potentially compromising infrastructure security and access to sensitive credentials.",
    "source": `\\b((?:hvs\\.[\\w-]{90,120}|s\\.(?:[A-Za-z0-9]{24})))(?:[\\x60'"\\s;]|\\\\[nr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "hvs.",
      "s."
    ],
    "entropy": 3.5,
    "allowlists": [
      {
        "target": "secret",
        "regexes": [
          {
            "source": "s\\.[A-Za-z]{24}", // gitleaks:allow
            "flags": ""
          }
        ],
        "stopwords": []
      }
    ]
  },
  {
    "id": "yandex-access-token",
    "description": "Found a Yandex Access Token, posing a risk to Yandex service integrations and user data privacy.",
    "source": `[\\w.-]{0,50}?(?:[yY][aA][nN][dD][eE][xX])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([tT]1\\.[a-zA-ZA-Z0-9a-z_-]+[=]{0,2}\\.[a-zA-ZA-Z0-9a-z_-]{86}[=]{0,2})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "yandex"
    ],
    "allowlists": []
  },
  {
    "id": "yandex-api-key",
    "description": "Discovered a Yandex API Key, which could lead to unauthorized access to Yandex services and data manipulation.",
    "source": `[\\w.-]{0,50}?(?:[yY][aA][nN][dD][eE][xX])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([Aa][Qq][Vv][Nn][a-zA-ZA-Za-z0-9_\\-]{35,38})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "yandex"
    ],
    "allowlists": []
  },
  {
    "id": "yandex-aws-access-token",
    "description": "Uncovered a Yandex AWS Access Token, potentially compromising cloud resource access and data security on Yandex Cloud.",
    "source": `[\\w.-]{0,50}?(?:[yY][aA][nN][dD][eE][xX])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([Yy][Cc][A-Za-za-zA-Z0-9_\\-]{38})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "yandex"
    ],
    "allowlists": []
  },
  {
    "id": "zendesk-secret-key",
    "description": "Detected a Zendesk Secret Key, risking unauthorized access to customer support services and sensitive ticketing data.",
    "source": `[\\w.-]{0,50}?(?:[zZ][eE][nN][dD][eE][sS][kK])(?:[ \\t\\w.-]{0,20})[\\s'"]{0,3}(?:=|>|:{1,3}=|\\|\\||:|=>|\\?=|,)[\\x60'"\\s=]{0,5}([A-Za-z0-9]{40})(?:[\\x60'"\\s;]|\\\\[NRnr]|$)`, // gitleaks:allow
    "flags": "",
    "keywords": [
      "zendesk"
    ],
    "allowlists": []
  }
];

// ../../packages/hub-shield/src/rules.ts
var GENERIC_RULE_ID = "generic-api-key";
var compileRegex = ({ source, flags }) => new RegExp(source, flags);
var globalAllowlist = {
  target: "secret",
  regexes: GITLEAKS_GLOBAL_ALLOWLIST.regexes.map(compileRegex),
  stopwords: [...GITLEAKS_GLOBAL_ALLOWLIST.stopwords]
};
var compiled = /* @__PURE__ */ new Map();
var CURL_GAP = 300;
function boundedSource(rule) {
  if (rule.id !== "curl-auth-header" && rule.id !== "curl-auth-user") return rule.source;
  return rule.source.replace(/\.\*\?/g, `.{0,${CURL_GAP}}?`).replace(/\.\*(?!\?)/g, `.{0,${CURL_GAP}}`);
}
function compileRule(rule) {
  let entry = compiled.get(rule.id);
  if (!entry) {
    const flags = `${rule.flags}dg`;
    entry = {
      rule,
      re: new RegExp(boundedSource(rule), flags),
      allowlists: rule.allowlists.map((a) => ({
        target: a.target,
        regexes: a.regexes.map(compileRegex),
        stopwords: a.stopwords
      }))
    };
    compiled.set(rule.id, entry);
  }
  return entry;
}
var MAX_ALLOWLIST_SUBJECT = 512;
function lineAround(text, start, end) {
  const lo = Math.max(0, start - MAX_ALLOWLIST_SUBJECT);
  const hi = Math.min(text.length, end + MAX_ALLOWLIST_SUBJECT);
  const window = text.slice(lo, hi);
  const from = window.lastIndexOf("\n", start - lo - 1) + 1;
  const to = window.indexOf("\n", end - lo);
  return window.slice(from, to === -1 ? window.length : to);
}
function allowed(list2, text, match, secret) {
  const lower3 = secret.toLowerCase();
  if (list2.stopwords.some((word) => lower3.includes(word))) return true;
  if (list2.regexes.length === 0) return false;
  const subject = list2.target === "secret" ? secret.slice(0, MAX_ALLOWLIST_SUBJECT) : list2.target === "match" ? text.slice(match[0], Math.min(match[1], match[0] + MAX_ALLOWLIST_SUBJECT)) : lineAround(text, match[0], match[1]);
  return list2.regexes.some((re) => re.test(subject));
}
function findRule(entry, text) {
  const { rule, re, allowlists } = entry;
  const spans = [];
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const whole = m.indices?.[0];
    if (!whole || m[0].length === 0) {
      re.lastIndex += 1;
      continue;
    }
    const group = rule.secretGroup ?? (m.length > 1 ? 1 : 0);
    const range = m.indices?.[group] ?? whole;
    const secret = text.slice(range[0], range[1]);
    if (rule.entropy !== void 0 && shannonEntropy(secret) < rule.entropy) continue;
    if ([globalAllowlist, ...allowlists].some((list2) => allowed(list2, text, whole, secret))) continue;
    spans.push({ start: range[0], end: range[1] });
  }
  return spans;
}
var ALL_KEYWORDS = [...new Set(GITLEAKS_RULES.flatMap((rule) => rule.keywords))];
function activeRules(text) {
  const lower3 = text.toLowerCase();
  const present = new Set(ALL_KEYWORDS.filter((keyword) => lower3.includes(keyword)));
  return GITLEAKS_RULES.filter((rule) => rule.keywords.length === 0 || rule.keywords.some((keyword) => present.has(keyword)));
}
function scanGitleaks(text) {
  const typed = [];
  const generic = [];
  for (const rule of activeRules(text)) {
    const spans = findRule(compileRule(rule), text);
    if (spans.length > 0) (rule.id === GENERIC_RULE_ID ? generic : typed).push({ type: rule.id, spans });
  }
  return { typed, generic };
}
var GITLEAKS_RULE_IDS = GITLEAKS_RULES.map((rule) => rule.id);

// ../../packages/hub-shield/src/text.ts
function analyzeText(text) {
  if (typeof text !== "string" || text.length === 0) return { findings: [], signals: [] };
  const accepted = [];
  for (const detector of DETECTORS) mergeFindings(accepted, detector.type, detector.find(text));
  const { typed, generic } = scanGitleaks(text);
  for (const hit of typed) mergeFindings(accepted, hit.type, hit.spans);
  for (const hit of generic) mergeFindings(accepted, hit.type, hit.spans);
  const entropy = findHighEntropy(text);
  mergeFindings(
    accepted,
    "high_entropy",
    entropy.filter((hit) => hit.keyword)
  );
  const signals = [];
  for (const hit of entropy) {
    if (hit.keyword) continue;
    if (accepted.some((f) => f.start < hit.end && hit.start < f.end)) continue;
    signals.push({ type: "high_entropy", start: hit.start, end: hit.end });
  }
  return { findings: accepted, signals };
}
function scanText(text) {
  return analyzeText(text).findings;
}

// ../../packages/hub-shield/src/index.ts
function scanText2(text) {
  return scanText(text);
}

// stub:secrets
var findings = (text) => scanText2(String(text ?? "")).map((f) => ({ type: f.type, start: f.start, end: f.end }));

// scripts/import-sb/lib.mjs
var PROD_API = "https://api.memcastle.com";
var count2 = (obj, key) => obj[key] = (obj[key] ?? 0) + 1;
var RUN_RE = /^[0-9A-HJKMNP-TV-Z]{26}$/;
function target(api) {
  let u;
  try {
    u = new URL(api);
  } catch {
    throw new Error("--api must be an origin like https://api.memcastle.com");
  }
  if (u.protocol !== "https:" || u.username || u.password || u.pathname !== "/" || u.search || u.hash) {
    throw new Error("--api must be a bare https origin");
  }
  if (u.origin === PROD_API) return { origin: u.origin, dev: false };
  if (prodReasons(u.origin).length === 0) return { origin: u.origin, dev: true };
  throw new Error(`refusing: ${u.hostname} is neither the Memcastle API nor a dev-lane branch host`);
}
function assertRunId(id) {
  if (typeof id !== "string" || !RUN_RE.test(id)) throw new Error("--undo takes the run id the import printed (26 characters)");
  return id;
}
function lookOutside(abs) {
  try {
    const real = realpathSync(abs);
    const st = statSync2(real);
    return { real, size: st.size, file: st.isFile() };
  } catch {
    return null;
  }
}
var realHome = () => {
  try {
    return realpathSync(homedir2());
  } catch {
    return homedir2();
  }
};
var posix = (...parts) => parts.filter(Boolean).join("/");
var AGENT_FILE = /^(agents|claude|gemini|prompt|skill)\.md$|^copilot-instructions\.md$/i;
function loadFolder(dir, { exclude = [], include = [], untrusted = [], review = { decisions: {} }, depth = 2, now = Date.now(), choose = {}, trusted = [], sort = {}, buckets = [], bucketBy = [], team = null, outside = "leave", home = realHome(), look = lookOutside } = {}) {
  const facts = review.facts ?? {};
  let root;
  try {
    root = realpathSync(dir);
    if (!lstatSync(root).isDirectory()) throw new Error("not a folder");
  } catch {
    throw new Error(`no folder at ${dir}`);
  }
  const left = new Set(norm(exclude));
  const only = norm(include);
  const wanted = (path, isDir) => only.length === 0 || only.some((i) => under(path, i) || isDir && i.startsWith(`${path}/`));
  const hasObsidian = (() => {
    try {
      return lstatSync(join5(root, ".obsidian")).isDirectory();
    } catch {
      return false;
    }
  })();
  const settings = hasObsidian ? readSettings((rel) => readFileSync3(join5(root, rel), "utf8")) : { ignore: [], templates: [], attachments: "" };
  const entries = [];
  const dirFiles = /* @__PURE__ */ new Map();
  const hidden = [];
  const skipped = { excluded: 0, notIncluded: 0, link: 0 };
  let seen = 0;
  const countBelow = (rel) => {
    let n = 0;
    for (const e of readdirSync2(join5(root, rel), { withFileTypes: true })) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      if (e.isDirectory() && !e.isSymbolicLink()) n += countBelow(posix(rel, e.name));
      else n++;
    }
    return n;
  };
  const walk = (rel) => {
    const list2 = readdirSync2(join5(root, rel), { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1);
    for (const e of list2) {
      const onDisk = posix(rel, e.name);
      const path = onDisk.normalize("NFC");
      if (e.name.startsWith(".") || e.name === "node_modules") {
        hidden.push(path);
        continue;
      }
      const isDir = e.isDirectory() && !e.isSymbolicLink();
      if (left.has(path) || !wanted(path, isDir)) {
        const n = isDir ? countBelow(onDisk) : 1;
        seen += n;
        skipped[left.has(path) ? "excluded" : "notIncluded"] += n;
      } else if (e.isSymbolicLink()) {
        seen++;
        skipped.link++;
      } else if (isDir) walk(onDisk);
      else if (!e.isFile()) continue;
      else {
        seen++;
        const st = lstatSync(join5(root, onDisk));
        const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
        dirFiles.set(parent, [...dirFiles.get(parent) ?? [], e.name]);
        entries.push({ path, onDisk, dir: parent, size: st.size, mtimeMs: st.mtimeMs, md: /\.md$/i.test(e.name), agent: AGENT_FILE.test(e.name), ignored: ignoredBy(path, settings.ignore) });
      }
    }
  };
  walk("");
  for (const e of entries) if (e.md && !e.agent) e.raw = readFileSync3(join5(root, e.onDisk), "utf8");
  return planFolder({ root, entries, dirFiles, hidden, skipped, seen, settings, hasObsidian }, { untrusted, review, depth, now, choose, trusted, sort, buckets, bucketBy, team, outside, home, vocab: FACT_VOCAB, facts }, findings, look);
}
var REPEATABLE = /\/docs$|^\/v1\/files(\/|\?|$)|^\/v1\/imports\/[^/]+(\/(resume|commit|undo|report))?(\?.*)?$/;
function apiClient(origin, auth, { fetchImpl = fetch, wait = sleep, maxRetries = 5 } = {}) {
  async function send(method, path, body) {
    const repeatable = method === "GET" || REPEATABLE.test(path);
    const bytes = body instanceof Uint8Array;
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      const bearer = await auth.get();
      let res;
      try {
        res = await fetchImpl(`${origin}${path}`, {
          method,
          redirect: "manual",
          headers: { authorization: `Bearer ${bearer}`, ...body ? { "content-type": bytes ? "application/octet-stream" : "application/json" } : {} },
          body: body ? bytes ? body : JSON.stringify(body) : void 0
        });
      } catch (e) {
        if (!repeatable || attempt >= maxRetries) throw new Error(`${method} ${path.replace(/\?.*/, "")}: no answer (${e?.cause?.code ?? e?.name ?? "network"})`, { cause: e });
        await wait(500 * 2 ** attempt);
        continue;
      }
      if (res.status === 401 && auth.refresh && !refreshed) {
        refreshed = true;
        await auth.refresh(bearer);
        continue;
      }
      if (res.status === 429 && attempt < maxRetries) {
        await wait(Math.max(1, Number(res.headers.get("retry-after") ?? 2)) * 1e3);
        continue;
      }
      if (res.status >= 500 && repeatable && attempt < maxRetries) {
        await wait(500 * 2 ** attempt);
        continue;
      }
      return res;
    }
  }
  async function call(method, path, body) {
    const res = await send(method, path, body);
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }
  async function ok(method, path, body) {
    const r = await call(method, path, body);
    if (r.status !== 200 && r.status !== 201) {
      const e = r.json?.error ?? {};
      throw new Error(`${method} ${path.replace(/\?.*/, "")} → ${r.status} ${e.code ?? ""}${e.message ? `: ${e.message}` : ""}`);
    }
    return r;
  }
  return { call, ok, raw: send };
}
async function personalBucket(api) {
  const { json } = await api.ok("GET", "/v1/buckets");
  const roots = json.buckets.filter((b) => b.space?.kind === "private" && b.kind === "root");
  if (roots.length !== 1) {
    throw new Error(`expected one private Personal bucket, this sign-in sees ${roots.length}`);
  }
  return roots[0];
}
var indexLib = {
  indexStatus: async (api) => {
    const r = await api.call("GET", "/v1/memories/index-status");
    return r.status === 200 ? r.json : null;
  },
  indexDone: (st) => !!st && st.spaces.every((x) => x.queued === 0 && x.indexed === x.indexable)
};
var FACT_VOCAB = { byLabel: builtinByLabel };
async function importVault(api, bucket, docs, { vaultId: id, label: label2, onRun, dryRun = false } = {}) {
  const watched = {
    call: api.call,
    ok: async (method, path, body) => {
      const r = await api.ok(method, path, body);
      if (method === "POST" && path === "/v1/imports") await onRun?.(r.json.runId);
      return r;
    }
  };
  const out = await seedImport({ api: watched }, docs, { vaultId: id, label: label2, bucket, dryRun });
  const byHash = new Map(docs.map((d) => [sha(d.path), d.path]));
  const reasons = {};
  for (const r of out.refused) count2(reasons, r.reason ?? "refused");
  return {
    runId: out.runId,
    counts: out.counts,
    // The vault identity the server used for this run (source + the hash of the vault id): a later run of the same
    // vault, such as a files run, reports the same one.
    vault: { source: out.vault?.source, id, hash: out.vault?.hash },
    // A note over the request size cap never reaches the run, so the run's own counts don't have it.
    refused: out.refused.map((r) => ({ path: byHash.get(r.pathHash), reason: r.reason })),
    refusedReasons: reasons,
    // Lines that read like an instruction to an AI: replaced by the server, the note kept.
    masked: out.masked.map((m) => ({ path: byHash.get(m.pathHash), lines: m.lines })),
    outcome: out.outcome
  };
}
async function searchable(api, opts) {
  try {
    await waitIndexed({ api, lib: indexLib }, opts);
    return true;
  } catch {
    return false;
  }
}
var IMPORT_GROUPS = ["notes", "sources", "extractions", "tools", "reference", "files", "datasets", "facts"];
async function undoRun(api, runId, group) {
  if (group !== void 0 && !IMPORT_GROUPS.includes(group)) throw new Error(`--group is one of ${IMPORT_GROUPS.join(", ")}`);
  const r = await api.call("POST", `/v1/imports/${assertRunId(runId)}/undo`, group ? { group } : {});
  if (r.status === 404) {
    throw new Error("no such run in your account: check the run id, and sign in as the person who imported it");
  }
  if (r.status !== 200) throw new Error(`undo → ${r.status} ${r.json?.error?.code ?? ""}: ${r.json?.error?.message ?? ""}`);
  return r.json;
}

// scripts/import-sb/secret-review.mjs
import { mkdirSync as mkdirSync3, readFileSync as readFileSync4, writeFileSync as writeFileSync3 } from "node:fs";
import { dirname as dirname3, join as join6 } from "node:path";
import { pathToFileURL } from "node:url";
var defaultReviewDir = () => join6(memcastleHome(), "import-review");
var defaultReviewFile = (vaultId) => join6(defaultReviewDir(), `${vaultId.replace(/[^\w.-]/g, "_")}.json`);
var obsidianFile = (path) => {
  const bare = path.replace(/\.md$/i, "");
  return /\.[^./]+$/.test(bare) ? path : bare;
};
function linkTo({ root, path, obsidian, vaultName }) {
  if (obsidian) return `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(obsidianFile(path))}`;
  return pathToFileURL(join6(root, path)).href;
}
var factAnswer = (a) => a && typeof a === "object" && (a.by === "person" || a.by === "model") && (a.owner === null || typeof a.owner === "string" && a.owner.length <= 120) ? { owner: a.owner, by: a.by, ...typeof a.prompt === "string" ? { prompt: a.prompt.slice(0, 40) } : {} } : null;
function loadReview(file) {
  try {
    const j = JSON.parse(readFileSync4(file, "utf8"));
    if (j?.version === 1 && j.decisions && typeof j.decisions === "object") {
      const facts = {};
      for (const [id, a] of Object.entries(j.facts && typeof j.facts === "object" ? j.facts : {})) {
        const ok = /^fa-[0-9a-f]{8}$/.test(id) && factAnswer(a);
        if (ok) facts[id] = ok;
      }
      return { decisions: { ...j.decisions }, facts, ...typeof j.root === "string" ? { root: j.root } : {} };
    }
  } catch {
  }
  return { decisions: {}, facts: {} };
}
function saveReview(file, review) {
  mkdirSync3(dirname3(file), { recursive: true });
  const facts = review.facts && Object.keys(review.facts).length ? { facts: review.facts } : {};
  writeFileSync3(file, `${JSON.stringify({ version: 1, ...review.root ? { root: review.root } : {}, decisions: review.decisions, ...facts }, null, 2)}
`, { mode: 384 });
}

// ../../packages/hub-core/src/docs-links.ts
var DOCS_BASE_URL = "https://docs.memcastle.com";
var DOCS_LINKS = {
  start: "/start",
  // Connecting an agent: one page per agent Memcastle supports (the console's Connect your agent list).
  connect: "/connect",
  "connect.claude-code": "/connect/claude-code",
  "connect.claude": "/connect/claude",
  "connect.chatgpt": "/connect/chatgpt",
  "connect.cursor": "/connect/cursor",
  "connect.codex": "/connect/codex",
  // How an import works, and the pages its plan and summary link to.
  import: "/import",
  "import.plan": "/import/plan",
  "import.skipped": "/import/skipped",
  "import.files": "/import/files",
  "import.undo": "/import/undo",
  "import.resume": "/import/resume",
  // The questions an import asks: one page each.
  "import.questions": "/import/questions",
  "import.secrets": "/import/secrets",
  "import.extractions": "/import/extractions",
  "import.work-folders": "/import/work-folders",
  "import.undated-notes": "/import/undated-notes",
  "import.not-notes": "/import/not-notes",
  "import.sort": "/import/sort",
  "import.sort.series": "/import/sort/series",
  "import.sort.catalog": "/import/sort/catalog",
  "import.sort.facts": "/import/sort/facts",
  "import.sort.bucket": "/import/sort/bucket",
  "import.sort.team-space": "/import/sort/team-space",
  // Concepts the question pages and guides lean on.
  "concepts.recall": "/concepts/recall",
  "concepts.buckets": "/concepts/buckets",
  "concepts.spaces": "/concepts/spaces",
  "concepts.series": "/concepts/series",
  "concepts.catalogs": "/concepts/catalogs",
  "concepts.sources": "/concepts/sources",
  "concepts.files": "/concepts/files",
  "concepts.receipts": "/concepts/receipts",
  "concepts.approvals": "/concepts/approvals",
  // Guides: one everyday task each.
  guides: "/guides",
  "guides.remember": "/guides/remember",
  "guides.find": "/guides/find",
  "guides.fix": "/guides/fix",
  "guides.forget": "/guides/forget",
  "guides.track": "/guides/track",
  "guides.things": "/guides/things",
  "guides.team": "/guides/team",
  "guides.two-agents": "/guides/two-agents",
  "guides.reminders": "/guides/reminders",
  "guides.inbox": "/guides/inbox",
  // The generated reference (docs-site.md §4.5): the index. Its tool and API pages are reached with mcpToolDocsUrl and
  // apiOpDocsUrl below, not keys: they come and go with the ops.
  reference: "/reference",
  "reference.cli.import": "/reference/cli/memcastle-import",
  // Errors: one page per error code (ERROR_STATUS in errors.ts), `rate_limited` → /errors/rate-limited.
  errors: "/errors",
  "errors.unauthenticated": "/errors/unauthenticated",
  "errors.forbidden": "/errors/forbidden",
  "errors.step-up-required": "/errors/step-up-required",
  "errors.mfa-required": "/errors/mfa-required",
  "errors.elevation-required": "/errors/elevation-required",
  "errors.confirmation-required": "/errors/confirmation-required",
  "errors.tenant-inactive": "/errors/tenant-inactive",
  "errors.tenant-read-only": "/errors/tenant-read-only",
  "errors.not-found": "/errors/not-found",
  "errors.method-not-allowed": "/errors/method-not-allowed",
  "errors.invalid-input": "/errors/invalid-input",
  "errors.conflict": "/errors/conflict",
  "errors.idempotency-mismatch": "/errors/idempotency-mismatch",
  "errors.payload-too-large": "/errors/payload-too-large",
  "errors.quota-exceeded": "/errors/quota-exceeded",
  "errors.rate-limited": "/errors/rate-limited",
  "errors.key-unavailable": "/errors/key-unavailable",
  "errors.internal": "/errors/internal"
};
function docsUrl(key, opts = {}) {
  return `${DOCS_BASE_URL}${DOCS_LINKS[key]}${opts.markdown ? ".md" : ""}`;
}

// scripts/import-sb/run.mjs
var VALUE_FLAGS = ["--api", "--exclude", "--include", "--untrusted", "--trusted", "--undo", "--vault", "--review", "--keep", "--remove", "--depth", "--choose", "--group", "--get", "--to", "--sort", "--sort-as", "--fact", "--team", "--buckets", "--bucket-by", "--outside"];
var BOOL_FLAGS = ["--dry-run", "--write", "--preview", "--show-refused", "--json", "--remove-unreviewed"];
var LISTS = { "--exclude": "exclude", "--include": "include", "--untrusted": "untrusted", "--trusted": "trusted", "--keep": "keep", "--remove": "remove", "--choose": "choose", "--sort": "sort", "--sort-as": "sortAs", "--fact": "fact", "--bucket-by": "bucketBy" };
function options(argv) {
  const flags = { exclude: [], include: [], untrusted: [], trusted: [], keep: [], remove: [], choose: [], sort: [], sortAs: [], fact: [], bucketBy: [] };
  const folders = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (BOOL_FLAGS.includes(a)) flags[a.slice(2)] = true;
    else if (VALUE_FLAGS.includes(a)) {
      const v = argv[++i];
      if (v === void 0 || v.startsWith("--")) throw new Error(`${a} needs a value`);
      if (LISTS[a]) flags[LISTS[a]].push(v);
      else flags[a.slice(2)] = v;
    } else if (a.startsWith("--")) throw new Error("unknown flag: use --write, --preview, --exclude/--include/--untrusted/--trusted <path>, --keep/--remove <id>, --choose <id>=<skip|files|notes|later>, --sort <id>=<yes|no>, --sort-as <name>=<series-or-list>, --fact <id>=<name|no>, --team <space>/<bucket>, --buckets <names>, --bucket-by <folder-or-tag>, --outside <bring|leave>, --vault <id>, --undo <run> [--group <g>], --get <handle> [--to <file>], --show-refused, --json");
    else folders.push(a);
  }
  const undo2 = flags.undo !== void 0;
  const get = flags.get !== void 0;
  if ([flags.write, flags["dry-run"], flags.preview, undo2, get].filter(Boolean).length > 1) throw new Error("pick one of --dry-run, --preview, --write, --undo, --get");
  if (undo2 || get ? folders.length > 0 : folders.length !== 1) {
    throw new Error(undo2 ? "--undo takes a run id and no folder" : get ? "--get takes a handle and no folder" : "name one folder, e.g. memcastle-import ~/Notes");
  }
  if (undo2) assertRunId(flags.undo);
  if (flags.group !== void 0 && !undo2) throw new Error("--group goes with --undo <run>");
  if (flags.group !== void 0 && !IMPORT_GROUPS.includes(flags.group)) throw new Error(`--group is one of ${IMPORT_GROUPS.join(", ")}`);
  if (flags.to !== void 0 && !get) throw new Error("--to goes with --get <handle>");
  if (get && !/^[\w.:@-]{1,128}$/.test(flags.get)) throw new Error("--get takes the handle of a stored file (the letters after ↗ in a note) or its id");
  if (flags.vault !== void 0 && !/^[\w.-]{8,128}$/.test(flags.vault)) throw new Error("--vault takes the vault id an earlier import printed");
  if (flags.outside !== void 0 && !OUTSIDE_ANSWERS.includes(flags.outside)) throw new Error("--outside is bring (store the files outside the folder that its notes link to) or leave");
  if (flags.outside !== void 0 && (undo2 || get)) throw new Error("--outside goes with a folder");
  const choose = {};
  for (const c of flags.choose) {
    const m = /^([\w-]+)=(skip|files|notes|later)$/.exec(c);
    if (!m) throw new Error(`--choose takes <id>=<answer> with an id from the dry run and an answer of skip, files, notes or later (got ${c})`);
    choose[m[1]] = m[2];
  }
  const sort = {};
  for (const c of flags.sort) {
    const m = /^([\w-]+)=(yes|no)$/.exec(c);
    if (!m) throw new Error(`--sort takes <id>=<yes|no> with an id from the dry run (got ${c})`);
    sort[m[1]] = m[2];
  }
  const sortAs = {};
  for (const c of flags.sortAs) {
    const m = /^([^=]+)=([^=]+)$/.exec(c);
    if (!m) throw new Error(`--sort-as takes <name>=<series-or-list> (got ${c})`);
    sortAs[m[1].trim()] = m[2].trim();
  }
  const fact = {};
  for (const c of flags.fact) {
    const m = /^(fa-[0-9a-f]{8})=(.+)$/.exec(c);
    const name = m?.[2].trim() ?? "";
    if (!m || !name || name.length > 120) throw new Error(`--fact takes <id>=<name> or <id>=no with an id from the dry run (got ${c})`);
    fact[m[1]] = name.toLowerCase() === "no" ? null : name;
  }
  if (flags.fact.length && (undo2 || get)) throw new Error("--fact goes with a folder");
  if (flags.team !== void 0 && !/^[^/\s][^/]*\/[^/\s][^/]*$/.test(flags.team)) throw new Error("--team takes <space>/<bucket>");
  const buckets = flags.buckets === void 0 ? [] : flags.buckets.split(",").map((x) => x.trim()).filter(Boolean);
  const depth = flags.depth === void 0 ? 2 : Number(flags.depth);
  if (!Number.isInteger(depth) || depth < 1 || depth > 6) throw new Error("--depth is a number from 1 to 6");
  return {
    mode: undo2 ? "undo" : get ? "get" : flags.write ? "write" : flags.preview ? "preview" : "dry-run",
    runId: flags.undo,
    group: flags.group,
    handle: flags.get,
    to: flags.to ? resolve2(flags.to) : void 0,
    target: target(flags.api ?? PROD_API),
    folder: undo2 || get ? null : resolve2(folders[0]),
    exclude: flags.exclude,
    include: flags.include,
    untrusted: flags.untrusted,
    trusted: flags.trusted,
    keep: flags.keep,
    remove: flags.remove,
    choose,
    sort,
    sortAs,
    fact,
    team: flags.team ?? null,
    buckets,
    bucketBy: flags.bucketBy,
    removeUnreviewed: !!flags["remove-unreviewed"],
    vault: flags.vault,
    outside: flags.outside ?? "leave",
    reviewFile: flags.review ? resolve2(flags.review) : void 0,
    depth,
    json: !!flags.json,
    showRefused: !!flags["show-refused"]
  };
}
var list = (counts) => Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(", ");
function reviewReport(v, vault) {
  const status = { keep: 0, remove: 0, undecided: 0 };
  for (const h of v.hits) status[h.decision ?? "undecided"]++;
  const link = (h) => linkTo({ root: v.root, path: h.path, obsidian: v.obsidian, vaultName: basename4(v.root) });
  const groups = groupHits(v.hits, (h) => h.decision).map((g) => ({
    id: g.id,
    rule: g.type,
    key: g.label,
    hits: g.count,
    notes: g.notes,
    decided: g.decided,
    samples: g.samples.map((h) => ({ hit: hitId(h), path: h.path, line: h.line, inFrontmatter: h.inFrontmatter, link: link(h), preview: h.preview }))
  }));
  return { vault, total: v.hits.length, notes: new Set(v.hits.map((h) => h.path)).size, ...status, groups };
}
function reviewLines(r) {
  if (!r.total) return ["Secrets: none found"];
  const out = [
    `Secret review: ${r.total} hit(s) in ${r.notes} note(s), ${r.groups.length} group(s). Kept ${r.keep}, to remove ${r.remove}, not answered ${r.undecided}.`,
    "Nothing is sent until every group has an answer. Answer with --keep <id> (a false positive: keep it as written) or --remove <id>."
  ];
  out.push(...askedLines(asked("secrets")));
  for (const g of r.groups) {
    const state = g.decided.undecided ? `${g.decided.undecided} not answered` : g.decided.keep && !g.decided.remove ? "kept" : g.decided.remove && !g.decided.keep ? "removed" : `kept ${g.decided.keep}, removed ${g.decided.remove}`;
    out.push(`  ${g.id}  ${g.hits} x ${g.rule}${g.key ? ` (${g.key}=)` : ""} in ${g.notes} note(s): ${state}`);
    for (const s of g.samples) out.push(`      ${s.hit} ${s.path}:${s.line}${s.inFrontmatter ? " (frontmatter)" : ""}  ${s.preview}
          ${s.link}`);
  }
  return out;
}
var mb3 = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
var SKIP_NAMES = {
  excluded: "excluded",
  notIncluded: "not included",
  link: "links",
  agentFiles: "agent instruction files (never stored as memory)",
  code: "code",
  templates: "templates",
  indexes: "generated indexes",
  about: "the README that describes the vault",
  logs: "change logs",
  handoffs: "agent handoffs",
  ignored: "hidden from Obsidian search",
  later: "left for later",
  overFileLimit: "over the 2 GiB file limit"
};
function wizardLines(v) {
  if (!v.wizard.length) return [];
  const out = ["Folders that do not look like notes (skipped unless you answer otherwise; answer with --choose <id>=<skip|files|notes|later>):", ...askedLines(asked("not-notes"))];
  for (const w of v.wizard) {
    const e = w.evidence;
    out.push(`  ${w.id}  ${w.path}: ${w.looks}; ${e.notes} notes, ${e.files} other files (${mb3(e.bytes)}); now: ${w.choice}${w.choice === w.default ? " (default)" : ""}`);
  }
  return out;
}
var asked = (id) => askedQuestion(id, (key) => docsUrl(key));
function folderQuestions(v) {
  const extracted = v.plan.groups.extractions?.notes ?? 0;
  return {
    ...v.wizard.length ? { notNotes: asked("not-notes") } : {},
    ...extracted ? { extractions: { notes: extracted, ...asked("extractions") } } : {},
    ...v.undated ? { undated: { notes: v.undated, ...asked("undated-notes") } } : {},
    ...v.hits.length ? { secrets: asked("secrets") } : {},
    ...v.outside?.notes ? { outsideFiles: { notes: v.outside.notes, files: v.outside.files, missing: v.outside.missing.length, answer: v.outside.answer, ...asked("outside-files") } } : {}
  };
}
function questionBlocks(v) {
  const { extractions, undated, outsideFiles } = folderQuestions(v);
  return [
    ...outsideFiles ? [...outsideLines(v.outside, mb3), ...askedLines(outsideFiles)] : [],
    ...extractions ? [`Made by a tool from other content: ${extractions.notes} note(s), brought in as sources (to leave a folder out: --exclude <folder>).`, ...askedLines(extractions)] : [],
    ...undated ? [`No date that can be trusted: ${undated.notes} note(s), imported undated (to leave a folder out and add dates first: --exclude <folder>).`, ...askedLines(undated)] : []
  ];
}
var sortIt = (v) => sortBlock(v.plan.sort, v.plan.notSorted, (key) => docsUrl(key));
function folderLines(v) {
  const s = v.skipped;
  const removed = Object.values(v.secrets).reduce((a, n) => a + n, 0);
  const t = v.plan.totals;
  const left = Object.entries(s).filter(([, n]) => n).map(([k, n]) => `${n} ${SKIP_NAMES[k] ?? k}`);
  return [
    `Folder: ${v.root}${v.obsidian ? " (an Obsidian vault)" : ""}`,
    `Notes to import: ${t.notes}${t.notes ? ` (${list(v.folders)})` : ""}${t.split ? `, ${t.split} over the limits and split into parts` : ""}`,
    `Sections: ${v.sections}. Undated (no trustworthy date, imported undated): ${v.undated}. Sent as untrusted: ${v.docs.filter((d) => d.trust).length}${t.untrustedAuto ? ` (${t.untrustedAuto} notes automatically, because they are other people's words or machine extractions; --trusted <path> changes that)` : ""}.`,
    `Files to store: ${t.filesStored} (${mb3(t.bytesStored)})${v.outside?.answer === "bring" && v.outside.files ? `, and ${v.outside.files} from outside this folder (${mb3(v.outside.bytes)})` : ""}. Groups: ${Object.entries(v.plan.groups).map(([g, x]) => `${g} ${x.notes} notes${x.files ? ` + ${x.files} files` : ""}`).join(", ") || "none"}.`,
    removed ? `Secrets removed before sending (the rest of the note is kept): ${removed} in ${v.redactedNotes} note(s): ${list(v.secrets)}` : "Secrets removed before sending: none",
    `Left behind: ${left.length ? left.join(", ") : "nothing"}.`,
    ...v.agentFiles.length ? [`  Agent instruction files: ${v.agentFiles.join(", ")}`] : [],
    ...v.limits.overFileLimit ? [`Files over 2 GiB (bring them in later with an upload): ${v.limits.bringLater.join(", ")}`] : [],
    ...v.limits.problems.map((p) => `LIMIT: ${p}. Leave something out (--exclude) before importing.`),
    `Hidden entries never read: ${v.accounting.hiddenSkipped.length ? v.accounting.hiddenSkipped.join(", ") : "none"}`,
    `Accounting: ${v.accounting.files} files = ${v.accounting.imported} notes to import + ${v.accounting.stored} files to store + ${v.accounting.skippedTotal} skipped (${v.accounting.balanced ? "adds up" : "DOES NOT ADD UP"}).`,
    ...v.evidence.synthetic ? ["File times: most notes share one modification day (a clone or sync), so no file time is used as a date."] : []
  ];
}
var undoCommand = (opt, runId) => `memcastle-import --undo ${runId}${opt.target.origin === PROD_API ? "" : ` --api ${opt.target.origin}`}`;
var continueCommand = (opt) => `memcastle-import ${opt.folder} --write${opt.target.origin === PROD_API ? "" : ` --api ${opt.target.origin}`} (the same options as before)`;
function load(opt, id, io = {}) {
  const file = opt.reviewFile ?? defaultReviewFile(id);
  const review = loadReview(file);
  const read = () => loadFolder(opt.folder, { exclude: opt.exclude, include: opt.include, untrusted: opt.untrusted, trusted: opt.trusted, review, depth: opt.depth, choose: opt.choose, sort: opt.sort, team: opt.team, buckets: opt.buckets, bucketBy: opt.bucketBy, outside: opt.outside, ...io.home ? { home: io.home } : {} });
  let folder = read();
  const answers = opt.keep.length + opt.remove.length > 0;
  const facts = Object.entries(opt.fact ?? {});
  if (answers || opt.removeUnreviewed || facts.length) {
    if (answers) decide(review, folder.hits, { keep: opt.keep, remove: opt.remove });
    if (opt.removeUnreviewed) for (const h of folder.hits) review.decisions[h.key] ??= "remove";
    if (facts.length) {
      const known = new Set((folder.plan.facts ?? []).map((l) => l.id));
      const unknown = facts.filter(([id2]) => !known.has(id2)).map(([id2]) => id2);
      if (unknown.length) throw new Error(`no fact ${unknown.join(", ")} in this folder: use an id from the dry run`);
      review.facts = { ...review.facts };
      for (const [id2, owner] of facts) review.facts[id2] = { owner, by: "person" };
    }
    saveReview(file, review);
    folder = read();
  }
  return { folder, review, reviewFile: file };
}
async function main(argv, { signIn: signIn2 = signIn, out = console.log, fetchImpl, now = () => /* @__PURE__ */ new Date(), io = {} } = {}) {
  const opt = options(argv);
  let folder = null;
  let vault = null;
  let answers = null;
  let reviewFile = null;
  if (opt.folder !== null) {
    let real = opt.folder;
    try {
      real = realpathSync2(opt.folder);
    } catch {
    }
    const found = resolveVault(real, { vault: opt.vault, stateDir: io.stateDir ?? defaultStateDir(), reviewDir: opt.reviewFile ? null : defaultReviewDir(), vaultsFile: io.vaultsFile ?? defaultVaultsFile() });
    vault = { source: "obsidian", id: found.id, how: found.how, ...found.was ? { was: found.was } : {} };
    ({ folder, review: answers, reviewFile } = load(opt, vault.id, io));
  }
  const review = folder ? reviewReport(folder, vault) : null;
  if (opt.mode === "dry-run") {
    if (opt.json) {
      out(JSON.stringify({ folder: folder.root, obsidian: folder.obsidian, vault, notes: folder.docs.length, sections: folder.sections, undated: folder.undated, evidence: folder.evidence, accounting: folder.accounting, plan: folder.plan, sortIt: sortIt(folder), wizard: folder.wizard, limits: folder.limits, secrets: review, questions: folderQuestions(folder), agentFiles: folder.agentFiles, outside: folder.outside }, null, 2));
    } else {
      for (const l of folderLines(folder)) out(l);
      for (const l of wizardLines(folder)) out(l);
      for (const l of questionBlocks(folder)) out(l);
      for (const l of sortBlockLines(sortIt(folder))) out(l);
      for (const l of factLines(folder.plan.facts ?? [])) out(l);
      for (const l of evidenceLines(folder.evidence)) out(l);
      for (const l of reviewLines(review)) out(l);
      if (folder.plan.passwords) out(passwordsLine(folder.plan.passwords));
      out(vaultLine(vault));
      out(`Target: your private Personal space at ${opt.target.origin}`);
      out("\nDry run: nothing was sent. --preview signs in and asks the server which notes it would refuse, still writing nothing.");
      out("Add --write to import; your browser opens to approve it.");
    }
    return { mode: "dry-run", notes: folder.docs.length, plan: folder.plan, sections: folder.sections, secrets: review, vault };
  }
  if (folder) for (const l of folderLines(folder)) out(l);
  if (folder && opt.mode === "write" && !folder.limits.ok) throw new Error(`over the import limits: ${folder.limits.problems.join("; ")}. Nothing was sent.`);
  if (folder && folder.docs.length === 0) throw new Error("there are no notes to import in that folder");
  if (folder && opt.mode === "write" && review.undecided > 0) {
    throw new Error(`${review.undecided} secret hit(s) in ${review.groups.filter((g) => g.decided.undecided).length} group(s) have no answer yet. Run the dry run, ask the person about each group, then answer with --keep <id> or --remove <id> (--remove-unreviewed removes the rest). Nothing was sent.`);
  }
  const team = teamAsk(opt, folder, vault, io.stateDir ?? defaultStateDir());
  const session = await signIn2(opt.target.origin, { out, fetchImpl, ...team ? { team: { to: team.to, notes: Math.max(1, team.notes) } } : {} });
  try {
    const api = apiClient(opt.target.origin, session.auth, { fetchImpl, ...io.wait ? { wait: io.wait } : {} });
    if (opt.mode === "undo") return await undo(api, opt, team, out);
    if (opt.mode === "get") return await getFile(api, { id: opt.handle, to: opt.to, stateDir: io.stateDir, out });
    if (opt.mode === "preview") return await preview(api, opt, folder, vault, review, out, { answers, reviewFile, reload: () => load({ ...opt, fact: {}, keep: [], remove: [], removeUnreviewed: false }, vault.id, io).folder });
    return await write(api, opt, folder, vault, review, team, out, now, io);
  } finally {
    await session.revoke().catch(() => {
    });
  }
}
function teamAsk(opt, folder, vault, stateDir) {
  if (opt.mode === "undo") {
    const was2 = findRun(stateDir, opt.runId)?.team;
    const to2 = opt.team ?? was2?.to;
    return to2 ? { to: to2, notes: was2?.paths.length ?? 1 } : null;
  }
  if (opt.mode !== "write") return null;
  const old = loadState(stateDir, vault.id);
  const was = old?.status === "open" && old.api === opt.target.origin ? old.team : null;
  const notes = (/* @__PURE__ */ new Set([...teamPaths(folder), ...was?.paths ?? []])).size;
  if (!notes) return null;
  const to = opt.team ?? was?.to;
  if (!to) throw new Error("say which team bucket takes the checklists: --team <space>/<bucket>. Nothing was sent.");
  if (notes > TEAM_NOTES_MAX) throw new Error(`one import puts at most ${TEAM_NOTES_MAX} notes into a team bucket, and ${notes} are answered yes. Nothing was sent.`);
  return { to, notes };
}
async function undo(api, opt, team, out) {
  const r = await undoRun(api, opt.runId, opt.group);
  out(`Run ${r.runId}${opt.group ? `, group ${opt.group}` : ""}: ${r.status}. ${r.line}`);
  if (r.teamLeft) out(`To take the team notes out too:
${undoCommand(opt, r.runId)}${opt.group ? ` --group ${opt.group}` : ""} --team "${team?.to ?? "<space>/<bucket>"}"`);
  out(`Notes that run had written: ${r.counts.written} (${r.counts.sections} sections).${r.counts.files ? ` Files: ${r.counts.files}.` : ""}`);
  if (r.counts.undoneGroups?.length) out(`Groups taken out on their own: ${r.counts.undoneGroups.join(", ")}.`);
  for (const n of r.notes ?? []) if (!r.line.includes(n)) out(n);
  return { mode: "undo", status: r.status, counts: r.counts, ...r.teamLeft ? { teamLeft: true } : {} };
}
async function suggestOwners(api, runId, folder, saved, out) {
  const open2 = (folder.facts?.open ?? []).filter((f) => !saved.answers.facts?.[f.id]);
  if (!open2.length) return { asked: 0, settled: 0, over: 0 };
  const ask = open2.slice(0, SUGGEST_CAP.perRun);
  out(factsSuggestLine(ask.length));
  let settled = 0;
  let over = open2.length - ask.length;
  const facts = { ...saved.answers.facts };
  for (let i = 0; i < ask.length; i += SUGGEST_CAP.perCall) {
    const page2 = ask.slice(i, i + SUGGEST_CAP.perCall);
    const r = await api.call("POST", `/v1/imports/${runId}/fact-owners`, { items: page2.map((f) => ({ id: f.id, attribute: f.attribute, text: f.text.slice(0, 400), headings: f.headings.slice(-3).map((h) => h.slice(0, 200)), title: f.title.slice(0, 200) })) });
    if (r.status !== 200) {
      out(`Suggestions are not available (${r.json?.error?.message ?? r.status}). Answer each open fact with --fact <id>=<name> or --fact <id>=no.`);
      over += ask.length - i;
      break;
    }
    over += r.json.over ?? 0;
    for (const a of r.json.items) {
      const f = page2.find((x) => x.id === a.id);
      const owner = f && a.owner ? checkSuggestion(f, { owner: a.owner }, r.json.prompt) : null;
      if (!owner) continue;
      facts[f.id] = { owner: owner.owner, by: "model", prompt: r.json.prompt };
      settled++;
    }
  }
  if (over > 0) out(factsCappedLine(SUGGEST_CAP.perRun, over));
  if (settled) saveReview(saved.reviewFile, { ...saved.answers, facts });
  return { asked: ask.length, settled, over };
}
async function preview(api, opt, folder, vault, review, out, saved = null) {
  const bucket = await personalBucket(api);
  out(`Target: ${bucket.space.name} (private, only yours), bucket ${bucket.name}`);
  let suggested = { asked: 0, settled: 0, over: 0 };
  const onRun = saved ? async (runId) => suggested = await suggestOwners(api, runId, folder, saved, out) : void 0;
  const r = await importVault(api, bucket, folder.docs, { vaultId: vault.id, label: "Import preview (nothing written)", dryRun: true, onRun });
  if (suggested.settled) {
    out(`Suggested: ${suggested.settled} of ${suggested.asked} owner(s). Check them; change any with --fact <id>=<name> or --fact <id>=no:`);
    const now = saved.reload();
    for (const l of factLines(now.plan.facts.filter((x) => x.by === "model"))) out(l);
  }
  const o = r.outcome;
  out(`Server preview, nothing written: would write ${o.written ?? 0}, already there ${o.unchanged ?? 0}, changed since an earlier import ${o.changed ?? 0}, would refuse ${r.refused.length}.`);
  if (r.refused.length) {
    out(`Predicted refusals by reason: ${list(r.refusedReasons)}`);
    for (const x of r.refused) out(`  ${x.reason}: ${x.path}`);
  }
  const lines = r.masked.reduce((a, m) => a + m.lines.length, 0);
  if (r.masked.length) {
    out(`Lines that read like an instruction to an AI (replaced by a placeholder line, the note kept): ${lines} line(s) in ${r.masked.length} note(s)`);
    for (const m of r.masked) out(`  ${m.path}: line ${m.lines.join(", ")}`);
  } else out("No line reads like an instruction to an AI.");
  const result = { mode: "preview", outcome: o, refused: r.refused, masked: r.masked, vault: r.vault, ...suggested.asked || suggested.over ? { facts: suggested } : {} };
  if (opt.json) out(JSON.stringify(result, null, 2));
  return result;
}
function sortedSummary(sorted) {
  if (!sorted) return [];
  const parts = [
    ...sorted.series.map((x) => `series ${x.series}: ${x.rows} ${x.rows === 1 ? "row" : "rows"}`),
    ...sorted.catalogs.map((x) => `catalog ${x.catalog}: ${x.created} new${x.updated ? `, ${x.updated} updated` : ""}`),
    ...sorted.buckets.map((x) => `bucket ${x.bucket}: ${x.notes} ${x.notes === 1 ? "note" : "notes"}`)
  ];
  return parts.length ? [`Sorted: ${parts.join("; ")}.`] : [];
}
async function write(api, opt, folder, vault, review, asked2, out, now, io) {
  const bucket = await personalBucket(api);
  out(`Target: ${bucket.space.name} (private, only yours), bucket ${bucket.name}`);
  let team = asked2;
  if (team && !(await api.ok("GET", "/v1/buckets")).json.buckets.some((b) => b.space?.kind === "shared")) {
    out(`The sign-in did not include the team bucket ${team.to}, so nothing goes to the team: those notes go into your private space with the rest.`);
    team = null;
  }
  const signals = io.signals ?? process;
  const exit = io.exit ?? ((code) => process.exit(code));
  const onSigint = () => {
    const runId = loadState(io.stateDir ?? defaultStateDir(), vault.id)?.runId;
    out(`
Stopped. Nothing was undone: run the same command to continue${runId ? `, or undo with ${undoCommand(opt, runId)}` : " (nothing was started on the server yet, so there is nothing to undo)"}.`);
    exit(130);
  };
  signals.once("SIGINT", onSigint);
  rememberVault(io.vaultsFile ?? defaultVaultsFile(), vault.id, folder.root);
  let result;
  try {
    result = await runImport({
      api,
      bucket,
      folder,
      vault,
      label: `Import ${now().toISOString().slice(0, 10)}: ${basename4(folder.root)}`.slice(0, 200),
      origin: opt.target.origin,
      sortAs: opt.sortAs,
      team,
      out,
      io: { ...io, tty: io.tty ?? !!process.stdout.isTTY, write: io.write ?? ((t) => process.stdout.write(t)) }
    });
  } catch (e) {
    if (!e.runId) throw e;
    throw new Error(`${e.message}
The import is not finished, and nothing was undone (run ${e.runId}). Run the same command to continue:
${continueCommand(opt)}
or undo it with:
${undoCommand(opt, e.runId)}`, { cause: e });
  } finally {
    signals.removeListener("SIGINT", onSigint);
  }
  const c = result.counts;
  const refused = result.notes.refused;
  const reasons = {};
  for (const r of refused) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
  const f = result.files;
  out(`
Written ${c.written}, already there ${c.unchanged}, changed since an earlier import ${c.changed}, refused ${refused.length}`);
  out(`Sections written: ${c.sections}. Secrets the server removed on top: ${c.secretsRemoved}. Secret hits kept as written (your answers): ${review.keep}.`);
  const groups = folder.plan.groups;
  out(`Notes and files by group: ${Object.entries(groups).map(([g, x]) => `${g} ${x.notes} notes${x.files ? ` + ${x.files} files` : ""}`).join(", ") || "none"}.`);
  if (c.referenceOnly) out(`Kept for reference, not searched: ${c.referenceOnly} note(s).`);
  const ready = f.items.filter((x) => x.done && !f.refused.some((r) => r.path === x.path) && !f.changed.includes(x.path));
  if (f.items.length) {
    const byClass = {};
    for (const x of ready) byClass[x.class ?? x.group] = (byClass[x.class ?? x.group] ?? 0) + 1;
    out(`Files stored: ${c.filesReady} of ${c.files} (${mb3(c.fileBytes)}) by class: ${list(byClass) || "none"}. Cards ${c.cards}, links from notes to files ${c.fileLinks}.`);
    if (f.alreadyIn) out(`  ${f.alreadyIn} of them were already stored by an earlier import (kept, not sent again).`);
    if (f.refused.length) out(`Files the server refused: ${f.refused.length} (${list(f.refused.reduce((a, r) => ({ ...a, [r.reason]: (a[r.reason] ?? 0) + 1 }), {}))})`);
    if (f.changed.length) out(`Files that changed since an earlier import (not replaced, the earlier bytes stay): ${f.changed.length}`);
  }
  if (result.notes.masked.length) out(`Instruction-like lines replaced by a placeholder (notes kept): ${result.notes.masked.reduce((a, m) => a + m.lines.length, 0)} in ${result.notes.masked.length} note(s)`);
  if (refused.length) out(`Refused by reason: ${list(reasons)}`);
  if (opt.showRefused) {
    for (const r of refused) out(`  ${r.reason}: ${r.path}`);
    for (const m of result.notes.masked) out(`  masked: ${m.path}: line ${m.lines.join(", ")}`);
  } else if (refused.length) out("  (--show-refused names them)");
  for (const l of sortedSummary(result.sorted)) out(l);
  if (folder.plan.passwords) out(passwordsLine(folder.plan.passwords));
  if (result.team) out(`Team bucket ${result.team.to}: ${result.team.written} ${result.team.written === 1 ? "note" : "notes"} written.`);
  if (result.notes.heldPrivate) out(heldPrivateLine(result.notes.heldPrivate));
  if (reasons.over_consent) out(`${reasons.over_consent} note(s) were over the number the sign-in page showed for the team: run the import again to send them.`);
  if (c.changed) out("Changed notes were NOT updated. To refresh: undo the run that wrote them, then import again.");
  if (result.notes.changedAfterSent) out(`${result.notes.changedAfterSent} note(s) changed on disk after they were sent in this run: they were not sent again (undo and import again to refresh them).`);
  out(`
Vault: ${vault.id} (source ${result.run.vault.source}, hash ${result.run.vault.hash}). A later run on this vault reuses it: save this line.`);
  if (c.written || c.filesReady || result.team?.written) {
    out("Indexing…");
    const done = await searchable(api);
    out(done ? "Search index: up to date." : "Search index: still working; the notes show up in search as it catches up.");
    out(`
Run id: ${result.runId}`);
    out(`Undo this import with:
${undoCommand(opt, result.runId)}`);
    const names = [...Object.keys(groups), ...(result.lists ?? []).some((x) => x.facts && x.written) ? ["facts"] : []];
    if (names.length > 1) out(`Or take out one part (and the files that belong to it): ${undoCommand(opt, result.runId)} --group <${names.join("|")}>`);
  } else {
    out(`
Run id: ${result.runId}. It added nothing, so there is nothing to keep or undo for it.`);
  }
  return { mode: "write", runId: result.runId, resumed: result.resumed, changedPlan: result.changedPlan, counts: c, refused: refused.length, masked: result.notes.masked.length, vault: { source: result.run.vault.source, id: vault.id, hash: result.run.vault.hash }, kept: review.keep, ...result.sorted ? { sorted: result.sorted } : {}, ...result.team ? { team: result.team } : {}, files: { stored: f.stored, alreadyIn: f.alreadyIn, refused: f.refused.length, changed: f.changed.length }, notes: { sent: result.notes.outcome, alreadyIn: result.notes.alreadyIn } };
}
var started = () => {
  try {
    return realpathSync2(process.argv[1]) === fileURLToPath2(import.meta.url);
  } catch {
    return false;
  }
};
if (started()) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`memcastle-import: ${e.message}`);
    process.exit(1);
  });
}
export {
  main,
  options,
  sortedSummary
};
