# Version 22 — party core candidate (not live)

Based exclusively on Version 21. No integration-test files or new special rounds.

- Both regular modes use one shared 329-exact-unique-question pool from the existing banks. This is a provisional pool; the imported Claude/Gemini content audit and semantic deduplication are still pending.
- Regular questions are recorded in Firestore document `iktGameStates/FAMILY_QUESTION_HISTORY_SETUP_TEST` before being sent for display. Both modes use that same record. Changes/skips consume the old question, and only new selections consume new questions. Undo no longer crosses question boundaries. A refresh/resume of the same in-progress question does not count as a new draw. If no unused questions remain, start/new-question selection stops; there is no automatic reset.
- A history claim that succeeds but a TV sync that fails still consumes that question to avoid accidental reuse. Version 21 play history is not recoverable from this build; use a new game instead of resuming a V21 save.
- Incorrect answers and timeouts show a large red X / WRONG or TIME UP on the TV for up to 1.2 seconds. The next-buzzer announcement and answer timer remain independently scheduled.
- Question selection avoids back-to-back categories where possible. The existing content's difficulty classifications and answer accuracy still need audit.

## Deployment and validation
Keep a Version 21 backup. Do not publish or modify Firebase rules automatically. Verify the currently deployed rules permit read/update/create of the new history document. Use one Host only. Upload only to the existing `setup-test/` directory when ready for a controlled real-device test; do not change root files or integration-test. All three views should identify V22. Finish or discard active V21 sessions before starting.

## Required real-device tests
1. Trivia: two players buzz. Wrong first player; inspect red X, next player's announcement, full answer time, score deduction. Repeat with timeout and with last player.
2. Family: two eligible families; same tests and family-only announcement.
3. Play multiple questions, use CHANGE QUESTION before a player answers, end game, start the other mode; inspect history doc and confirm no used question is newly drawn.
4. Refresh Host during an active V22 game, resume, finish current question, continue; verify the record persists.
5. Check no repeats after a new Host browser opens, and that a denied history read prevents opening fresh questions.
6. Confirm all ordinary score, buzzer, hint, pass, late join and timing behavior remains intact.

Automated verification: JavaScript syntax and a mocked history transaction test across both modes, duplicate rejection, host-instance persistence, exhausted-candidate handling. Real Firestore access, simultaneous devices, visual timing, and question accuracy have not yet been verified.
