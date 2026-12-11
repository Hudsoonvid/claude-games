# Elo Chess Sparring Bot

Single-file chess bot you can play in any browser. No network calls, everything is inside `index.html`.

- Slider from 400 to 3000 Elo (approximate, not calibrated against any rating pool)
- Under 1400: small built-in human-style engine that blunders on purpose
- 1400 and up: Stockfish 10 (asm.js build, GPLv3) with skill level scaled to the rating
- Works offline. To embed in Google Sites: Embed, then Embed code, paste the file contents.
