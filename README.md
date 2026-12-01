# DataEngine Demo

The X5 Task Atlas links each RoboDojo preset YAML to its rollout outcomes, timing, and synchronized head and wrist recordings. The earlier demo gallery and comparison plots are available at `archive.html`.

- `benchmark.json` contains the published task summaries and attempt ledger.
- `preset-summary.csv` contains comparable success, coverage, speed, and wrist-roll statistics per preset.
- `attempts.csv` contains the per-attempt statistics for analysis.
- `videos/` and `posters/` contain the browser-ready artifacts. New Pick recordings use the `x5-pick-refresh/<revision>/` subdirectory.
- `index.html` embeds the benchmark data to support browsing an offline checkout.

After regenerating the JSON and CSV from the native results, run `python3 scripts/embed_benchmark.py` and check synchronized playback and task selection in a browser. GitHub Pages publishes the root of `main`.

The public domain uses Cloudflare Rocket Loader. The atlas and archive entry scripts use `data-cfasync="false"` so the browser can initialize each page directly.

The SimBox cohort runs fixed seeds per YAML. Goal-success and execution-completion rates have separate denominators. Push-T replay reports its native pass count and quota skips separately. The site explains the render, capture, and attempt timing definitions.

The airborne handoff presets in **Pick & Transport** each show four randomized demonstrations and the original seed 42 key recording. The eight randomized examples cover eight distinct targets and three head camera heights. Each recording lists its measured goals, and the randomized examples show the sampled room light, finishes, and distractor count. The head and wrist clips are synchronized H.264 copies of native SimBox recordings. The Pick refresh reruns seeds 0–7 for the six affected Pick Up and Pick & Place presets. The SimBox totals use those updated results alongside the other original presets. Each refreshed preset links to the exact engine revision. The airborne demonstrations have their own run outcomes in `benchmark.json` under `study.pickRefresh.handoffs`.
