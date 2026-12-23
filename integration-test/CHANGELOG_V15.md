# v15 — Game lobby, buzzer order, and scoring UI

- Setup now proceeds to a Host lobby with live phone status and START GAME; no question before button.
- Only after START GAME does the TV run the one-time 10-second opening countdown.
- Existing hidden 5-second reading gate and 3-second winner announcement are retained.
- TV now uses the right panel for prominent ordered buzzes during unanswered questions, switching back to scoreboard after reveal.
- Host left sidebar shows buzz order at top with prominent rows, and connected players at bottom without redundant ranks.
- Host scores are pinned above score controls for both individual and family games.
- Obsolete "Which player buzzed?" copy removed; manual BUZZED controls remain under HOST OVERRIDE.
- Winning phone ID already feeds Host +1 correct / −1 wrong or timeout and team scoring; real-device verification required.

CAUTION: The v15 build has only static JS/ZIP checks, not live multi-phone tests. Keep in setup-test and do not deploy to the main game.
