# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- "About Paul" button beside the videos checkbox, opening Paul Fellows' biography (from his YouTube channel, lightly copy-edited)
- Rise/set times panel for the Sun, Moon, and planets in topocentric mode (#81)
- Periodic minor-body element refresh machinery: a Horizons-backed rewrite script plus a quarterly workflow that opens a refresh PR when osculating elements drift (#80)
- AR alignment check (`/test.html`): rear-camera Moon/Sun captures recording signed altitude/azimuth error and great-circle separation, with JSON copy/download (GPS coordinates omitted by default) (#125)
- Voluntary alignment reports: an explicit **Send report** action backed by a private Cloudflare Worker with D1 storage (`apps/report-worker`), separate coordinate consent, and 90-day retention; Worker tests run in CI (#127)
- Satellite markers fade continuously through Earth's penumbra, driven by a new engine shadow-depth value (#97)
- ISS passes starting more than 7 days out are marked approximate ("≈") in the ISS Passes panel (#96)
- Paul Fellows channel sync through 2026-09-22: 15 uploads added to the inventory (363 total) and 10 placed on the map; videos about moving bodies follow those bodies (#116)
- Offline SGP4 cross-check of the committed ISS ephemeris against independent propagation from a pinned TLE (#95)
- `python-test` CI job for the minor-body generator unit tests, and a `cargo fmt --check` gate after a one-time workspace reformat (#106, #112)
- `scripts/README.md` and `data/README.md` directory guides, and a CosmicFrontierLabs tooling evaluation (`docs/tooling-evaluation-cosmic-frontier-labs.md`) (#92, #110)
- Paul Fellows channel sync through 2026-11-28: 15 uploads added to the inventory (378 total) (#174)
- About box credits Paul Fellows (videos) and Robb Walters (website) (#176)

### Changed
- Keyboard help overlay is now driven by a shared shortcut registry, so the `?` overlay and the handlers can't drift apart (#79)
- Golden position suite runs on a dedicated macOS Apple Silicon CI job; `sky_engine` pass-prediction tests are pinned to a fixed ISS ephemeris fixture and run in CI (#78, #85)
- Weekly ISS ephemeris request capped at 14 days (Hubble stays at 45) because Horizons' predicted trajectory drifts with forecast horizon (#96)
- Shadow-limited ISS pass edges are root-found on the continuous umbra distance instead of bisecting a boolean, cutting their error from ~9 s to under 1 ms (#99)
- pnpm pinned via `packageManager` (pnpm 11.18.0, Node ≥ 22.13; CI moves to Node 24), with a committed `allowBuilds` allowlist so fresh installs no longer rewrite `pnpm-workspace.yaml` (#107, #113)
- Dependency updates are handled by Dependabot (weekly, 14-day cooldown, grouped minor/patch), with `.github/dependabot.yml` rendered from the org-wide policy; this replaces the briefly adopted Renovate config (#114, #130, #131)
- Removed orphaned scripts and data assets, and reframed the README's `scripts/` lifecycle section (#109)
- Geocentric, Hubble and JWST views no longer apply the surface observer; only Topocentric does, and the Observer Location block is hidden elsewhere (#177)
- Next-eclipse jump switches to Topocentric and moves the observer to the point of greatest eclipse (#177)
- Eclipse catalogue (20 entries) and the four centre lines rewritten from NASA data, with Terrestrial Dynamical Time converted to UTC (#177)
- ISS pass scan step is 1 minute, from a shared `PASS_SCAN_STEP_DAYS`, so short visible windows are no longer skipped (#178)
- Tours with no view mode lock Geocentric for their duration and restore the user's mode afterwards (#224)
- ISS pass "Max" is the true topocentric peak elevation; passes peaking below 10° are no longer listed (#225)
- Added an MIT `LICENSE` file and aligned `package.json` with it; README links to oncearound.org; removed three unreferenced data files (`data/stars/hip_hr_xref.dat`, `data/stars/bsc5.bin`, root `data/hubble_ephemeris.bin`)

### Fixed
- Earth's shadow is modelled as a conical umbra instead of a cylinder, so visible ISS passes are no longer truncated by ~60 s at each end (#93)
- Horizon and AR views no longer treat J2000 positions as equinox-of-date (~0.36° precession error in 2026); observer geometry now precesses explicitly, validated against 54 pinned Horizons topocentric observations (#123)
- AR mode uses the live observing instant, keeps it current, and reports the GPS fix or location failure (#121)
- AR waits for a fresh, north-referenced compass reading instead of trusting relative orientation, and handles display rotation (#122)
- Weekly satellite refreshes now also build and deploy the site; previously they only committed data, and production served ISS coverage that expired at 2026-10-05 00:00 UTC (#141)
- AR mode could be entered zoomed in with no way to zoom out (#173)
- Eclipse info banner is dismissible (#169)
- Browser bug hunt, serious: view-mode lock stuck after starting a second tour, supernova tours not drawing the supernova, eclipse tours missing totality, Hubble-view Earth drawn away from nadir, Moon phase lighting (#178)
- Browser bug hunt, 39 further issues (#179–#217): time stepping, early years and DST fall-back (#222); share URL deep zoom, playback and `?object=` (#221); view-mode, horizon-toggle and location state (#226); tour pause clock, persisted time and progress bar (#224); search targets for the Moon, comets and satellite deep links (#223); keyboard focus guards, Escape on dialogs, label refresh and deep-sky visibility (#220); video marker labels, tracking and clicks (#219); pass panel, jump-to-pass, navigate-to-path and planet phases (#225); mobile rotation, clipped menu and AR button (#218)
- Rise/set results invalidated on observer change (#152); observation state synced on next-eclipse jump (#153); Sun vector frame for satellite shadow tests (#154); pass predictions recover after worker failure (#155); incomplete satellite ephemerides rejected (#156); first offline reopen (#157); non-finite Julian dates in satellite interpolation (#160)

## [0.9.0] - 2026-07-07

First tagged release, snapshotting the app after the July 2026 development cycle. The baseline product — ~8,400 Yale BSC stars, VSOP87 planets and moons, geocentric/topocentric/Hubble/JWST view modes, deep fields, satellites, meteor showers, AR mode, and PWA support — is documented in [docs/COMPLETED_FEATURES.md](docs/COMPLETED_FEATURES.md).

### Added
- Five new guided tours, bringing the total to 23: Great Comet of 1811, Ikeya-Seki 1965, Historical Eclipses (1919 Eddington + 585 BCE Battle of Halys), and Space Mission Moments (Apollo 8 Earthrise + Pale Blue Dot) (#47, #48, #49)
- Eclipse path toolkit: center-line data for the 2026/2027/2028 total eclipses with an SVG mini-map, "navigate to path", distance-from-center-line readout, and local circumstances (#50)
- Eclipse center-line ground tracks rendered on the 3D Earth globe (#67)
- Hubble orbital-constraint overlays: ~50° Sun-avoidance cone, South Atlantic Anomaly cap, and orbital-path ring (#51)
- FGS guide-star lock for the Hubble/JWST modes (`G` key) (#52)
- ISS pass staleness detection with an explicit "ephemeris expired" warning, plus a weekly GitHub Actions job that refreshes ISS/Hubble ephemeris from NASA Horizons (#53)
- JPL Horizons accuracy regression suite validating Sun, Moon, planets, Pluto, comets, and all 14 minor bodies against external reference data, running offline from checked-in fixtures (#54)
- Rust engine test suites now run in CI on every PR (#65)

### Fixed
- Minor bodies now use real JPL Horizons osculating elements at a documented epoch — Ceres improved from ~18° off to 0.21′ (#66)
- `test_halley_1986_perihelion` asserted against the wrong epoch (1994, not 1986) and had failed since introduction (#54)
- Horizons ephemeris generation retries on timeout and clamps the request window to the data Horizons actually has (~30 days for ISS) (#63, #64)

### Changed
- README rewritten to match the shipped product (corrected star count, full keyboard map, new Accuracy section); CLAUDE.md now carries a contributor/agent quick reference (#72)
