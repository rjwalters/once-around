# Paul Fellows channel sync — 2026-11-28

Discovery used `yt-dlp --flat-playlist -J` on the
[channel videos](https://www.youtube.com/@paulfellows5411/videos) page.
It listed **378 videos**, including members-only entries, against the prior
363-record inventory. All 15 missing IDs were added to the four catalog sources
without changing existing records; no cataloged ID has left the channel.
The curated catalog goes from 191 to 202 records, and 5 additions raise the
app's placed records from 136 to **141**.

## New entries

Dates are YouTube `upload_date` values. Members-only videos expose no metadata
or captions, so their dates are unavailable.

| Video | Upload date | Placement decision |
|---|---|---|
| [The Sombrero Galaxy](https://www.youtube.com/watch?v=AkcgZmQK9y0) | 2026-11-27 | M104 / NGC 4594 |
| [Centaurus A](https://www.youtube.com/watch?v=dISMUeHoe0c) | 2026-11-20 | NGC 5128 |
| [The Marshmallow Planet](https://www.youtube.com/watch?v=TicBEUAkkkg) | 2026-11-13 | Unplaced: description says it covers several "puff ball" planets |
| [Crystal Spheres in the Sky](https://www.youtube.com/watch?v=lQz61frtZK0) | unavailable | Unplaced: members-only, not a Once Around title |
| [The Heliosphere](https://www.youtube.com/watch?v=_wIHSFhRZ6Q) | 2026-11-06 | Unplaced: surrounds the observer |
| [Quaoar's New Moon](https://www.youtube.com/watch?v=bdEiH6ueCMU) | unavailable | Unplaced: members-only (would track modeled body Quaoar) |
| [55 Cancri](https://www.youtube.com/watch?v=rBj_80TtYQQ) | 2026-10-30 | 55 Cnc star/system |
| [A New Pluto?](https://www.youtube.com/watch?v=JLv4wsPqa4w) | unavailable | Unplaced: members-only, subject not identifiable from the title |
| [The Great Sunspot of 1947](https://www.youtube.com/watch?v=6h5HiqTwlvQ) | unavailable | Unplaced: members-only, historical solar feature |
| [What Happened to Venus's Moon?](https://www.youtube.com/watch?v=Fk0hJpLwx9w) | unavailable | Unplaced: members-only (would track Venus) |
| [The Zodiacal Light](https://www.youtube.com/watch?v=XSc8B87H58g) | 2026-10-23 | Unplaced: diffuse band along the ecliptic |
| [M87 - our local super galaxy](https://www.youtube.com/watch?v=KXYNi1xxa5Q) | 2026-10-16 | M87 / NGC 4486 |
| [IC10](https://www.youtube.com/watch?v=dDvGfrbEGVw) | 2026-10-09 | IC 10 |
| [COAST](https://www.youtube.com/watch?v=OKO-M_R3zbk) | unavailable | Unplaced: members-only, subject not confirmed |
| [Laniakea](https://www.youtube.com/watch?v=8DcXMQwr630) | 2026-09-25 | Unplaced: supercluster containing the Milky Way |

The six members-only videos are cataloged but deliberately left off the map:
their subjects could not be confirmed from captions, and a marker would link to
a video most visitors cannot watch. Because they are now in the inventory, a
later ID diff will not surface them again — revisit them by hand once public.
"Quaoar's New Moon" and "What Happened to Venus's Moon?" would then need only a
catalog entry and a `matchVideoToBody` rule to follow their modeled bodies.

The Marshmallow Planet's captions could not be fetched (YouTube returned HTTP
429), so its class-level treatment rests on the video description alone. If the
video turns out to centre on one planet (the nickname usually means TOI-3757 b),
it can be placed at that host star.

## Transcripts

English auto-captions were added to `data/subtitles/` for Laniakea, IC10, M87,
The Zodiacal Light and 55 Cancri, and `hasTranscript` is set for those five.
Captions for The Sombrero Galaxy, Centaurus A, The Marshmallow Planet and The
Heliosphere were rate-limited (HTTP 429) and remain to be fetched.

## Coordinate provenance

Fixed positions use **ICRS, epoch/equinox J2000** from SIMBAD, queried on
2026-11-28 through the Harvard mirror (`simbad.cfa.harvard.edu`) because the
CDS Strasbourg host was returning a "Page unavailable" notice. Decimal degrees
in the placement ledger are converted from these sexagesimal values.

| SIMBAD identifier | RA | Dec |
|---|---|---|
| [M 104](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M+104&output.format=ASCII) | 12 39 59.43185902 | -11 37 22.9961800 |
| [NGC 5128](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=NGC+5128&output.format=ASCII) | 13 25 27.61521044 | -43 01 08.8050291 |
| [55 Cnc](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=55+Cnc&output.format=ASCII) | 08 52 35.8111044043 | +28 19 50.954994470 |
| [M 87](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=M+87&output.format=ASCII) | 12 30 49.42338414 | +12 23 28.0436859 |
| [IC 10](https://simbad.cfa.harvard.edu/simbad/sim-id?Ident=IC+10&output.format=ASCII) | 00 20 17.33520 | +59 18 13.6480 |

No moving-body placements were added in this sync.
