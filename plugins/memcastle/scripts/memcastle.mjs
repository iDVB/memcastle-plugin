#!/usr/bin/env node
/* eslint-disable */
// Generated (pnpm gen:cli). Do not edit.

// src/command.ts
var skill = false;
function asSkill(on) {
  skill = on;
}
function fromSkill() {
  return skill;
}
function cmd(sub) {
  if (skill) return `/memcastle:meeting ${sub}`;
  return /^(login|logout|upload)\b/.test(sub) ? `memcastle ${sub}` : `memcastle meeting ${sub}`;
}
function helpFor(text) {
  if (!skill) return text;
  return text.split("\n").map((l) => {
    const m = /^ {2}memcastle (?:meeting )?(\S.*?)( {2,}(\S.*))?$/.exec(l);
    if (!m) return l;
    const head = `  ${cmd(m[1])}`;
    if (m[3] === void 0) return head;
    return head.length <= 31 ? `${head.padEnd(32)} ${m[3]}` : `${head}
${" ".repeat(33)}${m[3]}`;
  }).join("\n").replace(/^memcastle: /, "/memcastle:meeting: ");
}
function skillArgs(args) {
  let a = [...args];
  if (a[0] === "meeting" && ["login", "logout", "upload", "help"].includes(a[1] ?? "")) a = a.slice(1);
  if (a[0] === "meeting" && a[1] === "start" && !a.includes("--detach") && a[2] !== "-") a.push("--detach");
  return a;
}

// src/main.ts
import { spawn as spawn3 } from "node:child_process";
import { createHash as createHash5 } from "node:crypto";
import { createReadStream, createWriteStream, existsSync as existsSync4, mkdirSync as mkdirSync4, openSync as openSync2, readdirSync as readdirSync3, rmSync as rmSync3, statSync as statSync2, writeFileSync as writeFileSync4 } from "node:fs";
import { homedir } from "node:os";
import { join as join4, resolve as resolve2 } from "node:path";
import { parseArgs } from "node:util";

// src/client.ts
var ApiError = class extends Error {
  status;
  code;
  next;
  constructor(status, code, message, next = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.next = next;
  }
};
var SignInError = class extends Error {
};
var BACKOFF_MAX_MS = 3e4;
var backoff = (attempt) => Math.min(BACKOFF_MAX_MS, 1e3 * 2 ** Math.min(attempt, 5));
var Recordings = class {
  base;
  auth;
  deps;
  failing = false;
  constructor(api, key, auth, deps = {}) {
    this.base = `${api}/v1/files/recordings/${encodeURIComponent(key)}`;
    this.auth = auth;
    this.deps = {
      fetch: deps.fetch ?? fetch,
      sleep: deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      onRetry: deps.onRetry ?? (() => {
      }),
      abandoned: deps.abandoned
    };
  }
  start(format, options) {
    return this.call("POST", "/start", { body: { format, options } });
  }
  piece(n, bytes, sha2562) {
    return this.call("PUT", `/pieces/${n}`, { raw: bytes, headers: { "x-mc-sha256": sha2562, "content-type": "application/octet-stream" } });
  }
  /** One try only: a missed heartbeat matters less than the next piece. */
  heartbeat() {
    return this.call("POST", "/heartbeat", { once: true });
  }
  end(reason, pieceCount, piecesHash2) {
    return this.call("POST", "/end", { body: { reason, pieceCount, piecesHash: piecesHash2 } });
  }
  status() {
    return this.call("GET", "/status", { once: true });
  }
  /** The transcript so far, both sides, with the same as Markdown. */
  transcript() {
    return this.call("GET", "/transcript", { once: true });
  }
  async call(method, path, o) {
    let attempt = 0;
    let renewed = false;
    for (; ; ) {
      let token = "";
      let res = null;
      let why = "";
      try {
        token = await this.auth.get();
        res = await this.deps.fetch(`${this.base}${path}`, {
          method,
          redirect: "error",
          headers: {
            authorization: `Bearer ${token}`,
            ...o.body !== void 0 ? { "content-type": "application/json" } : {},
            ...o.headers
          },
          body: o.raw ? o.raw : o.body !== void 0 ? JSON.stringify(o.body) : void 0
        });
      } catch (err) {
        if (err instanceof SignInError) throw err;
        why = err.message || "network error";
      }
      if (res && res.status === 401 && !renewed) {
        renewed = true;
        try {
          await this.auth.refresh(token);
        } catch (err) {
          if (err instanceof SignInError) throw err;
        }
        continue;
      }
      if (res && res.status < 500 && res.status !== 429 && res.status !== 408) {
        const body = await res.json().catch(() => null);
        if (res.ok && body) {
          if (this.failing) {
            this.failing = false;
            this.deps.onRetry(null, "");
          }
          return body;
        }
        const e = body?.error;
        throw new ApiError(res.status, e?.code ?? "error", e?.message ?? `HTTP ${res.status}`, typeof body?.next === "number" ? body.next : null);
      }
      if (res) why = `HTTP ${res.status}`;
      if (o.once) throw new ApiError(res?.status ?? 0, "unavailable", why);
      attempt++;
      this.failing = true;
      this.deps.onRetry(attempt, why);
      if (this.deps.abandoned?.()) throw new ApiError(0, "abandoned", why);
      await this.deps.sleep(backoff(attempt - 1));
    }
  }
};

