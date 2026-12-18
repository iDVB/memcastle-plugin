---
name: import
description: Import a folder of Markdown or Obsidian notes (a vault, a second brain) into Memcastle, or undo an import.
---

# Import a folder into Memcastle

This works in Claude Code on the computer that has the folder. Anywhere else (a chat on the web, Desktop or a phone),
say that importing needs Claude Code on that computer, and stop.

The program is `node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs"` (needs Node 20 or newer). It reads the
folder on this machine, never changes it, and writes only to the person's private Personal space. It signs in by itself in their
browser, once. Never ask for a token, key or password, and never create one.

Don't open or read the notes yourself: the program does, and reading them costs the person tokens. Everything you need
comes from its dry run (`--json`: counts, folders, groups and links; no note text, no secret value).

One import takes the whole folder: notes, the files that belong to them (PDFs, images, recordings) stored and linked to
their notes, and loose files. Code, hidden folders and agent instruction files (`AGENTS.md`, `CLAUDE.md`, …) are
skipped. Files elsewhere on the computer that notes link to come in only if the person says so (step 5). One import is
one id, and it is undone as one.

## Import

1. **Folder.** Use the one they named; otherwise ask which folder.
2. **Dry run** (sends nothing, no sign-in, a few seconds):

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" "<folder>" --json
   ```

3. **One plan table**, one line per top-level folder from `evidence.folders` (notes, files held) and the totals from
   `plan.totals`. Decide "Looks like" from the evidence, not the folder's name alone:

   ```text
   Folder        Notes  Files        Looks like            Plan
   Projects         31  12 (4 MB)    your notes            import, 12 files stored with their notes
   Clippings        40  -            other people's words  import as sources (untrusted)
   Statements      300  290 (60 MB)  machine extractions   import as sources, files stored
   Misc              0  40 (9 MB)    loose files           stored as files

   In all: 371 notes, 342 files (73 MB) stored, 90 skipped. Every one of the 1,177 files is on a line.
   ```

   Use `looks` from the wizard items for the folders listed there; `plan.groups` has the undo groups (notes, sources,
   extractions, tools, reference, files, datasets). Say if `accounting.balanced` is false, or `limits.problems` is
   not empty (nothing is sent until the folder fits: leave something out with `--exclude "<path>"`).
   Files over 2 GiB are named in `limits.bringLater` and left for a later upload.

4. **Wizard items.** `wizard` lists each folder that does not look like notes (code and tools, templates, generated
   indexes, change logs, agent handoffs, folders hidden from Obsidian search). For each, say its name, what it looks
   like (`looks`, the counts) and its default (`default`: skip, or whatever `choice` says), then ask "anything to
   change?". The person can pick, per item: **skip**, **files** (stored as files, not read as notes), **notes**
   (read as notes; READMEs included) or **later** (left out now, said in the summary). Record each change with
   `--choose <id>=<answer>`, using the item's `id`, and add it to every later command:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" "<folder>" --choose <id>=notes --json
   ```

