#!/usr/bin/env node
/* eslint-disable */
// Generated (pnpm gen:report). Do not edit.

// scripts/report/run.mjs
import { chmodSync, existsSync, mkdirSync, readdirSync as readdirSync2, readFileSync as readFileSync3, realpathSync, rmSync, statSync as statSync2, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join as join2, resolve as resolve2 } from "node:path";
import { fileURLToPath } from "node:url";

// scripts/eval/sb-replay/lib/transcripts.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
var projectSlug = (cwd) => resolve(cwd).replace(/[^a-zA-Z0-9]/g, "-");
var EXTERNAL = /^(mcp__|WebSearch$|WebFetch$|Artifact|SendUserFile$)/;
var READ_CMD = /(^|[\s|;&(])(cat|rg|grep|head|tail|sed -n|ls|find|wc|less|awk)\b/;
var WRITE_CMD = /(>>|\btee\b|sed -i|perl -pi|cat >|python3? .*_tools|\bmv\b|\bcp\b)/;
var PARA = /^0[0-5] |^_(index|log|gaps)\.md$/;
var COMMAND_TEXT = /^<(command-name|command-message|local-command|bash-input|bash-stdout|bash-stderr)/;
var INTERRUPT = /^\[Request interrupted by user/;
function userText(e) {
  if (e.type !== "user" || e.isMeta || e.isSidechain || e.isCompactSummary) return null;
  const c = e.message?.content;
  let text;
  let images = 0;
  if (Array.isArray(c)) {
    if (c.some((b) => b.type === "tool_result")) return null;
    images = c.filter((b) => b.type === "image").length;
    text = c.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  } else if (typeof c === "string") text = c;
  else return null;
  const t = text.trim();
  if (!t && !images) return null;
  if (COMMAND_TEXT.test(t) || t.includes("<local-command-stdout>") || INTERRUPT.test(t)) return null;
  if (/^<(system-reminder|task-notification|cross-session-message)/.test(t)) return null;
  return { text, images };
}
function relVault(p, vault) {
  const s = String(p ?? "");
  if (!s) return "";
  if (vault && s.startsWith(`${vault}/`)) return s.slice(vault.length + 1);
  return s.startsWith("/") ? null : s;
}
function toolKind(name, input, vault) {
  const i = input ?? {};
  if (EXTERNAL.test(name)) return { kind: "external", family: name.startsWith("mcp__") ? name.split("__")[1] : name };
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name)) {
    const rel = relVault(i.file_path ?? i.notebook_path, vault);
    if (rel !== null && PARA.test(rel)) return { kind: "vaultWrite", path: rel };
    return { kind: "other", path: rel ?? void 0 };
  }
  if (/^(Read|Grep|Glob)$/.test(name)) {
    const rel = relVault(i.file_path ?? i.path ?? "", vault);
    return { kind: rel === null ? "other" : "vaultRead", path: rel || void 0 };
  }
  if (name === "Bash") {
    const cmd = String(i.command ?? "");
    if (/(0[0-5] [A-Z]|_index\.md|_log\.md|_gaps\.md)/.test(cmd) && WRITE_CMD.test(cmd)) return { kind: "vaultWrite", path: null };
    if (READ_CMD.test(cmd)) return { kind: "vaultRead", path: null };
    return { kind: "other" };
  }
  return { kind: "other" };
}
var resultText = (b) => Array.isArray(b.content) ? b.content.map((x) => x.type === "text" ? x.text : "").join("") : String(b.content ?? "");
function parseSession(file, { vault } = {}) {
  const raw = readFileSync(file, "utf8");
  const st = statSync(file);
  const lines = raw.split("\n").filter(Boolean);
  const s = {
    id: file.split("/").pop().replace(/\.jsonl$/, ""),
    file,
    bytes: st.size,
    mtimeMs: st.mtimeMs,
    first: null,
    last: null,
    models: {},
    entrypoint: null,
    cwd: null,
    turns: []
  };
  let cur = null;
  const open = /* @__PURE__ */ new Map();
  for (const l of lines) {
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    if (e.timestamp) {
      s.first ??= e.timestamp;
      s.last = e.timestamp;
    }
    if (e.cwd && !s.cwd) s.cwd = e.cwd;
    if (e.entrypoint && !s.entrypoint) s.entrypoint = e.entrypoint;
    if (e.isSidechain) continue;
    const u = userText(e);
    if (u) {
      cur = {
        i: s.turns.length,
        ts: e.timestamp,
        uuid: e.uuid,
        text: u.text,
        images: u.images,
        tools: [],
        answer: "",
        answerTs: null,
        usage: { input: 0, cacheRead: 0, cacheCreate: 0, output: 0 },
        apiCalls: 0
      };
      s.turns.push(cur);
      continue;
    }
    if (!cur) continue;
    if (e.type === "assistant") {
      const m = e.message?.model;
      if (m && m !== "<synthetic>") s.models[m] = (s.models[m] ?? 0) + 1;
      const us = e.message?.usage;
      if (us) {
        cur.apiCalls++;
        cur.usage.input += us.input_tokens ?? 0;
        cur.usage.cacheRead += us.cache_read_input_tokens ?? 0;
        cur.usage.cacheCreate += us.cache_creation_input_tokens ?? 0;
        cur.usage.output += us.output_tokens ?? 0;
      }
      for (const b of e.message?.content ?? []) {
        if (b.type === "text" && b.text?.trim()) {
          cur.answer += (cur.answer ? "\n" : "") + b.text;
          cur.answerTs = e.timestamp;
        }
        if (b.type === "tool_use") {
          const k = toolKind(b.name, b.input, vault);
          const t = { name: b.name, ...k, ts: e.timestamp };
          if (k.kind === "vaultWrite") {
            const i = b.input ?? {};
            t.input = {
              old: i.old_string ?? null,
              new: i.new_string ?? i.content ?? null,
              edits: Array.isArray(i.edits) ? i.edits.map((x) => ({ old: x.old_string, new: x.new_string })) : void 0,
              command: b.name === "Bash" ? String(i.command ?? "") : void 0
            };
          }
          open.set(b.id, t);
          cur.tools.push(t);
        }
      }
    }
    if (e.type === "user" && Array.isArray(e.message?.content)) {
      for (const b of e.message.content) {
        if (b.type !== "tool_result" || !open.has(b.tool_use_id)) continue;
        const t = open.get(b.tool_use_id);
        t.ms = Date.parse(e.timestamp) - Date.parse(t.ts);
        t.isError = b.is_error === true;
        if (t.kind === "vaultRead") t.result = resultText(b).slice(0, 8e3);
      }
    }
  }
  const ranked = Object.entries(s.models).sort((a, b) => b[1] - a[1]);
  s.model = ranked[0]?.[0] ?? null;
  return s;
}

