# Graph health

- JSON structure, unique node IDs, link and hyperedge endpoints, and file coverage: **PASS**.
- Current Source anchors for the two new server files: **PASS**. The RAW resource store imports the publication module, and the FARAZ and calendar clients import the provider fetch module.
- AST inputs with graph output: 242/243. The Cooking catalog was mapped separately by top-level keys and left unstamped for AST.
- Raw Graphify AST produced 768 dangling edge references, 600 repeated ordered endpoint pairs, and 1 self loop(s). Unresolved endpoint IDs were annotated, and distinct same-pair evidence was carried into the export. These are extraction limitations.
- Integrated extraction: 0 missing endpoint fields, 0 dangling endpoint references, 0 repeated ordered pairs, 1 self loop(s). Confidence counts: {'AMBIGUOUS': 767, 'EXTRACTED': 8738, 'INFERRED': 779}.
- Static local links pointing to a missing target: 0. See the machine-readable [health data](graph-health.json) for exact source paths and lines.
- Application runtime, RAW correctness, and trading semantics: **NOT RUN**.
