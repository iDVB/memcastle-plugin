---
name: meeting
description: Record a meeting on this Mac into Memcastle, stop it, send a recording you already have, or read a meeting's transcript. Only the person starts it, by typing the command.
disable-model-invocation: true
argument-hint: 'start [--title "Weekly sync"] | stop | status | upload <file> | transcript <key> | login'
allowed-tools: Bash(node *scripts/memcastle.mjs*)
---

# A meeting, into Memcastle

The person typed `/memcastle:meeting $ARGUMENTS`. Memcastle has already done it; this is what it said:

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/memcastle.mjs" --skill meeting $ARGUMENTS 2>&1`

If nothing came out above, this isn't Claude Code on a Mac: say that recording a meeting needs Claude Code on a
Mac, and stop.

Tell the person what happened in a line or two, in plain words, then the next step it names, quoted exactly
(its commands start with `/memcastle:meeting`). With nothing after the command, it lists what it can do: show that
list as it is.

- After a start: it records in the background. Say how to stop it, and remind them once to tell the room they are
  recording.
- A sign-in step or a macOS setting to switch on: pass it on as written.
- If it ended with nothing to say (it ran out of time), running the same command again carries on, and never sends
  anything twice.
- Never run this command or the program yourself, and never start, stop or send a recording on your own: only the
  person does, by typing the command. If they ask you to start one, tell them to type `/memcastle:meeting start`.
