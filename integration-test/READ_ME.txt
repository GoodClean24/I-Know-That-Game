I KNOW THAT! — PHRASE REVEAL TEST 01
This is a complete isolated test folder, not a production release.
Unzip and upload the phrase-test folder into the existing integration-test folder.
Do NOT replace setup-test or any live game files.
The test uses its own Firestore game/roster and RTDB buzzer namespace.
No real-game question history is read or written.

After GitHub Pages deploys:
Host: https://goodclean24.github.io/I-Know-That-Game/integration-test/phrase-test/index.html
TV: https://goodclean24.github.io/I-Know-That-Game/integration-test/phrase-test/tv.html
Phone: https://goodclean24.github.io/I-Know-That-Game/integration-test/phrase-test/player.html

1. Join phones, select Trivia or Family Showdown, then start game.
2. Resolve the first regular question (PASS is fine).
3. Choose Question Type > Phrase Reveal > CHOOSE.
4. OPEN BUZZERS; first phone to buzz gets the alphabet.
5. Select O for the first puzzle. All O positions should reveal. Solve verbally.
6. Mark CORRECT (3 points) or WRONG (0 deduction).
7. MORE LIKE THIS starts a different phrase; CHOOSE QUESTION TYPE > Regular Trivia returns to trivia.

Mocked controller tests passed both game types. A real Firebase/phone test is still required.
Six previously working demo phrases included. Other special rounds are disabled in this test menu.
