# How a satellite image becomes a field reading

What the application calculates, the rules it uses to decide whether a result may be shown, and what has and has not been checked.

## Steps

| Step | Sentinel-2 | Landsat 8 and 9 |
|---|---|---|
| Source | Level-2A surface reflectance, Element 84 Earth Search | Collection 2 Level-2, Microsoft Planetary Computer |
| Scaling | Scale and offset read from each image's own record | 0.0000275 × value − 0.2 unless the record states otherwise |
| Working grid | UTM zone of the field centre, 20 m | UTM zone of the field centre, 30 m |
| Resampling | Nearest pixel, no smoothing or averaging | Nearest pixel |
| Kept pixels | Scene classes 4, 5, 6 and 7 | Fill, dilated cloud, cirrus, cloud, shadow and snow bits all clear, and no saturated band |
| Clipping | Pixels whose centre lies inside the boundary | Same |

A reflectance outside 0–1 is discarded, not clipped. An index is calculated only where all of its own bands are present. Cloud percentage for the whole scene is used for searching only; coverage is measured inside the field.

Sentinel-1 radar follows a separate path (calibration, noise removal and terrain-height correction) and is never combined with the optical indices.

## Indices

| Index | Formula | Reads as |
|---|---|---|
| NDVI | (NIR − red) / (NIR + red) | Greenness |
| NDWI | (green − NIR) / (green + NIR) | Open water (McFeeters) |
| NDMI | (NIR − SWIR1) / (NIR + SWIR1) | Moisture in the canopy |
| NDBI | (SWIR1 − NIR) / (SWIR1 + NIR) | Built or bare surface; always the negative of NDMI |
| EVI | 2.5 (NIR − red) / (NIR + 6 red − 7.5 blue + 1) | Greenness in dense canopy |
| SAVI | 1.5 (NIR − red) / (NIR + red + 0.5) | Greenness with soil showing |

## Rules for showing a result

| Rule | Value | Reason |
|---|---|---|
| Too little to go on | under 10% of the field, or under 9 clear pixels | The figure describes a fragment. It is shown with that warning only |
| Limited | under 50% of the field, or under 30 clear pixels | Left out of trends, daily findings and answers |
| Adequate | the rest | May describe the field |
| Rank the parts of a field | adequate view, at least 30 clear pixels, and a spread of at least 0.1 NDVI across the middle 80% of them | Ten pixels in each third. A third of any field is always lowest, so an even field is not ranked |

These are display rules chosen for caution. They have not been calibrated against field visits, and "Where to look" is a ranking within one image. It does not detect anomalies.

## Limits that calculation cannot remove

- A 20 m pixel covers 0.04 ha and a 30 m pixel 0.09 ha. In a field under about 0.5 ha most pixels also touch a bund, path or neighbour.
- Pixels on the edge mix the field with its surroundings.
- Sentinel-2 and Landsat measure with different bands and pixel sizes. Their values are listed side by side but never joined into one trend.
- Thin cloud and haze sometimes pass the providers' masks.
- A field on the edge of two image tiles is read from one tile at a time, so its coverage can be low on a clear day.
- An index describes light. It does not name a cause.

## What was checked

### 1. Is the arithmetic right? Yes, for the cases tested

[`satellite_reference.py`](../ai-service/satellite_reference.py) repeats the whole calculation without using any of the application's processing code: its own map projection, point-in-field test, quality rules, formulas and statistics. The two share only the library that opens the image file. [`test_satellite_reference.py`](../ai-service/test_satellite_reference.py) compares them, for both satellites, on:

uniform fields · strongly varied fields · very small fields · fully clouded fields · partly clouded fields · one clear corner · crop and water mixed across an edge · one missing band · an image tile in the neighbouring map zone · every possible quality value.

Counts match exactly and values to six decimals. Deliberate mistakes planted in a formula and in the cloud rules made the tests fail, as they should.

### 2. Does it agree with separate processing of real images? Yes, closely

Both calculations read 20 real scenes over open farmland near Thanjavur, Tiruvarur, Coimbatore, Madurai and Villupuram, taken from 20 November to 25 December 2026: 10 from Sentinel-2 and 10 from Landsat. For Sentinel-2, the second calculation took the images from a different archive (Microsoft instead of Element 84). Another 18 scenes were skipped because cloud covered the whole field.

| Comparison | Clear pixels counted | Largest difference in a field average |
|---|---|---|
| Same sampling rule | Identical in all 20 scenes | 0.00000 for all six indices |
| The satellite's own pixel grid, averaged instead of sampled; 16 scenes at least half clear | Within 5 pixels | NDVI 0.005, NDWI 0.003, NDMI and NDBI 0.005, EVI 0.007, SAVI 0.002 |
| The same, for 4 scenes under half clear | Within 6 pixels | NDVI 0.006, NDMI and NDBI 0.016, EVI 0.012 |

The second and third rows show how much a reasonable change of method moves the answer: differences in NDVI below about 0.01 mean nothing. Every value is in [`satellite-reference.json`](../ai-service/evaluations/satellite-reference.json).

Both archives distribute the same Sentinel-2 measurements, so this tests the processing, not the satellite. For Landsat, both calculations read the same archive.

### 3. Does it agree with the ground? Not tested

No leaf, soil or yield measurements have been collected in a field on the day of an image. Until that is done, no accuracy for crop condition can be claimed. The [field trial protocol](field-trial.md) describes how it would be tested.

## Repeat the checks

```bash
cd ai-service
python -m unittest test_satellite_reference
python satellite_reference.py --out result.json
```

The second command downloads real image windows and needs a connection.