5. **Questions: at most three in one message**, each with its count and evidence. Ask only where a wrong default costs
   something: a group of **machine extractions of 50 notes or more** (or a quarter of all sections): "import them as
   sources, in a group you can undo alone, or leave them out?" (leave out with `--exclude "<folder>"`); and **notes with
   no trustworthy date** when under 80% are dated: "import them undated?" (default yes); and **files outside the
   folder** that notes link to (below). State everything else with
   "anything to change?": other people's words come in as untrusted sources (`--trusted "<path>"` changes one folder),
   tool docs, reference-only notes, files, limits, split oversize notes.
   Never ask about archive notes, hidden folders, or file times.

   The dry run's `questions` object has the words for each (`secrets`, `extractions`, `notNotes`, `undated`,
   `outsideFiles`): when you ask one, say what each answer gets and costs from its `options`, as written, and give its
   `learn` link.

   **Files outside the folder.** When `questions.outsideFiles` is there, some notes link to files elsewhere on this
   computer (a recording in `~/Capture`, a scan in `~/Documents`). Say how many notes and files, the folders they are
   in (`outside.folders`), and the missing ones (`outside.missing`, with the note that names each), then ask "bring
   them in too, or leave them where they are?" (default leave). Some are never brought, and are in
   `outside.notBrought` with a `reason`: `outsideHome` (only files in the home folder come in), `overFileLimit`,
   `sameName` (another file has its name, so a link could reach the wrong one), and `severalRecordings`. A note has
   one recording or none: when a note points to more than one recording or video (often the chunks of a recording
   that was never joined), none of them comes in, and `outside.several` names the note and its files. Tell the
   person to point that note at the one joined file and run again; never pick one for them. A recording or video
   comes in as a file linked to its note, and the note already there stays its transcript: nothing is transcribed.
   For bring, add `--outside bring` to every later command:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" "<folder>" --outside bring --json
   ```
6. **Secret review (required).** The detectors have false positives (a Drive link's `resourcekey`, a listing link's
   `token=`), and a value removed by mistake is lost context. The dry run's `secrets.groups` lists each group (same
   rule and key) with a count, the rule, 2–3 sample `link`s (the person clicks to see the note), the line and a masked
   preview. Show them and ask per group (or per hit, with its `h-` id): **"false positive, keep it as written"** or
   **"real secret, remove it"**. Say when a hit is in a note's frontmatter. Record the answers, then dry run again:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" "<folder>" --keep g-1a2b3c4d --remove g-5e6f7a8b
   ```

   Answers are kept as hashes in a review file, never as values, so later runs don't ask again. Unanswered groups
   default to **remove**: `--remove <id>`, or `--remove-unreviewed` for everything left. The import does not start while
   a hit has no answer. Never print or ask for a secret's value.
7. **Sort it.** The dry run's `sortIt` (null when there is nothing to ask) is what it found that could be kept as
   more than note text: readings and diaries, lists of things, groups of notes for their own bucket, shared
   checklists. Show it as one block: `intro`, then each `items` entry (`line`, its `answer`, its `learn` link), then the
   `notSorted` lines. For what an answer gets and costs them, use the gain and lose text in `answers` as written; don't
   write your own. Then ask once: **"Keep these answers, or tell me which to change?"** Record each change with
   `--sort <id>=yes` or `--sort <id>=no`, using the item's `id`.

   **Facts.** One `sortIt` item may be the exact values the import can save as facts about the thing they belong to: a
   car's VIN and plate, a serial, policy, account or card number, and what the same note says about it (make, year,
   colour). `plan.facts` lists each with its `id`, `owner`, `attribute`, `shown` value and `status`. Show `shown` as it
   is (bank, card and ID numbers come masked to their last four digits). For each `open` one the import couldn't tell
   whose it is: show its line and note, ask whose it is or whether to leave it out, and record the answers:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" "<folder>" --fact fa-1a2b3c4d=Minivan --fact fa-5e6f7a8b=no --json
   ```

   An open fact nobody answers is left out. Facts go to their Personal space only. Passwords are never saved as facts:
   they are in the secret review, and the summary tells them to keep passwords in a password manager.

   Read the bucket names and team spaces from `memory_context`. Before the dry run, pass the Personal bucket names as
   `--buckets`, and any folder or tag they asked to have in its own bucket as `--bucket-by`:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" "<folder>" --buckets "Health,Recipes" --bucket-by "Ideas" --json
   ```

   A checklist stays private unless they say yes to it, because other people read a team space. If they do, ask which
   team space and bucket and pass both:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" "<folder>" --sort <id>=yes --team "Smiths/Lists" --json
   ```

   The sign-in page then names the team bucket, how many notes go there and who can read them; it lets the importer add
   those notes and read nothing else of the team's. They can also approve only their private space there, and every note
   stays private. Attached files stay private either way. A team bucket that asks for approval can't take an import.

8. **Import, one command, only after a yes.** Pass the same `--choose`, `--exclude`, `--trusted`, `--keep`, `--remove`,
   `--sort`, `--sort-as`, `--fact`, `--team`, `--buckets`, `--bucket-by` and `--outside` you used in the dry run:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" "<folder>" --write
   ```

   Their browser opens once to approve it (they approve "Send documents and transcripts in" and "Read your memories",
   for their Personal space only); if no browser opened, give them the link it printed. It waits up to 5 minutes for
   that, and a large folder takes several more, so **run it in the background** (or with a timeout of at least 10
   minutes) and read its output file. It prints a line when each phase starts (checking files, sending notes, sending
   files, finishing, indexing) and one progress line every 10 seconds:
   `Importing [██████░░░░░░] 54% · notes 230/385 · files 140/692 (31/134 MB) · 1m40s, about 1m30s left`
   (the time left shows from 5%). **Relay the latest progress line to the person every 30–60 seconds, and when the
   phase changes, until it is done**, so they see it moving; read the file's last line rather than waiting on the
   command. Notes are searchable within about a minute; the files go in last.
   If it stops with "named almost like one found in the notes" or "A catalog found in the notes needs an answer",
   nothing was sent. Ask them each question it prints ("You already log weigh_in. Put these 42 rows there?") and run
   it again with the `--sort-as` or `--sort` it gives for their answer.
