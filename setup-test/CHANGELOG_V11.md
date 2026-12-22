# Staging v11 — Phone buzzer integration pilot

- Reuses the frozen A5.9 timing engine **without changing its timing logic** (isolated RTDB namespace `BUZZ_SETUP_TEST_V11`).
- Current registered player phone page now has a real buzzer; identity is based on the existing remembered Firestore registration. Do not register again.
- Host shows connected/eligible phone count. **OPEN PHONE BUZZERS** begins a separate future-open A5 round with 5 seconds to read the question.
- When the first buzz is adjudicated (700ms settlement), Host automatically selects that individual or their assigned family, starting the existing 15/30-second answer timer. Award/Wrong/Pass stay Host-controlled.
- Host sees preliminary buzz order for captured taps; manual BUZZED buttons and score override remain as backup. Host starts another buzzer round after a wrong answer.
- The score-adjustment dropdown now shows names only (no repeated score).
- TV and questions are unchanged. No live deployment or database-rule changes.

**Testing gates:** This is an integration pilot, not an accuracy sign-off. The frozen A5.9 filmed accuracy test still must pass before buzzer results can be trusted for live competitive play. RTDB backend permissions must be verified; existing A5.9 rules are broad test rules and NOT suitable as public production security. Keep frozen test build unchanged. Do not deploy to root.

**Known limitations:** If phones are not foregrounded/calibrated, they are ineligible; a phone must be actively registered as PLAYING; round needs Host click for each new attempt; if some taps arrive more than 700ms after first, they do not appear in that result's order. Team-eligible filtering is based on current Host assignments. TV buzz winner sync happens when Host claims the turn.
