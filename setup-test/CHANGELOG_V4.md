# I KNOW THAT! — Staging v4 (homepage and player entry)

**Staging only. Do not replace live root files.**

Implemented:
- Two home choices: **TRIVIA GAME** and **FAMILY SHOWDOWN**, no subtitles. Logo/retro visual theme retained.
- Permanent **SCAN TO JOIN** QR on the homepage, pointing to `/I-Know-That-Game/setup-test/player.html`. The QR image is **staging-only** and must be recreated for the root player URL before production deployment.
- Trivia Game combines the original Next Gen and Old School text question pools (30 random IDs per game).
- Trivia Game accepts **one or more** active registered players. All active roster members eligible regardless of registered generation.

Not changed in this step:
- Family Showdown *still runs its legacy two-generation mechanics* under the updated title. Dynamic family-count/team buckets/30-second timer are not implemented yet.
- Visual-special integration, permanent used-question history, smart category/difficulty sequencing, scores/penalties, countdowns and buzzer integration are future work.
- Separate buzzer repository remains untouched.

Tests run: JavaScript syntax, package structure, home button wiring and references. No browser/Firebase multi-device verification yet.

Review v4 before updating `setup-test/` on GitHub.
