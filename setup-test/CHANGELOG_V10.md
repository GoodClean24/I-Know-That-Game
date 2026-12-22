# Staging v10 — Host score overrides + anchored TV scoreboard

- Host now has **± ADJUST SCORES** on the question screen in Trivia Game and Family Showdown.
- Select any player/family. Apply **+1**, **−1**, or directly **SET SCORE** to any whole number in the accepted range.
- Changes persist with the current game state, sync to TV, and can be reversed using the existing **UNDO** button.
- Last 100 manual corrections also remain in `state.scoreAdjustments` (timestamp, target ID/name, old/new totals); corrections do not touch question, game mode, roster, or active timer.
- Stabilizes TV scoreboard container placement during question/hint/answer timer stages.
- Phone buzzer system remains **unintegrated**, pending validation of frozen A5.9 accuracy tests and RTDB rules before joining it to Firestore game scoring.
- No edits made to the root/live GitHub Pages game or deployed Firebase rules.
