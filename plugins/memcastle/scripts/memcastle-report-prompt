#!/bin/sh
# Plugin hook (every prompt): when the prompt is /memcastle:report, shows the report draft at once. Any other prompt
# costs one shell and nothing else; it never stops a prompt.
input=$(cat)
case "$input" in
  *'"prompt":"/memcastle:report'* | *'"prompt": "/memcastle:report'*) ;;
  *) exit 0 ;;
esac
printf '%s' "$input" | node "$(dirname -- "$0")/memcastle-report.mjs" on-prompt "$@" 2>/dev/null
exit 0
