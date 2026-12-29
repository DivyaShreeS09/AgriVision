/** The fictional sample farm is written in English. These are its own sentences in Tamil; real accounts never use them. */
const sentences: [string, string][] = [
  ["Canal-side paddy field", "கால்வாய் ஓர நெல் வயல்"],
  ["Kaveri Selvam (sample farmer)", "காவேரி செல்வம் (மாதிரி விவசாயி)"],
  ["Delta Grain Traders (sample trader)", "டெல்டா தானிய வணிகர்கள் (மாதிரி வணிகர்)"],
  ["Delta Grain Traders (sample)", "டெல்டா தானிய வணிகர்கள் (மாதிரி)"],
  ["Sample laboratory (fictional)", "மாதிரி ஆய்வகம் (கற்பனை)"],
  ["Clay loam", "களிமண் கலந்த வண்டல்"],
  ["Black gram 2026", "உளுந்து 2026"],
  ["Kuruvai 2026", "குறுவை 2026"],
  ["Samba 2026", "சம்பா 2026"],
  [
    "Seed broadcast into the moist soil after the Samba harvest.",
    "சம்பா அறுவடைக்குப் பின் ஈர மண்ணில் விதை தூவப்பட்டது.",
  ],
  ["Seed for the whole field.", "முழு வயலுக்கும் விதை."],
  ["Hand weeding, two days.", "கைக்களை எடுப்பு, இரண்டு நாட்கள்."],
  [
    "Materials bought after the local extension officer visited.",
    "உள்ளூர் வேளாண் விரிவாக்க அலுவலர் பார்வையிட்ட பின் வாங்கிய பொருட்கள்.",
  ],
  ["Pulling, drying and threshing.", "செடி பிடுங்குதல், உலர்த்துதல், அடித்தல்."],
  ["Dry, cleaned", "உலர்ந்தது, சுத்தம் செய்தது"],
  ["Broken and damp grain set aside.", "உடைந்த, ஈரமான தானியம் தனியே வைக்கப்பட்டது."],
  ["Sold at Rs 75 a kg to a pulse mill.", "பருப்பு ஆலைக்கு கிலோ ₹75 வீதம் விற்கப்பட்டது."],
  ["Two passes with a hired rotavator.", "வாடகை ரோட்டவேட்டரால் இரண்டு முறை உழவு."],
  ["Machine transplanting finished in two days.", "இயந்திர நடவு இரண்டு நாட்களில் முடிந்தது."],
  ["Certified seed and nursery trays.", "சான்று பெற்ற விதையும் நாற்றுத் தட்டுகளும்."],
  ["Nursery and transplanting.", "நாற்றங்காலும் நடவும்."],
  ["Bought against the soil test report.", "மண் பரிசோதனை அறிக்கைப்படி வாங்கியது."],
  ["Canal water. All turns since transplanting, added up.", "கால்வாய் நீர். நடவுக்குப் பின் பாய்ச்சிய அனைத்தின் கூட்டு."],
  ["Canal water. July turns, added up.", "கால்வாய் நீர். ஜூலையில் பாய்ச்சியவற்றின் கூட்டு."],
  ["Canal water. August turns, added up.", "கால்வாய் நீர். ஆகஸ்டில் பாய்ச்சியவற்றின் கூட்டு."],
  ["Canal water after a dry week.", "வறண்ட வாரத்துக்குப் பின் கால்வாய் நீர்."],
  ["Canal water.", "கால்வாய் நீர்."],
  ["Weeding by hand.", "கையால் களையெடுப்பு."],
  [
    "Even stand. A few pale rows near the south bund.",
    "பயிர் சீராக உள்ளது. தெற்கு வரப்பருகே சில வரிசைகள் வெளிறியுள்ளன.",
  ],
  ["Combine harvester hire.", "அறுவடை இயந்திர வாடகை."],
  ["Moisture checked at the yard", "களத்தில் ஈரப்பதம் சரிபார்க்கப்பட்டது"],
  ["Field to yard, then to the trader.", "வயலிலிருந்து களம், பிறகு வணிகரிடம்."],
  ["Weight lost in drying and handling.", "உலர்த்துதலிலும் கையாளுதலிலும் குறைந்த எடை."],
  ["Sold at Rs 24 a kg.", "கிலோ ₹24 வீதம் விற்கப்பட்டது."],
  ["Puddling and levelling.", "சேற்றுழவும் சமன்படுத்தலும்."],
  ["Seedlings 25 days old. West side finished last.", "நாற்றின் வயது 25 நாட்கள். மேற்குப் பக்கம் கடைசியாக நடப்பட்டது."],
  ["Certified seed.", "சான்று பெற்ற விதை."],
  ["First purchase for the season.", "இப்பருவத்தின் முதல் கொள்முதல்."],
  ["Top dressing across the field.", "வயல் முழுவதும் மேலுரம்."],
  [
    "Heavy rain. Water stood in the south-west corner, so the drain was opened.",
    "கனமழை. தென்மேற்கு மூலையில் நீர் தேங்கியதால் வடிகால் திறக்கப்பட்டது.",
  ],
  ["Weeding and drain clearing.", "களையெடுப்பும் வடிகால் சுத்தமும்."],
  [
    "Panicles forming. Plants on the west side are shorter than the rest.",
    "கதிர் உருவாகிறது. மேற்குப் பக்கச் செடிகள் மற்றவற்றைவிடக் குட்டை.",
  ],
  ["Paddy straw bales, Kuruvai", "குறுவை வைக்கோல் கட்டுகள்"],
  ["Paddy, ADT 43, last lot", "நெல், ADT 43, கடைசித் தொகுதி"],
  ["Paddy, ADT 39, new Samba crop", "நெல், ADT 39, புதிய சம்பா பயிர்"],
  ["Paddy, ADT 43", "நெல், ADT 43"],
  ["Black gram, VBN 8", "உளுந்து, VBN 8"],
  ["Bags weighed and sealed before loading.", "ஏற்றும் முன் மூட்டைகள் எடையிட்டு முத்திரையிடப்பட்டன."],
  ["Weight matched the dispatch note.", "எடை அனுப்பல் சீட்டுடன் பொருந்தியது."],
  ["Samba harvest and transport", "சம்பா அறுவடையும் போக்குவரத்தும்"],
  [
    "Plan the harvest week with the buyer: field checks first, then lorries, bags and the first load.",
    "வாங்குபவருடன் அறுவடை வாரத்தைத் திட்டமிடுதல்: முதலில் வயல் சோதனை, பிறகு லாரி, மூட்டை, முதல் சரக்கு.",
  ],
  [
    "Walk the shorter patch on the west side and note soil moisture",
    "மேற்குப் பக்கத்தில் குட்டையான பகுதியைச் சுற்றிப் பார்த்து மண் ஈரத்தைக் குறித்துக்கொள்ளவும்",
  ],
  ["Send 400 clean gunny bags to the yard", "400 சுத்தமான சாக்குப் பைகளைக் களத்துக்கு அனுப்பவும்"],
  ["Confirm two lorries for the harvest week", "அறுவடை வாரத்துக்கு இரண்டு லாரிகளை உறுதி செய்யவும்"],
  ["Book the combine harvester", "அறுவடை இயந்திரத்தைப் பதிவு செய்யவும்"],
  [
    "Check the west side before fixing the harvest date, because the field walk found shorter plants there.",
    "வயலைச் சுற்றியபோது மேற்குப் பக்கத்தில் குட்டையான செடிகள் காணப்பட்டதால், அறுவடைத் தேதியை முடிவு செய்யும் முன் அங்கு பார்க்கவும்.",
  ],
  [
    "Send the first load only after both sides have checked its weight and moisture.",
    "இரு தரப்பும் எடையையும் ஈரப்பதத்தையும் சரிபார்த்த பிறகே முதல் சரக்கை அனுப்பவும்.",
  ],
  ["Harvest week call", "அறுவடை வார அழைப்பு"],
  [
    "Agree the harvest dates, lorry times and who checks the first load.",
    "அறுவடைத் தேதிகள், லாரி நேரம், முதல் சரக்கை யார் சரிபார்ப்பது என்பதை முடிவு செய்யவும்.",
  ],
  ["Phone call", "தொலைபேசி அழைப்பு"],
  ["Bring the latest field walk notes", "சமீபத்திய வயல் பார்வைக் குறிப்புகளைக் கொண்டு வரவும்"],
  [
    "Paler leaves on the shorter plants along the west side. Cause not known.",
    "மேற்குப் பக்கத்திலுள்ள குட்டையான செடிகளின் இலைகள் வெளிறியுள்ளன. காரணம் தெரியவில்லை.",
  ],
];
// Longer sentences first, so a short one never replaces part of a long one.
const ordered = [...sentences].sort((a, b) => b[0].length - a[0].length);

function translate<T>(value: T): T {
  if (typeof value === "string")
    return ordered.reduce(
      (words, [en, ta]) => (words.includes(en) ? words.replaceAll(en, ta) : words),
      value as string,
    ) as T;
  if (Array.isArray(value)) return value.map(translate) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, translate(item)])) as T;
  return value;
}

/** Shows the sample farm's own records in Tamil. Outside the demo every record keeps the words its owner wrote. */
export const sampleIn = <T>(language: "en" | "ta", value: T): T =>
  language === "ta" && typeof document !== "undefined" && "demo" in document.documentElement.dataset
    ? translate(value)
    : value;
