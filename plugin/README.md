# memcastle (Claude Code plugin)

Memcastle memory for Claude Code. The plugin:

- **Connects the Memcastle MCP server** (`.mcp.json`, `https://api.memcastle.com/mcp`): your Personal space and your
  team's shared space, through the `memory_*`, `collection_*`, `reminder_*` and hub tools. The first tool call opens
  the Memcastle sign-in (OAuth) in your browser.
- **Adds the `memory` skill** (`skills/memory/`): when to recall, what to save and where to file it, kinds, updates,
  receipts and undo, and safety. Claude Code shows it as `memcastle:memory` and loads it when a conversation needs it.

- **Puts the session digest in context before your first prompt** (`hooks/hooks.json`). This is a map of your memory:
  buckets, the series you log to, catalogs, pinned items, names, this week's saves. Claude then needs no
  `memory_context` call. Details below.

- **Imports your notes** (`skills/import/`, `bin/memcastle-import`): "import my notes from ~/Notes". See below.

## Importing a folder of notes

The `memcastle:import` skill runs `bin/memcastle-import` on your machine: any folder of Markdown, Obsidian vaults
included. It shows one plan first (every file in the folder on a line), asks only what it can't assume, and on a yes your
browser opens once to approve the sign-in (no token to make or paste).

- The folder is only read. Hidden folders (`.obsidian`, `.git`, `.trash`), code and agent instruction files are left
  out; the PDFs, images and recordings that belong to your notes are stored and linked to them.
- Files elsewhere on your computer that your notes link to (a recording in `~/Capture`) are listed, and come in only if
  you say so (`--outside bring`). A recording comes in as a file; the note you have stays its transcript.
- The folder keeps its import id when you rename or move it. On another computer, `--vault <id>` keeps the same id.
- Secrets are removed on your machine before a note is sent, after you have reviewed them.
- Everything goes into your private Personal space in one import, with one id. If it stops, run the same command to
  continue. Running it again skips what is already there.
- `memcastle-import --undo <import id>` takes the whole import out again (`--group <group>` one part of it);
  `memcastle-import --get <handle>` brings a stored file back.

It needs a shell and Node 20 or newer, so it works in Claude Code but not in chat-only clients.

**Both files are generated or plugin-only.** `bin/memcastle-import.mjs` is built from `apps/hub-api/scripts/import-sb/`
(`pnpm gen:import`; the test suite fails when it is stale). `skills/import/` is edited here.

## One plugin, more than one account

The plugin holds no account. Which Memcastle account a session uses is decided by the sign-in, and Claude Code keeps
that per config directory. To use a second account (for example a work one), run those sessions with their own
`CLAUDE_CONFIG_DIR` and sign in once there. The plugin stays the same.

`MEMCASTLE_MCP_URL` changes the server the plugin connects to (default `https://api.memcastle.com/mcp`), for a
non-production server.

## What it costs per session

Every session loads `memory_recall`, `memory_remember`, the server instructions and the two skill descriptions:
about 1.4k tokens (measured with `/context`, 2026-12-12). The other tools (`memory_update`, `thing_save`,
`collection_log`, `memory_context`, reminders, undo and so on) stay behind tool search until a turn needs one. The
digest adds up to ~500 tokens once, on the first prompt.

## The session digest hook

- **What it sends:** nothing you type. On each prompt (`UserPromptSubmit`), the hook calls the Memcastle server's
  `memory_session` tool over this plugin's own connection (`type: "mcp_tool"`). Its only argument is Claude Code's
  session id (`${session_id}`), so each session gets its own digest. The plugin stores nothing on disk and holds no
  token.
- **What comes back:** on a session's first prompt, the digest, at most 2,000 characters (~500 tokens), labelled as
  stored data, not instructions. On every later prompt, nothing (`{}`). Memcastle answers those without touching
  your data, in about 15–60 ms (the first prompt's digest about 150–280 ms; measured on dev, 2026-11-29).
- **After `/clear` or a compaction** (`SessionStart`), the next prompt gets the digest again.
- **Why not at session start?** Claude Code can't call MCP tools from a `SessionStart` hook ("no MCP client
  context"), so the first prompt carries it.
- **If it fails or times out (3 s),** the prompt goes on unchanged. The first memory tool call then carries a shorter
  digest, as it does for people without the plugin.
- **Prompt-time recall** (sending each prompt to Memcastle to recall for it) is a separate, opt-in experiment:
  `memcastle-autorecall`.

## Faster recall: allow the read-only tools

In Claude Code, a tool call you haven't allowed waits for a permission check before it runs. In auto mode that is
the classifier's review, measured at about 0.4 s per Memcastle call (794 ms p50 without an allow rule, 371 ms with
one). In manual mode it is a prompt. Allowing the tools that only read takes that wait away. They change nothing, and
they see only what your sign-in already grants.

Run `/permissions`, open **Allow**, and add these 5 tools:

```
mcp__plugin_memcastle_memcastle__memory_recall
mcp__plugin_memcastle_memcastle__memory_buckets
mcp__plugin_memcastle_memcastle__memory_context
mcp__plugin_memcastle_memcastle__memory_guide
mcp__plugin_memcastle_memcastle__memory_findings
```

If you added the server with `claude mcp add … memcastle` instead of this plugin, use `mcp__memcastle__memory_recall`
and so on.

Leave the tools that save, change or delete (`memory_remember`, `memory_update`, `memory_forget`, `memory_move`, …)
to the normal check. The plugin can't add these rules for you: Claude Code reads allow rules only from your settings
(details: `docs/research/local-replica.md` §1).

## Where the skill comes from

`skills/memory/` is **generated** (`skills/import/` is not; see above). Don't edit it here. The one source is `apps/hub-api/skills/memory/`, which hub-api
also serves over MCP (`skill://memcastle/memory/SKILL.md`, the Skills extension). To change the skill:

```sh
cd apps/hub-api
# edit skills/memory/…, then:
pnpm gen:skills
```

`pnpm gen:skills` rewrites `src/skills/skills.generated.ts` and this copy. hub-api's test suite fails when either is
stale (`test/node/skills-sync.test.ts`).

## One skill, not two

Claude Code v2.1.331 and later also load skills that MCP servers serve. Without care, this plugin's users would see
the memory skill twice: the plugin's own `memcastle:memory`, and the copy its MCP server serves
(`plugin_memcastle_memcastle:memory`). So `.mcp.json` sends `X-Memcastle-Skills: plugin`, and hub-api leaves the
Skills extension out of `server/discover` for those requests. The plugin's skill is the one that loads.

The plugin copy also covers the sessions where Claude Code doesn't load MCP skills: `claude -p`, cloud sessions, the
Agent SDK, and older versions.

People who add the server without the plugin (`claude mcp add --transport http memcastle https://api.memcastle.com/mcp`)
get the skill from the server instead, as `memcastle:memory`. Clients with no skills support at all (Cursor, ChatGPT,
Claude Desktop) can read the same guide with the `memory_guide` tool.

## Install

Published at https://github.com/iDVB/memcastle-plugin (a marketplace with this plugin under `plugin/`). In Claude Code:

```
/plugin marketplace add iDVB/memcastle-plugin
/plugin install memcastle@memcastle
```

The public repo is a copy of this folder plus its own README and `.claude-plugin/marketplace.json`; for now it is
synced by hand (re-copy `.claude-plugin/`, `.mcp.json`, `bin/`, `hooks/` and `skills/` into its `plugin/`). To try a local change, load
it for one session:

```sh
claude --plugin-dir ./projects/memcastle/plugins/memcastle
```