// src/journal.ts
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
var sha256 = (b) => createHash("sha256").update(b).digest("hex");
var folderFor = (key) => `${key.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 60)}-${sha256(Buffer.from(key)).slice(0, 8)}`;
function piecesHash(hashes) {
  return createHash("sha256").update(hashes.map((h) => `${h}
`).join("")).digest("hex");
}
function writeAtomic(path, data) {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, data, { mode: 384 });
  renameSync(tmp, path);
}
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}
var Journal = class _Journal {
  dir;
  data;
  constructor(dir, data) {
    this.dir = dir;
    this.data = data;
  }
  static root(stateDir) {
    return join(stateDir, "meetings");
  }
  static open(stateDir, key) {
    const dir = join(_Journal.root(stateDir), folderFor(key));
    const file = join(dir, "journal.json");
    if (!existsSync(file)) return null;
    return new _Journal(dir, JSON.parse(readFileSync(file, "utf8")));
  }
  static create(stateDir, init, now = Date.now()) {
    const dir = join(_Journal.root(stateDir), folderFor(init.key));
    mkdirSync(join(dir, "pieces"), { recursive: true, mode: 448 });
    const j = new _Journal(dir, { v: 1, ...init, createdAt: now, files: {}, pieces: [] });
    j.save();
    return j;
  }
  /** Every journal in the state folder. */
  static all(stateDir) {
    const root = _Journal.root(stateDir);
    if (!existsSync(root)) return [];
    const out = [];
    for (const name of readdirSync(root)) {
      const file = join(root, name, "journal.json");
      if (existsSync(file)) out.push(new _Journal(join(root, name), JSON.parse(readFileSync(file, "utf8"))));
    }
    return out;
  }
  save() {
    writeAtomic(join(this.dir, "journal.json"), JSON.stringify(this.data));
  }
  piecePath(n) {
    return join(this.dir, "pieces", `${String(n).padStart(5, "0")}.${this.data.format}`);
  }
  /** Keep a piece here first; return its number. `upTo` is how far each file is now safely in pieces. */
  addPiece(bytes, upTo) {
    const n = this.data.pieces.length;
    writeAtomic(this.piecePath(n), bytes);
    this.data.pieces.push({ sha256: sha256(bytes), bytes: bytes.byteLength, sent: false });
    Object.assign(this.data.files, upTo);
    this.save();
    return n;
  }
  pieceBytes(n) {
    return new Uint8Array(readFileSync(this.piecePath(n)));
  }
  markSent(n) {
    const p = this.data.pieces[n];
    if (p && !p.sent) {
      p.sent = true;
      this.save();
    }
  }
  /** The pieces Memcastle already has (from its `next` and `ahead`); everything else is to send. */
  reconcile(next, ahead) {
    for (const [n, p] of this.data.pieces.entries()) p.sent = n < next || ahead.includes(n);
    this.save();
  }
  unsent() {
    return this.data.pieces.flatMap((p, n) => p.sent ? [] : [n]);
  }
  piecesHash() {
    return piecesHash(this.data.pieces.map((p) => p.sha256));
  }
  setEnd(reason) {
    if (!this.data.end) {
      this.data.end = { reason, accepted: false };
      this.save();
    }
  }
  /** Memcastle has every piece: the copies here go. */
  accepted() {
    this.data.end = { reason: this.data.end?.reason ?? "stop", accepted: true };
    this.save();
    rmSync(join(this.dir, "pieces"), { recursive: true, force: true });
  }
  // ---------- the running process, and a request to stop it ----------
  /** Mark this process as the one recording; refuses if another live one is. */
  claim(pid = process.pid) {
    const file = join(this.dir, "run.pid");
    if (existsSync(file)) {
      const other = Number(readFileSync(file, "utf8"));
      if (other !== pid && Number.isInteger(other) && other > 0 && alive(other)) throw new Error("this meeting is already being recorded by another memcastle command");
    }
    writeAtomic(file, String(pid));
    rmSync(join(this.dir, "stop"), { force: true });
  }
  release() {
    rmSync(join(this.dir, "run.pid"), { force: true });
  }
  /** The live process recording this meeting, if any. */
  runningPid() {
    const file = join(this.dir, "run.pid");
    if (!existsSync(file)) return null;
    const pid = Number(readFileSync(file, "utf8"));
    return Number.isInteger(pid) && pid > 0 && alive(pid) ? pid : null;
  }
  requestStop() {
    writeAtomic(join(this.dir, "stop"), String(Date.now()));
  }
  stopRequested() {
    return existsSync(join(this.dir, "stop"));
  }
};

// src/native.ts
import { spawn, execFileSync } from "node:child_process";
import { createHash as createHash2 } from "node:crypto";
import { existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync as readFileSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join2 } from "node:path";
import { fileURLToPath } from "node:url";
var SOURCE_DIR = fileURLToPath(new URL("../native/macos/", import.meta.url));
var WHERE = {
  call: "System Settings ▸ Privacy & Security ▸ Screen & System Audio Recording (System Audio Recording Only)",
  mic: "System Settings ▸ Privacy & Security ▸ Microphone"
};
function captureHelper(stateDir, env, out, sourceDir = SOURCE_DIR) {
  if (env.MEMCASTLE_CAPTURE) return env.MEMCASTLE_CAPTURE;
  if (process.platform !== "darwin") throw new Error(`recording a meeting by itself works on macOS for now; elsewhere, pipe a recorder into \`${cmd("start -")}\``);
  const source = join2(sourceDir, "capture.swift");
  const plist = join2(sourceDir, "Info.plist");
  const hash = createHash2("sha256").update(readFileSync2(source)).update(readFileSync2(plist)).digest("hex");
  const bin = join2(stateDir, "bin", "mc-capture");
  const stamp2 = `${bin}.source-sha256`;
  if (existsSync2(bin) && existsSync2(stamp2) && readFileSync2(stamp2, "utf8").trim() === hash) return bin;
  out("Preparing the recorder (once)…");
  mkdirSync2(join2(stateDir, "bin"), { recursive: true, mode: 448 });
  try {
    execFileSync("xcrun", ["swiftc", "-O", "-target", `${process.arch === "x64" ? "x86_64" : "arm64"}-apple-macos14.2`, source, "-o", bin, "-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", plist], {
      stdio: ["ignore", "ignore", "pipe"]
    });
  } catch {
    throw new Error("the recorder could not be prepared: install the Command Line Tools (`xcode-select --install`) and start again");
  }
  writeFileSync2(stamp2, `${hash}
`, { mode: 384 });
  return bin;
}
function startCapture(helper, files, o) {
  const args = ["--stdin"];
  if (files.call) args.push("--call", files.call);
  if (files.mic) args.push("--mic", files.mic);
  if (o.app) args.push("--app", o.app);
  const child = spawn(helper, args, { stdio: ["pipe", "ignore", "pipe"] });
  const want = new Set(Object.keys(files));
  let done = false;
  const exited = new Promise((resolve3) => {
    child.on("exit", () => {
      done = true;
      resolve3();
    });
  });
  const capture = {
    ended: () => done,
    async stop() {
      if (done) return;
      child.stdin?.end();
      const t = setTimeout(() => child.kill("SIGKILL"), 5e3);
      await exited;
      clearTimeout(t);
    }
  };
  return new Promise((resolve3, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("the recorder did not start"));
    }, o.startMs ?? 15e3);
    let buf = "";
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk) => {
      buf += chunk;
      for (let at = buf.indexOf("\n"); at >= 0; at = buf.indexOf("\n")) {
        const line = buf.slice(0, at);
        buf = buf.slice(at + 1);
        let e;
        try {
          e = JSON.parse(line);
        } catch {
          continue;
        }
        if (e.ev === "started" && e.side) {
          want.delete(e.side);
          if (want.size === 0) {
            clearTimeout(timer);
            resolve3(capture);
          }
        } else if (e.ev === "silent" && e.side) {
          o.out(`Memcastle can't hear the ${e.side === "call" ? "call" : "microphone"}. If it should, allow it for this terminal app in ${WHERE[e.side]}, then start again.`);
        } else if (e.ev === "error") {
          clearTimeout(timer);
          reject(new Error(e.message ?? "the recorder stopped"));
        }
      }
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    void exited.then(() => {
      clearTimeout(timer);
      if (want.size > 0) reject(new Error("the recorder stopped before it started"));
    });
  });
}

// src/source.ts
import { createHash as createHash3 } from "node:crypto";
import { closeSync, openSync, readSync, readdirSync as readdirSync2, statSync } from "node:fs";
import { basename, dirname, extname, join as join3, resolve } from "node:path";

