# Testing and results

What was tested, on which date, and what is still unknown. Results marked **live** were measured on the public site; the rest ran on isolated copies with a throwaway database.

## Automated checks

| Suite | Result | Command |
|---|---|---|
| Backend and API | 257 of 257 passed | `cd backend && npm test` |
| Science service | 134 of 134 passed | `cd ai-service && python -m unittest discover -p "test*.py"` |
| Browser journeys, both languages | 37 of 37 passed | `cd frontend && npm run test:browser` |
| Accessibility rules, every page at seven widths from 320 to 1920 pixels, both themes and languages | 1,176 page views, one open finding, see below | axe-core |

GitHub Actions runs the backend, science, lint, type, translation and build checks on each push.

## When a source fails

Failures were produced by a real local server, damaged image files and a stopped database, not by pretending an error had been thrown.

| What fails | What the user gets | Test |
|---|---|---|
| Weather, soil, market or image catalogue is down, slow, or drops halfway | One retry, then the saved copy with its date and a stale label. If there is none, "unavailable" with a reason | `test_provider_faults.py` |
| Provider limits or refuses requests | No retry, saved copy for a limit, a reason for a refusal | `test_provider_faults.py` |
| Reply is damaged, the wrong format or too large | Rejected. A damaged reply never replaces or hides behind saved data | `test_provider_faults.py` |
| One weather provider is down | The second provider, named on the page | `test_met_norway.py` |
| Satellite image is cut short, missing or lacks a band | A reason and no numbers. The next attempt works again | `test_provider_faults.py` |
| Too many satellite jobs at once | "Busy, retry later"; no job is left holding a slot | `test_provider_faults.py` |
| Science service stopped or answering with an error page | Farm records stay readable; no internal detail is shown | `faults.integration.test.js` |
| Database lost | 503 and "try again in a minute". Nobody is signed out | `faults.integration.test.js` |
| Session expired | Sign-in page | `faults.integration.test.js` |
| Satellite collection interrupted | Continues from its last checkpoint without skipping days | `collectorRecovery.integration.test.js` |
| Same order or bid sent twice | Counted once | `workflows.integration.test.js` |
| Language model limit reached or wrong format | Fixed rules answer, and the page says so | `assistantPlan.test.js` |
| Microphone refused, no speech heard, no voice installed | A plain message with what to do; typing always works | `voice.mjs` |

**Cold start (live).** The free servers sleep when idle. The first request after a sleep took 14 seconds on 29 December 2026.

## Speed (live, 29 December 2026)

Seven requests each from one home connection in India, servers awake.

| Request | Median | Slowest |
|---|---:|---:|
| Landing page HTML | 0.13 s | 0.13 s |
| Farm list | 0.30 s | 0.40 s |
| Daily field summary | 0.35 s | 1.01 s |
| Current paddy prices | 0.29 s | 6.65 s (first, from the provider) |

## Assistant

Question sets were written and graded by the project, so these figures show progress and are not an independent accuracy claim.

| Set, first attempt | English | Tamil | Tamil in English letters | All |
|---|---:|---:|---:|---:|
| 121 questions, 28 December 2026 | 56 of 67 | 44 of 54 | in the English count | 100 (82.6%) |
| 111 new questions, 29 December 2026 | 51 of 62 | 36 of 43 | 6 of 6 | 93 (83.8%) |

- Both sets missed the project's own target of 90%.
- No answer in either set contained an invented number, dose or diagnosis.
- In the second set, 8 of the 10 questions that should be declined were declined in words. The other two showed past records without saying so.
- Half of the answers came within 1.2 seconds and 95% within 2.3 seconds.
- The [questions](../backend/tests/evaluation/second.json), and the [grades with every failure](../backend/tests/evaluation/second-results.json), are kept as they were.

The second set found real mistakes: "add up my costs" became a diary note, "yesterday" was dated today, a declined tomato question showed paddy prices, and a named season was sometimes ignored. These are corrected and have tests. The scores above are from before the corrections and were not recalculated. A new score needs new questions.

A third set of 110 new questions (40 English, 35 Tamil, 35 Tamil in English letters) was [written and committed](../backend/tests/evaluation/third.json) before being asked. It has not been run yet, so there is no score for the current version.

## Speech (live, 28–29 December 2026)

Chrome's own recogniser on the public site. Recordings were played into the page in place of a microphone.

| Speech | Clips | Words wrong | Characters wrong |
|---|---:|---:|---:|
| Farm questions in English, computer voice | 4 | 7.1% | 2.9% |
| Farm questions in Tamil, computer voice | 6 | 7.4% | 2.2% |
| Farm questions mixing both, computer voice | 4 | 38.9% | 13.7% |
| General Tamil sentences, human readers (FLEURS) | 19 | 33.0% | 11.8% |

- All 14 farm questions received a relevant answer from the field's records after recognition, though one about when the field was last seen clearly was answered with greenness figures.
- The human recordings are news-style sentences, harder than a farm question. They are the better warning of what real speech may do.
- An earlier run on the first 6 of those 19 recordings gave 53.8% of words wrong, so the figure depends heavily on which recordings are used.
- Choosing among the recogniser's own alternative guesses was tried. Even a perfect choice would only bring human Tamil from 33.0% to 29.1%, so it was not added.
- These sets are small. No person spoke into a physical microphone, and no farmer or field noise was involved.
- Edge returned nothing in the automated run. Firefox has no built-in recogniser, so typing is the way there.
- Reading aloud was checked for control and timing. Whether the Tamil voices sound natural needs a native listener.

## Accessibility

At 320 pixels the menu button covered the quick-navigation button. That button is now hidden on screens that narrow, because the menu opens the same pages.

The one finding left is on a phone, where the question box covered a suggested question until the page was scrolled. Checking it by keyboard showed that focus could land behind the box. Focused items now stay in view.

Automated rules find only part of the problems. Keyboard use, focus, contrast, zoom and table alternatives were checked by script. No screen-reader user has tested the site, so conformance with WCAG 2.2 AA is a goal and is not claimed.

## Not tested

- Use by farmers. See the [field trial protocol](field-trial.md).
- Agreement of satellite values with measurements on the ground. See [satellite method](satellite-method.md).
- Heavy traffic. The free servers are small, and each address is limited to 180 requests a minute.
