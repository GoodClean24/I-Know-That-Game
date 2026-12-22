# v12 — Phone buzzer visibility repair

- Fixes phone showing only ✓ YOU ARE PLAYING with no buzzer: player buzzer now fills the viewport immediately after Firestore registration confirms PLAYING.
- EDIT PLAYER returns to registration; OPEN MY BUZZER reopens the buzzer without re-registering.
- Keeps buzzer state/calibration messages visible (READY, SYNCING, or error) so registration is not mistaken for connectivity.
- **No change to A5.9 timing engine or adjudication logic.** Host OPEN PHONE BUZZERS is still manual in this targeted visibility test.
- **Host 0 ready / 0 connected remains a separate possible RTDB connectivity/rules issue**; do not claim fixed unless actual phone testing succeeds.
- Retains manual Host selection/score backups.
- Stage under setup-test; do not replace live root.
