# Engineering case study

A five-minute read on the decisions behind AgriVision and what went wrong along the way.

## The brief

Give a Tamil Nadu farmer one page, in Tamil or English, that says what to check in one field today, and why. The figures come from about a dozen public sources that differ in units, dates, coverage and reliability. Hosting and services had to be free.

## Four decisions

**1. The language model reads questions and never writes answers.**
A model that writes farm advice can invent a price or a dose. Here it returns a structured request, which code validates. Code then finds the records, does the sums and words the reply with its source and date. The cost is a narrower assistant: it declines what it has no record for.

**2. Two trained models are switched off.**
The paddy disease classifier recognised 91.7% of held-out images from its own source, then 34.0% and 8.8% on two independent sets. Most projects would have shipped the first number. For yield, no model reliably beat an average of recent years on any of 10 crops, so the site shows past records instead.

**3. Uncertainty decides what appears.**
An image that shows under half the field is kept out of trends and findings. An even field is not ranked, because one third of any field is always the lowest. A laboratory soil test replaces the 250 m soil map.

**4. The science was checked by a second implementation.**
The satellite calculation was written again, without the application's processing code, and compared on made-up fields and real scenes. See [satellite method](satellite-method.md).

## Faults that testing found

| Fault | How it showed | Change |
|---|---|---|
| A brief database failure signed people out | Stopping the database in a test returned "invalid token" | It now answers "try again" and keeps the session. Access is still refused |
| A download cut short was treated as bad data | A test server that hangs up halfway | It is retried, and the dated saved copy is used if that fails |
| "No English voice is available" on computers that have one | Browsers list their voices a moment after the page asks | The page waits for the list |
| A lab pH of 7.1 beside advice about a map pH of 6.5 | Reading every screen as a farmer would | The lab result removes the map estimate |
| Today's date rejected before 5:30 AM | The server compared an Indian date with UTC | Dates follow Indian time |

## What was tried and dropped

- **An offline voice** (eSpeak NG) that would read answers on any device. In a controlled test the browser's recogniser understood earlier voices almost perfectly and this one not at all, in either language. It was not added.
- **Yield prediction and disease diagnosis**, for the reasons above.

## What is not proven

No farmer has used it. The Tamil has not been reviewed by a native-speaking agronomist. Assistant results come from question sets written for this project. The [field trial protocol](field-trial.md) is the next step.

## Where to look in the code

| Topic | File |
|---|---|
| Question to structured request | `backend/services/assistantPlan.js` |
| Daily findings | `backend/services/farmBrief.js` |
| Satellite processing and its second check | `ai-service/satellite.py`, `ai-service/satellite_reference.py` |
| Failure tests | `ai-service/test_provider_faults.py`, `backend/tests/faults.integration.test.js` |
| Read-only demo | `backend/services/demo.js` |
