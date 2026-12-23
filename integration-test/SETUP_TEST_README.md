STAGING V5: See CHANGELOG_V5.md for Family Showdown changes.

# I KNOW THAT! — Staging Setup v3 (NOT LIVE)

## Where to upload
Upload the **contents** of this folder to **`setup-test/`** in the EXISTING `I-Know-That-Game` GitHub repository. Keep every live/root file unchanged. Preserve the nested `assets/` folder. Do not upload this ZIP into the buzzer repo.

## Staging URLs (after GitHub Pages publishes)
- Host: https://goodclean24.github.io/I-Know-That-Game/setup-test/
- TV: https://goodclean24.github.io/I-Know-That-Game/setup-test/tv.html
- Players: https://goodclean24.github.io/I-Know-That-Game/setup-test/player.html

## Critical isolation
Staging uses **`iktGameStates/FAMILY_MAIN_SETUP_TEST`**, **`iktGameStates/FAMILY_ROSTER_SETUP_TEST`**, and **`iktDisplays/FAMILY_MAIN_SETUP_TEST`**. It does NOT use the live `FAMILY_MAIN` / `FAMILY_ROSTER` documents. Browser player identities use `-setup-test`-suffixed localStorage keys. It uses the same Firebase project as the main game, so the live Firestore rules must still authorize these paths.

## Improvements since setup v2
- 10-second Host saved-state check timeout, with Retry and explicit confirmed Continue Without Saved Game.
- Block game-mode selection if the previous saved-state check has not succeeded, unless user explicitly overrides.
- HOME confirmation label returns to normal after four seconds.
- Resumed Rapid Fire restarts its local timer tick; the stored absolute `endAt` controls the remaining time. If already expired on resume, completes the round. **It does not give another 60 seconds.**
- Staging database docs isolated from live main game.

## Operational limits
- **Only one Host tab/device at a time.** Two Hosts can overwrite each other's game saves.
- Persistent question-history/no-repeat feature is NOT implemented in this staging build.
- Do not use staging as the Christmas live release until real-device testing and separate approval.
- No authorization/authentication: family-only, name takeovers trust-based.

## GitHub backup and rollback (before ANY later root deployment)
1. On GitHub, open the main-game repository, click **Releases** or **Tags** and record the live commit hash. Prefer creating a tag like `pre-setup-live-backup` on that commit (or download the live repository ZIP and save it offline).
2. Keep `setup-test/` separate until full tests pass and the reviewer explicitly approves live deployment.
3. If a later live-root deployment fails, restore the recorded commit's root files via Git revert (preferred), or re-upload the backed-up root files; confirm live Host and TV work after restoration. Do not roll back the separate buzzer repository.
4. Never overwrite `firestore.rules` or publish new rules without checking the actual console rules and their impact on both game and buzzer.

## Firestore rules — required external validation
The bundled `firestore.rules` is a SOURCE FILE only; it is **not** the published live Firebase Console rules. Open Firebase Console → Firestore Database → Rules, copy the **currently published** text into the reviewer report, and verify `iktGameStates` and `iktDisplays` reads/writes are permitted for the staging docs. This environment cannot read those signed-in console rules. Do NOT blindly paste or deploy the bundled permissive rules.

## Real-device validation (NOT YET EXECUTED)
1. Phone A types half a name while Phone B joins; A's text must remain.
2. On one phone clear site storage, rejoin using This Is Me → Take Over, confirm name recovers.
3. Host toggles sit out and removes another player; both excluded from active setup.
4. Start a game; TV shows Question 1 directly. Score, Wrong/Pass, Next Question, Specials, Final.
5. Reload Host mid-game; Resume should restore question and scores.
6. TV with no active game shows connect screen, not stale result.
7. Showdown with one phone in each generation.
8. Disconnect Host Wi-Fi at load; after 10s timeout confirm Retry and Continue Without Saved Game are displayed and mode buttons disabled until resolved/confirmed.


## v7 update
Family Showdown has a 30-second discussion timer after manual family BUZZED selection; hints extend by 5 seconds each during the answer, and timeouts deduct one point. See CHANGELOG_V7.md.
