"use strict";

(() => {
  const repo = "https://huggingface.co/spaces/pufanyi/DataEngineDemo";
  const api = "https://huggingface.co/api/spaces/pufanyi/DataEngineDemo";
  const spaceSite = "https://pufanyi-dataenginedemo.static.hf.space/";
  const isSpace = location.hostname.endsWith(".hf.space");
  const isMirror = ["projects.pufanyi.com", "pufanyi.github.io"].includes(location.hostname);
  const isExamples = document.body.dataset.view === "examples";
  const runId = /^[a-z0-9-]+$/;
  const archivedVideo = /^videos\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.mp4$/;
  const archivedPoster = /^posters\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.jpg$/;
  const approvedCache = new Map();
  const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 2 });
  const benchmarkLabels = {
    goal_success: "Goal success",
    execution_completion: "Execution completion",
    official_reward: "Native reward pass rate",
  };
  let historicalReviewCatalog;
  const list = document.getElementById("runs");
  const detail = document.getElementById("run-detail");
  const query = document.getElementById("query");
  const refreshButton = document.getElementById("refresh");
  const syncStatus = document.getElementById("sync-status");
  const fullScreen = document.getElementById("full-screen");
  const filters = [...document.querySelectorAll("[data-filter]")];
  const params = new URLSearchParams(location.search);
  const requested = runId.test(params.get("run") || "") ? params.get("run") : null;
  const requestedPr = /^[1-9]\d*$/.test(params.get("pr") || "") ? Number(params.get("pr")) : null;
  const embedded = JSON.parse(document.getElementById("pipeline-runs").textContent);
  const badges = { pending: "Needs review", draft: "Uploading", published: "Published", local: "Local export", closed: "Closed", example: "Dual ARX X5" };
  const fallback = isExamples
    ? embedded.filter(record => record.robot === "Dual ARX X5").map(record => ({ id: record.id, status: "example", record }))
    : embedded.map(record => ({ id: record.id, status: isSpace || isMirror ? "published" : "local", record }));
  let published = fallback;
  let pending = [];
  let linkedReview = null;
  let selection = null;
  let episodeIndex = null;
  let filter = "all";
  let loading = false;
  let chooseInitialRun = !requested;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== null && text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function link(text, href, className, external = false) {
    const node = element("a", text, className);
    node.href = href;
    if (external) {
      node.target = "_blank";
      node.rel = "noopener";
    }
    return node;
  }

  function badge(text, variant) {
    return element("span", text, `status status-${variant}`);
  }

  function capitalize(value) {
    return value.replace(/[_-]+/g, " ").replace(/^\w/, character => character.toUpperCase());
  }

  function hasArchivedRecordings(run) {
    return run.status === "example" || run.record?.collection === "historical_examples";
  }

  function family(run) {
    if (hasArchivedRecordings(run)) return run.record.title;
    const templates = (run.record?.attempts || []).map(attempt => attempt.template.split("/").at(-2));
    const families = [...new Set(templates.filter(Boolean))].sort();
    return families.length ? families.map(capitalize).join(", ") : capitalize(run.id);
  }

  function runDate(run) {
    return run.record?.created_at || run.record?.date || run.date || "";
  }

  function dateLabel(value) {
    const date = new Date(value);
    if (!value || !Number.isFinite(date.getTime())) return "";
    return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
  }

  function timeLabel(seconds) {
    if (!Number.isFinite(seconds)) return "";
    const rounded = Math.round(seconds);
    const minutes = Math.floor(rounded / 60);
    return minutes ? `${minutes}m ${rounded % 60}s` : `${rounded}s`;
  }

  function sorted(runs) {
    return [...runs].sort((first, second) => runDate(second).localeCompare(runDate(first)) || second.id.localeCompare(first.id));
  }

  function allRuns() {
    if (isExamples) return fallback;
    return [...sorted(pending), ...sorted(published)];
  }

  function reviewUrl(run) {
    return `${repo}/discussions/${run.pr}`;
  }

  function dataUrl(run, file) {
    if (run.status === "local" || run.embedded) return `datasets/${run.id}/${file}`;
    const revision = run.pr ? encodeURIComponent(`refs/pr/${run.pr}`) : "main";
    return `${repo}/resolve/${revision}/datasets/${run.id}/${file}`;
  }

  function archiveMediaUrl(file) {
    return isMirror ? `${spaceSite}${file}` : file;
  }

  async function response(url) {
    const result = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000) });
    if (!result.ok) throw new Error(`HTTP ${result.status}`);
    return result;
  }

  async function getRun(run) {
    let record;
    if (run.id.startsWith("historical-")) {
      historicalReviewCatalog ??= response(isMirror ? `${spaceSite}historical-reviews.json` : "historical-reviews.json")
        .then(result => result.json())
        .catch(() => {
          historicalReviewCatalog = undefined;
          return {};
        });
      record = (await historicalReviewCatalog)[run.id];
    }
    record ??= await (await response(dataUrl(run, "run.json"))).json();
    if (record.robot !== "ARX X5" || record.id !== run.id) throw new Error("Invalid X5 run record");
    return { ...run, record };
  }

  async function getPublished() {
    let url = `${api}/tree/main/datasets`;
    const directories = [];
    while (url) {
      const page = await response(url);
      for (const entry of await page.json()) {
        const id = entry.path.split("/").at(-1);
        if (entry.type === "directory" && runId.test(id)) directories.push({ id, oid: entry.oid });
      }
      url = page.headers.get("Link")?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
    }
    const fetched = await Promise.allSettled(directories.map(async ({ id, oid }) => {
      if (approvedCache.get(id)?.oid === oid) return approvedCache.get(id).run;
      const run = await getRun({ id, status: "published" });
      approvedCache.set(id, { oid, run });
      return run;
    }));
    if (fetched.length && fetched.every(run => run.status === "rejected")) throw new Error("No published runs could be loaded");
    return fetched.flatMap((run, index) => run.status === "fulfilled"
      ? [run.value] : fallback.filter(entry => entry.id === directories[index].id));
  }

  async function getPending() {
    const reviews = [];
    let page = 0;
    while (true) {
      const data = await (await response(`${api}/discussions?type=pull_request&status=open&p=${page}`)).json();
      for (const item of data.discussions) {
        const id = item.title.match(/^\[dataset:([a-z0-9-]+)\]/)?.[1];
        if (!id || !item.isPullRequest || item.author?.name !== "pufanyi" || !["draft", "open"].includes(item.status)) continue;
        reviews.push({ id, pr: item.num, status: item.status === "open" ? "pending" : "draft", date: item.createdAt });
      }
      if (!data.discussions.length || data.start + data.discussions.length >= data.count) break;
      page += 1;
    }
    return Promise.all(reviews.map(run => getRun(run).catch(() => run)));
  }

  async function getLinkedReview() {
    if (!requested || !requestedPr || allRuns().some(run => run.id === requested)) return;
    try {
      const info = await (await response(`${api}/discussions/${requestedPr}`)).json();
      if (!info.isPullRequest || !info.title.startsWith(`[dataset:${requested}]`)) return;
      const statuses = { closed: "closed", draft: "draft", open: "pending" };
      const run = info.status === "merged"
        ? { id: requested, status: "published" }
        : { id: requested, status: statuses[info.status] || "closed", pr: requestedPr };
      linkedReview = await getRun(run).catch(() => run);
    } catch {
      // An invalid or unavailable share link leaves the run list usable.
    }
  }

  function visibleRuns() {
    const search = query.value.trim().toLocaleLowerCase();
    return allRuns().filter(run => {
      const filterMatches = filter === "all" || (filter === "pending" ? Boolean(run.pr) : run.status === "published");
      const text = [run.id, family(run), run.record?.label, run.record?.prompt].join(" ").toLocaleLowerCase();
      return filterMatches && text.includes(search);
    });
  }

  function drawList() {
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.runId : null;
    const counts = { all: pending.length + published.length, pending: pending.length, published: published.filter(run => run.status === "published").length };
    for (const button of filters) {
      button.querySelector("span").textContent = counts[button.dataset.filter];
      button.setAttribute("aria-pressed", String(filter === button.dataset.filter));
    }
    const rows = visibleRuns().map(run => {
      const button = element("button", null, "run-item");
      button.type = "button";
      button.dataset.runId = run.id;
      button.setAttribute("aria-current", String(run.id === selection?.id));
      const top = element("span", null, "run-item-top");
      top.append(element("span", family(run), "run-item-title"));
      if (run.record) {
        const rate = outcomeRate(run.record);
        const reference = run.record.benchmark?.reference;
        const total = rate && !reference
          ? rate.percentage
          : `${run.record.attempts.length} recordings`;
        const summary = element("span", total, "run-total");
        if (rate && !reference) summary.title = `${rate.label}: ${rate.value}`;
        top.append(summary);
      }
      button.append(top);
      if (run.record?.label) button.append(element("span", run.record.label, "run-item-subtitle"));
      if (!isExamples) {
        const bottom = element("span", null, "run-item-bottom");
        bottom.append(badge(badges[run.status], run.status), element("time", dateLabel(runDate(run))));
        button.append(bottom);
      }
      button.addEventListener("click", () => {
        chooseInitialRun = false;
        selectRun(run);
        list.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
        if (matchMedia("(max-width: 660px)").matches) detail.scrollIntoView({ block: "start" });
      });
      return button;
    });
    if (!rows.length) {
      const emptySearch = isExamples ? "No examples match your search." : "No runs match your search.";
      const message = query.value.trim() ? emptySearch : {
        all: isExamples ? "No examples are available." : "No runs are available yet.",
        pending: isSpace || isMirror ? "No runs awaiting review." : "Open the Space to browse pending reviews.",
        published: "No published runs are available.",
      }[filter];
      rows.push(element("p", message, "quiet-message"));
    }
    list.replaceChildren(...rows);
    if (focused) list.querySelector(`[data-run-id="${focused}"]`)?.focus({ preventScroll: true });
  }

  function updateLink(run) {
    if (!run || location.protocol === "file:") return;
    const url = new URL(location.href);
    url.searchParams.set("run", run.id);
    if (run.pr) url.searchParams.set("pr", run.pr);
    else url.searchParams.delete("pr");
    if (episodeIndex !== null) url.searchParams.set("attempt", episodeIndex);
    else url.searchParams.delete("attempt");
    if (url.href !== location.href) history.replaceState(null, "", url);
    fullScreen.href = url.href;
  }

  function measuredRate(label, passed, evaluated) {
    if (!Number.isInteger(passed) || !Number.isInteger(evaluated) || evaluated <= 0 || passed < 0 || passed > evaluated) return null;
    const percentage = percent.format(passed / evaluated);
    return { label, percentage, value: `${percentage} (${passed}/${evaluated})` };
  }

  function outcomeRate(record) {
    const benchmark = record.benchmark;
    if (benchmark) {
      const label = benchmarkLabels[benchmark.metric];
      const source = benchmark.reference ? "later benchmark" : "benchmark";
      return label ? measuredRate(`${label} · ${source}`, benchmark.passed, benchmark.evaluated) : null;
    }
    return measuredRate("Measured task success", record.physically_passed, record.physically_assessed)
      || measuredRate("Episode acceptance", record.accepted, record.scheduled);
  }

  function metrics(run) {
    const record = run.record;
    const archived = hasArchivedRecordings(run);
    const rate = outcomeRate(record);
    const values = [];
    if (archived && (!rate || record.benchmark?.reference)) {
      values.push(["Archive success rate", "Unavailable"]);
    }
    if (rate) values.push([rate.label, rate.value]);
    if (!archived && rate?.label !== "Episode acceptance") {
      values.push(["Accepted episodes", `${record.accepted} / ${record.scheduled}`]);
    }
    if (!archived) values.push(
      ["Authoring", timeLabel(record.authoring_wall_seconds)],
      ["Simulation + export", timeLabel(record.evaluation_wall_seconds)],
      ["Codex tokens", record.tokens ? ((record.tokens.input_tokens || 0) + (record.tokens.output_tokens || 0)).toLocaleString("en") : ""],
      ["Estimated model cost", Number.isFinite(record.estimated_api_standard_usd) ? `$${record.estimated_api_standard_usd.toFixed(2)}` : ""],
    );
    const group = element("dl", null, "metrics");
    for (const [label, value] of values) {
      if (!value) continue;
      const item = element("div", null, "metric");
      item.append(element("dt", label), element("dd", value));
      group.append(item);
    }
    return group;
  }

  function drawCameras(run, attempt) {
    const region = element("div", null, "recordings");
    const views = element("div", null, "cameras");
    const players = new Map();
    const archived = hasArchivedRecordings(run);
    const mediaPath = archived ? archivedVideo : /^videos\/[a-z0-9-]+\.mp4$/;
    const entries = Object.entries(attempt.videos || {})
      .filter(([, path]) => mediaPath.test(path))
      .sort(([first], [second]) => Number(second === "Head camera") - Number(first === "Head camera"));
    for (const [label, path] of entries) {
      const figure = element("figure", null, label === "Head camera" ? "camera camera-head" : "camera");
      const video = element("video");
      video.controls = true;
      video.muted = true;
      video.playsInline = true;
      video.preload = "metadata";
      if (label === "Head camera") {
        if (archived && archivedPoster.test(attempt.poster || "")) {
          video.poster = archiveMediaUrl(attempt.poster);
        } else if (run.record.preview && attempt === run.record.attempts.find(row => row.videos?.["Head camera"])) {
          video.poster = dataUrl(run, "preview.jpg");
        }
      }
      video.src = archived ? archiveMediaUrl(path) : dataUrl(run, path);
      video.setAttribute("aria-label", label);
      players.set(label, video);
      figure.append(element("figcaption", label), video);
      views.append(figure);
    }
    const head = players.get("Head camera");
    if (head && players.size > 1) {
      players.delete("Head camera");
      const wrists = [...players.values()];
      const playback = element("button", "Play all cameras", "button button-secondary");
      playback.type = "button";
      playback.addEventListener("click", () => {
        if (head.paused) head.play().catch(() => {});
        else head.pause();
      });
      const toolbar = element("div", null, "recording-toolbar");
      toolbar.append(playback);
      region.append(toolbar);
      for (const wrist of wrists) {
        wrist.controls = false;
        wrist.addEventListener("loadedmetadata", () => { wrist.currentTime = head.currentTime; });
      }
      const synchronize = () => {
        for (const wrist of wrists) if (wrist.readyState) wrist.currentTime = head.currentTime;
      };
      head.addEventListener("play", () => {
        playback.textContent = "Pause all cameras";
        synchronize();
        for (const wrist of wrists) wrist.play().catch(() => {});
      });
      head.addEventListener("pause", () => {
        playback.textContent = "Play all cameras";
        wrists.forEach(wrist => wrist.pause());
      });
      head.addEventListener("seeking", synchronize);
      head.addEventListener("ratechange", () => wrists.forEach(wrist => { wrist.playbackRate = head.playbackRate; }));
    }
    region.append(entries.length ? views : element("p", "No recordings for this seed.", "quiet-message"));
    return region;
  }

  function drawEpisodes(run) {
    const section = element("section", null, "episodes");
    const header = element("div", null, "episode-header");
    const archived = hasArchivedRecordings(run);
    header.append(element("h3", archived ? "Recordings" : "Episodes"));
    section.append(header);
    const attempts = run.record.attempts;
    if (!attempts.length) {
      section.append(element("p", "No seed results were recorded.", "quiet-message"));
      return section;
    }
    const picker = element("div", null, "seed-picker");
    section.append(picker);
    const preview = element("div");
    section.append(preview);
    const controls = [];
    let select = null;

    const drawAttempt = (index, write = true) => {
      episodeIndex = index;
      const attempt = attempts[index];
      for (const [position, button] of controls.entries()) button.setAttribute("aria-pressed", String(index === position));
      if (select) select.value = index;
      const summary = element("div", null, "episode-summary");
      const metadata = element("div", null, "episode-meta");
      const statusStyle = attempt.status === "accepted" ? "accepted" : ["completed", "recorded"].includes(attempt.status) ? "example" : "failed";
      metadata.append(badge(capitalize(attempt.status), statusStyle));
      if (attempt.checkpoint) metadata.append(element("span", capitalize(attempt.checkpoint)));
      if (attempt.failure_stage) metadata.append(element("span", `Stage: ${capitalize(attempt.failure_stage)}`));
      if (Number.isFinite(attempt.wall_seconds)) metadata.append(element("span", timeLabel(attempt.wall_seconds)));
      summary.append(metadata);
      if (attempt.instruction !== run.record.prompt) summary.append(element("p", attempt.instruction, "episode-instruction"));
      if (attempt.scene_appearance) {
        const appearance = element("dl", null, "scene-appearance");
        for (const [key, label] of Object.entries({ table: "Table finish", wall: "Wall finish", floor: "Floor finish", lighting: "Lighting" })) {
          if (!attempt.scene_appearance[key]) continue;
          const field = element("div");
          field.append(element("dt", label), element("dd", capitalize(attempt.scene_appearance[key])));
          appearance.append(field);
        }
        if (appearance.childElementCount) summary.append(appearance);
      }
      preview.replaceChildren(summary, drawCameras(run, attempt));
      if (attempt.template) {
        const info = element("details", null, "template-info");
        info.append(element("summary", "Template and source"));
        const template = element("p");
        template.append(element("code", attempt.template));
        info.append(template, element("p", `Revision ${attempt.source_revision || run.record.source_revision || "Unavailable"}`));
        preview.append(info);
      }
      if (write) {
        chooseInitialRun = false;
        updateLink(run);
      }
    };

    const showTemplate = !archived && new Set(attempts.map(row => row.template)).size > 1;
    if (archived || attempts.length > 12 || showTemplate) {
      const label = element("label", archived ? "Recording" : "Seed");
      select = element("select");
      select.id = "episode-select";
      label.htmlFor = select.id;
      attempts.forEach((attempt, index) => {
        const template = showTemplate ? ` · ${attempt.template.split("/").at(-1).replace(/\.ya?ml$/, "")}` : "";
        const title = archived ? attempt.recording_label : `Seed ${attempt.seed}`;
        const option = element("option", `${title} · ${capitalize(attempt.status)}${template}`);
        option.value = index;
        select.append(option);
      });
      select.addEventListener("change", () => drawAttempt(Number(select.value)));
      const field = element("div");
      field.append(label, select);
      header.append(field);
    } else {
      attempts.forEach((attempt, index) => {
        const button = element("button", null);
        button.type = "button";
        button.setAttribute("aria-label", `Seed ${attempt.seed}, ${capitalize(attempt.status)}`);
        const marker = element("span", "●", `seed-marker ${attempt.status === "accepted" ? "accepted" : "failed"}`);
        marker.setAttribute("aria-hidden", "true");
        button.append(marker, document.createTextNode(`Seed ${attempt.seed}`));
        button.addEventListener("click", () => drawAttempt(index));
        controls.push(button);
        picker.append(button);
      });
    }
    drawAttempt(episodeIndex, false);
    return section;
  }

  function drawDetail(run) {
    if (!run) {
      detail.replaceChildren(element("p", "Select a run to review its results.", "quiet-message"));
      return;
    }
    const overview = element("div", null, "run-overview");
    const header = element("div", null, "overview-top");
    const context = element("div", null, "run-context");
    context.append(badge(badges[run.status], run.status), element("time", dateLabel(runDate(run))));
    if (run.record?.model) context.append(element("span", run.record.model, "model"));
    const actions = element("div", null, "run-actions");
    actions.append(link(isExamples ? "Examples ↑" : "Runs ↑", "#datasets", "button button-secondary back-to-runs"));
    const benchmarkTask = run.record?.benchmark?.task || run.record?.benchmark_task;
    if (benchmarkTask) {
      actions.append(link("Benchmark details", `atlas.html?task=${encodeURIComponent(benchmarkTask)}#catalog`, "button button-secondary"));
    }
    if (isExamples && run.record && !run.record.benchmark_task) {
      actions.append(link("Archive", "archive.html", "button button-secondary"));
    }
    if (!isExamples && run.record) {
      actions.append(link("Run JSON", dataUrl(run, "run.json"), "button button-secondary", isSpace));
    }
    if (run.pr) {
      const ready = run.status === "pending" && run.record;
      actions.append(link(ready ? "Review & approve ↗" : "Open pull request ↗", reviewUrl(run), ready ? "button button-primary" : "button button-secondary", true));
    }
    header.append(context, actions);
    overview.append(header, element("h2", family(run)));
    if (run.record?.label) overview.append(element("p", run.record.label, "run-variant"));
    if (run.record) {
      overview.append(element("p", run.record.prompt, "run-prompt"));
      overview.append(metrics(run));
      detail.replaceChildren(overview, drawEpisodes(run));
    } else {
      const message = run.status === "draft" ? "Waiting for the Pipeline to finish uploading this run." : "Preview is temporarily unavailable.";
      detail.replaceChildren(overview, element("p", message, "quiet-message"));
    }
  }

  function selectRun(run, index = null, write = true) {
    selection = run;
    const attempts = run?.record?.attempts || [];
    const accepted = attempts.findIndex(attempt => attempt.status === "accepted");
    episodeIndex = attempts.length ? (index !== null && attempts[index] ? index : Math.max(0, accepted)) : null;
    // Draw the picker after setting the initial episode, so video elements mount only once.
    drawDetail(run);
    drawList();
    if (write) updateLink(run);
  }

  async function refresh() {
    if (loading) return;
    if (!isSpace && !isMirror) {
      syncStatus.textContent = "Local snapshot";
      return;
    }
    loading = true;
    refreshButton.disabled = true;
    syncStatus.textContent = "Syncing with Hugging Face…";
    try {
      const results = await Promise.allSettled([getPending(), getPublished()]);
      if (results[0].status === "fulfilled") pending = results[0].value;
      if (results[1].status === "fulfilled") published = results[1].value;
      if (!selection || selection.id === requested) await getLinkedReview();
      const runs = allRuns();
      const target = chooseInitialRun ? runs[0] : runs.find(run => run.id === (selection?.id || requested)) || linkedReview || runs[0];
      chooseInitialRun = false;
      const changed = target?.id !== selection?.id || target?.status !== selection?.status
        || Boolean(target?.record) !== Boolean(selection?.record);
      if (changed) {
        const shared = target?.id === requested && /^\d+$/.test(params.get("attempt") || "") ? Number(params.get("attempt")) : null;
        selectRun(target, target?.id === selection?.id ? episodeIndex : shared);
      } else {
        drawList();
      }
      syncStatus.textContent = results.every(result => result.status === "fulfilled")
        ? `Synced ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
        : "Sync incomplete · showing available runs";
    } finally {
      refreshButton.disabled = false;
      loading = false;
    }
  }

  for (const run of fallback) run.embedded = true;
  const initial = fallback.find(run => run.id === requested) || (isExamples || !requested ? fallback[0] : null);
  const initialIndex = /^\d+$/.test(params.get("attempt") || "") ? Number(params.get("attempt")) : null;
  selectRun(initial, initialIndex, false);
  query.addEventListener("input", drawList);
  for (const button of filters) {
    button.addEventListener("click", () => {
      chooseInitialRun = false;
      filter = button.dataset.filter;
      const visible = visibleRuns();
      if (visible.length && !visible.some(run => run.id === selection?.id)) selectRun(visible[0]);
      else drawList();
    });
  }
  fullScreen.hidden = window.self === window.top;
  fullScreen.href = location.href;
  if (isExamples) {
    const count = fallback.reduce((sum, run) => sum + run.record.attempts.length, 0);
    document.getElementById("example-count").textContent = `${count} recordings across ${fallback.length} tasks and variants`;
  } else {
    refreshButton.addEventListener("click", refresh);
    if (!isSpace && !isMirror) refreshButton.hidden = true;
    refresh();
    if (isSpace || isMirror) {
      window.addEventListener("focus", refresh);
      window.setInterval(() => { if (!document.hidden) refresh(); }, 45000);
    }
  }
})();
