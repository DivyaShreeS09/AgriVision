/** Everyday wording for checks whose stored text is technical. The stored text stays as recorded in saved plans. */
const plainEnglish: Record<string, string> = {
  "Rainfall may not cover reference water loss": "Rain may not replace the water the field loses",
  "Forecast rainfall meets or exceeds reference water loss":
    "Forecast rain should replace the water the field loses",
  "Check field moisture and irrigation records. This balance does not calculate crop-specific irrigation requirements.":
    "Feel the soil and look at your irrigation records. This compares rain with a standard water loss, not with what your crop needs.",
  "High modeled atmospheric humidity": "The air is very humid",
  "Check leaf wetness and visible crop symptoms. Humidity alone does not establish disease.":
    "Look for wet leaves and marks on the crop. Humid air alone does not mean disease.",
  "Review recorded irrigation alongside modeled water balance":
    "Compare your irrigation record with the water balance",
  "A farmer irrigation record is available. Its volume does not establish root-zone water availability or replace a field moisture check.":
    "You recorded an irrigation. The amount does not show how much water reached the roots, so check the soil by hand.",
  "Farmer-entered season diary": "Your season diary",
};

const scientificMessages: Record<string, string> = {
  "No clear satellite view of this field is saved yet.":
    "இவ்வயலின் தெளிவான செயற்கைக்கோள் படம் இன்னும் சேமிக்கப்படவில்லை.",
  "Grid model estimates; not a farm weather station. Check provider model resolution.":
    "இவை ஒரு பரப்புக்கான மாதிரி மதிப்பீடுகள்; உங்கள் வயலின் வானிலை நிலையம் அல்ல.",
  "Coarse model estimates, not direct farm measurements. Q0.05/Q0.95 are model prediction quantiles.":
    "இவை பெரிய பரப்புக்கான மாதிரி மதிப்பீடுகள்; உங்கள் வயலில் அளந்தவை அல்ல. Q0.05, Q0.95 என்பவை மாதிரியின் கீழ், மேல் வரம்புகள்.",
  "No matching prices have been stored.": "பொருந்தும் விலைப் பதிவுகள் எதுவும் சேமிக்கப்படவில்லை.",
  "Your planting date": "உங்கள் நடவுத் தேதி",
  "Open-Meteo / underlying forecast or reanalysis models": "Open-Meteo மற்றும் அது பயன்படுத்தும் வானிலை மாதிரிகள்",
  "AGMARKNET via India Mandi API": "AGMARKNET, India Mandi API வழியாக",
  "Stored satellite observations": "சேமித்த செயற்கைக்கோள் பதிவுகள்",
  "Review recorded irrigation alongside modeled water balance":
    "பாசனப் பதிவையும் நீர்க் கணக்கையும் ஒப்பிட்டுப் பாருங்கள்",
  "A farmer irrigation record is available. Its volume does not establish root-zone water availability or replace a field moisture check.":
    "பாசனப் பதிவு ஒன்று உள்ளது. அதன் அளவு வேர்ப்பகுதியில் போதிய நீர் உள்ளதைக் காட்டாது. மண்ணின் ஈரத்தை நேரில் பாருங்கள்.",
  "Farmer-entered season diary": "விவசாயி எழுதிய பருவ நாட்குறிப்பு",
  "Farmer-entered crop and season records": "விவசாயி பதிவு செய்த பயிர், பருவ விவரங்கள்",
  "Farmer-confirmed planting profile": "விவசாயி உறுதிசெய்த நடவு விவரம்",
  "Confirm the registered crop and close outdated seasons before using crop-specific water or growth estimates.":
    "பயிருக்கான நீர் அல்லது வளர்ச்சி மதிப்பீடுகளைப் பயன்படுத்தும் முன், பதிவு செய்த பயிரை உறுதிசெய்து பழைய பருவங்களை முடிக்கவும்.",
  "Conflicting crop records; confirm the active crop before interpreting water balance.":
    "பயிர்ப் பதிவுகள் ஒன்றுக்கொன்று முரண்படுகின்றன. நீர்க் கணக்கைப் பயன்படுத்தும் முன் தற்போதைய பயிரை உறுதிசெய்யவும்.",
  "Sensor records temporarily unavailable": "உணரிப் பதிவுகள் தற்போது கிடைக்கவில்லை",
  "No verified plot assignment for field-level devices":
    "வயல் கருவிகள் எந்தப் பகுதியில் உள்ளன என்பது உறுதிசெய்யப்படவில்லை",
  "Authenticated owner device and modeled weather forecast":
    "உரிமையாளரின் கருவிப் பதிவும் வானிலை மாதிரிக் கணிப்பும்",
  "A point reading differs from the modeled daily range. Check calibration, instrument height, time and spatial representativeness; this is not a crop diagnosis.":
    "ஓரிடத்தின் அளவீடு, வானிலை மாதிரியின் அன்றைய வரம்பிலிருந்து வேறுபடுகிறது. கருவியின் துல்லியம், உயரம், நேரம், இடம் ஆகியவற்றைச் சரிபார்க்கவும். இது பயிரின் நோய் கண்டறிதல் அல்ல.",
  "No arbitrary composite health score or confidence percentage":
    "தன்னிச்சையான மொத்த மதிப்பெண்ணோ நம்பகச் சதவீதமோ தரப்படுவதில்லை",
  "Point sensors and gridded soil/weather estimates are not interchangeable":
    "ஓரிட உணரி அளவீடுகளும் பரப்பளவு மண்/வானிலை மதிப்பீடுகளும் ஒன்றல்ல",
  "Farmer actions and before/after changes do not establish causal efficacy":
    "ஒரு செயலுக்குப் பிறகு மாற்றம் தெரிந்தாலும், அச்செயலே காரணம் என்று உறுதியாகாது",
  "Your farm record": "உங்கள் வயல் பதிவு",
  "Verified regional trading quantities are required.": "சரிபார்க்கப்பட்ட வட்டார வர்த்தக அளவுகள் தேவை.",
  "Activity describes simulated AgriVision orders only.": "இது AgriVision மாதிரி ஆர்டர்களை மட்டுமே காட்டுகிறது.",
  "Available inventory is a current snapshot.": "இருப்பு என்பது தற்போதைய நிலை மட்டுமே.",
  "Order quantities are grouped by current fulfillment status.":
    "ஆர்டர் அளவுகள் தற்போதைய நிறைவேற்ற நிலையின்படி தொகுக்கப்பட்டுள்ளன.",
  "Only reservations created in the last 30 days are included.":
    "கடந்த 30 நாட்களில் உருவான முன்பதிவுகள் மட்டுமே சேர்க்கப்பட்டுள்ளன.",
  "Cancellation share is measured by quantity, not order count.":
    "ரத்து பங்கு அளவின்படி கணக்கிடப்படுகிறது; ஆர்டர் எண்ணிக்கையின்படி அல்ல.",
  "These records do not establish regional demand or revenue.":
    "இந்தப் பதிவுகள் வட்டாரத் தேவையையோ வருவாயையோ உறுதிப்படுத்தாது.",
  "The price series contains invalid, duplicate or future reports.":
    "விலைத் தொடரில் செல்லாத, நகலான அல்லது எதிர்காலத் தேதியிட்ட அறிக்கைகள் உள்ளன.",
  Initial: "ஆரம்ப நிலை",
  Development: "வளர்ச்சி நிலை",
  "Mid-season": "இடைப்பருவ நிலை",
  "Late-season": "இறுதிப்பருவ நிலை",
  "Initial establishment": "ஆரம்ப வளர்ச்சி",
  "Vegetative development": "தாவர வளர்ச்சி",
  "Not available": "கிடைக்கவில்லை",
  Unavailable: "கிடைக்கவில்லை",
  Processing: "செயலாக்கப்படுகிறது",
  Scheduled: "திட்டமிடப்பட்டுள்ளது",
  Paused: "இடைநிறுத்தப்பட்டுள்ளது",
  "Working...": "செயல்படுகிறது...",

  "Complete temperature forecast required.": "முழுமையான வெப்பநிலை முன்னறிவிப்பு தேவை.",
  "Upcoming temperature conditions": "வரவிருக்கும் வெப்பநிலை நிலவரம்",
  "Crop water assessment unavailable.": "பயிரின் நீர்த் தேவை மதிப்பீடு கிடைக்கவில்லை.",
  "Confirmed crop calendar required.": "உறுதிப்படுத்தப்பட்ட பயிர் கால அட்டவணை தேவை.",
  "Forecast rainfall below estimated crop water loss":
    "மதிப்பிடப்பட்ட பயிர் நீர் இழப்பைவிட எதிர்பார்க்கப்படும் மழை குறைவாக உள்ளது.",
  "Forecast rainfall meets estimated crop water loss":
    "எதிர்பார்க்கப்படும் மழை மதிப்பிடப்பட்ட பயிர் நீர் இழப்பை ஈடுசெய்கிறது.",
  "Check field moisture and irrigation records. The estimated difference does not establish actual water stress.":
    "வயலின் ஈரப்பதத்தையும் பாசனப் பதிவுகளையும் சரிபார்க்கவும். இந்த மதிப்பீடு உண்மையான நீர்ப் பற்றாக்குறையை உறுதிப்படுத்தாது.",
  "Continue checking field moisture and drainage. Rainfall totals do not establish actual root-zone water availability.":
    "வயலின் ஈரப்பதத்தையும் வடிகாலையும் தொடர்ந்து சரிபார்க்கவும். மழையின் அளவு மட்டும் வேர்ப்பகுதியில் கிடைக்கும் நீரை உறுதிப்படுத்தாது.",
  "Confirm the actual growth stage in the field. Calendar estimates may differ from crop development.":
    "வயலில் பயிரின் உண்மையான வளர்ச்சி நிலையை உறுதிப்படுத்தவும். கால அட்டவணை மதிப்பீடு உண்மையான வளர்ச்சியிலிருந்து மாறுபடலாம்.",
  "Weather forecasts are modeled, not on-farm measurements.":
    "வானிலை முன்னறிவிப்புகள் மாதிரி மதிப்பீடுகள்; நேரடி வயல் அளவீடுகள் அல்ல.",
  "Crop growth stages are calendar estimates.": "பயிர் வளர்ச்சி நிலைகள் கால அட்டவணை அடிப்படையிலான மதிப்பீடுகள்.",
  "Crop water balance excludes irrigation, runoff and soil storage.":
    "பயிர் நீர்ச் சமநிலையில் பாசனம், மேற்பரப்பு நீரோட்டம் மற்றும் மண்ணில் சேமிக்கப்பட்ட நீர் சேர்க்கப்படவில்லை.",
  "No calibrated heat-stress or drought diagnosis is provided.":
    "சரிபார்க்கப்பட்ட வெப்ப அழுத்த அல்லது வறட்சி கண்டறிதல் வழங்கப்படவில்லை.",

  "No usable observations for this index.": "இந்தக் குறியீட்டிற்குப் பயன்படுத்தக்கூடிய பதிவுகள் இல்லை.",
  "Satellite indices are indirect environmental indicators.":
    "செயற்கைக்கோள் குறியீடுகள் மறைமுக சுற்றுச்சூழல் அளவீடுகள்.",
  "NDMI is not a direct measurement of root-zone moisture.":
    "NDMI என்பது வேர்ப்பகுதி ஈரப்பதத்தின் நேரடி அளவீடு அல்ல.",
  "NDVI changes can reflect growth, harvest or environmental conditions.":
    "NDVI மாற்றங்கள் வளர்ச்சி, அறுவடை அல்லது சுற்றுச்சூழல் நிலைகளைக் குறிக்கலாம்.",
  "Freshness limits are engineering quality policies.":
    "தரவின் காலப் புதுமைக்கான வரம்புகள் தொழில்நுட்பத் தர விதிகளாகும்.",
  "Check field moisture": "வயலின் ஈரப்பதத்தைச் சரிபார்க்கவும்",
  "Recent satellite moisture indicators decreased and forecast rainfall is below estimated crop water loss. Check actual soil moisture, irrigation and crop condition.":
    "சமீபத்திய செயற்கைக்கோள் ஈரப்பதக் குறியீடு குறைந்துள்ளது. எதிர்பார்க்கப்படும் மழையும் மதிப்பிடப்பட்ட பயிர் நீர் இழப்பைவிடக் குறைவாக உள்ளது. உண்மையான மண் ஈரப்பதம், பாசனம் மற்றும் பயிர் நிலையைச் சரிபார்க்கவும்.",
  "Recent vegetation change": "சமீபத்திய தாவர வளர்ச்சி மாற்றம்",
  "Compare the observed vegetation change with crop development and recent field activities.":
    "பதிவான தாவர மாற்றத்தைப் பயிர் வளர்ச்சி மற்றும் சமீபத்திய வயல் பணிகளுடன் ஒப்பிடவும்.",
  "New satellite observations needed": "புதிய செயற்கைக்கோள் பதிவுகள் தேவை",
  "Older satellite observations are excluded from current combined environmental findings.":
    "பழைய செயற்கைக்கோள் பதிவுகள் தற்போதைய ஒருங்கிணைந்த சுற்றுச்சூழல் மதிப்பீட்டில் சேர்க்கப்படவில்லை.",

  "No verified coefficient reference for this crop.": "இந்தப் பயிருக்கான சரிபார்க்கப்பட்ட நீர்த் தேவைக் குணகம் இல்லை.",
  "A confirmed planting or establishment date is required.": "உறுதிப்படுத்தப்பட்ட நடவு அல்லது விதைப்புத் தேதி தேவை.",
  "Confirm the four reference growth-stage durations.": "நான்கு வளர்ச்சி நிலைகளின் கால அளவுகளை உறுதிப்படுத்தவும்.",
  "Unsupported crop duration.": "ஆதரிக்கப்படாத பயிர் கால அளவு.",
  "Complete weather series required.": "முழுமையான வானிலைத் தரவுத் தொடர் தேவை.",
  "This forecast does not report reference water loss, so crop water use is not calculated.":
    "இந்த முன்னறிவிப்பில் குறிப்பு நீர் இழப்பு இல்லை. எனவே பயிர் நீர்த் தேவை கணக்கிடப்படவில்லை.",
  "Based on data from MET Norway (CC BY 4.0), backup forecast":
    "MET Norway தரவை அடிப்படையாகக் கொண்டது (CC BY 4.0), மாற்று முன்னறிவிப்பு",
  "Backup grid model forecast, not a farm weather station. Today may cover only the hours still ahead. Later days use six-hour steps; a six-hour rain total that crosses midnight is divided by time. Reference water loss (ET0) and soil moisture are not supplied.":
    "இது மாற்றுக் கட்டப் பகுதி மாதிரி முன்னறிவிப்பு; வயல் வானிலை நிலைய அளவீடு அல்ல. இன்றைய கணிப்பு மீதமுள்ள நேரத்தை மட்டும் குறிக்கலாம். பிந்தைய நாட்கள் ஆறு மணி நேர இடைவெளிகளைப் பயன்படுத்துகின்றன; நள்ளிரவைத் தாண்டும் மழை அளவு நேரத்திற்கேற்பப் பிரிக்கப்படுகிறது. குறிப்பு நீர் இழப்பும் (ET0) மண் ஈரப்பதமும் வழங்கப்படவில்லை.",
  "Invalid weather date.": "தவறான வானிலைத் தேதி.",
  "Weather dates are missing or duplicated.": "வானிலைத் தேதிகள் விடுபட்டுள்ளன அல்லது மீண்டும் இடம்பெற்றுள்ளன.",
  "Missing or invalid weather measurements.": "வானிலை அளவீடுகள் விடுபட்டுள்ளன அல்லது தவறாக உள்ளன.",
  "Weather period does not overlap the crop calendar.": "வானிலைத் தரவின் காலம் பயிர் காலத்துடன் பொருந்தவில்லை.",
  "Generic FAO stage-average coefficients.": "FAO வழங்கிய பொதுவான வளர்ச்சி நிலை சராசரிக் குணகங்கள்.",
  "Growth stages are calendar estimates.": "வளர்ச்சி நிலைகள் கால அட்டவணை மதிப்பீடுகள்.",
  "Not calibrated for this field or variety.":
    "இந்த வயல் அல்லது பயிர் வகைக்காகத் தனியாக அளவுத்திருத்தம் செய்யப்படவில்லை.",
  "Rainfall is not necessarily effective rainfall.": "பெய்யும் மழை முழுவதும் பயிருக்குப் பயன்படும் நீராக இருக்காது.",
  "Soil storage, irrigation and runoff are excluded.":
    "மண்ணில் சேமிக்கப்பட்ட நீர், பாசனம் மற்றும் நீரோட்டம் சேர்க்கப்படவில்லை.",
  "Not a prescribed irrigation volume or drought diagnosis.":
    "இது பரிந்துரைக்கப்பட்ட பாசன அளவோ வறட்சி கண்டறிதலோ அல்ல.",
  "Save the crop planting date and stage durations first.":
    "முதலில் நடவுத் தேதி மற்றும் வளர்ச்சி நிலைகளின் கால அளவுகளைச் சேமிக்கவும்.",
  "The saved crop profile no longer matches this farm.": "சேமிக்கப்பட்ட பயிர் விவரம் தற்போதைய வயலுடன் பொருந்தவில்லை.",
  "Confirm the farm coordinates within the supported Tamil Nadu region.":
    "ஆதரிக்கப்படும் தமிழ்நாட்டுப் பகுதிக்குள் வயலின் இருப்பிடத்தை உறுதிப்படுத்தவும்.",
  "Weather provider could not be reached.": "வானிலைத் தரவு வழங்குநரை அணுக முடியவில்லை.",
  "Weather data unavailable.": "வானிலைத் தரவு கிடைக்கவில்லை.",
  "Crop profile saved successfully.": "பயிர் விவரங்கள் வெற்றிகரமாகச் சேமிக்கப்பட்டன.",
  "Status refresh failed. Will retry automatically.":
    "நிலவரத்தைப் புதுப்பிக்க முடியவில்லை. தானாக மீண்டும் முயற்சிக்கப்படும்.",

  "No matching wholesale observations.": "பொருந்தக்கூடிய மொத்த விலைப் பதிவுகள் இல்லை.",

  "Forecast evidence checks passed.": "முன்னறிவிப்புக்குத் தேவையான தரவுச் சரிபார்ப்புகள் நிறைவடைந்தன.",

  "Insufficient forecast evidence.": "முன்னறிவிப்புக்குப் போதுமான ஆதாரத் தரவுகள் இல்லை.",

  "These reports are more than seven days old.": "இந்த அறிக்கைகள் ஏழு நாட்களுக்கு மேல் பழையவை.",

  available: "கிடைக்கிறது",
  partial: "பகுதியளவு கிடைக்கிறது",
  unavailable: "கிடைக்கவில்லை",
  stale: "பழைய தரவு",
  water: "நீர்",
  weather: "வானிலை",
  soil: "மண்",
  vegetation: "தாவர வளர்ச்சி",
  market: "சந்தை",
  persistence: "கடைசியாகப் பதிவான விலையை அடிப்படையாகக் கொண்ட முறை",
  recent_median: "சமீபத்திய ஏழு பதிவுகளின் நடுமதிப்பு முறை",

  "Farm coordinates are outside the supported Tamil Nadu region. Check coordinate order and redraw the boundary.":
    "வயலின் இருப்பிடம் ஆதரிக்கப்படும் தமிழ்நாட்டுப் பகுதிக்கு வெளியே உள்ளது. ஆயத்தொலைவுகளின் வரிசையைச் சரிபார்த்து எல்லையை மீண்டும் வரையவும்.",

  "The water estimates point in different directions": "நீர்த் தேவைக்கான மதிப்பீடுகள் வெவ்வேறு முடிவுகளைக் காட்டுகின்றன",

  "Reference water loss and crop-specific water use can differ. Check field moisture and irrigation records before acting.":
    "குறிப்பு நீர் இழப்பும் பயிருக்குரிய நீர்த் தேவையும் வேறுபடலாம். நடவடிக்கை எடுப்பதற்கு முன் வயல் ஈரத்தையும் பாசனப் பதிவுகளையும் சரிபார்க்கவும்.",

  "The data provider timed out.": "தரவு மூலத்தின் பதிலுக்கான நேரம் முடிந்தது.",
  "The data provider could not be reached.": "தரவு மூலத்தை அணுக முடியவில்லை.",
  "The data provider denied access.": "தரவு மூலம் அணுகலை மறுத்தது.",
  "The data provider is rate limiting requests.": "தரவு மூலம் கோரிக்கைகளின் எண்ணிக்கையைக் கட்டுப்படுத்துகிறது.",
  "The data provider returned invalid data.": "தரவு மூலம் செல்லுபடியாகாத தரவை அனுப்பியது.",
  "The data provider returned an HTTP error.": "தரவு மூலத்தின் இணையச் சேவையில் பிழை ஏற்பட்டது.",
  "Showing older saved soil estimates because refresh failed.":
    "புதுப்பிக்க முடியாததால் முன்பு சேமித்த மண் மதிப்பீடுகள் காட்டப்படுகின்றன.",
  "SoilGrids has no usable estimates at this point.":
    "இந்த இடத்திற்கு பயன்படுத்தக்கூடிய மண் மதிப்பீடுகள் SoilGrids இல் இல்லை.",
  "Select up to 90 archived days ending at least seven days ago.":
    "குறைந்தது ஏழு நாட்களுக்கு முன் முடியும் 90 நாட்கள் வரையிலான காலத்தைத் தேர்ந்தெடுக்கவும்.",
  "Archived weather did not match the requested Indian dates.":
    "கோரிய இந்திய நாட்காட்டித் தேதிகளுடன் வரலாற்று வானிலைத் தரவு பொருந்தவில்லை.",
  "One or more archived days are missing or invalid.":
    "ஒரு நாள் அல்லது அதற்கு மேற்பட்ட நாட்களுக்கான வரலாற்றுத் தரவு இல்லை அல்லது செல்லுபடியாகவில்லை.",
  "ERA5 dates must use Indian local days": "ERA5 தேதிகள் இந்திய உள்ளூர் நாட்காட்டியைப் பின்பற்ற வேண்டும்.",
  "Confirm the flooded-rice reference scenario to estimate rice evapotranspiration.":
    "நெல்லின் ஆவியீர்ப்பை மதிப்பிட, நீர் தேங்கிய நெல் வயல் குறிப்பை உறுதிப்படுத்தவும்.",
  "Flooded-rice reference uses the upper FAO end-stage coefficient of 0.90. It excludes puddling, ponded water storage, seepage and percolation.":
    "நீர் தேங்கிய நெல் வயல் கணக்கு, இறுதிப் பருவத்திற்கான FAO மேல் குணகம் 0.90 ஐப் பயன்படுத்துகிறது. சேற்றுழவு, தேங்கிய நீர் சேமிப்பு, பக்கவாட்டுக் கசிவு, மண்ணுக்குள் நீர் ஊடுருவல் இதில் சேர்க்கப்படவில்லை.",
  "No reported prices matched the requested market filters.":
    "தேர்ந்தெடுத்த சந்தை வடிகட்டிகளுக்குப் பொருந்தும் விலைப் பதிவுகள் இல்லை.",
  "Showing saved market reports because no newer matching reports were available.":
    "புதிய பொருத்தமான அறிக்கைகள் கிடைக்காததால் சேமித்த சந்தை அறிக்கைகள் காட்டப்படுகின்றன.",
  "Saved reported wholesale prices": "சேமித்த மொத்த விலைப் பதிவுகள்",
  "Satellite collection encountered a problem. Review its status.":
    "செயற்கைக்கோள் தரவு சேகரிப்பில் சிக்கல் ஏற்பட்டது. அதன் நிலையைப் பாருங்கள்.",
  "Satellite collection has yet to save a scene.":
    "செயற்கைக்கோள் தரவு சேகரிப்பு இதுவரை எந்தப் படத்தையும் சேமிக்கவில்லை.",

  "Farm boundary is missing or outside the supported region.":
    "வயலின் எல்லை பதிவு செய்யப்படவில்லை அல்லது ஆதரிக்கப்படும் பகுதிக்கு வெளியே உள்ளது.",

  "Historical precipitation rank only. It does not classify drought or measure field soil moisture, crop stress or irrigation.":
    "இது வரலாற்று மழைப்பொழிவின் தரவரிசை மட்டுமே. வறட்சி வகை, வயல் மண் ஈரம், பயிர் அழுத்தம் அல்லது பாசனத்தை இது அளப்பதில்லை.",

  "Complete recent and 30-year rainfall coverage is required":
    "அண்மைக் காலத்துக்கும் 30 ஆண்டுகளுக்கும் முழுமையான மழைப்பொழிவுத் தரவு தேவை.",

  "ERA5 precipitation dates are missing or misaligned":
    "ERA5 மழைப்பொழிவு தேதிகள் விடுபட்டுள்ளன அல்லது பொருந்தவில்லை.",

  "ERA5 precipitation must use UTC days and millimetres":
    "ERA5 மழைப்பொழிவு UTC நாட்களிலும் மில்லிமீட்டரிலும் இருக்க வேண்டும்.",

  "ERA5 variable units or fields do not match the request":
    "ERA5 தரவின் புலங்கள் அல்லது அளவுகள் கோரிக்கையுடன் பொருந்தவில்லை.",

  "ERA5 observations must use UTC days": "ERA5 தரவு UTC நாட்களை அடிப்படையாகக் கொண்டிருக்க வேண்டும்.",

  "Not enough matched satellite dates to validate the requested forecast horizon.":
    "கோரிய கணிப்புக் காலத்தைச் சரிபார்க்கப் போதுமான பொருந்தும் செயற்கைக்கோள் தேதிகள் இல்லை.",

  "Confirm the actual district of this farm.": "இந்த வயல் அமைந்துள்ள உண்மையான மாவட்டத்தை உறுதிப்படுத்தவும்.",

  "Source unavailable. Retry later.": "தரவு மூலம் தற்போது கிடைக்கவில்லை. பின்னர் மீண்டும் முயற்சிக்கவும்.",

  "Incomplete or invalid seven-day weather series.":
    "ஏழு நாட்களுக்கான வானிலைத் தரவு முழுமையாகவோ சரியாகவோ கிடைக்கவில்லை.",

  "No processed observations for the selected sensor. Enable automatic satellite collection.":
    "தேர்ந்தெடுக்கப்பட்ட உணரிக்கான செயற்கைக்கோள் பதிவுகள் இல்லை. தானியங்கி தரவு சேகரிப்பை இயக்கவும்.",

  "No comparable vegetation observation with sufficient valid coverage.":
    "போதுமான தரமான பரப்பளவைக் கொண்ட ஒப்பிடத்தக்க தாவரப் பதிவுகள் இல்லை.",

  "Vegetation indices are not direct disease or nutrient measurements.":
    "தாவரக் குறியீடுகள் நோய் அல்லது ஊட்டச்சத்தின் நேரடி அளவீடுகள் அல்ல.",

  "Unverified commodity price unit.": "விளைபொருள் விலையின் அலகு உறுதிப்படுத்தப்படவில்லை.",

  "No valid reported market prices.": "செல்லுபடியாகும் சந்தை விலைப் பதிவுகள் இல்லை.",

  "Reported wholesale prices, not guaranteed offers. Transport, fees and demand are not included.":
    "இவை பதிவான மொத்த விலைகள் மட்டுமே. உறுதியான விற்பனை விலைகள் அல்ல. போக்குவரத்து, கட்டணம் மற்றும் தேவை கணக்கில் சேர்க்கப்படவில்லை.",

  "Rainfall may not cover reference water loss": "மழைப்பொழிவு குறிப்பு நீர் இழப்பை ஈடுசெய்யாமல் போகலாம்.",

  "Forecast rainfall meets or exceeds reference water loss":
    "எதிர்பார்க்கப்படும் மழைப்பொழிவு குறிப்பு நீர் இழப்புக்கு சமமாகவோ அதிகமாகவோ உள்ளது.",

  "Check field moisture and irrigation records. This balance does not calculate crop-specific irrigation requirements.":
    "வயலின் ஈரப்பதத்தையும் பாசனப் பதிவுகளையும் சரிபார்க்கவும். இந்தக் கணக்கு குறிப்பிட்ட பயிருக்கான பாசனத் தேவையைக் கணக்கிடுவதில்லை.",

  "High modeled atmospheric humidity": "வானிலை மாதிரியில் அதிக காற்று ஈரப்பதம் மதிப்பிடப்பட்டுள்ளது.",

  "Check leaf wetness and visible crop symptoms. Humidity alone does not establish disease.":
    "இலைகளின் ஈரத்தையும் பயிரில் காணப்படும் அறிகுறிகளையும் சரிபார்க்கவும். ஈரப்பதத்தை மட்டும் வைத்து நோயை உறுதிப்படுத்த முடியாது.",

  "Use a field soil test before changing fertilizer or soil amendments. Regional estimates may differ from the actual field.":
    "உரம் அல்லது மண் சீரமைப்பு முறைகளை மாற்றுவதற்கு முன் மண் பரிசோதனை செய்யவும். பகுதி சார்ந்த மதிப்பீடுகள் வயலின் உண்மை நிலையிலிருந்து மாறுபடலாம்.",

  "Inspect field drainage and root-zone conditions. Surface texture alone does not determine irrigation needs.":
    "வயலின் வடிகால் வசதியையும் வேர்ப்பகுதியின் நிலையையும் ஆய்வு செய்யவும். மேற்பரப்பு மண்ணின் தன்மையை மட்டும் வைத்து பாசனத் தேவையைத் தீர்மானிக்க முடியாது.",

  "Satellite moisture index has declined": "செயற்கைக்கோள் ஈரப்பதக் குறியீடு குறைந்துள்ளது.",
  "Satellite greenness is below the recorded same-month range":
    "செயற்கைக்கோள் தாவரப் பசுமை அதே மாதத்தின் பதிவான வரம்பிற்குக் கீழே உள்ளது",
  "Inspect the field and check planting, harvest and canopy changes. A lower vegetation index does not identify a cause. Review again after the next usable image.":
    "வயலைப் பார்வையிட்டு நடவு, அறுவடை மற்றும் தாவர மூடல் மாற்றங்களைச் சரிபாருங்கள். குறைந்த தாவரக் குறியீடு காரணத்தை அடையாளம் காட்டாது. அடுத்த பயன்படுத்தக்கூடிய படத்திற்குப் பிறகு மீண்டும் பரிசீலிக்கவும்.",

  "Inspect recent field conditions and irrigation records. Crop development and field operations may also explain the change.":
    "சமீபத்திய வயல் நிலையையும் பாசனப் பதிவுகளையும் ஆய்வு செய்யவும். பயிர் வளர்ச்சி மற்றும் வயல் பணிகளும் இந்த மாற்றத்திற்குக் காரணமாக இருக்கலாம்.",

  "Recent market reports are available": "சமீபத்திய சந்தை விலை அறிக்கைகள் கிடைக்கின்றன.",

  "Compare markets for the same variety and grade. Confirm actual selling prices and transport costs before arranging a sale.":
    "ஒரே வகை மற்றும் தரமுள்ள விளைபொருட்களின் சந்தை விலைகளை ஒப்பிடவும். விற்பனைக்கு முன் உண்மையான விலையையும் போக்குவரத்துச் செலவையும் உறுதிப்படுத்தவும்.",

  "Specify the farm crop.": "வயலில் பயிரிடப்பட்ட பயிரைக் குறிப்பிடவும்.",
  "Estimated crop stage": "மதிப்பிடப்பட்ட பயிர் வளர்ச்சி நிலை",
  "Field note awaiting review": "மதிப்பாய்வுக்குக் காத்திருக்கும் வயல் குறிப்பு",
  "Review the saved farm budget scenario": "சேமித்த வயல் வரவு செலவுச் சூழலைப் பரிசீலிக்கவும்",
  "Modeled rain reaches a heavy-rain reference amount": "மாதிரி மழை கனமழைக் குறிப்பு அளவை எட்டுகிறது",
  "Check field drainage before the indicated days and review official weather advisories. The forecast uses Indian calendar days and does not establish an IMD warning or field flooding.":
    "குறிப்பிட்ட நாட்களுக்கு முன் வயல் வடிகாலைச் சரிபார்த்து அதிகாரப்பூர்வ வானிலை அறிவுரைகளைப் பாருங்கள். கணிப்பு இந்திய நாள்காட்டி நாட்களைப் பயன்படுத்துகிறது. இது IMD எச்சரிக்கையோ வயல் வெள்ள ஆதாரமோ அல்ல.",
  "Farmer-saved educational scenario": "விவசாயி சேமித்த கல்விப் பயிற்சிச் சூழல்",
  "Confirm entered costs, sale quantity and price assumptions before making a marketing decision.":
    "விற்பனை முடிவெடுக்கும் முன் உள்ளிட்ட செலவுகள், விற்பனை அளவு, விலை அனுமானங்களை உறுதி செய்யுங்கள்.",
  "Recent modeled rainfall was below the historical median":
    "அண்மைய மாதிரி மழைப்பொழிவு வரலாற்று இடைநிலையை விடக் குறைவாக இருந்தது",
  "Check field moisture and recent irrigation records. The regional rainfall comparison does not measure soil moisture or classify drought.":
    "வயல் ஈரத்தையும் அண்மைய பாசனப் பதிவுகளையும் சரிபாருங்கள். இந்த மண்டல மழைப்பொழிவு ஒப்பீடு மண் ஈரத்தை அளவிடவோ வறட்சியை வகைப்படுத்தவோ இல்லை.",
  "Farmer-entered field note": "விவசாயி உள்ளிட்ட வயல் குறிப்பு",
  "Revisit the recorded field condition and update the note if the situation changes.":
    "பதிவுசெய்த வயல் நிலையை மீண்டும் பாருங்கள். நிலை மாறினால் குறிப்பைப் புதுப்பிக்கவும்.",
  "Use the planting date as a guide and check the actual crop stage in the field.":
    "நடவு தேதியை வழிகாட்டியாகக் கொண்டு, வயலில் பயிரின் உண்மையான வளர்ச்சி நிலையைச் சரிபார்க்கவும்.",
  "Crop water estimate": "பயிரின் மதிப்பிடப்பட்ட நீர்த் தேவை",
  "Compare rain with estimated crop water use, then check field moisture and irrigation records.":
    "மழையுடன் மதிப்பிடப்பட்ட பயிரின் நீர்த் தேவையை ஒப்பிட்டு, வயல் ஈரப்பதத்தையும் பாசனப் பதிவுகளையும் சரிபார்க்கவும்.",
  "Weather forecast is stale or outside the current Indian calendar.":
    "வானிலை முன்னறிவிப்பு பழையது அல்லது தற்போதைய இந்திய நாட்காட்டித் தேதிகளுக்குப் பொருந்தவில்லை.",
  "Weather forecast does not match the current Indian calendar":
    "வானிலை முன்னறிவிப்பு தற்போதைய இந்திய நாட்காட்டித் தேதிகளுக்குப் பொருந்தவில்லை.",
  "Provider unavailable or response invalid; retry later":
    "தரவு மூலம் கிடைக்கவில்லை அல்லது பதில் செல்லுபடியாகவில்லை. பிறகு மீண்டும் முயலவும்.",
  "Satellite processing is busy; retry later": "செயற்கைக்கோள் படச் செயலாக்கம் நடைபெறுகிறது. பிறகு மீண்டும் முயலவும்.",
  timestamp: "ஆதார நேரம்",
  "rainfall mm": "மழை (mm)",
  "reference et mm": "குறிப்பு ஆவியீர்ப்பு (mm)",
  "balance mm": "நீர் சமநிலை (mm)",
  "humidity percent": "ஈரப்பதம் (%)",
  timezone: "நேர மண்டலம்",
  depth: "ஆழம்",
  mean: "சராசரி",
  lower: "கீழ் மதிப்பீடு",
  upper: "மேல் மதிப்பீடு",
  "latest date": "சமீபத்திய தேதி",
  "latest value": "சமீபத்திய மதிப்பு",
  "latest coverage": "சமீபத்திய பயன்பாட்டுப் பரப்பு",
  previous: "முந்தைய தேதி",
  "report date": "அறிக்கை தேதி",
  "provider retrieved at": "மூலத்திலிருந்து பெறப்பட்ட நேரம்",
  "planting date": "நடவு தேதி",
  "covered days": "கணக்கிடப்பட்ட நாட்கள்",
  "weather source": "வானிலை மூலம்",
  "rainfall minus crop et mm": "மழை கழித்த பயிர் நீர்த் தேவை (mm)",

  "Current-season yield predictions require a modern validated model. Historical estimates are not current predictions.":
    "நடப்புப் பருவ மகசூலைக் கணிக்க சமீபத்திய தரவுகளுடன் சரிபார்க்கப்பட்ட மாதிரி தேவை. பழைய மதிப்பீடுகள் தற்போதைய கணிப்புகள் அல்ல.",

  "Regional screening does not replace field inspection.": "பகுதி சார்ந்த மதிப்பீடு நேரடி வயல் ஆய்வுக்கு மாற்றாகாது.",

  "No direct disease diagnosis or guaranteed market outcome.":
    "நேரடி நோய் கண்டறிதலோ உறுதியான சந்தை முடிவுகளோ வழங்கப்படவில்லை.",

  "District is user-reported, not independently geocoded.":
    "மாவட்டம் பயனரால் தெரிவிக்கப்பட்டது. இருப்பிடத் தரவின் மூலம் தனியாக உறுதிப்படுத்தப்படவில்லை.",

  "No stored observations for this market series.": "இந்தச் சந்தை விலைத் தொடருக்கான சேமிக்கப்பட்ட பதிவுகள் இல்லை.",

  "At least 30 reported dates for the same market, crop, variety and grade are required.":
    "ஒரே சந்தை, பயிர், வகை மற்றும் தரத்திற்குக் குறைந்தது 30 வெவ்வேறு தேதிகளின் விலைப் பதிவுகள் தேவை.",

  "Insufficient consecutive-day holdout observations. Missing dates were not filled.":
    "முன்னறிவிப்பைச் சரிபார்க்கப் போதுமான தொடர்ச்சியான நாள் பதிவுகள் இல்லை. விடுபட்ட தேதிகளுக்குப் போலியான மதிப்புகள் சேர்க்கப்படவில்லை.",

  "The last reported date is stale or recent coverage is too sparse for a next-day forecast.":
    "கடைசிப் பதிவு பழையதாக உள்ளது அல்லது அடுத்த நாள் விலையைக் கணிக்கச் சமீபத்திய பதிவுகள் போதவில்லை.",

  "Statistics describe stored reported modal prices only. Missing observations are not interpolated. Reporting coverage is not trading volume or demand.":
    "இந்தப் புள்ளிவிவரங்கள் சேமிக்கப்பட்ட பொதுவான சந்தை விலைகளை மட்டுமே விளக்குகின்றன. விடுபட்ட பதிவுகளுக்கு இடைப்பட்ட மதிப்புகள் உருவாக்கப்படவில்லை. பதிவுகளின் நிறைவு வர்த்தக அளவையோ தேவையையோ குறிக்காது.",

  "Method selection used earlier validation dates. Chronological next-day error is from later held-out dates. It describes the tested sample and is not a calibrated prediction interval.":
    "முந்தைய சரிபார்ப்புத் தேதிகளைக் கொண்டு கணிப்பு முறை தேர்ந்தெடுக்கப்பட்டது. பின்னர் ஒதுக்கப்பட்ட தேதிகளைக் கொண்டு கணிப்புப் பிழை மதிப்பிடப்பட்டது. இது சோதிக்கப்பட்ட தரவுகளுக்கான பிழை மட்டுமே; உறுதிப்படுத்தப்பட்ட கணிப்பு வரம்பு அல்ல.",
};