9. **If it stopped** (a closed laptop, no network, an error): nothing was undone. Run **the same command again**: it
   finds the open import, says what is already in, and continues. An import left for 24 hours can still be continued.
10. **Save the import** with `memory_remember` (Personal), **one memory per import**: the folder, the date, the import id
   (`Run id:`), the **vault line it printed** (`Vault: <id> (source …, hash …)`), the options used (`--choose`,
   `--exclude`, `--trusted`, `--sort`, `--outside`), the groups with their counts, and "undo with the memcastle:import skill". Skip this if
   it added nothing. Then give them the summary in a few lines: counts per group, files stored, what was masked, what
   was refused (`--show-refused` names those notes), the facts saved, and its line about passwords if it printed one.
11. Suggest a few real questions to try against it.

Running it again is safe: unchanged notes and files already stored are not sent again. Notes changed since an earlier
import are not updated; to refresh them, undo that import and import again. A later run with `--outside bring` links
the files it brings to the notes an earlier import already has.

**Which folder it is.** The dry run's `Vault id:` line says how the folder was recognised. The id stays with the
folder on this computer, even if it is renamed or moved. On another computer, pass the id from the saved memory with
`--vault <id>`, or the same notes come in a second time.

## Undo, and getting a file back

Find the import id (`memory_recall` "notes import id"), confirm with the person which import to remove, then:

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" --undo <import-id>
```

To take out one group (and the files that belong to it) and leave the rest (`--group facts` takes out only the facts
it saved):

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" --undo <import-id> --group <group>
```

Their browser opens to approve it. Only the person who ran an import can undo it; undone notes and files can be
recovered for 7 days. If the import put notes in a team bucket, the sign-in asks for that bucket again. On another
computer add `--team "Smiths/Lists"`: without it the private part is undone, the team notes stay, and the output says
the command that takes them out. Then update the saved memory with `memory_update` to say what was undone.

A stored file comes back with the handle shown beside its note (`original ↗f9Q1`), saved in the current folder or
where `--to` says:

```sh
node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-import.mjs" --get <handle> --to "<file>"
```

## If it fails

- **`403` at `/v1/imports`:** they didn't approve "Send documents and transcripts in". Run it again.
- **"another import is still running":** continue it with the same command, or undo it.
- **"secret hit(s) … have no answer yet":** do step 6.
- **"over the import limits":** the plan says what to leave out (`--exclude "<path>"`); nothing was sent.
- **Not enough room in the space:** it says so before anything is written; nothing was sent.
