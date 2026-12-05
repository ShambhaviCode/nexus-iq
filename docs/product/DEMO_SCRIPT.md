# Three-minute demo script

Setup (before the demo): run the stack (`bash infrastructure/scripts/dev-stack.sh start`), register an account, open **Data → Load demo dataset** and wait for "Completed". Optionally set `ANTHROPIC_API_KEY` to show live AI answers.

| Time | Screen | Say / do |
|---|---|---|
| 0:00 | **Overview** | "Nexus IQ turns raw match data into evidence a coaching staff can trust. This workspace holds 142 games — flagged **DEMO DATA** because they're synthetic, between fictional teams. Every number you'll see shows how many games it's based on." Point at data coverage (draft 100%, timelines 96%). |
| 0:25 | **Opponents → Aurora Wolves** | "Here's an opponent profile. Win rate 51%, but they lead by **+1,086 gold at 15** — an early-game team." Point to *Standout tendencies*: first tower 85%. Hover a metric's ⓘ: metric id, version, sample size, coverage. Note the **Low sample** chips: "the system tells you when not to trust a number." |
| 0:55 | **Gold & tempo tab** | Gold-difference curve with its 95% confidence band; phase cards (early/mid/late) with their exact definitions. |
| 1:10 | **Macro analytics** | Compare Aurora Wolves vs Nightjar Collective: overlaid gold curves, objective timing ranges, head-to-head metric table and direct meetings. |
| 1:30 | **Match detail** (click a meeting) | Gold timeline, D3 event timeline (kills, towers, dragons by side), full 20-step draft, scoreboard, and provenance: provider, external id, import file. |
| 1:50 | **Draft studio** | Pick teams, BO3, **Hard Fearless**. Click champions through the draft — the engine enforces order and uniqueness. Complete game 1, start game 2: game-1 picks are now **locked** (amber lock + reason). Opponent intel panel shows their comfort picks (lime dots). Save the scenario. |
| 2:20 | **AI coach** | Ask "What should we ban against Aurora Wolves?" with the saved scenario as context. Show findings citing **E-numbered evidence**, click a chip to see the metric, its n and source matches; confidence is computed by the server from that evidence, not by the model. *(Without an API key the page states the coach is unavailable — it never fakes an answer.)* |
| 2:45 | **Reports** | Generate a scouting report for Aurora Wolves → print-ready document, every section sourced, DEMO badge carried through. "Print / Save as PDF" for the staff meeting. |
| 3:00 | Close | "Deterministic analytics, explicit uncertainty, evidence-grounded AI — and full provenance from the import file to the recommendation." |
