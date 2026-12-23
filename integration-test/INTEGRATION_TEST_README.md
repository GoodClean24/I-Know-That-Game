# I KNOW THAT! — Integration Test 01 (4.0)

**Test environment only. Do not replace the root game or setup-test folder.**

## Install on GitHub Pages
1. Unzip the package, preserving the `integration-test` directory and all assets.
2. Add that separate directory to the root of the existing GitHub repository.
3. Once GitHub Pages finishes deploying, open the existing site URL followed by
   `/integration-test/index.html` for the Host, `/integration-test/tv.html` for the TV,
   and `/integration-test/player.html` on the phones. If the site URL already ends
   in a slash, do not add another slash.
4. The Host home screen contains the correct player URL; the previous static QR
   deliberately is not displayed because it points to the old setup-test site.
   Do not reuse that QR for this build.
5. The three screens should show build 4.0-test-integration-01 or TEST MODE.
   On phones use the saved name or enter it once, then SAVE & PLAY.
6. Start either game mode. After a regular question is resolved and revealed
   (PASS is sufficient), use HOST SPECIAL ROUNDS. Prepare a round, then open
   the phone inputs. Return to the regular game after the result. Scores carry
   across rounds. End Game is available between completed questions.
7. The existing default game limits remain 30 Trivia / 20 Showdown questions.
   The Host can also finish early.

## Data isolation
Only the existing Firebase project is reused. The staging identifiers are
IKT_INTEGRATION_TEST_GAME_01, IKT_INTEGRATION_TEST_ROSTER_01,
IKT_INTEGRATION_TEST_GAME_01_ENTRIES and IKT_INTEGRATION_TEST_BUZZ_01.
They are distinct from the existing staging/live identifiers. The browser
registration ID is also isolated. No permanent question-use data is written.
The test selection uses the combined, deduplicated legacy question banks and
session-only seen lists. Sample special-round content is copied from lab demos;
some sample questions are repeated on purpose across different test rounds.
Price samples are fictional/demo values and icons, not verified retail prices.
A production-grade shared, permanent question history and Claude/Gemini master
bank are intentionally not activated in this test-only build.

## Included round controllers
All Play; Name Your Price; Closest Wins; Wager Challenge; Phrase Reveal;
Beat the Clock; Popular Answers; Progressive Reveal; Word Rush (Family only);
Climb the Ladder; Odd One Out; Two Truths and a Lie; Believe It or Not;
Everyone vs. the Leader. Risk It is excluded.

Test-stage changes include a common phone entry gate, one entry per team or
individual, scores on the phone during special rounds, shared scoring with
the ordinary game, family-only TV buzz order/announcements, result overlay
anchored to the same question card as the timer, and ranked celebration screen.
The special-round buzzer order uses Firestore transaction order; regular quiz
buzzers retain the existing timing bridge. Host-selected age filtering is
available when preparing the Beat the Clock and Climb the Ladder challenge
after the winning buzz; persistent age profiles are not yet implemented.

## Verification and limits
- JavaScriptCore syntax checks: app, questions, buzzer timing/bridge, special
  round data/controller.
- Mock Host, TV and player startup generated HTML without exceptions.
- TEST_INTEGRATION.js uses an in-memory Firebase substitute to exercise the
  transition and scoring paths for all 14 types.
- A real three-screen Firebase test has not been performed. The Firebase rules,
  clock calibration, network latency, real-time entry locking, visibility and
  TV sizing must still be verified on actual devices. Existing rules may need
  an authorized staging-specific configuration if they reject the new IDs.
- This is a first combined integration checkpoint, not a final production build.
  Do not replace production files or publish new database rules merely to test.
