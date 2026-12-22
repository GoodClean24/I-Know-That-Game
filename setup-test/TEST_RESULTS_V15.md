# V15 technical checks

- JavaScript parsing: `node --check app.js`, `buzzer-bridge.js`, `buzzer-timing.js` — passed.
- ZIP integrity: `ZipFile.testzip()` — passed.
- New lobby phase is reachable from setup and START GAME action is routed to the existing 10-second opening countdown.
- Manual Host buzz controls remain behind a collapsed HOST OVERRIDE; scoring is tied to the adjudicated player/team.
- Bug fix: after a wrong Trivia answer, release `activePlayer` so automatic advancement can select the next buzzer in the queue.
- TV `<script>` and CSS cache query versions updated to v15 (previous tv.html reused v10 URLs).
- Real-time Firestore and Firebase Realtime Database behavior, sound, 2+ phone buzz accuracy, TV timer transition, and score synchronization are **not** verified in the local environment. Require user testing in `setup-test` before approval.