// src/frames.ts
var MP3_BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
var MP3_BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
var MP3_RATES = [44100, 48e3, 32e3];
var AAC_RATES = [96e3, 88200, 64e3, 48e3, 44100, 32e3, 24e3, 22050, 16e3, 12e3, 11025, 8e3, 7350];
function mp3FrameAt(b, i) {
  if (i + 4 > b.length || b[i] !== 255 || (b[i + 1] & 224) !== 224) return null;
  const version = b[i + 1] >> 3 & 3;
  const layer = b[i + 1] >> 1 & 3;
  const brIdx = b[i + 2] >> 4;
  const srIdx = b[i + 2] >> 2 & 3;
  if (version === 1 || layer !== 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) return null;
  const mpeg1 = version === 3;
  const sampleRate = MP3_RATES[srIdx] / (mpeg1 ? 1 : version === 2 ? 2 : 4);
  const bitrate = (mpeg1 ? MP3_BITRATES_V1 : MP3_BITRATES_V2)[brIdx] * 1e3;
  const size = Math.floor((mpeg1 ? 144 : 72) * bitrate / sampleRate) + (b[i + 2] >> 1 & 1);
  return { size, samples: mpeg1 ? 1152 : 576, sampleRate };
}
function adtsFrameAt(b, i) {
  if (i + 7 > b.length || b[i] !== 255 || (b[i + 1] & 246) !== 240) return null;
  const sampleRate = AAC_RATES[b[i + 2] >> 2 & 15];
  const size = (b[i + 3] & 3) << 11 | b[i + 4] << 3 | b[i + 5] >> 5;
  const headerBytes = b[i + 1] & 1 ? 7 : 9;
  if (sampleRate === void 0 || size < headerBytes) return null;
  return { size, samples: 1024 * ((b[i + 6] & 3) + 1), sampleRate };
}
function mp3IsIndex(b, i, size) {
  const mpeg1 = (b[i + 1] >> 3 & 3) === 3;
  const mono = b[i + 3] >> 6 === 3;
  const at = i + 4 + (mpeg1 ? mono ? 17 : 32 : mono ? 9 : 17);
  const tag = (x) => x + 4 <= i + size ? String.fromCharCode(b[x], b[x + 1], b[x + 2], b[x + 3]) : "";
  return tag(at) === "Xing" || tag(at) === "Info" || tag(i + 36) === "VBRI";
}
function id3Length(b, i) {
  if (i + 3 > b.length) return b[i] === 73 && (i + 1 >= b.length || b[i + 1] === 68) ? -1 : 0;
  if (b[i] !== 73 || b[i + 1] !== 68 || b[i + 2] !== 51) return 0;
  if (i + 10 > b.length) return -1;
  const size = (b[i + 6] & 127) << 21 | (b[i + 7] & 127) << 14 | (b[i + 8] & 127) << 7 | b[i + 9] & 127;
  return 10 + size + (b[i + 5] & 16 ? 10 : 0);
}
function scanFrames(format, b, final) {
  const at = format === "mp3" ? mp3FrameAt : adtsFrameAt;
  const headerBytes = format === "mp3" ? 4 : 7;
  const frames = [];
  let skipped = 0;
  let i = 0;
  const startsSomething = (x) => x === b.length || at(b, x) !== null || id3Length(b, x) !== 0 || isId3v1(b, x);
  while (i < b.length) {
    const tag = id3Length(b, i);
    if (tag < 0 || tag > 0 && i + tag > b.length) {
      if (!final) break;
      skipped += b.length - i;
      i = b.length;
      break;
    }
    if (tag > 0) {
      skipped += tag;
      i += tag;
      continue;
    }
    if (isId3v1(b, i)) {
      skipped += 128;
      i += 128;
      continue;
    }
    const h = at(b, i);
    if (h) {
      const end = i + h.size;
      if (end > b.length || end === b.length && !final) {
        if (!final) break;
        skipped += b.length - i;
        i = b.length;
        break;
      }
      if (!final && end < b.length && end + headerBytes > b.length) break;
      if (startsSomething(end)) {
        if (format === "mp3" && mp3IsIndex(b, i, h.size)) skipped += h.size;
        else frames.push({ ...h, at: i });
        i = end;
        continue;
      }
    } else if (!final && b.length - i < headerBytes && b[i] === 255) {
      break;
    }
    skipped++;
    i++;
  }
  return { frames, consumed: i, skipped };
}
function isId3v1(b, i) {
  return i + 128 === b.length && b[i] === 84 && b[i + 1] === 65 && b[i + 2] === 71;
}

