# Changelog

One entry per plugin version. The newest is first.

## memcastle 0.14.0

The first release from this marketplace, `iDVB/memcastle-plugins`. If you installed from the old name, the same
install lines work with the new one. New since the last published version:

- **Installs on every Claude surface:** Claude on the web, Claude Desktop and the Claude app, as well as Claude Code.
- **Your memory at the start of every session:** a short map of your memory (spaces, the lists you log to, recent
  saves) before your first prompt, so Claude doesn't have to look it up. Your instructions come in full once per
  session.
- **`/memcastle:instruct`:** tell Claude how to act for you from now on, in your own words. It applies at once, and
  "undo" takes it back.
- **`/memcastle:report`:** when a reply goes wrong, Claude first fixes a gap in your own memory. If Memcastle itself
  missed something, you see a short report and say yes before it is kept in your own reports.
- **`/memcastle:meeting`:** records a meeting on your Mac (your microphone and the call) and puts the recording, the
  transcript and the notes in your memory. Claude Code on macOS.
- **Imports:** brings in the files your notes link to elsewhere on your computer when you say so, keeps one import id
  for a folder you rename or move, and turns identifiers in your notes into private facts. Passwords are left out.
