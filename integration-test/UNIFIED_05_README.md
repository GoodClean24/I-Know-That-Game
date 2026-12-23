# Unified Test 05 — All Play instruction and timer correction

Replace matching files in the existing integration-test folder only. Wait for
GitHub Pages deployment. Refresh Host and phones with ?v=05. Open the new
**tv-v05.html** page rather than the previously cached TV page. Confirm
4.1-unified-test-05 on the screens. The new TV filename is an identical entry
page to tv.html and points at the same isolated game state.

- Instructions are on the TV only, shown automatically on first appearance
  and on demand with SHOW INSTRUCTIONS ON TV before starting.
- START QUESTION immediately displays the question and opens the phone
  entries. No opening countdown or answer deadline.
- All Play hides irrelevant timer settings on the Host. Existing regular
  trivia settings still apply to timed questions and remain saved.
- All entrants locking in or passing causes automatic reveal. Host can
  force-close earlier. The correct choice is highlighted, followed by winner
  and points announcements. No changes to scoring rules, navigation,
  automatic mix, or the other rounds.
- Cached older TV renderer was observed in the user's screenshots. The
  versioned TV page avoids reusing that entry document.
- Mocked tests passed for all of the above; actual GitHub Pages, Firebase and
  real-device refresh/render still need checking. Other rounds, age profiles,
  permanent used-question history and final production styling are still
  pending.
