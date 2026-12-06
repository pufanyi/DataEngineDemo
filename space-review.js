"use strict";

(() => {
  const hub = "https://huggingface.co";
  const space = "pufanyi/DataEngineDemo";
  const api = `${hub}/api/spaces/${space}`;
  const repository = `${hub}/spaces/${space}`;
  const validId = /^[a-z0-9-]+$/;
  const queue = document.getElementById("review-queue");
  const detail = document.getElementById("review-detail");

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function link(label, href, className) {
    const element = node("a", label, className);
    element.href = href;
    return element;
  }

  function dataUrl(id, filename, pr) {
    const revision = pr ? encodeURIComponent(`refs/pr/${pr}`) : "main";
    return `${repository}/resolve/${revision}/datasets/${id}/${filename}`;
  }

  function detailUrl(id, pr) {
    const query = new URLSearchParams({ run: id });
    if (pr) query.set("pr", pr);
    return `review.html?${query}`;
  }

  async function getJson(url) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return response.json();
  }

  async function getRun(id, pr) {
    const run = await getJson(dataUrl(id, "run.json", pr));
    if (run.id !== id || run.robot !== "ARX X5") throw new Error("Unknown X5 dataset");
    return run;
  }

  function families(run) {
    return [...new Set(run.attempts.map(row => row.template.split("/").at(-2)).filter(Boolean))].sort();
  }

  function title(run) {
    const names = families(run).map(name => name.replace(/[_-]/g, " "));
    const value = names.join(", ");
    return value ? value[0].toUpperCase() + value.slice(1) : "Generated dataset";
  }

  function results(run) {
    return `${run.accepted}/${run.scheduled} accepted`;
  }

  async function pendingRuns() {
    const rows = [];
    let page = 0;
    while (true) {
      const result = await getJson(`${api}/discussions?type=pull_request&status=open&p=${page}`);
      for (const item of result.discussions) {
        const id = item.title.match(/^\[dataset:([a-z0-9-]+)\]/)?.[1];
        if (id && item.isPullRequest && item.status === "open") rows.push({ id, pr: item.num });
      }
      if (!result.discussions.length || result.start + result.discussions.length >= result.count) return rows;
      page += 1;
    }
  }

  async function renderQueue() {
    try {
      const reviews = await pendingRuns();
      const rows = await Promise.all(reviews.map(async ({ id, pr }) => {
        const row = node("article", null, "review-row");
        const content = node("div");
        try {
          const run = await getRun(id, pr);
          content.append(node("h3", title(run)), node("p", `${results(run)} · ${run.date}`));
        } catch {
          content.append(node("h3", id));
        }
        const actions = node("div", null, "review-actions");
        actions.append(
          link("Preview run", detailUrl(id, pr), "secondary"),
          link("Review & approve", `${repository}/discussions/${pr}`, "secondary"),
        );
        row.append(content, actions);
        return row;
      }));
      queue.replaceChildren(...(rows.length ? rows : [node("p", "No datasets waiting for review.", "empty")]));
    } catch {
      queue.replaceChildren(node("p", "The review queue is unavailable. Open Review history to check pending pull requests.", "empty"));
    }
  }

  async function approvedDirectories() {
    const paths = [];
    let url = `${api}/tree/main/datasets`;
    while (url) {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the published dataset index");
      for (const item of await response.json()) {
        const id = item.path.split("/").at(-1);
        if (item.type === "directory" && validId.test(id)) paths.push(id);
      }
      url = response.headers.get("Link")?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
    }
    return paths;
  }

  async function renderApproved() {
    const grid = document.querySelector("#datasets .dataset-grid");
    try {
      const ids = await approvedDirectories();
      const runs = (await Promise.allSettled(ids.map(id => getRun(id))))
        .filter(result => result.status === "fulfilled")
        .map(result => result.value)
        .sort((a, b) => (b.created_at || b.date).localeCompare(a.created_at || a.date) || b.id.localeCompare(a.id));
      if (runs.length !== ids.length) return;
      const groups = new Map();
      for (const run of runs) {
        const key = families(run).join(",") || run.prompt;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(run);
      }
      const cards = [];
      for (const [run, ...earlier] of groups.values()) {
        const card = node("article", null, "dataset-card");
        if (run.preview) {
          const preview = link(null, detailUrl(run.id), "dataset-preview");
          preview.setAttribute("aria-label", `View ${title(run)}`);
          const image = node("img");
          image.src = dataUrl(run.id, "preview.jpg");
          image.alt = "";
          image.loading = "lazy";
          preview.append(image);
          card.append(preview);
        }
        const body = node("div", null, "dataset-card-body");
        const heading = node("h3");
        heading.append(link(title(run), detailUrl(run.id)));
        const result = node("div", null, "dataset-result");
        result.append(node("strong", results(run)), link("View latest run →", detailUrl(run.id)));
        body.append(
          node("p", [run.label, run.date].filter(Boolean).join(" · "), "dataset-meta"),
          heading, node("p", run.prompt, "dataset-instruction"), result,
        );
        if (earlier.length) {
          const history = node("details");
          const list = node("ul");
          for (const old of earlier) {
            const row = node("li");
            row.append(link(old.label || old.date, detailUrl(old.id)), node("span", results(old)));
            list.append(row);
          }
          history.append(node("summary", `Earlier runs (${earlier.length})`), list);
          body.append(history);
        }
        card.append(body);
        cards.push(card);
      }
      if (cards.length) grid.replaceChildren(...cards);
    } catch {
      // The embedded homepage cards are still available if the Hub API is offline.
    }
  }

  async function renderDetail() {
    const query = new URLSearchParams(window.location.search);
    const id = query.get("run") || "";
    const pr = query.get("pr");
    if (!validId.test(id) || (pr !== null && !/^[1-9]\d*$/.test(pr))) {
      detail.replaceChildren(node("p", "Dataset not found."));
      return;
    }
    try {
      const discussion = pr ? await getJson(`${api}/discussions/${pr}`) : null;
      const published = !pr || discussion.status === "merged";
      const run = await getRun(id, published ? null : pr);
      const actions = node("div", null, "review-actions");
      if (pr) {
        const label = discussion.status === "open" ? "Review & approve on Hugging Face" : "Review history on Hugging Face";
        actions.append(link(label, `${repository}/discussions/${pr}`, "secondary"));
      }
      actions.append(link("Run data (JSON)", dataUrl(id, "run.json", published ? null : pr)));
      const metrics = node("dl");
      const stats = [
        ["Accepted", results(run)],
        ["Simulation and export", `${(run.evaluation_wall_seconds / 60).toFixed(1)} min`],
      ];
      if (Number.isFinite(run.authoring_wall_seconds)) stats.push(["Authoring", `${(run.authoring_wall_seconds / 60).toFixed(1)} min`]);
      if (run.tokens) stats.push(["Codex tokens", ((run.tokens.input_tokens || 0) + (run.tokens.output_tokens || 0)).toLocaleString()]);
      if (Number.isFinite(run.estimated_api_standard_usd)) stats.push(["Estimated model cost", `$${run.estimated_api_standard_usd.toFixed(2)}`]);
      for (const [label, value] of stats) {
        const metric = node("div");
        metric.append(node("dt", label), node("dd", value));
        metrics.append(metric);
      }
      detail.replaceChildren(
        node("p", [published ? "Published" : discussion.status === "open" ? "Pending review" : discussion.status, run.label, run.date].filter(Boolean).join(" · "), "dataset-meta"),
        node("h1", title(run)), node("p", run.prompt, "dataset-prompt"), metrics, actions,
      );
      let first = true;
      for (const row of run.attempts) {
        const entry = node("article");
        entry.append(node("h2", `Seed ${row.seed} · ${row.status.replace(/_/g, " ")}`), node("p", row.instruction));
        if (row.checkpoint) entry.append(node("p", `Checkpoint ${row.checkpoint.replace(/_/g, " ")}`, "dataset-meta"));
        const views = node("div", null, "dataset-views");
        for (const [label, path] of Object.entries(row.videos || {})) {
          if (!/^videos\/[a-z0-9-]+\.mp4$/.test(path)) continue;
          const figure = node("figure");
          const video = node("video");
          video.controls = true;
          video.playsInline = true;
          video.preload = "none";
          video.src = dataUrl(id, path, published ? null : pr);
          video.setAttribute("aria-label", label);
          figure.append(video, node("figcaption", label));
          views.append(figure);
        }
        if (views.childElementCount) {
          const recordings = node("details");
          recordings.open = first;
          first = false;
          recordings.append(node("summary", "Camera recordings"), views);
          entry.append(recordings);
        }
        detail.append(entry);
      }
    } catch {
      detail.replaceChildren(node("p", "Dataset preview is unavailable."), link("Open the Space", repository));
      if (pr) detail.append(link("Open the pull request", `${repository}/discussions/${pr}`));
    }
  }

  if (detail) {
    renderDetail();
  } else if (queue && window.location.hostname.endsWith(".hf.space")) {
    document.getElementById("space-link").hidden = true;
    document.getElementById("review-link").hidden = false;
    document.getElementById("pending-review").hidden = false;
    renderQueue();
    renderApproved();
    window.setInterval(renderQueue, 45000);
    window.addEventListener("pageshow", event => {
      if (event.persisted) {
        renderQueue();
        renderApproved();
      }
    });
  }
})();
