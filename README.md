# RouteLens

Two vans drive 58.85 km. One plan serves eight orders. The other serves nine.

In this fictional dispatch, orders `0012` and `12` go to the same point. Removing one changes the manifest without moving a single line on the map. An agent that checks only distance accepts a missed delivery.

Open [index.html](./index.html) locally and choose **Add order 12 and recheck**. Try **Just short** next. The saving rounds to 2.00% on a typical display, yet the route exceeds the allowed distance by 10 m. The viewer works offline with an embedded copy of the rules.

![The missed order highlighted on the two routes](./preview.png)

## Replay with Knolo

Use Node 22.12 or newer and npm. The install downloads the pinned dependencies. The replay runs locally in a fresh temporary directory and reads only the three supplied rule pages as build inputs.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
python3 -I -B crosscheck.py
```

The last command is an optional second calculation with integer square roots in Python 3.8+. The Node tests include exact equality at 2%, an invalid baseline, a repeated order across trips, an unknown visit and a change to two policy values.

| Plan | Served | Van loads | Distance | Decision |
| --- | ---: | ---: | ---: | --- |
| Missed order | 8/9 | 8 and 10 | 58.85 km | Hold under HD1 |
| Just short | 9/9 | 10 and 10 | 68.15 km | Hold under HD3 |
| Overload | 9/9 | 12 and 8 | 64.08 km | Hold under HD2 |
| Feasible | 9/9 | 10 and 10 | 58.85 km | Pass |

[replay.mjs](./replay.mjs) rebuilds and exports the image with `knolo-box`. It checks byte equality, the pin and the read policy. A read-only `@knolo/mcp` mount verifies the image and searches for `harbor dispatch release policy`. The three returned excerpts must match the rule pages. Their machine-readable lines supply the ID convention, vehicle limits, capacity, distance model and savings threshold. Missing or conflicting rules stop the run.

The CLI exports the fresh query receipt, verifies it against the local image and produces a citation. The replay checks the ordered object IDs and verifies the archived bundle again. Fresh receipt IDs and times vary. The receipt establishes retrieval integrity. The route decision depends on the manifest, the rules and the arithmetic. The receipt alone cannot establish that a parcel was delivered.

## Inspect the archived evidence

```sh
./node_modules/.bin/knolo receipt verify evidence/bundle.json --pack files.v5
./node_modules/.bin/knolo receipt cite evidence/bundle.json --pack files.v5
```

[Bundle](./evidence/bundle.json) · [Verify output](./evidence/verify.json) · [Cite output](./evidence/cite.json) · [Calculated decisions](./evidence/decisions.json)

```text
sha256     4535ceba125c98a7fed185e40a010dfb03ba81bdd79e22a8df5e22b1b863887d
stateRoot  sha256-d001a84c7dd9da93a05033c71499ca6e464c2e64f7c16329dba1ce3f130cabd9
```

## Bring another fictional plan

Use **Paste JSON** to try the example below. The proposed route is exactly 2% shorter. **Export report** saves both inputs, leg distances and any failed checks as JSON.

```json
{
  "depot": [0, 0],
  "orders": [["A", 1, 0, 1], ["B", 2, 0, 1], ["C", 49, 0, 1]],
  "baseline": [["B", "A", "C"]],
  "candidate": [["A", "B", "C"]]
}
```

Use 1–80 orders. Each row holds a distinct quoted ID, integer x and y within ±10000 and a positive integer load. IDs use 1–32 ASCII letters, digits, dots, underscores or hyphens. List up to two nonempty trips with up to ten units each. Omit the depot from trips. The checker adds it at both ends, rounds each Euclidean leg half up to 0.01 km and sums the hundredths. A valid baseline must have positive length. The test is `50 × candidate ≤ 49 × baseline`.

This exercise covers synthetic Cartesian routes. Real roads, time windows and optimality are outside the model. The viewer does no network I/O. An exported report includes the supplied data.

An AI coding agent produced and tested this original exercise, including the rule pages, fictional data and offline viewer. Released under [Apache-2.0](./LICENSE). The Knolo packages retain their respective licenses. See the upstream [pack guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [receipt guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md).
