"""CP417-B02 candidate audit scanner; requires a verified local Git checkout.
Never import or execute a production module. Historical exactness is a hard gate.
"""
import argparse
import ast
import hashlib
import json
from pathlib import Path
import runpy
import subprocess

PINS = {
    "466eb875070f02cd0dbfb105033422bbe2fd8c70": "7b28fa7e93c8980c082cb277fb75556959b1abcf",
    "c99b4c957e932d9ee70c492ca03ce80711447fc1": "e1e65ba960c5f726f9a05e2ab89e4457b65e5735",
    "eb43ea730e82f4002ab51b214a7775b8afd4d160": "3e6da13e76e98781fa8def8a1d8a5eebfcd53986",
}
TREES = {
    "466eb875070f02cd0dbfb105033422bbe2fd8c70": "7264d58a7ec20ed66dc4520c19d935d29a6f55c1",
    "c99b4c957e932d9ee70c492ca03ce80711447fc1": "9e1ede6672cd5daf2bf099361c17b4a723fd21cc",
    "eb43ea730e82f4002ab51b214a7775b8afd4d160": "0d76b3b551c30ee4798839cc84634d4712cbd965",
}
OLD = next(iter(PINS))
BRIDGE = "engine/bridge/trading_pipeline.py"
SCANNER = "663c9bbb6b0087a5447ace692bb34da7551f490f"
CANONICAL = "0f0ac9496634808eb76847494cdedcf71dc2dae0"
CATEGORIES = ("branches", "comparisons", "arithmetic", "calls", "accesses", "effects", "exits")


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def blob_id(data):
    return hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()


def read_path(repo, commit, path):
    identity = git(repo, "rev-parse", f"{commit}:{path}").decode().strip()
    data = git(repo, "cat-file", "blob", identity)
    if blob_id(data) != identity:
        raise ValueError(f"Git blob mismatch: {path}")
    return data


def provider_candidates(repo, commit, tree):
    paths = set(git(repo, "ls-tree", "-r", "--name-only", "-z", commit).decode().split("\0"))
    external = {}
    for node in ast.walk(tree):
        if not isinstance(node, ast.ImportFrom) or node.level or not node.module:
            continue
        module = node.module
        path = (module.replace(".", "/") if module.startswith("engine.") else f"engine/pipeline/{module}") + ".py"
        if path not in paths:
            continue
        defs = ast.parse(read_path(repo, commit, path), filename=path).body
        selected = external.setdefault(module, {})
        for alias in node.names:
            matches = [d for d in defs if isinstance(d, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and d.name == alias.name]
            if len(matches) == 1:
                d = matches[0]
                selected[alias.asname or alias.name] = f"{path}:{d.lineno}:{d.col_offset}:{d.name}"
    return external


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path)
    parser.add_argument("scanner", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if blob_id(args.scanner.read_bytes()) != SCANNER:
        raise ValueError("Pinned recovery scanner required")
    scan = runpy.run_path(str(args.scanner))["scan"]
    env = scan.__globals__
    env["ALLOWED"].update("DictComp Starred SetComp Assert Div FloorDiv".split())
    env["MUT"].add("reset")
    env["IO"].update(("perf_counter", "exec_module", "spec_from_file_location"))
    canonical_bytes = git(args.repo, "cat-file", "blob", CANONICAL)
    if blob_id(canonical_bytes) != CANONICAL:
        raise ValueError("Historical canonical blob mismatch")
    canonical = json.loads(canonical_bytes)
    args.output.mkdir(parents=True, exist_ok=True)
    for commit, expected in PINS.items():
        if git(args.repo, "rev-parse", f"{commit}^{{tree}}").decode().strip() != TREES[commit]:
            raise ValueError(f"Pinned tree mismatch: {commit}")
        source = read_path(args.repo, commit, BRIDGE)
        if blob_id(source) != expected:
            raise ValueError(f"Pinned Bridge mismatch: {commit}")
        tree = ast.parse(source, filename=BRIDGE)
        env["BASE"] = commit
        env["EXTERNAL"] = provider_candidates(args.repo, commit, tree)
        report = scan(BRIDGE, source)
        if report != scan(BRIDGE, source):
            raise ValueError("Nondeterministic scan")
        if commit == OLD:
            mismatches = [k for k in ("nodes", "scope_records", *CATEGORIES) if report[k] != canonical[k]]
            if mismatches:
                raise ValueError(f"Historical exactness gate failed: {mismatches}")
        (args.output / f"bridge_{commit}.candidate.json").write_text(json.dumps(report, sort_keys=True, ensure_ascii=True, separators=(",", ":")), encoding="utf-8")
    print("Candidate inventories generated; W1/Additional and semantic gates remain independent.")


if __name__ == "__main__":
    main()
