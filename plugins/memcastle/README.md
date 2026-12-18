# memcastle

Memcastle memory for Claude: on the web, in Claude Desktop, in the Claude app and in Claude Code. The plugin:

- **Connects the Memcastle MCP server** (`https://api.memcastle.com/mcp`): your Personal space and your team's shared
  space, through the `memory_*`, `collection_*` and `reminder_*` tools. The first tool call opens
  the Memcastle sign-in (OAuth) in your browser.
- **Adds the `memory` skill** (`memcastle:memory`): when to recall, what to save and where to file it, kinds, updates,
  receipts and undo, and safety. Claude loads it when a conversation needs it.

- **Puts the session digest in context before your first prompt.** This is a map of your memory:
  buckets, the series you log to, catalogs, pinned items, names, this week's saves. Claude then needs no
  `memory_context` call. It also gives the session its tag, so your instructions come in full once per session, not
  on every recall. Details below.

- **Tells Claude how to act from now on**: `/memcastle:instruct <how to act>`, for example
  `/memcastle:instruct when I ask about lunch, give me three options from the meal plan`. It is saved as your
  instruction, in effect at once, where it applies; "undo" takes it back. `/memcastle:instruct` alone lists the
  instructions that apply here, the ones added lately and any waiting for approval. Only you can start it.

- **Imports your notes**: "import my notes from ~/Notes". See below.

- **Records a meeting** on your Mac into your memory: `/memcastle:meeting start`. See below.

- **Reports a reply that went wrong**: `/memcastle:report <what went wrong>`. You see the report and say yes before it
  is kept in your reports. See below.

Importing, recording and reporting run programs on your computer, so they need Claude Code (Node 20 or newer; Node 24 and macOS for meetings).
Everywhere else you get your memory, the memory skill and your instructions.

## Importing a folder of notes

The `memcastle:import` skill runs the importer on your machine: any folder of Markdown, Obsidian vaults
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
- Ask Claude to undo an import to take the whole import out again (or one part of it), or to bring a stored file back.

It needs Claude Code on the computer that has the folder, and Node 20 or newer.

## Recording a meeting

Type `/memcastle:meeting start` in Claude Code to record a meeting on your Mac. It goes to Memcastle as it goes: your
microphone and the call's sound (`--app us.zoom.xos` for one app only) as two sides, so the transcript tells you from
the others and a call from a meeting in a room. It records in the background, and your prompt comes straight back.
A few minutes after `/memcastle:meeting stop` you have the recording, the transcript and the notes (summary,
decisions, to-dos) in your memory, and on the Meetings page of the console.

- Filing at the start: `--title "Weekly sync"`, `--bucket`, `--tag key=value`, `--with "J. Smith"`, `--kind`.
- A dropped connection loses nothing: it keeps recording here and catches up when the connection is back.
- `/memcastle:meeting upload <file>` (or `--mic <file> --call <file>`) sends a meeting you already recorded;
  `/memcastle:meeting status` says how a recording is doing, and `/memcastle:meeting transcript <key>` shows its
  transcript. `/memcastle:meeting` alone lists everything.
- The first time, it signs you in in your browser (`/memcastle:meeting login`).
- macOS asks once, for the app Claude Code runs in (your terminal, or the Claude app): **Microphone**, and **System
  Audio Recording** (Privacy & Security ▸ Screen & System Audio Recording). If a side stays silent, it tells you which
  setting to switch on.
- The first time, it prepares its recorder, which needs the Command Line Tools (`xcode-select --install`, already
  there if you use git). macOS 14.2 or newer, and Node 24.

Tell the room you are recording. Only you start a recording, by typing the command: Claude never starts one.

## Reporting a reply that went wrong

When a reply goes wrong (a recall that missed, a wrong save, the wrong day), type `/memcastle:report` and what went
wrong, for example `/memcastle:report lunchtime should have brought my meal plan`. Only you can start it: Claude never
sends a report on its own.

- **Your own memory first.** When the reply went wrong because something was missing or wrong in your own memory,
  Claude checks again and offers to save or fix it (or to add an instruction). Once it's fixed, there's nothing to
  send and the draft is deleted. You're asked about a report only when Memcastle itself missed something.
