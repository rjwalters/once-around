#!/usr/bin/env python3
"""Plate-solve a released telescope image so the app can pin it to the sky.

Given a JPEG/PNG (as published, e.g. a NASA/STScI release) and a rough idea of
where it points, this detects stars in the picture, matches them against the
Gaia-based astrometry.net 5200 index series, and prints the deep-field fields
the web app needs: solved center, width/height in arcminutes, and the
position angle of the image's "up" direction.

    python3 -I scripts/plate_solve_sky_image.py IMAGE RA_DEG DEC_DEG [--stars N]

Paste the printed snippet into apps/web/src/deepFieldData.ts (with the
texture copied to apps/web/public/deep-fields/) and add a gallery thumbnail:

    sips -Z 320 -s format jpeg -s formatOptions 70 IMAGE \\
        --out apps/web/public/deep-fields/thumbs/<id-lowercase>.jpg

Setup (one-off, in a throwaway virtualenv):

    python3 -m venv /tmp/solve-venv
    /tmp/solve-venv/bin/pip install astrometry numpy scipy pillow astropy

The first run downloads index files (5200 series, scales 3-6, ~4.3 GB) into
--cache. They cover fields from roughly 15 arcminutes up to a few degrees;
tiny fields (a few arcminutes, e.g. Hubble deep fields) need the much larger
small-scale indexes and usually won't solve with these. Heavily processed or
very crowded images (globular clusters, the Galactic center) can also fail:
leave those entries without `positionAngle` and they keep billboarding.
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

import astrometry
import numpy as np
from astropy.coordinates import SkyCoord
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None


def detect_stars(path: Path, max_stars: int) -> tuple[np.ndarray, int, int]:
    """Brightest point sources as (x, y) pixel centroids, brightest first."""
    im = np.asarray(Image.open(path).convert("L"), dtype=np.float32)
    h, w = im.shape
    # Coarse background (median of a 4x-decimated image) so nebulosity and
    # galaxy light don't register as stars.
    bg = ndimage.median_filter(im[::4, ::4], size=15)
    bg = ndimage.zoom(bg, (h / bg.shape[0], w / bg.shape[1]), order=1)[:h, :w]
    d = im - bg
    peaks = (d == ndimage.maximum_filter(d, size=9)) & (d > 25) & (im < 254.5)
    labels, n = ndimage.label(peaks)
    if n == 0:
        return np.empty((0, 2)), w, h
    cy, cx = np.array(ndimage.center_of_mass(peaks, labels, range(1, n + 1))).T
    flux = np.array(
        [d[max(0, int(y) - 2) : int(y) + 3, max(0, int(x) - 2) : int(x) + 3].sum() for y, x in zip(cy, cx)]
    )
    order = np.argsort(-flux)[:max_stars]
    return np.stack([cx[order], cy[order]], axis=1), w, h


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("image", type=Path)
    ap.add_argument("ra", type=float, help="approximate center RA (degrees)")
    ap.add_argument("dec", type=float, help="approximate center Dec (degrees)")
    ap.add_argument("--radius", type=float, default=4.0, help="search radius around RA/Dec (degrees)")
    ap.add_argument("--stars", type=int, default=150, help="brightest N detections to match (try 80-300)")
    ap.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "astrometry-5200")
    ap.add_argument("-v", "--verbose", action="store_true")
    args = ap.parse_args()

    logging.getLogger().setLevel(logging.INFO if args.verbose else logging.WARNING)

    stars, w, h = detect_stars(args.image, args.stars)
    print(f"{args.image.name}: {w}x{h}px, matching {len(stars)} detections", file=sys.stderr)
    if len(stars) < 10:
        print("Too few stars detected.", file=sys.stderr)
        return 1

    index_files = astrometry.series_5200.index_files(cache_directory=args.cache, scales={3, 4, 5, 6})
    with astrometry.Solver(index_files) as solver:
        solution = solver.solve(
            stars=stars,
            size_hint=astrometry.SizeHint(lower_arcsec_per_pixel=0.05, upper_arcsec_per_pixel=10.0),
            position_hint=astrometry.PositionHint(ra_deg=args.ra, dec_deg=args.dec, radius_deg=args.radius),
            solution_parameters=astrometry.SolutionParameters(
                logodds_callback=lambda l: astrometry.Action.STOP if l[0] > 100 else astrometry.Action.CONTINUE
            ),
        )
    if not solution.has_match():
        print("No match.", file=sys.stderr)
        return 2

    match = solution.best_match()
    wcs = match.astropy_wcs()
    px = lambda x, y: wcs.pixel_to_world(x, y)  # noqa: E731
    center: SkyCoord = px(w / 2, h / 2)
    width = px(0, h / 2).separation(px(w, h / 2)).arcmin
    height = px(w / 2, 0).separation(px(w / 2, h)).arcmin
    pa_up = center.position_angle(px(w / 2, h / 2 - 100)).deg % 360
    pa_left = center.position_angle(px(w / 2 - 100, h / 2)).deg % 360
    # The app assumes an unmirrored image: east is 90° counter-clockwise from up.
    parity = (pa_left - pa_up) % 360
    if abs(parity - 90) > 2:
        print(f"Image appears mirrored (left is {parity:.1f}° from up); flip it horizontally and re-run.", file=sys.stderr)
        return 3

    print(
        f"solved: {len(match.stars)} stars, log-odds {match.logodds:.0f}, {match.scale_arcsec_per_pixel:.3f}\"/px",
        file=sys.stderr,
    )
    ra_h = center.ra.to_string(unit="hour", sep=("h ", "m ", "s"), precision=0)
    dec_s = center.dec.to_string(sep=("° ", "' ", '"'), precision=0, alwayssign=True)
    print(f"    ra: {center.ra.deg:.4f},            // {ra_h}")
    print(f"    dec: {center.dec.deg:.4f},          // {dec_s}")
    print(f"    sizeArcmin: {width:.1f},")
    print(f"    heightArcmin: {height:.1f},")
    print(f"    positionAngle: {pa_up:.1f},")
    return 0


if __name__ == "__main__":
    sys.exit(main())
