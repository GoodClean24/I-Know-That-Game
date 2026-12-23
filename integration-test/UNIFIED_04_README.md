# Unified Test 04 — Regular Trivia + All Play

**This is an incremental foundation test, not a complete production game.**
Upload the integration-test folder at the root of the GitHub repo, replacing
only matching integration-test files. Leave setup-test and the live game
alone. Use Start New, not Resume, when migrating from the old integration build.
Wait for GitHub Pages deployment. Reload all screens with ?v=04 on the page URL.
Verify build 4.1-unified-test-04 on Host and TV.

## Test the mixed flow
- Choose Trivia or Family Showdown and start as usual. First question is regular
  trivia. Play or pass to resolve the question.
- NEXT QUESTION selects the next available type automatically. The mix aims for
  60% regular / 40% approved challenge questions, initially All Play only.
- MORE LIKE THIS draws another unused question of the current type.
- CHOOSE QUESTION TYPE selects Regular Trivia or All Play directly.
- All Play uses the same three-column Host shell and TV question/score layout.
  Instructions appear on the first occurrence; repeats show a brief reminder.
  SHOW INSTRUCTIONS displays the full instructions again.
- START QUESTION gives a 5-second opening countdown. No answer timer. All
  contestants lock or pass; automatic reveal, or Host closes early. Correct
  choice highlighted, winner and points popups follow. Click Next Question
  when the sequence finishes; no return to an old trivia question necessary.
- The timer controls remain in the shared Host layout and persist on the
  Host browser. All Play stays untimed.
- END GAME at any completed question displays standings. No 20/30-question
  forced ending. There are finite demo question pools; exhausted types are
  not offered automatically. Test questions do not update permanent history.

## Scope and testing
The other 12 challenge types are retained in code and in Integration 03 but
intentionally not exposed in this unified test until individually redesigned.
Final Challenge, permanent player age-group profiles, category/difficulty
balancing, live no-repeat history, and master content import are not yet
integrated. Existing test namespace and sessions remain isolated from the
live game. The demo bank can include overlapping topics across types.

JavaScriptCore syntax checks, mocked startup, and in-memory gameplay tests
passed. TEST_UNIFIED.js exercises the real scheduler and controller for 60/40
mix, shared score, manually choosing types, More Like This, reminder replay,
more than 30 questions without a forced ending, Host end, Family scoring,
same shell markup, and saved timer settings. Device/Firebase deployment and
TV layout still need real-world verification. No changes have been made to
the GitHub repository or live database.
