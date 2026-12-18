---
name: instruct
description: Tell Claude how to act for you from now on, saved in Memcastle and in effect at once, or list the instructions that apply here.
disable-model-invocation: true
argument-hint: '[how to act from now on]'
---

# How to act from now on

The person typed `/memcastle:instruct`. Their words, exactly as typed: $ARGUMENTS

If there are no words after the command, go to **Alone** below.

## With words: save them, in effect at once

1. Call `memory_remember` with:
   - `kind: "instruction"`;
   - `body`: their words as typed above, with nothing added;
   - `said`: the same words, exactly;
   - `trigger: "store"`;
   - `appliesTo`: a list with the narrowest place it is about, by a name you saw in the digest or a recall. Use
     `doc:` only for something shown as a document; when you're not sure, use the bucket it's in
     (`["bucket:Meals"]`):

     | It's about | `appliesTo` | Example |
     |---|---|---|
     | One named thing | `subject:` | "For the Smith account, lead with the renewal date." |
     | One kind of record | `catalog:` or `series:` | "Show runs in km, with pace." |
     | One document or part of it | `doc:` or `section:` | "From the meal plan, give three options." |
     | An area | `bucket:` | "In Health, don't guess. Say when nothing is saved." |
     | How you talk to them in general | `everywhere` | "Use metric units." |

   - `cues`: a list of up to 5 short phrases they would use to ask (`["lunch", "trip planning"]`). Leave it out for
     `everywhere`.

   Keep it in their own space. Pass a Team bucket only when they named the Team; then it waits for a Team admin.
2. End with the receipt `line`, verbatim. It says what was saved, where it applies, and that "undo" removes it.
   - **One already covers it.** The answer names it. Show it and ask whether to replace it. On yes, send the same
     `memory_remember` again with `change: true`.
   - **It waits for approval** (a Team bucket, a bucket that asks first, or several in one session). The line says
     who approves it. Repeat the line, and don't save it somewhere else instead.
   - **Not an instruction.** If they asked never to save something ("stop saving my grocery lists"), don't save it
     as an instruction. Skip it in this conversation and say a lasting rule is a Guardrails setting in the
     Memcastle console. A rule for this repository or coding tool ("tabs, not spaces") belongs in its own files
     (`CLAUDE.md`, `AGENTS.md`): say so and save nothing.

## Alone: list what applies here

1. Call `memory_context` with `show: "instructions"`. When this conversation is about one bucket, catalog, series,
   subject or note, pass `place` with its name; otherwise leave it out and list them all.
2. Show a short list: each instruction, where it applies and its cues.
3. Then add the digest's "Instructions added lately" and "Instructions waiting for approval" lines, if it has them.
   When no digest is in this conversation, call `memory_context` once for it.

Add nothing else. To change or remove one, the person says so in their own words; use `memory_update` or
`memory_forget` with those words in `said`.