// scripts/report/lib.mjs
import { readFileSync as readFileSync2 } from "node:fs";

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
function allowed(list, text, match, secret) {
  const lower = secret.toLowerCase();
  if (list.stopwords.some((word) => lower.includes(word))) return true;
  if (list.regexes.length === 0) return false;
  const subject = list.target === "secret" ? secret.slice(0, MAX_ALLOWLIST_SUBJECT) : list.target === "match" ? text.slice(match[0], Math.min(match[1], match[0] + MAX_ALLOWLIST_SUBJECT)) : lineAround(text, match[0], match[1]);
  return list.regexes.some((re) => re.test(subject));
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
    if ([globalAllowlist, ...allowlists].some((list) => allowed(list, text, whole, secret))) continue;
    spans.push({ start: range[0], end: range[1] });
  }
  return spans;
}
var ALL_KEYWORDS = [...new Set(GITLEAKS_RULES.flatMap((rule) => rule.keywords))];
function activeRules(text) {
  const lower = text.toLowerCase();
  const present = new Set(ALL_KEYWORDS.filter((keyword) => lower.includes(keyword)));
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
function redactionMarker(type) {
  return `[REDACTED:${type}]`;
}
function applyRedactions(text, findings) {
  const parts = [];
  let cursor = 0;
  for (const f of [...findings].sort((a, b) => a.start - b.start)) {
    parts.push(text.slice(cursor, f.start), redactionMarker(f.type));
    cursor = f.end;
  }
  parts.push(text.slice(cursor));
  return parts.join("");
}
function redactText(text) {
  const findings = scanText(text);
  return { text: findings.length ? applyRedactions(text, findings) : text, findings };
}

// ../../packages/hub-shield/src/index.ts
function redactText2(text) {
  return redactText(text);
}

// stub:secrets
var redact = (text) => {
  const r = redactText2(String(text ?? ""));
  return { text: r.text, types: r.findings.map((f) => f.type) };
};

// scripts/report/lib.mjs
var FORMAT = "memcastle.report";
var LAST_DEFAULT = 5;
var LAST_MAX = 10;
var REPLY_MAX = 1500;
var USER_MAX = 4e3;
var RESULT_MAX = 2e3;
var ARG_MAX = 2e3;
var CALLS_MAX = 40;
var BODY_MAX = 64 * 1024;
var BODY_ROOM = BODY_MAX - 2048;
var CUT = " …[cut]";
var REPORT_COMMAND = /^(memcastle:)?report$/;
var REPORT_TOOL = /^memory_reports?$/;
var REPORT_PROGRAM = /memcastle-report\S*\s+(?:draft|edit|show|send|discard)\b/;
var COMMAND = /^<command-(message|name)>/;
function memcastleTool(name, server = /memcastle/i) {
  const m = /^mcp__(.+?)__(.+)$/.exec(String(name ?? ""));
  return m && server.test(m[1]) ? m[2] : null;
}
var textOf = (content) => typeof content === "string" ? content : Array.isArray(content) ? content.filter((b) => b?.type === "text").map((b) => b.text).join("\n") : "";
function slashCommand(content) {
  const t = textOf(content).trim();
  if (!COMMAND.test(t)) return null;
  const name = /<command-name>\/?([^<]*)<\/command-name>/.exec(t)?.[1]?.trim();
  if (!name) return null;
  return { name, args: /<command-args>([\s\S]*?)<\/command-args>/.exec(t)?.[1]?.trim() ?? "" };
}
var resultText2 = (b) => Array.isArray(b.content) ? b.content.map((x) => x?.type === "text" ? x.text : "").join("") : String(b.content ?? "");
function readExchanges(file, { server } = {}) {
  const session = parseSession(file);
  const turns = new Map(session.turns.map((t) => [t.uuid, t]));
  const all = [];
  const open = /* @__PURE__ */ new Map();
  let cur = null;
  let version = null;
  let reportAt = null;
  let cut2 = 0;
  for (const line of readFileSync2(file, "utf8").split("\n")) {
    if (!line) continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.isSidechain) continue;
    if (e.type === "user" && e.version) version = e.version;
    if (e.type === "user" && turns.has(e.uuid)) {
      const t = turns.get(e.uuid);
      cur = { at: t.ts, user: t.text, images: t.images, parts: [], calls: [], tools: {} };
      all.push(cur);
      continue;
    }
    const cmd = e.type === "user" && !e.isMeta ? slashCommand(e.message?.content) : null;
    if (cmd) {
      if (REPORT_COMMAND.test(cmd.name)) [cur, reportAt] = [null, all.length];
      else all.push(cur = { at: e.timestamp, user: `/${cmd.name}${cmd.args ? ` ${cmd.args}` : ""}`, images: 0, parts: [], calls: [], tools: {} });
      continue;
    }
    if (reportAt !== null && reportSent(e)) [cut2, reportAt] = [reportAt, null];
    if (!cur) continue;
    if (e.type === "assistant") {
      for (const b of e.message?.content ?? []) {
        if (b.type === "text" && b.text?.trim()) cur.parts.push({ text: b.text });
        if (b.type !== "tool_use") continue;
        cur.parts.push({ tool: true });
        const tool = memcastleTool(b.name, server);
        if (tool && REPORT_TOOL.test(tool) || b.name === "Bash" && REPORT_PROGRAM.test(String(b.input?.command ?? ""))) cur.report = true;
        if (!tool) {
          cur.tools[b.name] = (cur.tools[b.name] ?? 0) + 1;
          continue;
        }
        const call = { tool, args: b.input ?? {}, ts: e.timestamp };
        cur.calls.push(call);
        open.set(b.id, call);
      }
    } else if (e.type === "user" && Array.isArray(e.message?.content)) {
      for (const b of e.message.content) {
        if (b?.type !== "tool_result" || !open.has(b.tool_use_id)) continue;
        const call = open.get(b.tool_use_id);
        open.delete(b.tool_use_id);
        const ms = Date.parse(e.timestamp) - Date.parse(call.ts);
        if (Number.isFinite(ms)) call.ms = Math.max(0, ms);
        call.result = resultText2(b);
        if (b.is_error === true) call.error = true;
      }
    }
  }
  const done = (xs) => xs.filter((x) => !x.report).map(finish).filter((x) => x.reply);
  return { session, version, exchanges: done(all.slice(cut2)), earlier: done(all.slice(0, cut2)).length };
}
var KEPT_MARKS = ["Report kept:", "Report sent:"];
var keptMark = (s) => KEPT_MARKS.some((m) => s.includes(m));
function reportSent(e) {
  if (e.type === "attachment") return keptMark(JSON.stringify(e.attachment ?? null));
  if (e.type !== "user" || !Array.isArray(e.message?.content)) return false;
  return e.message.content.some((b) => b?.type === "tool_result" && b.is_error !== true && keptMark(JSON.stringify(b.content ?? "")));
}
function finish(x) {
  const lastTool = x.parts.findLastIndex((p) => p.tool);
  const after = x.parts.slice(lastTool + 1).filter((p) => p.text);
  const texts = (after.length ? after : x.parts.filter((p) => p.text)).map((p) => p.text.trim());
  return { at: x.at, user: x.user, images: x.images, calls: x.calls.map((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== "ts"))), tools: x.tools, reply: texts.join("\n\n") };
}
var cut = (s, max) => s.length > max ? { text: s.slice(0, max - CUT.length) + CUT, cut: true } : { text: s, cut: false };
function clean(v, found, max = ARG_MAX) {
  if (typeof v === "string") {
    const r = redact(v);
    found.push(...r.types);
    return cut(r.text, max).text;
  }
  if (Array.isArray(v)) return v.map((x) => clean(x, found, max));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x, found, max)]));
  return v;
}
function sendable(x, found) {
  const user = cut(clean(x.user, found, Number.MAX_SAFE_INTEGER) + (x.images ? `
[${x.images} image${x.images > 1 ? "s" : ""} left out]` : ""), USER_MAX);
  const reply = cut(clean(x.reply, found, Number.MAX_SAFE_INTEGER), REPLY_MAX);
  const calls = x.calls.slice(0, CALLS_MAX).map((c) => ({
    tool: c.tool,
    args: clean(c.args, found),
    ...c.result !== void 0 ? { result: clean(c.result, found, RESULT_MAX) } : {},
    ...c.ms !== void 0 ? { ms: c.ms } : {},
    ...c.error ? { error: cut(clean(String(c.result ?? "error"), found, 500), 500).text } : {}
  }));
  return {
    ...x.at ? { at: x.at } : {},
    user: user.text,
    reply: reply.text,
    ...calls.length ? { calls } : {},
    ...Object.keys(x.tools).length ? { tools: x.tools } : {},
    ...user.cut || reply.cut || x.calls.length > CALLS_MAX ? { cut: true } : {}
  };
}
function localNow(now, timeZone) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "long" });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  const off = Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(now.getTime() / 1e3) * 1e3) / 6e4);
  const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, "0");
  const mm = String(Math.abs(off) % 60).padStart(2, "0");
  return { localTime: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${off < 0 ? "-" : "+"}${hh}:${mm}`, weekday: p.weekday, stamp: `${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}` };
}
var sum = (xs) => xs.reduce((a, b) => a + b, 0);
var bodyBytes = (body) => Buffer.byteLength(JSON.stringify(body));
function fit(body) {
  if (bodyBytes(body) <= BODY_ROOM) return { body, trimmed: null };
  const short = (v, max) => typeof v === "string" ? cut(v, max).text : Array.isArray(v) ? v.map((x) => short(x, max)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, short(x, max)])) : v;
  let b = { ...body, exchanges: body.exchanges.map((x) => ({ ...x, ...x.calls ? { calls: x.calls.map((c) => ({ ...c, result: short(c.result, 400), args: short(c.args, 400) })) } : {} })) };
  let dropped = 0;
  while (bodyBytes(b) > BODY_ROOM && b.exchanges.length > 1) {
    b = { ...b, exchanges: b.exchanges.slice(1) };
    dropped++;
  }
  if (bodyBytes(b) > BODY_ROOM) b = { ...b, exchanges: b.exchanges.map((x) => ({ ...x, user: cut(x.user, 1e3).text, calls: x.calls?.slice(0, 5), cut: true })) };
  return { body: b, trimmed: { shortened: true, dropped } };
}
function makeDraft(file, { last = LAST_DEFAULT, now = /* @__PURE__ */ new Date(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone, pluginVersion: pluginVersion2 = null, sessionId = null, server, sendsTo: sendsTo2 = null, shownBy = null } = {}) {
  const n = Math.min(Math.max(1, Math.trunc(Number(last)) || LAST_DEFAULT), LAST_MAX);
  const { session, version, exchanges, earlier } = readExchanges(file, { server });
  const found = [];
  const each = [];
  const picked = exchanges.slice(-n).map((x) => {
    const before = found.length;
    const s = sendable(x, found);
    each.push(found.length - before);
    return s;
  });
  const t = localNow(now, timeZone);
  const context = {
    harness: "claude-code",
    ...version ? { harnessVersion: String(version).slice(0, 40) } : {},
    ...session.model ? { model: String(session.model).slice(0, 80) } : {},
    ...pluginVersion2 ? { pluginVersion: String(pluginVersion2).slice(0, 40) } : {},
    localTime: t.localTime,
    weekday: t.weekday,
    timeZone
  };
  const { body, trimmed } = fit({ format: FORMAT, version: 1, exchanges: picked, context, redacted: found.length });
  const secrets = each.slice(each.length - body.exchanges.length);
  const types = {};
  for (const f of found) types[f] = (types[f] ?? 0) + 1;
  return { ...body, redacted: sum(secrets), local: { sessionId: sessionId ?? session.id, transcript: file, made: now.toISOString(), stamp: t.stamp, available: exchanges.length, earlier, removed: types, secrets, ...sendsTo2 ? { sendsTo: sendsTo2 } : {}, ...shownBy ? { shownBy } : {}, ...trimmed ? { trimmed } : {} } };
}
var uploadBody = (draft) => ({ format: FORMAT, version: 1, exchanges: draft.exchanges, ...draft.context ? { context: draft.context } : {}, redacted: draft.redacted ?? 0 });
function dropExchanges(draft, numbers) {
  const gone = new Set(numbers.map(Number));
  const keep = (_, i) => !gone.has(i + 1);
  const exchanges = draft.exchanges.filter(keep);
  if (!exchanges.length) throw new Error("that leaves no exchange to send");
  const secrets = Array.isArray(draft.local?.secrets) ? draft.local.secrets.filter(keep) : null;
  return { ...draft, exchanges, ...secrets ? { redacted: sum(secrets) } : {}, local: { ...draft.local, ...secrets ? { secrets } : {}, dropped: [...draft.local?.dropped ?? [], ...[...gone].sort((a, b) => a - b)] } };
}
var one = (s, max) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};
function howMany(result) {
  try {
    const r = JSON.parse(result);
    const list = Array.isArray(r) ? r : r?.items ?? r?.results ?? r?.memories;
    if (Array.isArray(list)) return ` (${list.length} item${list.length === 1 ? "" : "s"})`;
  } catch {
  }
  return "";
}
function callLine(c) {
  const a = c.args && typeof c.args === "object" ? c.args : {};
  const what = a.query ?? a.body ?? a.title ?? a.name ?? a.id ?? "";
  return `${c.tool}${what ? ` "${one(what, 32)}"` : ""}${c.error ? " (error)" : howMany(c.result)}`;
}
function preview(draft, path) {
  const kb = (bodyBytes(uploadBody(draft)) / 1024).toFixed(1);
  const removed = draft.redacted ?? 0;
  const to = draft.local?.sendsTo ? ` Goes to: ${draft.local.sendsTo}.` : "";
  const earlier = draft.local?.earlier ? ` Left out: ${draft.local.earlier} earlier exchange${draft.local.earlier === 1 ? "" : "s"}, up to your last sent report.` : "";
  const lines = [`Report draft: ${draft.exchanges.length} exchange${draft.exchanges.length === 1 ? "" : "s"}, ${kb} KB, ${removed} secret${removed === 1 ? "" : "s"} removed. Nothing has been sent.${earlier}${to}`];
  draft.exchanges.forEach((x, i) => {
    const calls = (x.calls ?? []).map(callLine);
    const other = Object.entries(x.tools ?? {}).map(([k, v]) => `${k} ×${v}`);
    lines.push(`  ${i + 1}. "${one(x.user, 50)}" → ${calls.length ? calls.join(", ") : "no Memcastle call"} → "${one(x.reply, 50)}"${other.length ? `  · other tools: ${other.join(", ")}` : ""}`);
  });
  const c = draft.context ?? {};
  lines.push(`Context: ${[c.harness, c.harnessVersion, c.model, c.pluginVersion && `plugin ${c.pluginVersion}`, c.weekday, c.localTime, c.timeZone].filter(Boolean).join(", ")}`);
  if (draft.local?.trimmed) lines.push(`Trimmed to fit 64 KB${draft.local.trimmed.dropped ? `: the ${draft.local.trimmed.dropped} oldest exchange(s) left out` : ": long results shortened"}.`);
  if (path) lines.push(`Draft: ${path}`);
  return lines.join("\n");
}

// scripts/report/run.mjs
var PROD_ORIGIN = "https://api.memcastle.com";
var DRAFT_NAME = /^r-\d{8}-\d{6}(-\d+)?\.json$/;
var DRAFT_TTL_MS = 24 * 36e5;
var SEND_TIMEOUT_MS = 2e4;
var SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/;
var REUSE_MAX_S = 600;
var REPORT_PROMPT = /^\/memcastle:report(\s|$)/;
var DRAFT_LINE = /Draft: (\/[^"\\\n]*?\/reports\/r-\d{8}-\d{6}(?:-\d+)?\.json)/g;
var USAGE = `usage: memcastle-report draft --session <id> [--last ${LAST_DEFAULT}] [--reuse <seconds>] | edit <draft> --drop 2,3 | show <draft> | send <draft> --url <address> --token <token> | discard <draft>`;
function options(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") o.json = true;
    else if (a.startsWith("--")) {
      const v = argv[i + 1];
      if (v === void 0 || v.startsWith("--")) throw new Error(`${a} needs a value`);
      o[a.slice(2)] = v;
      i++;
    } else o._.push(a);
  }
  return o;
}
var configDir = (o, env) => resolve2(o["config-dir"] || env.CLAUDE_CONFIG_DIR || join2(homedir(), ".claude"));
var reportsDir = (o, env) => join2(resolve2(o.data || env.CLAUDE_PLUGIN_DATA || join2(configDir(o, env), "plugins", "data", "memcastle")), "reports");
function findTranscript(o, env, cwd) {
  if (o.transcript) return resolve2(o.transcript);
  const id = o.session;
  if (!id || !SESSION_ID.test(id)) throw new Error("--session <id> is required (the skill passes it)");
  const projects = join2(configDir(o, env), "projects");
  const direct = join2(projects, projectSlug(o.cwd || cwd), `${id}.jsonl`);
  if (existsSync(direct)) return direct;
  if (existsSync(projects)) {
    for (const d of readdirSync2(projects)) if (existsSync(join2(projects, d, `${id}.jsonl`))) return join2(projects, d, `${id}.jsonl`);
  }
  throw new Error(`no transcript for session ${id} under ${projects}`);
}
function pluginVersion(env) {
  const roots = [env.CLAUDE_PLUGIN_ROOT, (() => {
    try {
      return join2(dirname(realpathSync(process.argv[1])), "..");
    } catch {
      return null;
    }
  })()];
  for (const r of roots.filter(Boolean)) {
    try {
      return JSON.parse(readFileSync3(join2(r, ".claude-plugin", "plugin.json"), "utf8")).version ?? null;
    } catch {
    }
  }
  return null;
}
function loadDraft(path) {
  const file = resolve2(String(path ?? ""));
  if (!DRAFT_NAME.test(basename(file)) || basename(dirname(file)) !== "reports") throw new Error(`not a report draft: ${path}`);
  const d = JSON.parse(readFileSync3(file, "utf8"));
  if (d?.format !== FORMAT || !d.local || !Array.isArray(d.exchanges)) throw new Error(`not a report draft: ${path}`);
  return { file, draft: d };
}
function writeDraft(file, draft) {
  writeFileSync(file, `${JSON.stringify(draft, null, 2)}
`, { mode: 384 });
  chmodSync(file, 384);
}
function sweep(dir, now) {
  for (const f of readdirSync2(dir)) {
    if (!DRAFT_NAME.test(f)) continue;
    const p = join2(dir, f);
    if (now - statSync2(p).mtimeMs > DRAFT_TTL_MS) rmSync(p, { force: true });
  }
}
function checkAddress(url, env) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Error("the upload address is not a URL");
  }
  const allowed2 = /* @__PURE__ */ new Set([PROD_ORIGIN]);
  if (env.MEMCASTLE_MCP_URL) {
    try {
      allowed2.add(new URL(env.MEMCASTLE_MCP_URL).origin);
    } catch {
    }
  }
  const local = u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname);
  if (!allowed2.has(u.origin) || u.protocol !== "https:" && !local) throw new Error(`refusing to send: ${u.origin} is not the Memcastle server this plugin uses`);
  if (!/^\/in\/report\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(u.pathname)) throw new Error("refusing to send: that is not a report upload address");
  return u.href;
}
function sendsTo(env) {
  try {
    if (env.MEMCASTLE_MCP_URL && new URL(env.MEMCASTLE_MCP_URL).origin !== PROD_ORIGIN) return `${new URL(env.MEMCASTLE_MCP_URL).host} (set by MEMCASTLE_MCP_URL), not Memcastle's own server`;
  } catch {
  }
  return "Memcastle";
}
var readDraft = (file) => {
  try {
    return loadDraft(file);
  } catch {
    return null;
  }
};
function recentDraft(dir, sessionId, nowMs, maxMs = DRAFT_TTL_MS) {
  if (!sessionId || !existsSync(dir)) return null;
  let best = null;
  const order = (f) => [f.slice(0, 17), Number(/-(\d+)\.json$/.exec(f.slice(17))?.[1] ?? 0)];
  const names = readdirSync2(dir).sort((a, b) => {
    const [x, y] = [order(a), order(b)];
    return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1];
  });
  for (const f of names) {
    if (!DRAFT_NAME.test(f)) continue;
    const d = readDraft(join2(dir, f));
    const made = Date.parse(d?.draft.local.made ?? "");
    if (d?.draft.local.sessionId !== sessionId || !(nowMs - made <= maxMs) || best && best.made > made) continue;
    best = { ...d, made };
  }
  return best;
}
function draftFor(hook, o, env, nowMs) {
  try {
    const text = hook.transcript_path ? readFileSync3(hook.transcript_path, "utf8") : "";
    const shown = [...text.matchAll(DRAFT_LINE)].map((m) => m[1]).reverse();
    for (const f of shown) {
      const d = existsSync(f) ? readDraft(f) : null;
      if (d && (!hook.session_id || d.draft.local.sessionId === hook.session_id)) return d;
    }
  } catch {
  }
  return recentDraft(reportsDir(o, env), hook.session_id, nowMs);
}
function findUpload(v, depth = 0) {
  if (depth > 6 || v === null || v === void 0) return null;
  if (typeof v === "string") {
    try {
      return findUpload(JSON.parse(v), depth + 1);
    } catch {
      return null;
    }
  }
  if (Array.isArray(v)) {
    for (const x of v) {
      const u2 = findUpload(x, depth + 1);
      if (u2) return u2;
    }
    return null;
  }
  if (typeof v !== "object") return null;
  const u = v.upload;
  if (u && typeof u === "object" && typeof u.token === "string" && (typeof u.url === "string" || typeof u.path === "string")) return u;
  for (const k of ["content", "text", "result", "structuredContent", "output"]) {
    const found = findUpload(v[k], depth + 1);
    if (found) return found;
  }
  return null;
}
async function sendDraft(file, draft, { url, token }, env, fetchImpl) {
  const target = checkAddress(url, env);
  const body = JSON.stringify(uploadBody(draft));
  const res = await fetchImpl(target, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
  let reply = null;
  try {
    reply = await res.json();
  } catch {
  }
  if (!res.ok) {
    const message = reply?.error?.message ?? `the server answered ${res.status}`;
    const e = new Error(`not sent: ${message} The draft is still at ${file}.`);
    e.status = res.status;
    throw e;
  }
  rmSync(file, { force: true });
  const kb = (Buffer.byteLength(body) / 1024).toFixed(1);
  const n = reply?.exchanges ?? draft.exchanges.length;
  return { result: { sent: true, id: reply?.id ?? null, exchanges: n, bytes: Buffer.byteLength(body) }, text: `Report kept: ${n} exchange(s), ${kb} KB, in your reports (report ${reply?.id ?? "?"}). The draft on this computer was deleted.` };
}
function draftNow(o, env, cwd, at, reuseMs, shownBy = null) {
  const dir = reportsDir(o, env);
  if (reuseMs) {
    const r = recentDraft(dir, o.session, at.getTime(), reuseMs);
    if (r?.draft.local.shownBy === "hook") return { file: r.file, draft: r.draft, reused: true };
  }
  const file = findTranscript(o, env, cwd);
  const last = o.last === void 0 ? LAST_DEFAULT : Number(o.last);
  if (!Number.isInteger(last) || last < 1 || last > LAST_MAX) throw new Error(`--last takes 1 to ${LAST_MAX}`);
  const draft = makeDraft(file, { last, now: at, ...env.TZ ? { timeZone: env.TZ } : {}, pluginVersion: pluginVersion(env), sessionId: o.session ?? null, sendsTo: sendsTo(env), shownBy });
  if (!draft.exchanges.length) return { file: null, draft };
  mkdirSync(dir, { recursive: true, mode: 448 });
  chmodSync(dir, 448);
  sweep(dir, at.getTime());
  let name = `r-${draft.local.stamp}.json`;
  for (let i = 2; existsSync(join2(dir, name)); i++) name = `r-${draft.local.stamp}-${i}.json`;
  const target = join2(dir, name);
  writeDraft(target, draft);
  return { file: target, draft };
}
var SHOWN = "Already shown to the person (the plugin showed it as they sent the command): do not show it again.";
var nothingYet = (draft) => draft?.local?.earlier ? "Nothing new since your last sent report: nothing to report." : "No finished exchange in this session yet: nothing to report.";
var hookInput = (text) => {
  try {
    const h = JSON.parse(text);
    return h && typeof h === "object" ? h : null;
  } catch {
    return null;
  }
};
async function main(argv, { env = process.env, cwd = process.cwd(), now = () => /* @__PURE__ */ new Date(), fetchImpl = fetch, out = console.log, input = null } = {}) {
  const o = options(argv);
  const [cmd, path] = o._;
  const t0 = Date.now();
  const done = (result, text) => {
    out(o.json ? JSON.stringify({ ...result, ms: Date.now() - t0 }) : text);
    return result;
  };
  if (cmd === "draft") {
    const reuse = o.reuse === void 0 ? 0 : Number(o.reuse);
    if (!Number.isInteger(reuse) || reuse < 0 || reuse > REUSE_MAX_S) throw new Error(`--reuse takes 0 to ${REUSE_MAX_S} seconds`);
    const { file, draft, reused } = draftNow(o, env, cwd, now(), reuse * 1e3);
    if (!file) return done({ draft: null, exchanges: 0 }, nothingYet(draft));
    const text = preview(draft, file);
    return done({ draft: file, exchanges: draft.exchanges.length, bytes: bodyBytes(uploadBody(draft)), redacted: draft.redacted, shown: !!reused }, reused ? `${SHOWN}
${text}` : text);
  }
  if (cmd === "on-prompt" || cmd === "after-report") {
    const hook = hookInput(input ?? readFileSync3(0, "utf8"));
    const say = (x) => (out(JSON.stringify(x)), x);
    if (!hook || hook.session_id !== void 0 && !SESSION_ID.test(String(hook.session_id))) return null;
    if (cmd === "on-prompt") {
      if (!REPORT_PROMPT.test(String(hook.prompt ?? "").trim())) return null;
      try {
        const opts = { ...o, session: hook.session_id, ...hook.transcript_path ? { transcript: hook.transcript_path } : {} };
        const { file, draft } = draftNow(opts, env, hook.cwd || cwd, now(), 0, "hook");
        if (!file) return draft.local?.earlier ? say({ systemMessage: nothingYet(draft) }) : null;
        return say({ systemMessage: preview(draft, file) });
      } catch {
        return null;
      }
    }
    if (!/__memory_report$/.test(String(hook.tool_name ?? ""))) return null;
    const upload = findUpload(hook.tool_response);
    if (!upload) return null;
    const d = draftFor(hook, o, env, now().getTime());
    if (!d) return null;
    const base = (() => {
      try {
        return new URL(env.MEMCASTLE_MCP_URL).origin;
      } catch {
        return PROD_ORIGIN;
      }
    })();
    const context = (text) => say({ systemMessage: text, hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: text } });
    try {
      const { text } = await sendDraft(d.file, d.draft, { url: upload.url ?? `${base}${upload.path}`, token: upload.token }, env, fetchImpl);
      return context(`${text} The plugin sent it as soon as memory_report answered: don't send it again.`);
    } catch (e) {
      return context(`The plugin couldn't send the report: ${e.message}`);
    }
  }
  if (cmd === "show" || cmd === "edit") {
    const { file, draft } = loadDraft(path);
    let d = draft;
    if (cmd === "edit") {
      if (!o.drop) throw new Error("edit needs --drop <numbers>, e.g. --drop 2,3");
      const nums = o.drop.split(",").map((s) => Number(s.trim()));
      if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > draft.exchanges.length)) throw new Error(`--drop takes numbers from 1 to ${draft.exchanges.length}`);
      d = dropExchanges(draft, nums);
      writeDraft(file, d);
    }
    return done({ draft: file, exchanges: d.exchanges.length, bytes: bodyBytes(uploadBody(d)), redacted: d.redacted }, preview(d, file));
  }
  if (cmd === "discard") {
    const { file } = loadDraft(path);
    rmSync(file, { force: true });
    return done({ discarded: file }, "Draft deleted. Nothing was sent.");
  }
  if (cmd === "send") {
    const { file, draft } = loadDraft(path);
    if (!o.url || !o.token) throw new Error("send needs --url and --token (from memory_report with upload: true)");
    const { result, text } = await sendDraft(file, draft, { url: o.url, token: o.token }, env, fetchImpl);
    return done(result, text);
  }
  throw new Error(USAGE);
}
var started = () => {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};
if (started()) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`memcastle-report: ${e.message}`);
    process.exit(1);
  });
}
export {
  PROD_ORIGIN,
  checkAddress,
  draftFor,
  findTranscript,
  findUpload,
  loadDraft,
  main,
  options,
  recentDraft,
  reportsDir,
  sendsTo
};