const soilTextures: Record<string, string> = {
  clay: "களிமண்",
  sand: "மணல் மண்",
  silt: "வண்டல் மண்",
  loam: "கலப்பு மண்",
  "clay loam": "களிமண் கலந்த மண்",
  "sandy loam": "மணல் கலந்த மண்",
  "silt loam": "வண்டல் கலந்த மண்",
  "sandy clay": "மணல் கலந்த களிமண்",
  "silty clay": "வண்டல் கலந்த களிமண்",
  "sandy clay loam": "மணலும் களிமண்ணும் கலந்த மண்",
  "silty clay loam": "வண்டலும் களிமண்ணும் கலந்த மண்",
  "loamy sand": "கலப்பு மண் சேர்ந்த மணல் மண்",
};

export function translateScientific(language: "en" | "ta", message: string): string {
  if (language === "en") return Object.hasOwn(plainEnglish, message) ? plainEnglish[message] : message;

  if (Object.hasOwn(scientificMessages, message)) {
    return scientificMessages[message];
  }

  const soil = message.trim().toLowerCase();
  if (Object.hasOwn(soilTextures, soil)) return soilTextures[soil];

  const temperature = message.match(
    /^Forecast temperatures range from (-?\d+(?:\.\d+)?) to (-?\d+(?:\.\d+)?) degrees Celsius\. Compare with locally recommended conditions for your crop and growth stage\.$/,
  );

  if (temperature) {
    return `எதிர்பார்க்கப்படும் வெப்பநிலை ${temperature[1]} முதல் ${temperature[2]} °C வரை உள்ளது. உங்கள் பயிருக்கும் வளர்ச்சி நிலைக்கும் பரிந்துரைக்கப்பட்ட உள்ளூர் நிலைகளுடன் ஒப்பிடவும்.`;
  }

  const stagePrefix = "Estimated crop stage: ";

  if (message.startsWith(stagePrefix)) {
    return (
      "மதிப்பிடப்பட்ட பயிர் வளர்ச்சி நிலை: " + translateScientific(language, message.slice(stagePrefix.length))
    );
  }

  const phPrefix = "Estimated surface soil pH: ";
  if (message.startsWith(phPrefix)) {
    return "மேற்பரப்பு மண்ணின் மதிப்பிடப்பட்ட pH: " + message.slice(phPrefix.length);
  }

  const texturePrefix = "Estimated soil texture: ";
  if (message.startsWith(texturePrefix)) {
    const texture = message.slice(texturePrefix.length);
    return "மண்ணின் மதிப்பிடப்பட்ட தன்மை: " + (soilTextures[texture.toLowerCase()] ?? texture);
  }

  return message;
}
