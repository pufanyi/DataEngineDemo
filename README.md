---
title: DataEngine Agent Pipeline
emoji: 🤖
colorFrom: green
colorTo: gray
sdk: static
app_file: index.html
fullWidth: true
header: mini
short_description: Review and publish generated X5 datasets
---

# DataEngine Agent Pipeline

The [Pipeline runs workspace](https://pufanyi-dataenginedemo.static.hf.space/) shows pending and published X5 runs. Select a run and a seed to inspect the instruction, outcomes, timings, token usage, and camera recordings on one page. Use **Review & approve** on a pending run and merge its Hugging Face pull request to publish it. The queue lists dataset PRs submitted by the Space owner. Public Space pull requests are visible through their review links.

The prompt pipeline writes the run files under `datasets/<run-id>/`. It refreshes the embedded `pipeline-runs` snapshot in `index.html` for local browsing and opens a dataset pull request on the Space. Published runs and the review queue refresh directly from the Hub.

- [Dual X5 examples](https://pufanyi-dataenginedemo.static.hf.space/examples.html) lists recordings from the current benchmark, its earlier revisions, and the original demo archive. The example catalog includes only Dual ARX X5 rigs and keeps the recorded outcome of each episode. From a checkout with the Demo's Git history, run `python3 scripts/embed_examples.py` to rebuild it. Upload referenced historical media to the Space at the paths in the catalog before deploying the examples page.
- `atlas.html` contains the X5 benchmark and its offline data snapshot. The earlier recordings and comparison plots are in `archive.html`.
- `benchmark.json` contains the published task summaries and attempt ledger.
- `preset-summary.csv` contains comparable success, coverage, speed, and wrist-roll statistics per preset.
- `attempts.csv` contains the per-attempt statistics for analysis.
- `coverage.csv` lists every YAML and its coverage in the previous Atlas.
- `videos/robodojo-full/` and `posters/robodojo-full/` contain selected recordings from the latest rerun. The ledger reports every fixed seed.

After regenerating the JSON and CSV from the native results, run `python3 scripts/embed_benchmark.py` and check synchronized playback and task selection in a browser. GitHub Pages publishes the root of `main`.

The public domain uses Cloudflare Rocket Loader. The atlas and archive entry scripts use `data-cfasync="false"` so the browser can initialize each page directly.

The SimBox X5 cohort uses seeds 0–7 for each preset. Each preset records its authored YAML digest and source revision. Goal success and execution completion have separate denominators. Push-T replay reports its native pass count and quota skips.

The airborne handoff presets both have fixed-seed outcomes. The rerun uses the original seed IDs and target assets and reports the baseline beside each direction. Initial target positions differ by more than 1 cm in 10 of the 16 handoff trials. Earlier randomized demonstrations and the original seed 42 recordings remain available under **Earlier recordings**. The browser copies use H.264 with a shared frame count and frame rate across views.