// src/source.ts
var SESSION_RE = /\[([A-Za-z0-9-]{6,40})\]/;
var EXTS = { ".mp3": "mp3", ".aac": "aac", ".adts": "aac" };
var READ_MAX = 8 * 1024 * 1024;
var sessionOf = (name) => SESSION_RE.exec(name)?.[1] ?? null;
var formatOf = (name) => EXTS[extname(name).toLowerCase()] ?? null;
var Follower = class {
  input;
  now;
  quietMs;
  looked = false;
  cursor;
  seen = /* @__PURE__ */ new Map();
  lockedOn = null;
  files = [];
  lastGrowth;
  constructor(input, opts) {
    this.input = input;
    this.now = opts.now ?? Date.now;
    this.quietMs = opts.quietMs;
    this.cursor = /* @__PURE__ */ new Map();
    this.lastGrowth = this.now();
    if (opts.resume) {
      const { files, ...locked } = opts.resume;
      this.lockedOn = locked;
      this.resumeFrom(files);
      this.files = Object.keys(files);
      if (this.files.length === 0 && input.kind !== "folder") this.files = [resolve(input.path)];
      this.refresh();
    }
  }
  /** Read on from these offsets: how far each file is already in pieces. Call before the first poll. */
  resumeFrom(files) {
    for (const [f, at] of Object.entries(files)) this.cursor.set(f, at);
  }
  get locked() {
    return this.lockedOn;
  }
  /** Whether the reader is waiting for a recording to start in the folder. */
  get waiting() {
    return !this.lockedOn;
  }
  /**
   * Find the recording to follow. A file or standard input is followed at once; in a folder, the first audio file seen
   * growing (or new since the start), so an older recording left there is not picked up.
   */
  lock() {
    if (this.lockedOn) return this.lockedOn;
    if (this.input.kind !== "folder") {
      const path = resolve(this.input.path);
      return this.lockTo(path, this.input.kind === "stdin");
    }
    const dir = resolve(this.input.path);
    let pick = null;
    for (const name of this.list(dir)) {
      const path = join3(dir, name);
      const st = stat(path);
      if (!st) continue;
      const before = this.seen.get(path);
      this.seen.set(path, { size: st.size, mtimeMs: st.mtimeMs });
      const grew = before !== void 0 && st.size > before.size;
      const fresh = before === void 0 && this.looked && st.size > 0;
      if ((grew || fresh) && !pick) pick = path;
    }
    this.looked = true;
    return pick ? this.lockTo(pick, false) : null;
  }
  lockTo(path, fromStdin) {
    const name = basename(path);
    const format = fromStdin ? formatOf(name) ?? "mp3" : formatOf(name);
    if (!format) throw new Error(`${name}: not an MP3 or AAC file`);
    const session = fromStdin ? null : sessionOf(name);
    const st = stat(path);
    if (!st && !fromStdin) return null;
    const key = session ?? `f-${createHash3("sha256").update(`${path}
${Math.floor(st?.birthtimeMs ?? 0)}`).digest("hex").slice(0, 24)}`;
    this.lockedOn = { key, format, session };
    this.files = [path];
    this.refresh();
    return this.lockedOn;
  }
  /** The followed files in recording order (by creation, then name). */
  refresh() {
    const lk = this.lockedOn;
    if (!lk?.session || this.files.length === 0) return;
    const dir = this.input.kind === "folder" ? resolve(this.input.path) : dirname(this.files[0]);
    const tag = `[${lk.session}]`;
    const found = this.list(dir).filter((n) => n.includes(tag) && formatOf(n) === lk.format).map((n) => ({ path: join3(dir, n), st: stat(join3(dir, n)) })).filter((f) => f.st !== null).sort((a, b) => a.st.birthtimeMs - b.st.birthtimeMs || a.path.localeCompare(b.path)).map((f) => f.path);
    const gone = this.files.filter((f) => !found.includes(f));
    this.files = [...gone.filter((f) => (this.cursor.get(f) ?? 0) > 0), ...found];
  }
  list(dir) {
    try {
      return readdirSync2(dir).filter((n) => !n.startsWith(".") && formatOf(n) !== null);
    } catch {
      return [];
    }
  }
  /**
   * Read what is new. `final` reads everything to the end as if the recorder had stopped (a person said stop). Frames
   * come in recording order, each with the place in its file it ends at.
   */
  poll(final = false) {
    if (!this.lock()) return { frames: [], ended: false };
    this.refresh();
    const frames = [];
    const now = this.now();
    const sizes = this.files.map((path) => {
      const st = stat(path);
      const size = st?.size ?? this.cursor.get(path) ?? 0;
      const before = this.seen.get(path);
      if (!before || before.size !== size || st && before.mtimeMs !== st.mtimeMs) this.lastGrowth = now;
      this.seen.set(path, { size, mtimeMs: st?.mtimeMs ?? 0 });
      return { path, st, size, unchanged: before?.size === size };
    });
    const stopped = this.input.kind === "stdin" ? this.input.closed() : now - this.lastGrowth >= this.quietMs;
    let reading = true;
    for (const [idx, { path, st, size, unchanged }] of sizes.entries()) {
      const later = idx < sizes.length - 1;
      const closed = final || stopped || later && unchanged;
      let at = this.cursor.get(path) ?? 0;
      while (at < size) {
        const want = Math.min(size - at, READ_MAX);
        const bytes = st ? readAt(path, at, want) : new Uint8Array(0);
        if (bytes.length === 0) break;
        const last = at + bytes.length >= size;
        const scan = scanFrames(this.lockedOn.format, bytes, closed && last);
        for (const f of scan.frames) frames.push({ bytes: bytes.slice(f.at, f.at + f.size), samples: f.samples, sampleRate: f.sampleRate, file: path, end: at + f.at + f.size });
        if (scan.consumed === 0) break;
        at += scan.consumed;
      }
      this.cursor.set(path, at);
      if (!(closed && at >= size)) {
        reading = false;
        break;
      }
    }
    return { frames, ended: stopped && reading };
  }
};
function stat(path) {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}
function readAt(path, at, length) {
  const fd = openSync(path, "r");
  try {
    const buf = new Uint8Array(length);
    const n = readSync(fd, buf, 0, length, at);
    return buf.subarray(0, n);
  } finally {
    closeSync(fd);
  }
}

