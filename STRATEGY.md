# Baloch Trader strategy rules
- Every pair scanned on 1, 2 and 5 minute timeframes.
- Signal when price rejects Fibonacci 0.78 level in HH/HL (up) or LH/LL (down) trend.
- Signal is sent on the timeframe where it formed: 1m -> 1 min trade, 2m -> 2 min, 5m -> 5 min.
- Chart and pair switch automatically to the signal pair and timeframe.
- Strong SNR level or past reaction at the level strengthens the signal.
- If a gap is open and may fill, wait (WATCH) instead of signal.
- Daily signal limit: 30 (final wording from owner pending).
