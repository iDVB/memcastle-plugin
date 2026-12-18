# Memcastle plugins

Memcastle is your memory for AI agents: your **Personal** space and your team's **shared** space. Tell your agent
something once and it remembers it, in every app you use it in. This repo is the Memcastle plugin marketplace.

## The plugins

| Plugin | What it gives you |
|---|---|
| `memcastle` | Connects your agent to your Memcastle memory and teaches it when to recall and what to save. It also imports a folder of notes, keeps instructions on how to act for you, records meetings into your memory, and reports a reply that went wrong. |

What each plugin adds, in detail: its own README under `plugins/<name>/`. What changed in each version: `CHANGELOG.md`.

## Install

### Claude on the web, Claude Desktop and the Claude app

1. **Plugins → Add → Add marketplace**, and enter `iDVB/memcastle-plugins`.
2. Install **memcastle**. Turn on **Sync automatically** for the marketplace, so new versions arrive by themselves.
3. Ask something that needs your memory ("what's my coffee order?") and sign in to Memcastle when asked.

Skills need code execution, so check that it is on. On the phone there is nothing to install: the plugin follows your
account.

### Claude Code

```
/plugin marketplace add iDVB/memcastle-plugins
/plugin install memcastle@memcastle
```

Then ask something that needs your memory and sign in when asked. To get new versions by themselves, turn on
auto-update for the `memcastle` marketplace in `/plugin` → Marketplaces.

Importing a folder of notes, recording a meeting and sending a report run on your computer, so they work in Claude
Code. Everywhere else you get your memory, the memory skill and your instructions.

### Without a plugin

Any app that connects to remote MCP servers can use Memcastle directly. The server is
`https://api.memcastle.com/mcp`; for example, in Claude Code:

```sh
claude mcp add --transport http memcastle https://api.memcastle.com/mcp
```

Clients without skills can read the same guide with the `memory_guide` tool.

## About this repo

This repo is generated from the Memcastle source and published as is. Please open an issue rather than a pull
request.
