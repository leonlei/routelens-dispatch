# Harbor dispatch · 2 of 3 · Which van can carry it?

Harbor dispatch release policy, edition 1. Fictional training data. Apache-2.0.

Rule HD2. Use at most two nonempty routes. Each route is a single van trip. A van leaves with every parcel assigned to that trip and makes no pickups or reloads. Sum the manifest loads for its stops, including co-located orders. A load of 10 units is allowed. A load above 10 blocks release even when the other van has room. This check applies equally to the baseline and the candidate.

HD2 check=load vehicles=2 capacity=10
