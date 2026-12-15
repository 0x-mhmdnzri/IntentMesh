# IntentMesh agent guide

## Start with Graphify

Use **only Graphify for initial project and file discovery**. Apply this rule to every skill and include it in any delegated research prompt.

1. From the repository root, if `graphify-out/graph.json` is missing, build it with `python -m graphify update .`.
2. Before listing project files, searching source or opening a file, run `python -m graphify query "<task-specific question>"`. Include known filenames or symbols. Reuse results for the same question.
3. Follow up with `python -m graphify explain "<symbol>"` for neighbors or `python -m graphify path "<A>" "<B>"` for relationships. Stop if the graph answers the question.
4. For verification or edits, read only the relevant lines at returned paths. If results are stale or empty, refresh once and retry with a narrower term. For unindexed files, use an exact user-supplied path or a reference from a located file after querying. If Graphify fails, report the blocker before switching discovery methods.
5. After code changes, refresh with `python -m graphify update .`.

## How to apply skills

On a fresh checkout, restore the marketplace skills pinned in `skills-lock.json` from the repository root. Run this once when a required skill is missing or the lockfile changes.

```sh
npx --yes skills@1.11.0 install --frozen-lockfile -a codex
```

Git tracks the local skills `hamkara-api-security` and `senior-git-flow` directly. Keep restored skills out of commits.

1. Check every entry below in order against the requested outcome. Continue to the end after a match. Include newly installed skills from the available skill catalog.
2. For each match or explicit request, open `.agents/skills/<name>/SKILL.md` once when its step is due. Substitute the exact checklist name. Follow its prerequisites and procedure, loading linked resources only when needed.
3. Apply matching skills one at a time. Pass the relevant paths, decisions and test results to the next step. Respect explicit mode triggers and authorization for delegation, external transfers and changes.
4. Verify the outcome. Report changes, evidence and unresolved issues briefly. Omit skipped skills and repeated logs.

For example, for an order hash bug, run `python -m graphify query "Where is order hashing implemented and tested?"`. Use the returned `hashOrder()` and `order.spec.ts` locations to trace the cause (16), reproduce it with a failing test (41), patch the cause (42), then rerun the affected tests and check the results (49–50).

## Ordered skill checklist

1. `using-superpowers` — Check workflow requirements
2. `diagnosing-superpowers` — Diagnose a failed agent session
3. `writing-skills` — Author or test skills
4. `ponytail` — Minimize code changes
5. `caveman` — Use requested terse replies
6. `ultracave` — Explicit ultra mode
7. `megacave` — Explicit Classical Chinese mode
8. `caveman-help` — Explain Caveman commands
9. `ponytail-help` — Explain Ponytail levels
10. `caveman-stats` — Report recorded session usage
11. `ponytail-gain` — Show published benchmark savings
12. `caveman-compress` — Compress requested memory files with backup
13. `caveman-explore` — Locate unfamiliar code
14. `receiving-code-review` — Validate incoming feedback
15. `investigate-first` — Rank ambiguous causes by evidence
16. `systematic-debugging` — Trace failures to root cause
17. `brainstorming` — Clarify new behavior and design
18. `lean-build` — Scope features around existing code
19. `senior-git-flow` — Plan Git operations and recovery
20. `writing-plans` — Break specifications into verifiable steps
21. `using-git-worktrees` — Isolate work when needed
22. `executing-plans` — Execute a plan inline
23. `dispatching-parallel-agents` — Distribute independent investigations
24. `subagent-driven-development` — Delegate implementation plan steps
25. `cavecrew` — Delegate bounded searches, edits or reviews
26. `archify-pr` — Explain a diff visually
27. `archify` — Create interactive diagrams
28. `design` — Select visual direction
29. `brand` — Apply identity and voice
30. `design-system` — Define tokens and components
31. `banner-design` — Create banners
32. `slides` — Build HTML presentations
33. `caveman-setup` — Configure requested Cloud instrumentation
34. `caveman-discover` — Identify and label LLM workflows
35. `caveman-evidence-review` — Inspect recorded costs and traces
36. `caveman-learn` — Apply approved learn-report fixes
37. `caveman-optimize` — Evaluate chosen candidates against baselines
38. `caveman-manage` — Manage authorized experiments
39. `migration` — Map compatibility and recovery before transitions
40. `safe-refactor` — Establish behavior checks before restructuring
41. `test-driven-development` — Demonstrate failing tests before implementation
42. `surgical-patch` — Fix the narrowest responsible layer
43. `hamkara-api-security` — Harden changed HamKara ASP.NET Core services only
44. `ponytail-debt` — Inventory shortcut comments
45. `ponytail-audit` — Audit the whole repository on request
46. `ponytail-review` — Review change quality and risks
47. `caveman-review` — Give concise, located findings
48. `requesting-code-review` — Seek review when appropriate
49. `verify-and-stop` — Check acceptance criteria without expanding scope
50. `verification-before-completion` — Verify claims with fresh results
51. `caveman-commit` — Draft concise Conventional Commit messages
52. `finishing-a-development-branch` — Integrate verified work

## Project checks

Keep uint256 as TypeScript `bigint`, SQL `numeric(78,0)` and JSON decimal strings. Differential-test order hashing and encoding against `@cowprotocol/contracts`. Append forward-only migrations to `src/persistence/migrations.ts`. Record known limits as `// shortcut: <limit>, <when to upgrade>`.

Start with affected tests. Full checks are `npm run typecheck`, `npm run lint`, `npm test` and `npm run test:e2e`.
