# Unified Test 06
Replace matching files in the existing integration-test folder ONLY. Open
tv-v06.html and refresh Host and phones (?v=06) after GitHub Pages deploys.
All screens should report 4.1-unified-test-06.

- Start Game goes straight to the first question (normal buzzer reading delay remains).
- All Play instructions: first occurrence only on the TV, three short rules;
  Host can explicitly show again before starting another manually chosen round.
- More Like This starts the next All Play question without instructions, retaining the selected points.
- All Play: question immediately, choices after 5 seconds, phones after another
  3 seconds. No visible countdown or entry deadline. All entries/pass or Host
  close automatically reveal the correct answer and highlight the correct option.
- After 2 seconds, the same centered Trivia result card displays winner name(s)
  and points together for 2.5 seconds.
- Regular Trivia and Family: red X after wrong/timeout; then the next eligible
  player's/family's announcement for 3 seconds before their full answer timer.
  No literal null on the Host timer.
- Mocked integration and scheduler tests passed. Real TV and phone rendering
  and Firebase synchronization require testing on the deployed build.
- Production game and permanent question history are unchanged.
