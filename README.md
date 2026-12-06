---
title: DataEngine Demo
emoji: 🤖
colorFrom: green
colorTo: gray
sdk: static
app_file: index.html
---

# DataEngine Demo

The RoboDojo Task Atlas covers every SimBox preset in DataEngine's RoboDojo task directory. Each entry links to its source YAML and shows the seed outcomes, timing, and available synchronized camera recordings. The earlier demo gallery and comparison plots are available at `archive.html`.

Generated X5 datasets appear on the [Space homepage](https://pufanyi-dataenginedemo.static.hf.space/). The prompt pipeline bundles each run under `datasets/<run-id>/` and opens a pull request on the Space. Open **Pending review** to inspect seed outcomes, instructions and camera recordings. Select **Review & approve**, then merge the pull request on Hugging Face to publish the dataset. Public Space pull requests are visible through their review links. The published gallery groups runs by preset family and lists the latest result first.

- `benchmark.json` contains the published task summaries and attempt ledger.
- `preset-summary.csv` contains comparable success, coverage, speed, and wrist-roll statistics per preset.
- `attempts.csv` contains the per-attempt statistics for analysis.
- `coverage.csv` lists every YAML and its coverage in the previous Atlas.
- `videos/robodojo-full/` and `posters/robodojo-full/` contain selected recordings from the latest rerun. The ledger reports every fixed seed.
- `index.html` embeds the benchmark data to support browsing an offline checkout.

After regenerating the JSON and CSV from the native results, run `python3 scripts/embed_benchmark.py` and check synchronized playback and task selection in a browser. GitHub Pages publishes the root of `main`.

The public domain uses Cloudflare Rocket Loader. The atlas and archive entry scripts use `data-cfasync="false"` so the browser can initialize each page directly.

The SimBox X5 cohort uses seeds 0–7 for each preset. Each preset records its authored YAML digest and source revision. Goal success and execution completion have separate denominators. Push-T replay reports its native pass count and quota skips.

The airborne handoff presets both have fixed-seed outcomes. The rerun uses the original seed IDs and target assets and reports the baseline beside each direction. Initial target positions differ by more than 1 cm in 10 of the 16 handoff trials. Earlier randomized demonstrations and the original seed 42 recordings remain available under **Earlier recordings**. The browser copies use H.264 with a shared frame count and frame rate across views.
