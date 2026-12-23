# Integration Test 03 — All Play final flow revision

Upload the integration-test folder at the repository root, replacing matching
integration-test files only. Do not alter the production or setup-test folders.
Start a new practice game if you were in the middle of an earlier All Play round.
Reload the Host, TV and all phones after GitHub Pages deploys; add ?v=03 to each
page URL to bypass stale caches. Confirm build 4.0-test-integration-03.

All Play:
1. Prepare round -> instructions on the TV. Set points on the Host.
2. START ROUND -> five-second opening countdown only. Question and phone choices
   become available after the countdown.
3. There is no answer timer. Once every registered individual or family has
   answered or passed, entries automatically close and results appear. The Host
   can also close entries early (unanswered contestants earn zero).
4. Correct answer is highlighted green with a checkmark. After 1.5 seconds,
   names of correct contestants appear in a central popup for 2.5 seconds.
   A separate points-awarded popup follows for 2.5 seconds. Each eligible
   correct answer is scored once; wrong/pass/no entry earns zero.
5. Return to the regular game when the result sequence is complete.

Automated JavaScriptCore checks verify countdown, question hidden before start,
no answer timer, 20 contestants, auto reveal (including pass), early Host close,
family scoring, answer highlight markup, and ordered winner/points popup
timing. All other round transition checks also passed. No real TV/device
render or actual Firebase transaction was verified in this turn.
Only All Play is redesigned in this revision.
