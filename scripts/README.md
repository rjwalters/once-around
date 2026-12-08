# `scripts/`

Data-pipeline and engine-support tooling. None of it is part of the web app's
build — nothing here is imported by `apps/web` or the Rust crates at build time.

The scripts in this directory have **very different lifecycles**: some run on a
CI cron, some are run by hand only when new videos are published, and some are
frozen one-time bootstrap tooling kept only so the catalog could be rebuilt from
scratch. The narrative explanation of those four lifecycle buckets lives in the
top-level [`README.md` → Project Structure](../README.md#project-structure) and
is the single source of truth for *why* each bucket exists — this file is only
the flat per-script reference (what each script does, what invokes it, what it
reads and writes), grouped in the same bucket order for scannability.

## On-demand catalog pipeline

Run manually when new videos are published on the channel. No schedule, no CI
job — dormant between runs.

| Script | Invoked by | Reads | Writes |
|---|---|---|---|
| [`get_transcripts.sh`](get_transcripts.sh) | manual (needs `yt-dlp`) | `data/videos_clean.json` | `data/subtitles/<videoId>.en.vtt` |
| [`scrape_transcripts.js`](scrape_transcripts.js) | manual (needs Playwright; fallback when `yt-dlp` has no captions) | `data/videos_clean.json` | `data/transcripts_progress.json`, `data/videos_with_transcripts.json` (both untracked scratch output) |
| [`build_catalog.js`](build_catalog.js) | manual | `data/videos_clean.json` | catalog JSON to stdout (merged by hand into `data/catalog.json`) |
| [`generate-videos-json.js`](generate-videos-json.js) | manual | `data/once_around_catalog.json`, `data/final_placements.json` | `apps/web/public/videos.json` (the file the running app loads) |
| [`generate_table.js`](generate_table.js) | manual | `data/catalog.json`, `data/subtitles/` (filenames only, to set the `hasTranscript` flag) | `data/catalog.csv` (human-readable review table) + the same rows as JSON to stdout; progress line to stderr |

Catalog changes themselves are applied by **hand-editing**
`data/videos_clean.json`, `data/catalog.json`, `data/once_around_catalog.json`,
and `data/final_placements.json`, then re-running
`generate-videos-json.js` and `generate_table.js`.

### Refresh the channel inventory

From the repository root, capture the current video listing and compare by ID
(titles can change and different uploads can share a title):

```sh
yt-dlp --flat-playlist --dump-single-json \
  'https://www.youtube.com/channel/UCXxPOVkemZxa9BKkfSgJKDg/videos' \
  > /tmp/once-around-channel.json
node <<'JS'
const fs = require('fs');
const known = new Set(require('./data/videos_clean.json').map(v => v.videoId));
const channel = JSON.parse(fs.readFileSync('/tmp/once-around-channel.json', 'utf8'));
const added = channel.entries.filter(v => !known.has(v.id));
console.log(JSON.stringify(added.map(v => ({
  title: v.title, videoId: v.id, url: `https://www.youtube.com/watch?v=${v.id}`,
  availability: v.availability,
})), null, 2));
JS
```

Review each new ID before merging it into the four sources above. Use individual
`yt-dlp --skip-download --dump-single-json '<video-url>'` metadata and, when
needed, `--write-auto-subs --sub-langs en --sub-format vtt` to verify identities.
Do not infer positions for conceptual/class videos or discard channel-listed
members-only entries. Record coordinate sources, frame/epoch, and any parent-body
approximation. Moving objects without a runtime model should stay unplaced with
null app-catalog fallback coordinates. Preserve existing curated records; do not
redirect the review-table JSON over `once_around_catalog.json` or rerun the frozen
bootstrap chain.

Regenerate just the two routine outputs:

```sh
node scripts/generate-videos-json.js
node scripts/generate_table.js > /tmp/once-around-review.json
```

The [2026-09-22 sync record](../data/channel-sync-2026-09-22.md) documents the
verified channel, new IDs, coordinate sources, and placement limitations.
The [2026-11-28 sync record](../data/channel-sync-2026-11-28.md) covers the
following 15 videos.

## Scheduled data refreshes

The two generators GitHub Actions runs on a cron.

| Script | Invoked by | Reads | Writes |
|---|---|---|---|
| [`generate_satellite_ephemeris.py`](generate_satellite_ephemeris.py) | CI cron — [`refresh-satellite-ephemeris.yml`](../.github/workflows/refresh-satellite-ephemeris.yml), weekly (Mon 06:00 UTC), commits directly and deploys to Cloudflare Pages | NASA Horizons API | `apps/web/public/data/iss_ephemeris.bin`, `apps/web/public/data/hubble_ephemeris.bin` (explicit `--output`; see note below) |
| [`generate_minor_body_elements.py`](generate_minor_body_elements.py) | CI cron — [`refresh-minor-body-elements.yml`](../.github/workflows/refresh-minor-body-elements.yml), quarterly (1 Jan/Apr/Jul/Oct), **opens a PR** rather than committing | JPL Horizons API, current constants in `crates/sky_engine_core/src/minor_bodies.rs` | rewrites the osculating-element `const` blocks in [`crates/sky_engine_core/src/minor_bodies.rs`](../crates/sky_engine_core/src/minor_bodies.rs) in place |

> **Note on the satellite output path.** `generate_satellite_ephemeris.py`
> defaults to `--output data/<satellite>_ephemeris.bin` (repo root), but the
> workflow always passes an explicit path under `apps/web/public/data/`. Always
> pass `--output` when running it by hand — see the orphaned root-level file
> flagged in [`data/README.md`](../data/README.md).

The quarterly refresh opens a PR because two checked-in fixtures pinned by the
rewritten constants cannot be regenerated on a Linux CI runner — a maintainer
has to re-run `fetch_horizons_reference.py` and regenerate
`crates/sky_engine_core/tests/golden_positions.rs` on macOS/Apple Silicon. The
workflow's PR body spells out the required steps.

### Satellite ephemeris validation

`generate_satellite_ephemeris.py` fails closed (issue #147). It rejects a
Horizons response that is missing the `$$SOE`/`$$EOE` markers, contains any row
that does not parse to finite JD/X/Y/Z values, has duplicate or decreasing
timestamps, deviates from the requested cadence (tolerance `1e-6` day, which
absorbs Horizons' 9-decimal JD rounding), or does not cover the whole effective
window. The effective window is the requested one, or — when Horizons reports
that its predicted trajectory ends earlier — the window clamped to the day
before that cutoff; the clamped end and the actual first/last coverage are
printed. Output is staged to a temporary file beside `--output`, read back and
re-checked (exact size `4 + 32 * count`, at least 2 samples, finite, strictly
increasing), and only then moved into place with `os.replace`. Any failure exits
non-zero and leaves the previous binary byte-identical, so the refresh workflow
stops before committing or deploying. The Rust reader
(`SatelliteEphemeris::from_binary`) independently rejects the same defects with
an error rather than a WASM trap. Tests:
`python3 scripts/test_generate_satellite_ephemeris.py` (stdlib-only,
network-free; runs in CI).

### Satellite deployment setup and recovery

The refresh must deploy as well as commit: production is a Wrangler-uploaded
Cloudflare Pages site. In October 2026 the weekly data commits succeeded, but
production kept serving the September 21 bundle, whose ISS window ended October
5 at 00:00 UTC (October 4 in Pacific time). The workflow now builds the WASM and
web app, deploys to `once-around` on the production `main` branch, and checks that
both public binaries match the refreshed files byte for byte. Deployment runs
in the same workflow because commits made with `GITHUB_TOKEN` do not trigger
another push workflow.

Configure these GitHub repository secrets before the first automated deployment:

- `CLOUDFLARE_API_TOKEN`: a token with **Account / Cloudflare Pages / Edit**
  permission scoped to the account hosting `once-around`.
- `CLOUDFLARE_ACCOUNT_ID`: that Cloudflare account's ID.

Use `gh secret set CLOUDFLARE_API_TOKEN` and
`gh secret set CLOUDFLARE_ACCOUNT_ID` to enter them interactively, or use the
repository's Actions secrets settings. See
[Cloudflare's CI setup](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/).
Local `wrangler login` credentials are separate from these CI secrets.

To recover a failed refresh or deployment, run
`gh workflow run refresh-satellite-ephemeris.yml --ref main`. Deployment is
attempted even if regeneration produces unchanged files. Missing credentials
or a public-file mismatch fails the workflow rather than reporting a successful
refresh while production stays stale. Manual runs on other branches are skipped.
For an immediate local recovery, regenerate both binaries with explicit
`--output apps/web/public/data/<satellite>_ephemeris.bin` and current start/end
dates (14 days for ISS, 45 for Hubble), then run `pnpm deploy:all` after
`pnpm --filter once-around-web exec wrangler login` if needed. On operator
machines, the chezmoi-managed `~/.cloudflare/rjwalters/pages-rjwalters.env` can
instead be sourced with `set -a; source <path>; set +a` to pin the correct
account. CI uses its own token, recorded in
`~/.cloudflare/rjwalters/gha-once-around-deploy.env` and the Cloudflare token
inventory in the `2am` repository, so it can be revoked independently.

## Engine-support tooling

Run by hand when the data or fixtures they feed need to change.

| Script | Invoked by | Reads | Writes |
|---|---|---|---|
| [`preprocess_stars/`](preprocess_stars/) — `--tiered` mode (Rust workspace member: `Cargo.toml` + `src/main.rs`) | manual — `cargo run -p preprocess_stars -- data/stars/bsc5.dat apps/web/public/data/stars/ --tiered` | `data/stars/bsc5.dat` only | exactly three magnitude-tiered binaries into the output *directory*: `apps/web/public/data/stars/bsc5-tier1.bin` (mag < 3.0), `bsc5-tier2.bin` (3.0 ≤ mag < 5.0), `bsc5-tier3.bin` (5.0 ≤ mag ≤ 6.5) |
| [`preprocess_stars/`](preprocess_stars/) — `--hr-list` mode (same binary, separate run) | manual — `cargo run -p preprocess_stars -- data/stars/bsc5.dat apps/web/public/data/stars/constellation-stars.bin --hr-list <comma-separated HR ids>` | `data/stars/bsc5.dat` only; the HR ids are a **command-line argument**, not a file | `apps/web/public/data/stars/constellation-stars.bin` (one file) |
| [`fetch_horizons_reference.py`](fetch_horizons_reference.py) | manual (a maintainer re-runs it per quarterly refresh PR) | JPL Horizons API | `crates/sky_engine_core/tests/data/horizons_reference.csv`, the checked-in fixture that keeps [`crates/sky_engine_core/tests/horizons_accuracy.rs`](../crates/sky_engine_core/tests/horizons_accuracy.rs) offline |
| [`fetch_observed_reference.py`](fetch_observed_reference.py) | manual (re-run consciously when the pinned observed-position fixture must change) | JPL Horizons API (apparent AIRLESS topocentric az/el plus astrometric RA/Dec; 9 bodies × 2 epochs × 3 sites) | `crates/sky_engine/tests/fixtures/observed_horizons.csv`, consumed offline by [`crates/sky_engine/tests/observed_positions.rs`](../crates/sky_engine/tests/observed_positions.rs) and `apps/web/src/geometry/__tests__/precession.test.ts` |
| [`plate_solve_sky_image.py`](plate_solve_sky_image.py) | manual, when adding a telescope image to the sky gallery (e.g. a new Roman/JWST release). Needs a throwaway venv with `astrometry numpy scipy pillow astropy`; the first run downloads ~4.3 GB of Gaia index files (setup in the script's docstring) | one released JPEG/PNG + an approximate RA/Dec | an entry snippet to stdout (solved center, `sizeArcmin`/`heightArcmin`, `positionAngle`) to paste into `apps/web/src/deepFieldData.ts`, which pins the image to the sky. Fields smaller than ~10′ and very crowded or heavily processed images often don't solve; leave those without `positionAngle` |
| [`test_generate_minor_body_elements.py`](test_generate_minor_body_elements.py) | CI — `python-test` job in [`ci.yml`](../.github/workflows/ci.yml), every PR; also manual via `python3 scripts/test_generate_minor_body_elements.py` | nothing (network-free unit test of `generate_minor_body_elements.py`'s back-propagation math) | test results only |
| [`test_generate_satellite_ephemeris.py`](test_generate_satellite_ephemeris.py) | CI — `python-test` job in [`ci.yml`](../.github/workflows/ci.yml), every PR; also manual via `python3 scripts/test_generate_satellite_ephemeris.py` | nothing (network-free unit test of `generate_satellite_ephemeris.py`'s validation and atomic write) | test results only |

> **Note on `preprocess_stars` inputs and modes.** The binary takes exactly two
> positional arguments — `argv[1]` input catalog, `argv[2]` output path — and
> opens **no** second input file. The four star binaries under
> `apps/web/public/data/stars/` therefore come from *two* separate runs: one
> `--tiered` run (three tier files, written into a directory) and one
> `--hr-list` run (`constellation-stars.bin` alone, written to an explicit file
> path). A third, default mode with neither flag writes every parsed star to a
> single file; that produced `data/stars/bsc5.bin`, since removed as unused.
>
> The exact HR id list passed to `--hr-list` is **not recorded anywhere in the
> repo** — no wrapper script, Makefile, or fixture stores it. It is recoverable,
> though: the 704 ids in the committed `constellation-stars.bin` are exactly the
> 704 unique HR numbers appearing in the `CONSTELLATIONS` line pairs in
> [`apps/web/src/constellations.ts`](../apps/web/src/constellations.ts), so
> regenerating it means re-deriving that set from `constellations.ts` by hand.

## One-time catalog-bootstrap chain

Frozen. Superseded for incremental updates by the on-demand path above; kept
only so the catalog could be rebuilt from scratch. Each script carries a header
comment saying the same thing.

| Script | Invoked by | Reads | Writes |
|---|---|---|---|
| [`create_placement_data.js`](create_placement_data.js) | manual — frozen, stage 1 of 2 | `data/catalog.json` | `data/video_placements.csv` (untracked inspection export) + placement JSON to stdout, historically redirected to `data/video_placements.json` |
| [`create_final_placements.js`](create_final_placements.js) | manual — frozen, stage 2 of 2 | `data/video_placements.json`, `data/ephemeris.json` | `data/final_placements.json`, `data/final_placements.csv` (untracked), viz JSON to stdout |
| [`fetch_ephemeris.js`](fetch_ephemeris.js) | manual — frozen, feeds stage 2 | JPL Horizons API | `data/ephemeris.json` |

## See also

- [`data/README.md`](../data/README.md) — what each file and subdirectory in
  `data/` is, and which script or pipeline stage owns it.
- [`README.md` → Project Structure](../README.md#project-structure) — the
  lifecycle-bucket narrative these tables are grouped by.
