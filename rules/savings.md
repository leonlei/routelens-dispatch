# Harbor dispatch · 3 of 3 · How much shorter is the trip?

Harbor dispatch release policy, edition 1. Fictional training data. Apache-2.0.

Rule HD3. Add the depot before and after each route. On this synthetic grid one unit is one kilometre. Use Euclidean distance. Round each leg to the nearest 0.01 km, half up. Sum integer hundredths over all routes. A valid baseline must have positive length B. A feasible candidate of length C passes only when 10000 times (B minus C) is at least 200 times B. This is a 2% minimum. Never compare rounded display percentages. Shorter distance cannot waive the manifest or van checks.

HD3 check=distance returns=yes metric=euclidean scale=100 minBps=200
