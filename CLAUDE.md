## Project

An interactive night-sky visualizer: TypeScript/Three.js frontend (`apps/web`) over a Rust/WASM astronomy engine (`crates/sky_engine_core`, bindings in `crates/sky_engine`). See [README.md](README.md) and [docs/COMPLETED_FEATURES.md](docs/COMPLETED_FEATURES.md).

## Commands

```bash
pnpm build:wasm                 # build the WASM module (required before dev/build; test:unit is wasm-free by design)
pnpm typecheck                  # web type-check
pnpm test:unit                  # web unit tests (vitest)
pnpm build                      # production build
cargo test -p sky_engine_core   # Rust engine suites (unit + golden + Horizons accuracy)
```

## Gotchas

- **Web unit tests must stay WASM-free.** The CI geometry job never builds WASM; a test that transitively imports `apps/web/src/engine.ts` fails CI with "Cannot find module './wasm/sky_engine'" even if it passes locally against a stale build. Put shared constants in WASM-free modules (see `apps/web/src/satellites-config.ts`).
- **`crates/sky_engine_core/tests/golden_positions.rs` is bit-exact per platform** (macOS/Apple Silicon values differ 1–2 ULP from Linux libm), so it runs on a dedicated `rust-golden-test` CI job pinned to a macOS Apple Silicon runner (`macos-15`) — NOT on the Linux `rust-test` job — and must be regenerated on macOS/Apple Silicon when engine positions legitimately change (follow the regeneration procedure documented in that file). Do not add tolerances to it.
- **Merging PRs**: use `./.loom/scripts/merge-pr.sh <PR>` (never `gh pr merge`). GitHub auto-merge is disabled on this repo, and `--auto` does not need it: `merge-pr.sh <PR> --auto` waits for the head's checks to settle (up to `LOOM_AUTO_MERGE_TIMEOUT`, default 600s; exit 5 on timeout), re-validates, then merges in-process. Plain `merge-pr.sh <PR>` after CI is green also works.
- **Render-on-demand**: the renderer skips frames when nothing changed. New per-frame code must not allocate or force continuous re-renders; follow existing patterns in `apps/web/src/animation-loop.ts` and `renderer/layers/earth.ts`.
- **Satellite ephemeris** auto-refreshes weekly via `.github/workflows/refresh-satellite-ephemeris.yml`, which also builds and redeploys the site (a data commit alone never reaches production; setup/recovery in `scripts/README.md`). The ISS window is capped at 14 days because Horizons' predicted trajectory degrades with forecast horizon; Horizons only carries the ISS ~30 days out and the generation script clamps to it.
- **`sky_engine` pass-prediction tests use a pinned fixture, not the live ephemeris.** `find_passes_matches_legacy_scan` (and the other `engine_with_iss()` tests) read `crates/sky_engine/tests/fixtures/iss_ephemeris_fixture.bin` (a fixed 2026-01-17 3-day window), NOT `apps/web/public/data/iss_ephemeris.bin`. Coupling the test to the live file made it fail on clean checkouts because the weekly refresh slides the window and the "first 48 h contains a dark-sky pass" invariant drifts. Treat the fixture like `golden_positions.rs`: pinned on purpose, regenerate consciously (procedure in the doc comment at the fixture's `ISS_EPHEMERIS_PATH` in `crates/sky_engine/src/lib.rs`). `cargo test -p sky_engine` runs natively (rlib, no wasm) and is part of the CI `rust-test` job.
- **The SGP4 cross-check owns a second, separately pinned fixture pair.** `crates/sky_engine/tests/sgp4_cross_check.rs` validates the Horizons pipeline against independent SGP4 propagation using `iss_tle_sgp4_check.tle` + `iss_ephemeris_sgp4_check_fixture.bin` (both 2026-07-29). Those two must always be captured *together* — the tolerance assumes the TLE epoch sits inside the ephemeris window, and a fresh TLE paired with a stale window silently inflates the deltas. `sgp4`/`erfa` are `[dev-dependencies]` on purpose so `pnpm build:wasm` never links them. Regeneration procedure is in that file's doc comment.

<!-- BEGIN REPO-SKILLS -->
This repository has [Repo Skills](https://github.com/2AMLogic/repo) v0.27.3 installed —
general repository hygiene and environment commands invoked as `/repo:<command>`. Run
`/repo:help` for the command list, or see `.claude/skills/repo/SKILL.md` for the full
guide. Hygiene commands apply safe, reversible fixes by default and report each
change; run with `--ask` to review first, and `--prune` to allow irreversible
removals. Managed by `install.sh` — edit outside the markers only.
<!-- END REPO-SKILLS -->

<!-- BEGIN LOOM ORCHESTRATION -->
This repository uses [Loom](https://github.com/2AMLogic/loom) for AI-powered development orchestration — see the Loom repository for the full guide (roles, labels, worktrees, configuration). When installed, Loom also writes a locally-substituted copy of that guide to `.loom/CLAUDE.md`.

Work is coordinated through `loom:` labels on issues and pull requests, and the same roles run either under `loom-daemon` or by hand in an attended session — daemon mode is optional. Create the labels once with `.loom/scripts/sync-labels.sh` (an install ships `.github/labels.yml` but does not create the labels on the forge). A pull request ready for review carries `loom:review-requested`; Judge reviews it and applies `loom:pr` (approved) or `loom:changes-requested`; Doctor fixes a `loom:changes-requested` pull request and returns it to `loom:review-requested`. Only a `loom:pr` pull request gets merged, and always via this repo's merge script (`.loom/scripts/merge-pr.sh`) — never a raw forge merge command such as `gh pr merge`. Full state machine: `.loom/docs/label-state-machine.md`.
<!-- END LOOM ORCHESTRATION -->
