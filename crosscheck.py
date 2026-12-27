"""Replay the printed examples independently. Run with python3 -I -B crosscheck.py."""
from collections import Counter
import json
from math import isqrt
from pathlib import Path

base = Path(__file__).resolve().parent
manifest = json.loads((base / "dispatch.json").read_text())
depot = manifest["depot"]
points = {key: (x, y) for key, x, y, _ in manifest["orders"]}
weight = {key: w for key, _, _, w in manifest["orders"]}
archived = json.loads((base / "evidence/decisions.json").read_text())["decisions"]


def require(condition, label):
    if not condition:
        raise ValueError(label)


def length(plan):
    result = 0
    for van in plan:
        path = [depot] + [points[k] for k in van] + [depot]
        for (a, b), (x, y) in zip(path, path[1:]):
            sq = (a - x)**2 + (b - y)**2
            # Floor twice the distance in centi-km, then round half up.
            result += (isqrt(sq * 40000) + 1) // 2
    return result


def inspect(plan):
    visits = Counter(k for van in plan for k in van)
    loads = [sum(weight[k] for k in van) for van in plan]
    failed = []
    if visits != Counter(points.keys()):
        failed.append("HD1")
    if len(plan) > 2 or any(w > 10 or w < 1 for w in loads):
        failed.append("HD2")
    return length(plan), loads, len(visits), failed


require(len(points) == len(manifest["orders"]), "Duplicate order")
b, _, _, problems = inspect(manifest["baseline"])
require(b > 0 and not problems, "Invalid baseline")
require(archived.keys() == manifest["plans"].keys(), "Wrong fixture")
for name, routes in manifest["plans"].items():
    c, loads, orders, failed = inspect(routes)
    if 50 * c > 49 * b:
        failed.append("HD3")
    row = archived[name]
    expected = dict(baseline=b, candidate=c, ceiling=(49*b)//50, loads=loads,
                    orders=orders, ok=not failed, margin=200*(49*b-50*c))
    for attr, value in expected.items():
        require(row[attr] == value, (name, attr))
    require(failed == [i["rule"] for i in row["issues"]], name)
    print(f"{name:10s} {b/100:.2f} -> {c/100:.2f} km  "
          f"{100*(b-c)/b:.9f}%  {orders} orders  {loads}  {failed or 'PASS'}")
