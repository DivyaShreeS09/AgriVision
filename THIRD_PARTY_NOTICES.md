# Third-party notices

Checked 27 December 2026. This lists what AgriVision ships or displays. It is not legal advice.

## Data

| Source | Used for | Terms |
|---|---|---|
| Copernicus Sentinel-1 and Sentinel-2 | Radar and optical field measurements | Free, full and open. Show "Contains modified Copernicus Sentinel data" with the year. |
| Copernicus DEM GLO-30 | Ground height correction for radar | © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved. |
| USGS Landsat | Optical field measurements | Public domain; credit USGS. |
| Open-Meteo / ECMWF | Modelled weather | Data CC BY 4.0. The free hosted service is for non-commercial use only. |
| [MET Norway](https://api.met.no/doc/License) | Backup weather forecast | Based on data from MET Norway, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) / NLOD 2.0. AgriVision converts units and calculates daily values. No endorsement is implied. |
| NASA POWER | Climate averages | Open data; acknowledgement requested. |
| ISRIC SoilGrids 2.0 | Modelled soil properties | CC BY 4.0. |
| FAO EcoCrop | Crop climate and soil limits | FAO terms: attribution, non-commercial reuse. The 22 rows used came from the OpenCLIM copy on GitHub. |
| NDMA SACHET | Official alerts | Public warnings; credit NDMA and the issuing agency. |
| AGMARKNET, published on [data.gov.in](https://www.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070) and read through the India Mandi API | Reported market prices | [Government Open Data License - India](https://www.data.gov.in/Godl). The API states this licence in every response and adds no terms of its own. The app shows the licence and credit line with the prices. |
| AGMARKNET 2.0 history, through [MandiLens](https://mandilens.vercel.app/data) | Archived Tamil Nadu prices and arrivals | Government Open Data License - India, as stated by the publisher. |
| TNAU Agritech Portal | Pest signs, action levels, grain storage, soil rating chart | Cited short summaries with links. No bulk reuse right is assumed. |
| [ICRISAT District-Level Data](https://doi.org/10.17632/ywp3y5j9vv.1), S. Mohapatra, Mendeley Data V1 | Earlier yield model evaluation (1990–2015) | CC BY 4.0. ICRISAT asks that its district database be used for non-commercial research and education, with citation. |
| [Area, Production, Yield (APY)](https://ckandev.indiadataportal.com/dataset/area-production-yield-apy), India Data Portal, from the Directorate of Economics and Statistics and UPAg | District yield history 2015–2024; yield model evaluation (1997–2024) | Open Data Commons Attribution License. |
| NGA EGM96 geoid grid, [PROJ data](https://cdn.proj.org/us_nga_egm96_15.tif) | Height reference for radar; a South Asia crop ships in `ai-service/reference/` | Public domain. |
| [Paddy Doctor](https://doi.org/10.21227/hz4v-af08) | Disease model research only | CC BY 4.0. Photographs and weights are not distributed here. |
| [Zenodo paddy leaf photographs](https://doi.org/10.5281/zenodo.15465369); UCI Rice Leaf Diseases (dataset 486) | Independent disease model test only | CC BY 4.0. Photographs are not distributed here. |
| FAO, *Manual for the preparation and sale of fruits and vegetables* | Storage temperature, humidity and life of eight crops | Cited figures with a link. |
| OpenStreetMap | Reference map | ODbL; "© OpenStreetMap contributors" stays visible on every map. |

## Software that needs attention

| Package | Licence | Note |
|---|---|---|
| Leaflet | BSD-2-Clause | Notice shipped at `frontend/public/leaflet/LICENSE`. |
| leaflet-draw | MIT | Boundary drawing. |
| sharp / libvips (used by Next.js) | Apache-2.0 / LGPL-3.0-or-later | Used as an unmodified library. |
| caniuse-lite | CC BY 4.0 | Attribution: caniuse.com. |

All other runtime JavaScript packages use MIT, ISC, BSD, 0BSD or Apache-2.0 licences. `mapbox-gl`, which is proprietary, was unused and has been removed.

## Fonts and photographs

| Item | Licence | Note |
|---|---|---|
| Newsreader | SIL OFL 1.1 | Self-hosted; licence at `frontend/src/app/fonts/OFL-Newsreader.txt`. |
| Anek Latin, Anek Tamil | SIL OFL 1.1 | Self-hosted; licence at `frontend/src/app/fonts/OFL-Anek.txt`. |
| Landing photographs: `paddy-palms` and `paddy-path`; app panels: `fields-panel` and `planting-together` (all in `frontend/public/cinema/`) | CC0 1.0 | From the WordPress Photo Directory; credit is not required. Sources: [paddy-palms](https://wordpress.org/photos/photo/7676589c95/), [paddy-path](https://wordpress.org/photos/photo/82367dd1b0/), [fields-panel](https://wordpress.org/photos/photo/2166593e13/), [planting-together](https://wordpress.org/photos/photo/882647a3d1/). Cropped, colour graded and converted to WebP. |
| Landing photographs: `paddy-ghats`, `plots-above`, `transplanting`, `hill-harvest`, `paddy-grain`, `palms-paddy` (`frontend/public/cinema/`) | [Pexels License](https://www.pexels.com/license/) | Free to use and modify; credit is not required. The files may not be sold unaltered or offered on another stock library, and people shown may not be presented offensively or as endorsing the product. Sources: [Appu Ss, Palakkad](https://www.pexels.com/photo/28901908/), [Thrikkadeeri, Kerala](https://www.pexels.com/photo/16970055/), [Aniruddha Debnath](https://www.pexels.com/photo/18549190/), [Aravind P.S, Ooty](https://www.pexels.com/photo/41369947/), [VARAN NM, Cumbum](https://www.pexels.com/photo/6615320/), [Lokesh Yerra, India](https://www.pexels.com/photo/33202739/). Cropped, colour graded and converted to WebP. |