// src/recorder.ts
var PIECE_SECONDS = 10;
var PIECE_MAX_BYTES = 1536 * 1024;
var HEARTBEAT_MS = 5e3;
var QUIET_MS = 6e4;
var ENDED_ON_SERVER = /has ended|was stopped|already ended/;
async function record(p) {
  const now = p.now ?? Date.now;
  const sleep = p.sleep ?? ((ms) => new Promise((r2) => setTimeout(r2, ms)));
  const tickMs = p.tickMs ?? 1e3;
  const pieceSeconds = p.pieceSeconds ?? PIECE_SECONDS;
  const r = p.resume?.data;
  const follower = new Follower(p.input, {
    now,
    quietMs: p.quietMs ?? QUIET_MS,
    ...r ? { resume: { key: r.key, format: r.format, session: r.session ?? null, files: r.files } } : {}
  });
  let told = false;
  while (!follower.lock()) {
    if (p.stop.requested()) return { key: null, outcome: "nothing", pieces: 0, seconds: 0 };
    if (!told && p.input.kind === "folder") {
      p.out(`Waiting for a recording to start in ${p.input.path}`);
      told = true;
    }
    await sleep(tickMs);
  }
  const locked = follower.locked;
  const key = p.key ?? locked.key;
  let journal = p.resume ?? Journal.open(p.stateDir, key);
  if (journal?.data.end?.accepted) {
    p.out("This meeting was already sent in full.");
    return { key, outcome: "nothing", pieces: journal.data.pieces.length, seconds: 0 };
  }
  if (journal && !p.resume) follower.resumeFrom(journal.data.files);
  journal ??= Journal.create(p.stateDir, { key, api: p.api, format: locked.format, session: locked.session, input: { kind: p.input.kind, path: p.input.path }, options: p.options }, now());
  journal.claim();
  try {
    let lost = false;
    const client = new Recordings(p.api, key, p.auth, {
      ...p.fetch ? { fetch: p.fetch } : {},
      sleep,
      abandoned: () => p.stop.abandoned(),
      onRetry: (attempt) => {
        if (attempt === 1 && !lost) {
          lost = true;
          p.out("Connection lost: the audio is kept on this computer and sent when the connection is back.");
        } else if (attempt === null && lost) {
          lost = false;
          p.out("Connection back.");
        }
      }
    });
    const started = await client.start(locked.format, journal.data.options);
    for (const w of started.warnings) p.out(`Note: ${w}`);
    journal.reconcile(started.recording.next, started.recording.ahead);
    let lastContact = now();
    let recording = started.recording;
    if (!journal.data.end) p.out(started.created ? `Recording "${key}".` : `Carrying on "${key}".`);
    let refused = null;
    let failure = null;
    let sending = null;
    const drain = async () => {
      for (; ; ) {
        const n = journal.unsent()[0];
        if (n === void 0 || refused) return;
        const piece = journal.data.pieces[n];
        let tries = 0;
        for (; ; ) {
          try {
            const res = await client.piece(n, journal.pieceBytes(n), piece.sha256);
            recording = res.recording;
            break;
          } catch (err) {
            if (err instanceof ApiError && err.code === "sha256_mismatch" && ++tries < 3) continue;
            throw err;
          }
        }
        journal.markSent(n);
        lastContact = now();
      }
    };
    const kick = () => {
      sending ??= drain().catch((err) => {
        if (err instanceof ApiError && err.status === 409 && ENDED_ON_SERVER.test(err.message)) refused = err.message;
        else if (!(err instanceof ApiError && err.code === "abandoned")) failure ??= err;
      }).finally(() => {
        sending = null;
      });
      return sending;
    };
    let frames = [];
    let samples = 0;
    let bytes = 0;
    let seconds = 0;
    const cut = () => {
      if (frames.length === 0) return;
      const out = new Uint8Array(bytes);
      const upTo = {};
      let at = 0;
      for (const f of frames) {
        out.set(f.bytes, at);
        at += f.bytes.byteLength;
        upTo[f.file] = f.end;
      }
      journal.addPiece(out, upTo);
      frames = [];
      samples = 0;
      bytes = 0;
    };
    let reason = journal.data.end?.reason ?? null;
    while (!reason) {
      const stopping = p.stop.requested() || journal.stopRequested();
      const polled = follower.poll(stopping);
      for (const f of polled.frames) {
        if (bytes + f.bytes.byteLength > PIECE_MAX_BYTES) cut();
        frames.push(f);
        samples += f.samples;
        bytes += f.bytes.byteLength;
        seconds += f.samples / f.sampleRate;
        if (samples >= pieceSeconds * f.sampleRate) cut();
      }
      if (stopping || polled.ended) {
        cut();
        reason = stopping ? "stop" : "recorder_stopped";
        journal.setEnd(reason);
        break;
      }
      if (failure) throw failure;
      if (refused) break;
      if (journal.unsent().length > 0) void kick();
      if (!sending && now() - lastContact >= HEARTBEAT_MS) {
        try {
          recording = (await client.heartbeat()).recording;
          lastContact = now();
        } catch (err) {
          if (err instanceof SignInError) throw err;
        }
      }
      await sleep(tickMs);
    }
    const count = journal.data.pieces.length;
    if (!refused && reason) {
      const left = journal.unsent().length;
      if (left > 0) p.out(`Sending the last ${left === 1 ? "piece" : `${left} pieces`}…`);
    }
    for (let round = 0; !refused && reason && round < 3; round++) {
      if (failure) throw failure;
      await kick();
      if (failure) throw failure;
      if (refused || p.stop.abandoned()) break;
      if (journal.unsent().length > 0) continue;
      try {
        recording = (await client.end(reason, count, journal.piecesHash())).recording;
        journal.accepted();
        const mins = Math.round(totalSeconds(journal, seconds) / 60);
        p.out(`Meeting sent: ${count} ${count === 1 ? "piece" : "pieces"}${mins > 0 ? `, about ${mins} min` : ""}. Memcastle stores it within a few minutes.`);
        return { key, outcome: "sent", reason, pieces: count, seconds, recording };
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 409) throw err;
        if (ENDED_ON_SERVER.test(err.message)) {
          refused = err.message;
          break;
        }
        const st = await client.status();
        journal.reconcile(st.recording.next, st.recording.ahead);
      }
    }
    if (refused) {
      p.out(`Memcastle has ended this meeting (${refused}). What was sent is kept; the rest stays on this computer.`);
      return { key, outcome: "refused", pieces: count, seconds, recording };
    }
    p.out(`Not all sent yet: the rest is kept on this computer. Run \`${cmd(`stop ${key}`)}\` to send it.`);
    return { key, outcome: "left", ...reason ? { reason } : {}, pieces: count, seconds, recording };
  } finally {
    journal.release();
  }
}
function totalSeconds(j, thisRun) {
  return Math.max(thisRun, j.data.pieces.length * PIECE_SECONDS - PIECE_SECONDS / 2);
}

// src/sign-in.ts
import { spawn as spawn2 } from "node:child_process";
import { createHash as createHash4, randomBytes } from "node:crypto";
import { existsSync as existsSync3, mkdirSync as mkdirSync3, readFileSync as readFileSync3, renameSync as renameSync2, rmSync as rmSync2, writeFileSync as writeFileSync3 } from "node:fs";
import { createServer } from "node:http";
import { dirname as dirname2 } from "node:path";
var SCOPES = ["ingest:write", "sb:read"];
var CALLBACK = "/callback";
var CLIENT_PATH = "/oauth/import-client.json";
var SIGN_IN_TIMEOUT_MS = 5 * 6e4;
var PROD_API = "https://api.memcastle.com";
function apiOrigin(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`--api must be an origin like ${PROD_API}`);
  }
  if (u.protocol !== "https:" || u.username || u.password || u.pathname !== "/" && u.pathname !== "" || u.search || u.hash) throw new Error("--api must be a bare https origin");
  return u.origin;
}
var authOrigin = (api) => api.replace("//api.", "//auth.").replace("--memcastle-api.", "--memcastle-auth.");
var Credentials = class {
  file;
  constructor(file) {
    this.file = file;
  }
  read() {
    if (!existsSync3(this.file)) return {};
    try {
      return JSON.parse(readFileSync3(this.file, "utf8"));
    } catch {
      return {};
    }
  }
  get(api) {
    return this.read()[api]?.refresh_token ?? null;
  }
  set(api, refreshToken) {
    const all = this.read();
    if (refreshToken) all[api] = { refresh_token: refreshToken };
    else delete all[api];
    if (Object.keys(all).length === 0) {
      rmSync2(this.file, { force: true });
      return;
    }
    mkdirSync3(dirname2(this.file), { recursive: true, mode: 448 });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync3(tmp, JSON.stringify(all), { mode: 384 });
    renameSync2(tmp, this.file);
  }
};
function openBrowser(url) {
  const [cmd2, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
  const child = spawn2(cmd2, args, { stdio: "ignore", detached: true });
  child.on("error", () => {
  });
  child.unref();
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
    const u = new URL(req.url ?? "/", "http://127.0.0.1");
    const send = (status, html) => res.writeHead(status, { "content-type": "text/html; charset=utf-8", connection: "close" }).end(html);
    if (u.pathname !== CALLBACK || u.searchParams.get("state") !== state) return send(404, page("Not found", ""));
    const got = u.searchParams.get("code");
    if (!got) {
      send(200, page("Sign-in cancelled", "You can close this tab."));
      return fail(new Error("sign-in was not approved"));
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
async function json(f, step, url, init) {
  const res = await f(url, { redirect: "manual", ...init });
  if (res.status !== 200 && res.status !== 201) {
    const code = (await res.json().catch(() => null))?.error;
    throw new Error(`sign-in: ${step} → ${res.status}${typeof code === "string" ? ` ${code}` : ""}`);
  }
  return await res.json();
}
async function endpoints(f, api) {
  const issuer = authOrigin(api);
  const meta = await json(f, "discovery", `${issuer}/.well-known/oauth-authorization-server`);
  const pick = (name) => {
    const url = meta[name];
    if (typeof url !== "string" || new URL(url).origin !== issuer) throw new Error(`sign-in: ${issuer} has no usable ${name}`);
    return url;
  };
  return {
    authorization: pick("authorization_endpoint"),
    token: pick("token_endpoint"),
    revocation: typeof meta.revocation_endpoint === "string" ? pick("revocation_endpoint") : pick("token_endpoint")
  };
}
async function login(api, creds, deps = {}) {
  const f = deps.fetch ?? fetch;
  const out = deps.out ?? ((l) => console.log(l));
  const ep = await endpoints(f, api);
  const clientId = `${api}${CLIENT_PATH}`;
  const resource = `${api}/v1`;
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const loopback = await listen(state, deps.timeoutMs ?? SIGN_IN_TIMEOUT_MS);
  try {
    const url = `${ep.authorization}?${new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: loopback.redirectUri,
      scope: SCOPES.join(" "),
      state,
      code_challenge: createHash4("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      resource
    })}`;
    out(`Approve the sign-in in your browser. If it did not open, go to:
${url}
`);
    (deps.open ?? openBrowser)(url);
    const code = await loopback.code;
    const grant = await json(f, "token exchange", ep.token, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: loopback.redirectUri, code_verifier: verifier, resource }).toString()
    });
    if (!grant.refresh_token) throw new Error("sign-in: the server gave no renewable sign-in");
    creds.set(api, grant.refresh_token);
  } finally {
    loopback.close();
  }
}
async function logout(api, creds, deps = {}) {
  const token = creds.get(api);
  if (!token) return false;
  const f = deps.fetch ?? fetch;
  try {
    const ep = await endpoints(f, api);
    await f(ep.revocation, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token, client_id: `${api}${CLIENT_PATH}` }).toString()
    });
  } finally {
    creds.set(api, null);
  }
  return true;
}
function savedAuth(api, creds, deps = {}) {
  const f = deps.fetch ?? fetch;
  const clientId = `${api}${CLIENT_PATH}`;
  let access = null;
  let inflight = null;
  let tokenUrl = null;
  const renew = async () => {
    const refresh = creds.get(api);
    if (!refresh) throw new SignInError(`not signed in: run \`${cmd("login")}\``);
    tokenUrl ??= (await endpoints(f, api)).token;
    let g;
    try {
      g = await json(f, "token refresh", tokenUrl, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: clientId, resource: `${api}/v1` }).toString()
      });
    } catch (err) {
      if (/→ 4\d\d/.test(err.message)) throw new SignInError(`the sign-in has ended: run \`${cmd("login")}\`, then the same command again (nothing recorded is lost)`);
      throw err;
    }
    access = g.access_token;
    if (g.refresh_token && g.refresh_token !== refresh) creds.set(api, g.refresh_token);
  };
  const once = () => {
    inflight ??= renew().finally(() => {
      inflight = null;
    });
    return inflight;
  };
  return {
    get: async () => {
      if (!access) await once();
      return access;
    },
    refresh: async (used) => {
      if (access !== used) return;
      access = null;
      await once();
    }
  };
}

