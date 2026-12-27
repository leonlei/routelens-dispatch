# Harbor dispatch · 1 of 3 · Who is owed a delivery?

Harbor dispatch release policy, edition 1. Fictional training data. Apache-2.0.

Rule HD1. A run must serve each manifest order exactly once across all vans. Enforce case-sensitive string IDs with no trimming or number conversion. Two orders may have identical coordinates. No trip can substitute one order for another, even at the same doorstep. An unknown, missing or repeated ID blocks release. Validate the baseline too. A broken baseline cannot support a savings claim.

HD1 check=manifest occurrence=once identity=exact
