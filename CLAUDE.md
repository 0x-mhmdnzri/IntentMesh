# IntentMesh

NestJS 12 (ESM, Vitest) backend for a GPv2/CoW-style intent DEX aggregator. Read README.md for scope and decisions;
the design baseline is CoW-DEX-Technical-Design-FA.md (Persian).

## Working rules
- Skills live in `.agents/skills/` (superpowers, archify, ponytail, caveman, lean-build, migration, verify-and-stop...).
  Load only the one a task needs: `ponytail` + `lean-build` for features, `test-driven-development` for behavior,
  `migration` for schema, `systematic-debugging`/`investigate-first` for failures, `caveman-commit` for messages.
- uint256 values: bigint in TS, `numeric(78,0)` (`uint256` domain) in SQL, decimal strings in JSON. Never Number.
- Order hashing/encoding must stay differential-tested against `@cowprotocol/contracts`.
- Migrations are forward-only: append to `src/persistence/migrations.ts`, never edit an applied one.
- Mark known limits with `// shortcut: <limit>, <when to upgrade>`.
- Gates: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run test:e2e` (anvil + embedded Postgres, ~40s).
- graphify is installed as `python -m graphify` (not on PATH here). `graphify-out/` is gitignored: rebuild locally with `python -m graphify update .` (AST only, no LLM cost).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `python -m graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `python -m graphify path "<A>" "<B>"` for relationships and `python -m graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `python -m graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