// src/main.ts
var CONSENT = "Recording. Tell the room.";
var HELP = `memcastle: your meetings, into your Memcastle memory.

  memcastle login                Sign in (opens your browser). Once per computer.
  memcastle logout               Sign out on this computer.

  memcastle meeting start [file | folder | -]
      Record a meeting as it happens. With nothing more (macOS), Memcastle
      records it here: the call's sound and your microphone, as two sides.
      Or from the file another recorder writes, the folder it writes into
      (the next recording that starts there), or standard input (-).
      Ends when you stop it or the recorder stops.
      --app <id>                 Only this app's sound (e.g. us.zoom.xos)
      --title <text>             What the meeting was
      --bucket <name>            Where its notes go (default: your Personal bucket)
      --tag <key=value>          A tag (repeat for more)
      --with <name>              Someone in the meeting (repeat for more)
      --kind <call|room|hybrid>  A call, people in one room, or both
      --no-owner                 The notes are not yours to act on
      --format <mp3|aac>         For standard input (default mp3)
      --key <key>                Name the recording yourself
      --detach                   Keep recording in the background

      --side <mic|call> --meeting <key>
                                 This recorder is one side of a meeting (two
                                 recorders: the microphone and the call)

  memcastle meeting stop [key]   Stop recording and send the rest.
  memcastle meeting status [key] How a recording is doing.
  memcastle meeting transcript <key>
                                 Print the transcript as Markdown (> file.md to save it)

  memcastle upload <file>        Send a meeting you already recorded. Sending the
  memcastle upload --mic <file> --call <file>
                                 same file again carries on, never twice. With
                                 two files: your microphone and the call, apart.
      --title, --bucket, --tag, --with, --kind, --no-owner   as for meeting start
      --wait                     Wait for the transcript and notes

  --api <origin>                 Another Memcastle (default ${PROD_API})
`;
function paths(env = process.env) {
  if (env.MEMCASTLE_HOME) return { config: env.MEMCASTLE_HOME, state: env.MEMCASTLE_HOME };
  const home = homedir();
  return {
    config: join4(env.XDG_CONFIG_HOME || join4(home, ".config"), "memcastle"),
    state: join4(env.XDG_STATE_HOME || join4(home, ".local", "state"), "memcastle")
  };
}
var KINDS = ["call", "room", "hybrid"];
function filingOptions(v) {
  const o = {};
  if (v.title) o.title = v.title;
  if (v.bucket) o.bucket = v.bucket;
  if (v.tag?.length) {
    o.tags = {};
    for (const t of v.tag) {
      const at = t.indexOf("=");
      if (at < 1) throw new Error(`--tag ${t}: use key=value`);
      o.tags[t.slice(0, at).trim().toLowerCase()] = t.slice(at + 1).trim();
    }
  }
  if (v.with?.length) o.with = v.with;
  if (v.kind !== void 0) {
    if (!KINDS.includes(v.kind)) throw new Error("--kind: call, room or hybrid");
    o.kind = v.kind;
  }
  if (v["no-owner"]) o.noOwner = true;
  if (v.side !== void 0 || v.meeting !== void 0) {
    if (v.side !== "mic" && v.side !== "call") throw new Error("--side: mic or call, with --meeting <key>");
    if (!v.meeting || !/^[A-Za-z0-9_.:@[\]-]{6,128}$/.test(v.meeting)) throw new Error("--meeting: the key both sides share, 6 to 128 letters, digits or _.:@[]-");
    o.side = v.side;
    o.meeting = v.meeting;
  }
  return o;
}
async function fileSha256(path) {
  const h = createHash5("sha256");
  for await (const chunk of createReadStream(path)) h.update(chunk);
  return h.digest("hex");
}
function uploadKey(hashes) {
  return `up-${createHash5("sha256").update(hashes.join(":")).digest("hex").slice(0, 32)}`;
}
function signals() {
  let count = 0;
  const on = () => {
    count++;
    if (count === 2) console.error(`Leaving the rest on this computer. \`${cmd("stop")}\` sends it later.`);
  };
  process.on("SIGINT", on);
  process.on("SIGTERM", on);
  return {
    requested: () => count > 0,
    abandoned: () => count > 1,
    dispose: () => {
      process.off("SIGINT", on);
      process.off("SIGTERM", on);
    }
  };
}
function markWaiting(state) {
  const dir = join4(Journal.root(state), "waiting");
  mkdirSync4(dir, { recursive: true, mode: 448 });
  const file = join4(dir, String(process.pid));
  writeFileSync4(file, "", { mode: 384 });
  return () => rmSync3(file, { force: true });
}
var stamp = (d = /* @__PURE__ */ new Date()) => d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
async function meetingStart(args, api, p, auth, out, deps = {}) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      title: { type: "string" },
      bucket: { type: "string" },
      tag: { type: "string", multiple: true },
      with: { type: "string", multiple: true },
      kind: { type: "string" },
      "no-owner": { type: "boolean" },
      side: { type: "string" },
      meeting: { type: "string" },
      format: { type: "string" },
      key: { type: "string" },
      detach: { type: "boolean" },
      app: { type: "string" },
      api: { type: "string" }
    }
  });
  const target = positionals[0];
  if (positionals.length > 1) throw new Error("meeting start takes nothing (record it here), or one file, folder, or - for standard input");
  if (values.app !== void 0 && target) throw new Error("--app is for recording here (no file)");
  const options = filingOptions(values);
  if (values.format !== void 0 && values.format !== "mp3" && values.format !== "aac") throw new Error("--format: mp3 or aac");
  if (values.detach) {
    if (target === "-") throw new Error("--detach cannot read standard input");
    if (!new Credentials(join4(p.config, "credentials.json")).get(api)) throw new Error(`not signed in: run \`${cmd("login")}\` once first`);
    mkdirSync4(join4(p.state, "logs"), { recursive: true, mode: 448 });
    const log = join4(p.state, "logs", `meeting-${stamp()}.log`);
    const fd = openSync2(log, "a", 384);
    const rest = process.argv.slice(2).filter((a) => a !== "--detach");
    const child = spawn3(process.execPath, [...process.execArgv, process.argv[1], ...rest], { detached: true, stdio: ["ignore", fd, fd], env: process.env });
    child.unref();
    out(CONSENT);
    out(`Recording in the background. Stop it with: ${cmd("stop")}`);
    return 0;
  }
  if (!target) return await nativeMeeting(values.key, values.app, filingOptions(values), api, p, auth, out, deps);
  let input;
  let key = values.key;
  if (target === "-") {
    key ??= `in-${stamp()}-${Math.random().toString(36).slice(2, 6)}`;
    const format = values.format === "aac" ? "aac" : "mp3";
    mkdirSync4(join4(p.state, "inputs"), { recursive: true, mode: 448 });
    const copy = join4(p.state, "inputs", `${key.replace(/[^A-Za-z0-9_.-]/g, "_")}.${format}`);
    let closed = false;
    const sink = createWriteStream(copy, { flags: "a", mode: 384 });
    process.stdin.pipe(sink);
    sink.on("close", () => {
      closed = true;
    });
    process.stdin.on("end", () => sink.end());
    input = { kind: "stdin", path: copy, closed: () => closed };
  } else {
    const abs = resolve2(target);
    if (!existsSync4(abs)) throw new Error(`${target}: not found`);
    input = statSync2(abs).isDirectory() ? { kind: "folder", path: abs } : { kind: "file", path: abs };
  }
  out(CONSENT);
  const stop = signals();
  const unmark = input.kind === "folder" ? markWaiting(p.state) : () => {
  };
  try {
    const res = await record({ input, api, stateDir: p.state, auth: auth(), options, ...key ? { key } : {}, stop, out });
    return res.outcome === "sent" || res.outcome === "nothing" ? 0 : 1;
  } finally {
    unmark();
    stop.dispose();
  }
}
async function nativeMeeting(key, app, filing, api, p, auth, out, deps) {
  if (filing.side || filing.meeting) throw new Error("--side and --meeting are for a recorder you run yourself; recording here makes both sides");
  const base = key ?? `m-${stamp()}-${Math.random().toString(36).slice(2, 6)}`;
  const dir = join4(p.state, "captures");
  mkdirSync4(dir, { recursive: true, mode: 448 });
  const safe = base.replace(/[^A-Za-z0-9_.-]/g, "_");
  const files = { mic: join4(dir, `${safe}-mic.aac`), call: join4(dir, `${safe}-call.aac`) };
  const helper = captureHelper(p.state, deps.env ?? process.env, out);
  const own = deps.stop ? null : signals();
  const stop = deps.stop ?? own;
  try {
    const capture = await startCapture(helper, files, { ...app ? { app } : {}, out });
    out(CONSENT);
    let complete = false;
    const watch = (async () => {
      while (!stop.requested() && !capture.ended()) await new Promise((r) => setTimeout(r, 200));
      await capture.stop();
      complete = true;
    })();
    const sideStop = { requested: () => complete, abandoned: () => stop.abandoned() };
    const net = deps.fetch ? { fetch: deps.fetch } : {};
    const results = await Promise.all(
      ["mic", "call"].map(
        (side) => record({ input: { kind: "file", path: files[side] }, api, stateDir: p.state, auth: auth(), options: { ...filing, side, meeting: base }, key: `${base}:${side}`, stop: sideStop, out: (l) => out(`${side}: ${l}`), ...net })
      )
    );
    await watch;
    return results.every((r) => r.outcome === "sent" || r.outcome === "nothing") ? 0 : 1;
  } finally {
    own?.dispose();
  }
}
async function upload(args, api, p, auth, out, deps = {}) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      title: { type: "string" },
      bucket: { type: "string" },
      tag: { type: "string", multiple: true },
      with: { type: "string", multiple: true },
      kind: { type: "string" },
      "no-owner": { type: "boolean" },
      mic: { type: "string" },
      call: { type: "string" },
      key: { type: "string" },
      wait: { type: "boolean" },
      api: { type: "string" }
    }
  });
  const sides = [];
  if (values.mic !== void 0 || values.call !== void 0) {
    if (!values.mic || !values.call || positionals.length > 0) throw new Error("upload --mic <file> --call <file>: both sides, and no other file");
    sides.push({ side: "mic", path: values.mic }, { side: "call", path: values.call });
  } else if (positionals.length !== 1) throw new Error("upload takes one file (or --mic <file> --call <file>)");
  else sides.push({ path: positionals[0] });
  for (const s of sides) {
    const abs = resolve2(s.path);
    if (!existsSync4(abs) || !statSync2(abs).isFile()) throw new Error(`${s.path}: not a file`);
    s.path = abs;
  }
  const filing = filingOptions(values);
  const base = values.key ?? uploadKey(await Promise.all(sides.map((s) => fileSha256(s.path))));
  const results = await Promise.all(
    sides.map((s) => {
      const key = s.side ? `${base}:${s.side}` : base;
      const options = s.side ? { ...filing, side: s.side, meeting: base } : filing;
      const stop = { requested: () => true, abandoned: () => false };
      const net = { ...deps.fetch ? { fetch: deps.fetch } : {}, ...deps.sleep ? { sleep: deps.sleep } : {} };
      return record({ input: { kind: "file", path: s.path }, api, stateDir: p.state, auth: auth(), options, key, stop, out: (l) => out(s.side ? `${s.side}: ${l}` : l), ...net });
    })
  );
  if (!results.every((r) => r.outcome === "sent" || r.outcome === "nothing")) return 1;
  const lead = sides[0].side ? `${base}:mic` : base;
  if (!values.wait) {
    const again = results.every((r) => r.outcome === "nothing");
    out(again ? `See how it is doing: ${cmd(`status ${lead}`)}` : `Sent. The transcript and notes follow in a few minutes: ${cmd(`status ${lead}`)}`);
    return 0;
  }
  const client = new Recordings(api, lead, auth(), deps.fetch ? { fetch: deps.fetch } : {});
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  for (let i = 0; i < 180; i++) {
    const { recording: r } = await client.status();
    if (r.state === "ready") {
      out(`Ready: the transcript and notes are in Memcastle${r.windows?.words !== void 0 ? ` (${r.windows.words} words)` : ""}. Read it with: ${cmd(`transcript ${lead}`)}`);
      return 0;
    }
    await sleep(5e3);
  }
  out(`Still working on it: ${cmd(`status ${lead}`)}`);
  return 0;
}
async function meetingTranscript(args, api, auth, out) {
  const key = args.find((a) => !a.startsWith("-"));
  if (!key) throw new Error(`meeting transcript takes the meeting key (${cmd("status")} lists them)`);
  const { transcript } = await new Recordings(api, key, auth()).transcript();
  out(transcript.markdown.trimEnd());
  return 0;
}
function unfinished(state, key) {
  return Journal.all(state).filter((j) => !j.data.end?.accepted && (key === void 0 || j.data.key === key)).sort((a, b) => b.data.createdAt - a.data.createdAt);
}
async function meetingStop(args, p, auth, out) {
  const key = args.find((a) => !a.startsWith("-"));
  let stopped = 0;
  if (!key) {
    const dir = join4(Journal.root(p.state), "waiting");
    for (const name of existsSync4(dir) ? readdirSync3(dir) : []) {
      const pid = Number(name);
      if (Number.isInteger(pid) && alive(pid)) {
        process.kill(pid, "SIGTERM");
        stopped++;
      } else rmSync3(join4(dir, name), { force: true });
    }
  }
  const open = unfinished(p.state, key);
  const running = open.filter((j) => j.runningPid() !== null);
  for (const j of running) {
    j.requestStop();
    process.kill(j.runningPid(), "SIGTERM");
    out(`Stopping "${j.data.key}": the last pieces are being sent.`);
    stopped++;
  }
  for (const j of open.filter((x) => !running.includes(x))) {
    out(`Sending what is left of "${j.data.key}".`);
    const stop = signals();
    try {
      const input = j.data.input.kind === "stdin" ? { kind: "stdin", path: j.data.input.path, closed: () => true } : j.data.input;
      await record({ input, api: j.data.api, stateDir: p.state, auth: auth(j.data.api), options: j.data.options, resume: j, stop: { requested: () => true, abandoned: stop.abandoned }, out });
    } finally {
      stop.dispose();
    }
    stopped++;
  }
  if (stopped === 0) out(key ? `No recording "${key}" to stop.` : "Nothing is recording.");
  return 0;
}
async function meetingStatus(args, api, p, auth, out) {
  const key = args.find((a) => !a.startsWith("-"));
  const journals = key ? Journal.open(p.state, key) ? [Journal.open(p.state, key)] : [] : unfinished(p.state);
  const keys = journals.length ? journals.map((j) => ({ key: j.data.key, api: j.data.api, j })) : key ? [{ key, api, j: null }] : [];
  if (keys.length === 0) {
    out("Nothing is recording.");
    return 0;
  }
  for (const k of keys) {
    const here = k.j ? `${k.j.unsent().length} of ${k.j.data.pieces.length} pieces still on this computer${k.j.runningPid() ? ", recording" : ""}` : "";
    try {
      const { recording: r } = await new Recordings(k.api, k.key, auth(k.api)).status();
      const words = { live: "recording", waiting: "connection lost, waiting", ended: "ended, being stored", stored: "stored, transcript coming", ready: "ready" };
      out(`${k.key}: ${words[r.state] ?? r.state}, ${r.storedPieces} pieces in Memcastle${r.needsLook ? " (needs a look)" : ""}${here ? `; ${here}` : ""}`);
    } catch (err) {
      out(`${k.key}: ${err.message}${here ? `; ${here}` : ""}`);
    }
  }
  return 0;
}
async function main(argv, out = (l) => console.log(l)) {
  const code = await run(argv, out);
  return argv[0] === "--skill" ? 0 : code;
}
async function run(argv, out) {
  const p = paths();
  const apiFlag = argv.indexOf("--api");
  let args = apiFlag >= 0 ? argv.filter((_, i) => i !== apiFlag && i !== apiFlag + 1) : argv;
  asSkill(args[0] === "--skill");
  if (fromSkill()) args = skillArgs(args.slice(1));
  const creds = new Credentials(join4(p.config, "credentials.json"));
  const auth = (a) => savedAuth(a, creds);
  const [top, sub, ...rest] = args;
  try {
    const api = apiOrigin(apiFlag >= 0 ? argv[apiFlag + 1] ?? "" : process.env.MEMCASTLE_API || PROD_API);
    if (top === "login") {
      await login(api, creds, { out });
      out("Signed in.");
      return 0;
    }
    if (top === "logout") {
      out(await logout(api, creds) ? "Signed out." : "Not signed in.");
      return 0;
    }
    if (top === "meeting" && sub === "start") {
      if (!creds.get(api) && (!rest.includes("--detach") || fromSkill())) await login(api, creds, { out });
      return await meetingStart(rest, api, p, () => auth(api), out);
    }
    if (top === "meeting" && sub === "stop") return await meetingStop(rest, p, auth, out);
    if (top === "meeting" && sub === "status") return await meetingStatus(rest, api, p, auth, out);
    if (top === "meeting" && sub === "transcript") return await meetingTranscript(rest, api, () => auth(api), out);
    if (top === "upload") {
      if (!creds.get(api)) await login(api, creds, { out });
      return await upload([sub, ...rest].filter((a) => a !== void 0), api, p, () => auth(api), out);
    }
    out(helpFor(HELP));
    return top === void 0 || top === "help" || top === "--help" || top === "-h" ? 0 : 2;
  } catch (err) {
    console.error(err instanceof SignInError ? err.message : `memcastle: ${err.message}`);
    return 1;
  }
}

// src/bin.ts
process.exitCode = await main(process.argv.slice(2));
