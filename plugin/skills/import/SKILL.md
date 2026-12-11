---
name: import
description: Import a folder of Markdown or Obsidian notes into the person's Memcastle Personal space, or undo an earlier import. Use when they ask to import, load, move or bring their notes, vault or second brain into Memcastle, or to undo an import.
---

# Import notes into Memcastle

The program is `${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import` (needs Node 20 or newer). It reads the folder on this
machine, never changes it, and writes only to the person's private Personal space. It signs in by itself in their
browser. Never ask for a token, key or password, and never create one.

Don't open or read the notes yourself: the program does, and reading them costs the person tokens. Everything you need
comes from its dry run. Use `--json` to read it (counts, folders, groups and links; it holds no note text and no secret
value). A vault is not one thing: it holds the person's own notes, other people's words, machine extractions,
templates, tool docs and agent files, and each gets its own default (below). Notes now, files later: only Markdown
notes are sent. Every other file is classed and counted, and a later files run attaches each to its note.

## Import

1. **Folder.** Use the one they named; otherwise ask which folder.
2. **Dry run** (sends nothing, no sign-in):

   ```sh
   "${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import" "<folder>" --json
   ```

3. **Plan table.** From the evidence per folder, show **one table** with a line for every folder and a plan for each.
   Decide the role from the evidence, never the folder's name alone:

   ```text
   Folder        Notes  Sections  Looks like            Plan
   Projects         31       410  your notes            import
   Clippings        40       610  other people's words  import as sources (untrusted)
   Statements      300     1,200  machine extractions   own run, after the first   ← question
   Templates         4         6  templates             skip
   tools             8        70  tool docs             skip                       ← question
   AGENTS.md         1         -  agent instructions    skip (never stored as memory)
   ```

   | Looks like | Evidence | Default |
   |---|---|---|
   | your notes | prose, your own keys (`type`, `status`, `tags`), no source keys | import |
   | daily notes | dates in the file names | import (dated by the name) |
   | archive | folder or `status` says archived | import |
   | other people's words | `source keys` such as `url`, `source`, `author`, `clipped`, `published`, `attendees` | import as source documents, **untrusted** (`--untrusted <path>`) |
   | machine extractions | many same-shaped notes with shared source keys, `files held` of the same names | its own run, after the main one (asked) |
   | templates | most notes hold `{{ }}` or `<% %>` placeholders | skip (`--exclude`) |
   | tool docs | the folder is mostly code, with a manifest | skip; asked only when your notes refer to it |
   | maps, indexes | a note that is mostly links | import |
   | change logs | many dated headings of bookkeeping | skip |
   | agent instruction files | `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `SKILL.md`, `PROMPT.md` | skipped by the program, never stored |

   Every file in the folder is on one line of the plan: imported, held for the files run, or skipped with a reason. The
   dry run's `accounting` must say it adds up.

4. **Ask only what you can't assume** (at most three questions in one message; say the count and the evidence each
   time, e.g. "300 notes that all carry the same sync keys"). Priority: secrets, machine extractions, a large body of
   other people's words (50 notes or more, or a quarter of the sections), tool docs your notes refer to, notes with no
   date (`undated`: imported undated unless they say otherwise). State the rest and ask "anything to change?".
   Never asked: archive (labelled), oversize notes, PARA folders, hidden folders (never read), file times when most
   notes share one day.
5. **Secret review (required before any import).** The detectors have false positives (a Drive link's `resourcekey`,
   a listing link's `token=`), and a value removed by mistake is lost context. The dry run lists every hit in **groups**
   (same rule and key), each with a count, the rule, 2–3 sample links, the line and a masked preview. Show the groups
   with their links (the person clicks to see the note) and ask per group (or per hit, using its `h-` id):
   **"false positive, keep it as written"** or **"real secret, remove it"**. Note when a hit is in a note's
   frontmatter. Record each answer, then dry run again:

   ```sh
   "${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import" "<folder>" --keep g-1a2b3c4d --remove g-5e6f7a8b
   ```

   Answers are kept as hashes in a review file, never as values, so later runs don't ask again. If the person doesn't
   answer a group, the default is **remove**: record it with `--remove <id>`, or `--remove-unreviewed` for everything
   left. The import does not start while any hit has no answer. Never print or ask for a secret's value.
6. **Preview** (signs in, nothing written): the server's own checks over every note, after the person approves in the
   browser.

   ```sh
   "${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import" "<folder>" --preview
   ```

   It names notes the server would still refuse (a rule of the space, a guardrail) and the lines that read like an
   instruction to an AI. Those lines are replaced by a placeholder and the note is kept. Ask whether to leave out
   any refused note (`--exclude "<path>"`); the default is to import without it.
7. **Import in runs, one per role group, only after a yes.** Each run is undone on its own. The first run takes the
   person's own notes and other people's words; machine extractions (and tool docs, if wanted) are their own runs
   afterwards. Pass the same `--exclude`, `--untrusted` and answers to each run's dry run and `--write`:

   ```sh
   "${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import" "<folder>" --exclude "Statements" --exclude "Templates" --untrusted "Clippings" --write
   "${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import" "<folder>" --include "Statements" --write
   ```

   Their browser opens to approve it (they approve "Send documents and transcripts in" and "Read your memories", for
   their Personal space only). It waits up to 5 minutes for that and a large folder takes several more, so run it in
   the background, or with a timeout of at least 10 minutes, and read its output. If no browser opened, give them the
   link it printed. A note already imported shows as "already there" and stays with its first run.
8. **Save the run** with `memory_remember` (Personal), one memory per run: the folder, the date, the **vault line it
   printed (`Vault: <id> (source …, hash …)`)**, the `--include` / `--exclude` / `--untrusted` flags used, the counts,
   the run id and "undo with the memcastle:import skill". The vault id is what lets a later run (the next group, or the
   files) land on the same vault even if the folder is renamed: pass `--vault <id>` then. Skip this if the run added
   nothing. Then tell them the counts, what was masked, and anything refused (`--show-refused` names those notes).
9. After the first run, suggest a few real questions to try against it before the next run goes in.

Running it again is safe: unchanged notes are skipped. Notes changed since an earlier import are not updated; to
refresh them, undo that run and import again.

## Undo

Find the run id (`memory_recall` "notes import run id"), confirm with the person which import to remove, then:

```sh
"${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import" --undo <run id>
```

Their browser opens to approve it. Only the person who ran an import can undo it. Then update the saved memory with
`memory_update` to say it was undone.

## If it fails

- **`403` at `/v1/imports`:** they didn't approve "Send documents and transcripts in". Run it again.
- **"another import is still running":** undo that run, or wait for it to finish.
- **"secret hit(s) … have no answer yet":** do step 5.
- A partial run is undone automatically; if the output says it couldn't be, run the undo command it printed.
