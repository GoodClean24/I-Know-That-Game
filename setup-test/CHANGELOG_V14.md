# v14 — Automatic buzzer lifecycle and Host sidebar (TEST BUILD)

- v12 phone page retained; registration correctly shows full-screen buzzer.
- New game START triggers a single visible TV 10-second countdown, then Question 1.
- Question automatically opens an A5.9 buzzer round, whose silent five-second reading delay is unchanged. No routine OPEN PHONE BUZZERS click.
- Winner name appears on TV; 3 seconds later the individual 15-second or family 30-second clock appears.
- On Next Question, automatic five-second reading gate repeats, without a 10-second start countdown.
- Host left sidebar shows live connection/ready/idle/offline statuses and buzz order; TV has a compact order strip.
- Wrong/timeout attempts to advance next adjudicated eligible player/family from the round's buzz order; manual fallback remains.

NEEDS REAL DEVICE VALIDATION: multiple phones, score and TV sync, buzzer timing and offline handling. Not for live production.
