# Staging v6 — Edit Families during a game + visible family buzz controls

- Added **EDIT FAMILIES** to Family Showdown gameplay Host controls.
- The editor opens with current team names and player assignments. You can move/unassign players, rename families, or add families. Select **SAVE & RETURN TO QUESTION** to apply without restarting the game or changing the current question, scores, or attempted-family state. **CANCEL** discards edits.
- Scored families cannot be deleted while editing, protecting their points. A family currently answering cannot be emptied.
- Manual BUZZED selection now **shows every configured family**, not just families with players. Empty families show **NO PLAYERS** and cannot be chosen; teams that already answered this question are disabled. Teams become playable once a registered, playing member is assigned.
- Existing rules, question sequence, Firebase staging document IDs, and player/TV pages remain unchanged.

## Test checklist
1. Start Family Showdown with four populated families; verify all four BUZZED buttons.
2. Give one family +1 and another −1. Click **EDIT FAMILIES**. Move a player, rename a family, optionally add a fifth family. Save.
3. Verify scores and same question are intact on Host and TV. Verify the changed roster and buzz button names. Check Cancel discards changes.
4. Verify removing a scored family is blocked, and returning to the active game never restarts it.

**Not included yet:** phone buzzer integration; automatic family 30-second answer timer; +5-second hints; persistent question usage and intelligent question bank.

**Install:** Replace files in existing `setup-test/` only. Do not overwrite live/root files.
