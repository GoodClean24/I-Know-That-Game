# Staging v7 — Family Showdown 30-second discussion clock

- Family's 30-second clock begins when Host presses that family's BUZZED button (phone buzzer integration still pending). Host and TV show the same deadline-based countdown; Firestore is updated only on actions, not every second.
- Hint 1 and Hint 2 each add 5 seconds **only if a family is actively answering**. Hints used before buzzing display on TV but cannot extend future team clocks.
- A family may confer while its clock runs. Correct answer awards +1 and ends the question; Host WRONG or automatic timeout deducts -1 and moves to the next eligible family. A family has one attempt per question. Last eligible team's wrong/timeout reveals answer and resolves question.
- EDIT FAMILIES freezes the timer; SAVE/CANCEL resumes the remaining time. PAUSE TV pauses the clock; RESUME TV restarts it.
- Undo of an answer/timeout restores an answering turn with at least 10 seconds to respond.
- No phone buzzer, question-bank, or individual Trivia timer changes. Live root game untouched.

## Tests
1. Start a Family Showdown question and select any family BUZZED. Verify 30s on Host and TV.
2. Use Hint 1: add 5 seconds. Use Hint 2: add another 5 seconds. Double-clicks shouldn't add extra time.
3. Let countdown hit zero: the answering family automatically loses 1 and other families can try.
4. Test Host WRONG and CORRECT before expiry; no double deductions.
5. Edit families mid-countdown; remaining clock should resume without resetting scores or question. Also test PAUSE TV and UNDO.
