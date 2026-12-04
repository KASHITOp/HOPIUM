# HOPIUM pre-registration, v1

HOPIUM is a research log, not advice. This file fixes, in advance, what would count as evidence that model v3 has an edge, when the test ends early, and what happens either way.

**This file is not edited after it is committed.** The git commit that adds it is stamped with OpenTimestamps (proof: `ml/ops/witness/prereg-v1.txt.ots`; the stamped text is in `ml/ops/witness/prereg-v1.txt`). Any later change is a new file with its own stamp, and no change applies to data that existed before that new file was stamped.

## What is tested

- Model: `v3-12h-logreg-20261104`, exactly as registered in `web/lib/registry.json` (artifact sha256 `54c2cd7e…5206`).
- Decision rule: dec-v3 with threshold 0.16. Grading: stored outcome per forecast, FLAT if |move| < 0.1%.
- Nothing about the model, threshold, features or grading changes during the test window.
- Window: forecasts whose reference close is at or after **2026-12-04 00:00 UTC** and before **2027-06-04 00:00 UTC**. The last forecasts are graded at 2027-06-04 11:00 UTC, so the final result is computed after 2027-06-04 12:00 UTC.
- Disclosure: this file was committed about 16 hours after the window opened. The forecasts already stored for those hours count. Leaving them out would itself be a choice made after seeing them.

## Success criteria (all six must pass on 2027-06-04)

"Forecast" means a stored UP or DOWN forecast in the window with a graded outcome. NO CALL hours are not forecasts for criteria 2 and 3. The costs used are 0.2% round-trip fees plus 0.1% round-trip slippage, so 0.3% is subtracted from every forecast's return.

1. **Sample size: at least 120 independent episodes.**
   - Episodes follow rule episode-v1, the same rule as on /receipts.
   - Count only episodes whose first forecast is in the window and graded (HIT, MISS or FLAT).
2. **Mean net per forecast is positive, with a 95% block-bootstrap lower bound above 0.**
   - Net per forecast is +move for UP and −move for DOWN, minus 0.3%.
   - The mean must be above 0.
   - The bootstrap is a moving block over calendar hours: 24h blocks, 2000 draws, seed 20261116. It is the same method as /receipts.
   - Its 2.5th percentile must also be above 0.
3. **It beats always-UP on net per forecast.**
   - always-UP takes a long position at exactly the same forecast times and coins, also minus 0.3%.
   - The model's mean net per forecast must be strictly greater than always-UP's.
4. **It beats buy-and-hold BTC on Sharpe.**
   - Strategy:
     - The paper portfolio from /portfolio: $1,000 in three sleeves, long/short, at reference closes.
     - It trades only window forecasts and uses the same 0.3% round-trip costs (0.2% fee plus 0.05% slippage per side).
     - Equity is read at each 00:00 UTC, realized at trade exits.
   - Buy-and-hold BTC: the stored BTC reference close at each 00:00 UTC.
   - Sharpe is the mean daily return divided by its standard deviation, times √365, with a risk-free rate of 0.
   - The strategy's Sharpe must be strictly greater. A strategy with zero variance fails.
5. **Maximum paper drawdown below 20%.**
   - This is the peak-to-trough fall of that paper portfolio's realized equity curve.
   - Trades are valued only at exit, so this understates drawdown inside a trade.
6. **Coverage of at least 98%.**
   - Coverage is published slots divided by settled scheduled slots in the window. It uses schedule sched-v1: 3 coins every hour, the same ledger as /coverage.
   - Missed slots are never backfilled.

## Early stop (2027-03-04)

The check is done once, after 2027-03-04 12:00 UTC. It uses the graded window forecasts with reference close before 2027-03-04 00:00 UTC.

If the 97.5th percentile (upper bound) of the block-bootstrap mean net per forecast is **below 0**, the test stops and counts as a **fail**. The bootstrap method is the one from criterion 2.

## What happens

**On fail, whether at the early stop or on 2027-06-04:**

- v3 is frozen. No retraining, no threshold change and no rule change. v3 is never re-tested on this window.
- A post-mortem is published in the repo and on the site. It shows every criterion's number, including the ones that passed.
- Any new model is a new version, with its own pre-registration that is committed and stamped before its window opens. v3's result is never re-evaluated, replaced or hidden.

**On pass:**

- The result is published with every number.
- v3 keeps running unchanged.
- The claim is limited to "v3 passed these six pre-registered criteria over this window." It is still a research log, not advice, and past results do not predict future ones.

**Either way:** the live progress toward each criterion is shown on the homepage. Those numbers are interim until the dates above.

## Clarification 1 (2026-12-04, not a change of criteria)

This section was appended after the v1 text above. The v1 text is byte-for-byte unchanged and can still be checked against its own stamp at commit faea64d. This clarification has its own stamp (`ml/ops/witness/prereg-v1-clarification-1.txt.ots`).

Criterion 1 counts episodes "whose first forecast is in the window". To make that explicit:

- An episode counts toward the test only if its **first** forecast's reference close is on or after **2026-12-04 00:00 UTC**.
- Episodes already open at the window start are excluded, even when window forecasts join them.
- Those joining forecasts still count individually toward criteria 2 to 5, because they are window forecasts.

When the window opened, three such episodes were open: E3866 (ETH UP, opened 2026-12-03 15:00 UTC), E3867 (SOL UP, 15:00) and E3871 (BTC UP, 16:00). The homepage shows how many episodes are excluded this way.
