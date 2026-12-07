"""Build the Dual X5 recording catalog from the Demo's tracked history."""

import json
import re
import subprocess
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
ROBOT = "Dual ARX X5"
CAMERAS = {"Head": "Head camera", "Left wrist": "Left wrist", "Right wrist": "Right wrist"}
ARCHIVE_CAMERAS = {"head_cam": "Head camera", "left_wrist": "Left wrist", "right_wrist": "Right wrist"}
ARCHIVE_TASKS = {
    "left_to_right": "dual_x5_push_left_to_right",
    "right_to_left": "dual_x5_push_right_to_left",
    "pick_left_place_right": "dual_x5_pick_left_place_right",
    "pick_right_place_left": "dual_x5_pick_right_place_left",
    "press_button": "dual_x5_press_button",
    "swap_objects": "dual_x5_swap_objects",
}
COLLECTIONS = {
    "robodojo-full": "Fixed-seed benchmark",
    "x5-pick-refresh": "X5 rerun",
    "x5-handoff": "Earlier handoff",
    "x5-benchmark": "Earlier benchmark",
}
MEDIA_PATH = re.compile(r"(?:videos|posters)/(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_.-]+")


def git(*args):
    return subprocess.check_output(["git", *args], cwd=SITE, text=True)


def media_path(path):
    if not MEDIA_PATH.fullmatch(path):
        raise ValueError(f"Invalid recording path {path!r}")
    return path


def benchmark_record(task):
    return {
        "id": task["id"].replace("_", "-"),
        "robot": ROBOT,
        "title": task["title"],
        "label": task["variant"].removeprefix(f"{ROBOT} · "),
        "prompt": task["instruction"],
        "attempts": [],
    }


def attach_benchmark(record, current):
    name = record["id"].removeprefix("historical-").replace("-", "_")
    reference = name.startswith("archive_")
    task_id = ARCHIVE_TASKS.get(name.removeprefix("archive_")) if reference else name
    task = current.get(task_id)
    if task is None:
        record.pop("benchmark", None)
        return
    stats = task["stats"]
    if stats["metric"] == "execution_completion":
        passed, evaluated = stats["executionOnly"], stats["executionDenominator"]
    else:
        passed, evaluated = stats["goalVerified"], stats["successDenominator"]
    record["benchmark"] = {
        "task": task["id"],
        "metric": stats["metric"],
        "passed": passed,
        "evaluated": evaluated,
        "reference": reference,
    }


def collect_examples(current):
    if git("rev-parse", "--is-shallow-repository").strip() == "true":
        raise ValueError("Fetch the full Demo history before rebuilding the example catalog")
    records = {}
    heads = set()
    label_revisions = {}
    versions = git("log", "--first-parent", "--format=%H", "--", "benchmark.json").splitlines()
    for revision in versions:
        dataset = json.loads(git("show", f"{revision}:benchmark.json"))
        for task in dataset["tasks"]:
            if task["robot"] != ROBOT:
                continue
            task_id = task["id"]
            for attempt in task.get("attempts", []) + task.get("showcase", []):
                takes = attempt.get("videos")
                if not takes:
                    continue
                videos = {CAMERAS[video["label"]]: media_path(video["src"]) for video in takes}
                if set(videos) != set(CAMERAS.values()):
                    raise ValueError(f"Missing camera views for {task_id} in {revision}")
                head = videos["Head camera"]
                if head in heads:
                    continue
                heads.add(head)
                record = records.setdefault(task_id, benchmark_record(current.get(task_id, task)))
                if task_id in current:
                    record["benchmark_task"] = task_id
                collection = COLLECTIONS[head.split("/")[1]]
                if task.get("study") == "push_t":
                    take = f"Trial {attempt.get('ordinal', attempt.get('seed'))}"
                else:
                    take = f"Seed {attempt['seed']}"
                status = attempt["status"]
                if status == "accepted" and task.get("stats", {}).get("metric") == "execution_completion":
                    status = "completed"
                row = {
                    "recording_label": f"{take} · {collection}",
                    "status": status,
                    "instruction": attempt.get("instruction") or task["instruction"],
                    "template": task["source"],
                    "source_revision": task.get("sourceRevision") or dataset["study"].get("revision"),
                    "videos": videos,
                }
                if attempt.get("poster"):
                    row["poster"] = media_path(attempt["poster"])
                record["attempts"].append(row)
                label_revisions[head] = revision

    archive = json.loads((SITE / "episodes.json").read_text(encoding="utf-8"))
    for episode in archive:
        task = current[ARCHIVE_TASKS[episode["task"]]]
        videos = {ARCHIVE_CAMERAS[key]: media_path(path) for key, path in episode["videos"].items()}
        if set(videos) != set(ARCHIVE_CAMERAS.values()):
            raise ValueError(f"Missing archived camera views for {episode['id']}")
        head = videos["Head camera"]
        if head in heads:
            continue
        heads.add(head)
        key = f"archive-{episode['task']}"
        record = records.setdefault(
            key,
            {
                "id": key.replace("_", "-"),
                "robot": ROBOT,
                "title": task["title"],
                "label": "Earlier demos",
                "prompt": task["instruction"],
                "attempts": [],
            },
        )
        record["attempts"].append(
            {
                "recording_label": episode["slug"].replace("_", " "),
                "status": "recorded",
                "instruction": episode.get("instruction") or task["instruction"],
                "videos": videos,
                "poster": media_path(episode["poster"]),
            }
        )
    for record in records.values():
        attach_benchmark(record, current)
        labels = {}
        for attempt in record["attempts"]:
            labels.setdefault(attempt["recording_label"], []).append(attempt)
        for attempts in labels.values():
            for attempt in attempts:
                head = attempt["videos"]["Head camera"]
                if len(attempts) > 1 and head in label_revisions:
                    attempt["recording_label"] += f" · {label_revisions[head][:8]}"
    return sorted(records.values(), key=lambda record: (record["title"], record["label"], record["id"]))


def main():
    latest = json.loads((SITE / "benchmark.json").read_text(encoding="utf-8"))
    current = {task["id"]: task for task in latest["tasks"] if task["robot"] == ROBOT}
    data = collect_examples(current)
    html = SITE / "examples.html"
    marker = '<script id="pipeline-runs" type="application/json">'
    before, found, remainder = html.read_text(encoding="utf-8").partition(marker)
    _, closing, after = remainder.partition("</script>")
    if not (found and closing):
        raise ValueError("The examples data element is missing")
    encoded = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")).replace("<", "\\u003c")
    html.write_text(before + found + encoded + closing + after, encoding="utf-8")
    review_catalog = SITE / "historical-reviews.json"
    if review_catalog.is_file():
        reviews = json.loads(review_catalog.read_text(encoding="utf-8"))
        for record in reviews.values():
            attach_benchmark(record, current)
        review_catalog.write_text(
            json.dumps(reviews, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
    print(f"{sum(len(record['attempts']) for record in data)} recordings across {len(data)} tasks and variants")


if __name__ == "__main__":
    main()
