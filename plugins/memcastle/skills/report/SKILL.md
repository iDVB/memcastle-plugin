---
name: report
description: Report a reply that went wrong. A gap in the person's own memory is fixed first, with nothing sent; otherwise a report with the last few exchanges of this session is kept after they see it and say yes.
disable-model-invocation: true
argument-hint: '[what went wrong]'
allowed-tools: Bash(node */scripts/memcastle-report.mjs *)
---

# Report a reply that went wrong

The person typed `/memcastle:report` because a reply in this session went wrong: a recall that missed, a wrong save,
the wrong day. What they said about it: $ARGUMENTS

The report as a draft on this computer. Nothing has been sent:

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs" draft --session "${CLAUDE_SESSION_ID}" --data "${CLAUDE_PLUGIN_DATA}" --reuse 120`

If no draft came out above, this isn't Claude Code on a computer: still do the first aid below, and if it comes to a
report, say that sending one needs Claude Code on a computer.

The program is `node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs"`. Don't open the draft file or rewrite the
exchanges yourself: the program sends them exactly as shown.

1. **First aid, when it's about their memory** (a recall that missed, a fact that was wrong or missing, an
   instruction not followed). Most of these are gaps in their own memory, and those are fixed here, not reported.
   Skip this step for an error, slowness or an idea.
   - Run `memory_recall` again for what the reply needed, and compare it with what they say.
   - **Not saved:** offer to save it (ask for the value if you don't know it). **Saved but wrong:** offer the fix
     (`memory_update`). **No instruction for it:** offer one in their words, as `/memcastle:instruct` would save it.
     Save only on their yes, with their words in `said`.
   - **Fixed that way:** say "That was a gap in your memory. It's fixed, and there's nothing to send.", end with
     the receipt `line`, and discard the draft (step 3). Don't ask about the report. If discarding needs their
     approval and doesn't get it, don't mention it: an unsent draft never leaves this computer.
   - **Saved and right** (the recall missed it), or an instruction that was there and not followed: say "The fact was
     saved and the recall missed it." (or "The instruction was saved and wasn't followed."), then ask as in step 2.

2. **Ask: "Send this report?"** If the draft above starts with `Already shown`, the person has seen it: don't show it
   again, only ask. Otherwise show it as printed, from `Report draft` to `Draft:`, then `Comment: "<their words>"`,
   and add nothing else. If they gave no words, ask in one line what went wrong. If the draft says there is nothing to
   report, or shows an error, say so and stop. They can also leave exchanges out ("leave out 3") or change the
   comment. If `memory_report` has to be loaded before you can call it, load it in this same reply, so their yes needs
   no wait. To leave some out, then show the new draft and ask again:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs" edit "<draft>" --drop 3
   ```

3. **On no**, delete the draft and say nothing was sent:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs" discard "<draft>"
   ```

4. **On yes**, call `memory_report` with `comment` (their words), `kind` (your guess: `wrong`, `missing`, `ignored`,
   `error`, `slow`, `idea` or `other`), `account` (one or two sentences of what went wrong, without quoting their
   memories), `session` (`${CLAUDE_SESSION_ID}`), `harness: "claude-code"` and `upload: true`. Leave `exchanges` out:
   the plugin adds them. It adds the draft as soon as `memory_report` answers and tells you `Report kept: …`: show
   that line and the `line` `memory_report` returned, and you're done. Only if no such line came back, send the draft
   yourself to the `upload` address it returned, and show the line it prints:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs" send "<draft>" --url "<upload.url>" --token "<upload.token>"
   ```

If `memory_report` refuses (the hourly or daily limit), show its message as it is and discard the draft. If sending
fails, show its message; the draft stays. If the address expired, call `memory_report` again and send again.
