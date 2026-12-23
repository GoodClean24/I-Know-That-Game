# v11 checks

Automated: `node --check` for app.js, buzzer-bridge.js and buzzer-timing.js; HTML script/config inclusion check; staging ZIP integrity check. Browser/network/real-phone tests NOT run in this environment.

Real-device tests required: single phone registration -> READY; Host sees eligible count; Host OPEN PHONE BUZZERS -> phone waits ~5 sec -> GO; tap -> auto-select correct name and 15-sec timer; two phones + family mapping -> correct family and 30-sec discussion; wrong -> next buzzer round; Host fallback buttons; hidden/backgrounded phone remains ineligible; phone refresh/recalibrate; TV remains synchronized; abort round handling.
