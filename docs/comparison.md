# Similar services, and what AgriVision adds

Read from the providers' and publishers' own pages on 29 December 2026. Their claims are repeated as claims, and nothing here was tested side by side. "Not stated" means the page read did not say; the feature may still exist.

| Service | What its page says | Compared with AgriVision |
|---|---|---|
| [Cropin](https://www.cropin.com/products/) | Field, satellite and enterprise data together; models for crop stage, health, disease, water stress and yield; "250+ enterprise clients in 103 countries" | Far larger, with more models. Written for organisations rather than one farmer |
| [Fasal](https://frontiertech.niti.gov.in/story/precision-farming-innovation-fasal-krantis-transformative-impact-on-indian-agriculture/) | A device in the field monitors climate and soil, with recommendations for irrigation, pests and disease | Measures in the field itself. AgriVision relies on satellites and models unless a farmer connects a sensor |
| [Plantix](https://agritechobservatory.review.fao.org/en/plantix-crop-doctor) | Identifies over 500 plant threats on 50 major crops from a photo; 18 languages, 10 of them Indian | Offers diagnosis. AgriVision tested its own classifier and switched it off |
| [EOSDA Crop Monitoring](https://eos.com/products/crop-monitoring/user-guide/) | NDVI, NDRE, MSAVI, ReCI and NDMI; a cloud filter; 2 to 7 zones in a field; 14-day forecast; scouting | More satellite tools, and it also divides a field into zones. Interface languages not stated |
| [Uzhavar app, Government of Tamil Nadu](https://www.tnagrisnet.tn.gov.in/others/privacypolicy) | 22 services for farmers | The official route to state services. AgriVision only links to schemes |
| [TNAU Agritech Portal](https://agritech.tnau.ac.in/ta/agrometeorologicaladvisory/agro_meteorological_advisory_tnau_district.html) | District weather advisories. On the day it was read, the page showed an April 2026 period and listed five districts as not available | Expert guidance that AgriVision cites and does not replace |
| [AGMARKNET](https://agmarknet.gov.in/) and [e-NAM](https://enam.gov.in/web/) | Official market prices and the national market. Their pages could not be read in enough detail to list features | AGMARKNET reports are the source of AgriVision's prices. AgriVision's own trading is a simulation |

None of the parts of AgriVision is new by itself. Satellite indices, field zones, forecasts, price tables and photo checks all exist elsewhere, often with more data and field staff behind them.

## The contribution

> AgriVision puts one field's satellite, weather, soil, market and diary evidence on one Tamil and English page, and makes the limits of that evidence part of the product: it refuses to rank an even field, leaves poorly covered images out of its findings, keeps two trained models switched off because they failed on independent data, and lets a language model read questions but never write an answer.

Each clause can be checked in the code and tests:

| Claim | Evidence |
|---|---|
| Even or poorly covered fields are not ranked | [`zoneReading.ts`](../frontend/src/components/maps/zoneReading.ts), [`zones.test.mjs`](../frontend/tests/zones.test.mjs) |
| Models are released only on independent results | [Model research](research.md), [`evaluations/`](../ai-service/evaluations) |
| The language model never words an answer | [How Ask AgriVision answers](features.md#how-ask-agrivision-answers), `backend/services/assistantPlan.js` |
| Satellite arithmetic is checked by a second implementation | [Satellite method](satellite-method.md) |

Whether this helps farmers more than the services above is unknown. No comparative trial has been run.
