# Staging v21 — Family-only TV announcements and corrected build label

- Family Showdown TV announces **only the configured family name**, not the individual who tapped the buzzer, for both first and subsequent turns.
- First eligible turn: **[FAMILY] BUZZED FIRST**. After WRONG/timeout, next eligible family: **[FAMILY] — YOU’RE NEXT** for the existing 3-second announcement, then timer.
- Individual Trivia still announces the player, distinguishing **BUZZED FIRST** vs **YOU’RE NEXT**.
- Corrected the Host/TV build identifier left at v19 in the v20 source; this build now visibly identifies as **v21**, and all page asset cache keys use v21.
- Retains v20 question line spacing, centered point-value badge, preview behavior, and established timer/scoring logic.

JavaScript syntax and ZIP integrity verified; real-device gameplay needs testing.
