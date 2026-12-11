---
name: import
description: Import a folder of Markdown or Obsidian notes into the person's Memcastle Personal space, or undo an earlier import. Use when they ask to import, load, move or bring their notes, vault or second brain into Memcastle, or to undo an import.
---

# Import notes into Memcastle

The program is `${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import` (needs Node 20 or newer). It reads the folder on this
machine, never changes it, takes secrets out before anything is sent, and writes only to the person's private Personal
space. It signs in by itself in their browser. Never ask for a token, key or password, and never create one.

## Import

1. **Folder.** Use the one they named; otherwise ask which folder. Don't open or read the notes yourself: the program
   does, and reading them costs the person tokens.
2. **Dry run** (sends nothing, no sign-in):

   ```sh
   "${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import" "<folder>"
   ```

3. **Show** the number of notes (by top-level folder), what had secrets removed and what is left behind. Ask whether
   to import. If a folder shouldn't go in (clippings, templates, exports from elsewhere), add `--exclude "<folder>"`
   for each and dry run again.
4. **Import, only after a yes.** Tell them their browser will open to approve it (they approve "Send documents and
   transcripts in" and "Read your memories", for their Personal space only). It waits up to 5 minutes for that and a large folder
   takes several more, so run it in the background, or with a timeout of at least 10 minutes, and read its output. If
   no browser opened, give them the link it printed.

   ```sh
   "${CLAUDE_PLUGIN_ROOT}/bin/memcastle-import" "<folder>" --write
   ```

   Pass the same `--exclude` flags as the dry run.
5. **Save how to undo it** with `memory_remember` (Personal): the folder, the date, the counts, the run id and
   "undo with the memcastle:import skill". Skip this if the run added nothing. Then tell them the counts and anything
   refused (`--show-refused` names those notes).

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
- A partial run is undone automatically; if the output says it couldn't be, run the undo command it printed.
