# Integration Test 02 — All Play refinement
Replace only the **integration-test** folder's matching files on GitHub. The production and setup-test folders remain unchanged. This uses the same isolated test-game IDs as Integration 01; complete or reset any in-progress test first, and reload all three screens after deployment. Build label 4.0-test-integration-02.

1. Play or pass a regular question. NEXT QUESTION remains in its original location.
2. Click the SPECIAL ROUNDS button below it. Select All Play, then PREPARE ROUND.
3. Instructions appear on the TV; question and answer are private on the Host. Adjust answer timer and points.
4. START ROUND opens all phone entries and displays the question. Close manually or wait for timeout. PASS is allowed. In Family Showdown, only the first accepted entry per family counts.
5. SHOW ANSWER & AWARD POINTS displays correct answer, then the centered award popup after 2 seconds, lasting 2.5 seconds. Each correct contestant earns configured points once. Incorrect, passed or missed entries earn zero.
6. RETURN TO REGULAR GAME. The previous question remains resolved, with Next Question and Special Rounds available again.

Host entries now have fixed columns and smaller status text. Individual roster maximum increased from 15 to 20. All Play TV scoreboard uses compact rows for larger rosters; physical TV fit still requires testing.

Remaining round-specific redesigns, saved age groups in setup, permanent real question history, and final content are not part of this revision. Other 13 rounds retain the prior mechanics and visual presentation apart from shared navigation and entry column CSS. The original missed point was not reproduced; scoring has been hardened and mocked tests now cover correct, pass, 20 contestants, family and repeat reveal. Real Firestore/device validation is pending.