- **You see it first.** The draft appears as soon as you send the command: a short report, one line per exchange, and
  "Send this report?". You can leave exchanges out or change your comment. Nothing leaves your computer before you say
  yes, and once you do, it is sent at once.
- **What is sent:** your comment; the last 5 finished exchanges of this session since your last sent report (your
  message and Claude's final reply; replies over 1,500 characters are cut, and marked as cut; reports and your answers
  to them are left out); each Memcastle tool call in them, with what it asked, what came back and how long it took;
  the names of the other tools Claude used, with a count (`Bash ×3`); Claude Code's version, the model, the plugin's
  version, and your local time, weekday and time zone.
- **What is never sent:** what other tools and other servers were asked or returned, files and their contents,
  images, Claude Code's instructions, your `CLAUDE.md` and skills. Secrets are removed on your computer before the
  draft is written, and the draft says how many.
- **Where it goes:** into your own reports, in your own Memcastle space, on the server this plugin uses; when that
  isn't Memcastle's own server, the draft names it. Sending a report on to the Memcastle team isn't open yet. A report
  is never recalled into a conversation, and it is deleted with your data. The draft on your computer is readable only
  by you and is deleted once it is sent; a draft you don't send is deleted after a day.
- **Your reports:** ask Claude to list them, read one, or delete one for good. Up to 5 reports an hour and 20 a day,
  64 KB each.

Every account can report. Without the plugin (a chat app, Codex), ask the agent to report it: it writes a short account
of what went wrong and shows it to you first. Fixing your own memory works everywhere; sending a report needs Claude
Code and Node 20 or newer.

## One plugin, more than one account

The plugin holds no account. Which Memcastle account a session uses is decided by the sign-in. Claude Code keeps
that per config directory. To use a second account (for example a work one), run those sessions with their own
`CLAUDE_CONFIG_DIR` and sign in once there. The plugin stays the same.

`MEMCASTLE_MCP_URL` changes the server the plugin connects to (default `https://api.memcastle.com/mcp`), for a
non-production server.

## What it costs per session

Every session loads `memory_recall`, `memory_remember`, the server instructions and the two skill descriptions:
about 1.4k tokens (measured with `/context`, 2026-12-12). The other tools (`memory_update`, `thing_save`,
`collection_log`, `memory_context`, reminders, undo and so on) stay behind tool search until a turn needs one. The
digest adds up to ~500 tokens once, on the first prompt. Your instructions add up to ~375 tokens to a recall they
apply to, once per session; after that, one line.

## The session digest hook

- **What it sends:** nothing you type. On each prompt, the plugin asks Memcastle for the digest over its own
  connection, with the session id only, so each session gets its own digest. The plugin stores nothing on disk and holds no
  token.
- **What comes back:** on a session's first prompt, the digest, at most 2,000 characters (~500 tokens), labelled as
  stored data, not instructions. On every later prompt, nothing (`{}`). Memcastle answers those without touching
  your data, in about 15–60 ms (the first prompt's digest about 150–280 ms).
- **Your instructions, once per session:** the digest names this session's tag, and Claude passes it on every
  `memory_recall`. A recall that touches one of your instructions then gives it in full the first time and as one
  line ("Already sent this session") after, until you change it. Two sessions at once each get their own. Without the
  plugin, or without the tag, instructions come in full on every recall they apply to.
- **After `/clear` or a compaction**, the next prompt gets the digest again, and your instructions
  come in full again, since the summary may have dropped them.
- **If it fails or times out (3 s),** the prompt goes on unchanged. The first memory tool call then carries a shorter
  digest, as it does for people without the plugin.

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
to the normal check. The plugin can't add these rules for you: Claude Code reads allow rules only from your settings.

## One skill, not two

With the plugin you get the memory skill once, as `memcastle:memory`, even where Claude also loads skills from the
server. People who add the server without the plugin
(`claude mcp add --transport http memcastle https://api.memcastle.com/mcp`) get the same skill from the server. Clients
with no skills support (Cursor, ChatGPT) can read the same guide with the `memory_guide` tool.

## Install

From the marketplace `iDVB/memcastle-plugins`. On claude.ai or in Claude Desktop: **Plugins → Add → Add marketplace**,
enter `iDVB/memcastle-plugins`, and install **memcastle**. In Claude Code:

```
/plugin marketplace add iDVB/memcastle-plugins
/plugin install memcastle@memcastle
```
