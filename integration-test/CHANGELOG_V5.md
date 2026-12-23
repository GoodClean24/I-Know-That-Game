# Staging v5 — Family Showdown setup

## Changes
- Family Showdown Host setup accepts a configurable number of families (2–100) and editable family names.
- Registered players appear in an unassigned pool. Use a dropdown beside each name to assign, move, or unassign them. Two populated families are required to begin.
- Removed Next Gen/Old School generation selector on the player join page; retained legacy field in Firebase solely for compatibility with existing roster format.
- Showdown now displays dynamic family scoreboards on Host and TV, and correctly selects the winner among any number of families.
- Temporary manual family-claim controls: Host selects whichever family buzzed. A correct answer is +1; a wrong answer is −1 and another unattempted family may answer. Only one attempt per family per question; PASS reveals answer without extra score change.
- Existing question bank retained, but regular Showdown scoring changed to constant 1 point.
- Legacy specials menu hidden for Showdown because the old special modes are still hard-coded for two teams. They require a later redesign.

## Not yet included
- Phone buzzer integration and automatic buzz order.
- 30-second family discussion timer and +5 seconds for each hint. These require the next buzzer/gameplay step.
- Persistent question history, larger category/era-spanning question bank, and intelligent sequencing.

## Installation
Replace the contents of the existing `/setup-test/` folder with the ZIP contents. Do not modify the live root game files.
The Host/TV/player permanent staging URLs remain unchanged. Keep all nested assets intact.

## Checks
`node --check app.js` successful; static ZIP checks performed. Browser/Firebase end-to-end gameplay not yet verified. Test with temporary players first.
