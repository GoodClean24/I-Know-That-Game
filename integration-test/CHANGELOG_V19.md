# Staging v19: Host Header + TV Preview

- Increased dedicated Host header space and aligned Home, Join QR, TV Preview, logo, mode, and connection indicators entirely above game panels.
- Routed TV PREVIEW via the persistent #app delegated click handler (same reliability pattern as START GAME).
- Added a visible preview error message if TV rendering fails, instead of a silent failure.
- Cache-busted index/player/TV assets.
- No changes to buzzer timing, scores, state transitions, questions, or live game.

Test: In Trivia and Family Showdown press TV PREVIEW, CLOSE, reopen; confirm header does not overlap gameplay at your browser zoom/size.
