# Writing to the team's space

1. Recall the subject first (`memory_recall`, `space: "shared"`). Already saved → `memory_update` that item with
   the new value and a `reason`. Don't save a second one beside it.
2. Not saved → `memory_remember` with `space: "shared"`. Leave out `bucketId` and the best shared bucket is picked.
3. The receipt says what happened: `live`, `pending` (an undo window) or `proposed` (waits for approval). Repeat its
   `line`. Don't save it again elsewhere to get around a wait.
4. Personal content going to the team, and any `instruction`, needs approval. The receipt says so.

That's all a team write needs. Only if the person asks about approvals, proposals or findings: `references/team.md`.
