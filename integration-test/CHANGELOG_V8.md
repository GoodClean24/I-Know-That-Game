# Staging v8 — Two game timers + Host controls

- **Trivia Game:** Manual player BUZZED selection now launches a 5-second introduction followed by the 10-second answer countdown (Host and TV). Right answer awards +1 to that player and reveals the answer; WRONG or automatic timeout deducts −1 and makes the other unattempted players eligible to try. Each player gets only one attempt per question. The last wrong answer reveals the answer. Host can PASS or UNDO. This is manual selection until phone buzzer integration.
- **Family Showdown:** Existing 30-second countdown and team scoring remain.
- **Host timer setting:** 5-second +/- buttons on setup screen and during questions in both modes, 5–120 seconds. Changes apply **only to subsequent turns**, not to a running countdown. Defaults are 10 seconds (Trivia) and 30 seconds (Family). Each hint adds 5 seconds to an actively answering person/family. 
- **TV:** Removed the question progress bar (requested). Countdown and scoreboard remain.
- **Pause TV** freezes active trivia or family timer. Family edit still preserves clock/scores.
- No phone buzzer integration yet. Files affect the existing `setup-test/` staging path only, not live root.

## Browser test checklist
1. Trivia: Choose player BUZZED; 5s intro then 10s clock appears on Host and TV.
2. Award +1, Wrong −1, let a player time out −1, next eligible player's fresh 5s intro and answer period.
3. Confirm Hint 1 and 2 add 5 seconds during answer (not intro); PASS and UNDO; pause / resume.
4. Change timer in Host controls; **next** turn picks up new duration, current turn unchanged.
5. Family: select family, adjust timer to 45s, next family should get 45s, and normal scoring unchanged.
6. TV progress bar absent.
