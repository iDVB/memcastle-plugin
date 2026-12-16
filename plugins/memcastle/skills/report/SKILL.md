---
name: report
description: Report a reply that went wrong to Memcastle, with the last few exchanges of this session. The person sees the report and says yes before anything is sent.
disable-model-invocation: true
argument-hint: '[what went wrong]'
allowed-tools: Bash(node */scripts/memcastle-report.mjs *)
---

# Report a reply that went wrong

The person typed `/memcastle:report` because a reply in this session went wrong: a recall that missed, a wrong save,
the wrong day. What they said about it: $ARGUMENTS

The report as a draft on this computer. Nothing has been sent:

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs" draft --session "${CLAUDE_SESSION_ID}" --data "${CLAUDE_PLUGIN_DATA}" --reuse 120`

The program is `node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs"`. Don't open the draft file or rewrite the exchanges
yourself: the program sends them exactly as shown.

1. **Ask: "Send this report?"** If the draft above starts with `Already shown`, the person has seen it: don't show it
   again, only ask. Otherwise show it as printed, from `Report draft` to `Draft:`, then `Comment: "<their words>"`,
   and add nothing else. If they gave no words, ask in one line what went wrong. If the draft says there is nothing to
   report, or shows an error, say so and stop. They can also leave exchanges out ("leave out 3") or change the
   comment. If `memory_report` has to be loaded before you can call it, load it in this same reply, so their yes needs
   no wait. To leave some out, then show the new draft and ask again:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs" edit "<draft>" --drop 3
   ```

2. **On no**, delete the draft and say nothing was sent:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs" discard "<draft>"
   ```

3. **On yes**, call `memory_report` with `comment` (their words), `session` (`${CLAUDE_SESSION_ID}`),
   `harness: "claude-code"` and `upload: true`. Leave `exchanges` out: the plugin sends them. It sends the draft as soon
   as `memory_report` answers and tells you `Report sent: …`: show that line, and you're done. Only if no such line
   came back, send the draft yourself to the `upload` address it returned, and show the line it prints:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle-report.mjs" send "<draft>" --url "<upload.url>" --token "<upload.token>"
   ```

If `memory_report` is not among your tools, say reporting isn't open for this account yet, and discard the draft.
If sending fails, show its message; the draft stays. If the address expired, call `memory_report` again and send again.
