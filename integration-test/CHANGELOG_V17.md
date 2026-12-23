# Staging v17 — Late arrival / QR join

- Host can select **SHOW JOIN QR CODE** in active game. The question and scores stay in the saved Firestore session; the TV displays the registration QR.
- Game is paused while joining. On resume, all relevant answer deadlines and the one-time opening countdown are shifted forward by actual paused time. A waiting buzz round is cancelled, then reopened with the standard reading period on resume.
- In Trivia Game, newly registered players are added with a zero score and eligibility beginning the following question. Existing scores and question order are unchanged.
- In Family Showdown, Host assigns late arrivals to an existing team; team score preserved and new player eligible from the following question.
- Resume button keeps the same game, question index, answer state, and scores. No new game is started by late join.
- Leave existing Game modes, scoring, buzz/order, timing rules, and TV UI otherwise unchanged.

**Testing note:** source syntax and ZIP integrity checked, but real-device and Firestore tests require Host, TV, and phones. v16 is the last device-confirmed baseline.
