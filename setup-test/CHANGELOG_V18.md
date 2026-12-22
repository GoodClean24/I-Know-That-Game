# v18 — Staging Only

- Fix Host click on TV PREVIEW in Trivia and Family Showdown (delegated, redraw-safe click; singleton preview).
- Fit TV lobby logo/message and opening countdown inside real TV and built-in preview without clipping.
- Remove SPECIALS control from Host. Existing content remains in questions.js for later incorporation.
- Host can change BEFORE BUZZERS OPEN reading delay from 1–10 seconds (default 5), independent of answer clock. Saved with game state; applies next question, never to current round. Reading gate still hidden on TV.
- WRONG or timeout: -1 to current player/team, mark prior buzz row wrong, advance queued player/family immediately with their full answer timer, without replaying winner introduction or displaying full-screen WRONG overlay. First winner still gets their original 3-second introduction.
- Keep permanent late join, assignments, TV buzzer order, score override, and session behavior from v17.

IMPORTANT: syntax/static inspection passed; actual live phone/RTDB, multiple buzzer, countdown transitions, and reconnect tests are still needed. Test only setup-test, not the live root game.
