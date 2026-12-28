// Reads the day, month, district and kind of work a question names. Fixed rules, no model.
const { indianDate } = require("./localDates");
const { officialDistrict, districtWords } = require("./marketNames");
const DAY = 86400000;
const addDays = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const weekdays = [
  ["sunday", "ஞாயிற"],
  ["monday", "திங்கட்கிழமை|திங்கள்"],
  ["tuesday", "செவ்வாய்"],
  ["wednesday", "புதன்"],
  ["thursday", "வியாழ"],
  ["friday", "வெள்ளிக்கிழமை"],
  ["saturday", "சனிக்கிழமை|சனி"],
];
const months = [
  ["jan(uary)?", "ஜனவரி|தை மாத"],
  ["feb(ruary)?", "பிப்ரவரி"],
  ["mar(ch)?", "மார்ச்"],
  ["apr(il)?", "ஏப்ரல்"],
  // "May I sow?" is a request, not a month.
  ["(?<=(?:in|during|of|by|\\d|\\dst|\\dnd|\\drd|\\dth) )may|may(?= \\d)", "மே மாத"],
  ["june?", "ஜூன்"],
  ["july?", "ஜூலை"],
  ["aug(ust)?", "ஆகஸ்ட்"],
  ["sep(t(ember)?)?", "செப்டம்பர்"],
  ["oct(ober)?", "அக்டோபர்"],
  ["nov(ember)?", "நவம்பர்"],
  ["dec(ember)?", "டிசம்பர்"],
];
const named = (question, list) =>
  list.findIndex(([en, ta]) => new RegExp(`\\b(${en})\\b|(${ta})`, "i").test(question));
/** The single calendar day a question is about, or null. A plain weekday means its next occurrence. */
function askedDay(question, today = indianDate()) {
  const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(question)?.[1];
  if (iso) return Number.isFinite(Date.parse(iso)) ? iso : null;
  // The second half of each line is Tamil typed in English letters, in its usual spellings.
  if (/day after tomorrow|நாளை மறுநாள்|நாளை மறுதினம்|நாளன்னைக்கு|\bna+la+n+(ai|i|a)?k+u\b/i.test(question))
    return addDays(today, 2);
  if (/tomorrow|நாளை|\bna+la+i(k+u)?\b/i.test(question)) return addDays(today, 1);
  if (/yesterday|last night|நேற்று|நேத்து|\bne(t|th|tt)+[hr]*u\b/i.test(question)) return addDays(today, -1);
  if (
    /\btoday\b|\btonight\b|right now|இன்று|இன்றைய|இன்றிரவு|இன்னைக்கு|இன்னிக்கு|\binn?(ai|i)?k+u\b|\bindru\b/i.test(
      question,
    )
  )
    return today;
  if (/new year|புத்தாண்டு/i.test(question))
    return `${Number(today.slice(0, 4)) + (today.slice(5) === "01-01" ? 0 : 1)}-01-01`;
  const month = named(question, months);
  const date =
    month >= 0 &&
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (?:${months[month][0]})\\b|\\b(?:${months[month][0]}) (\\d{1,2})\\b|(?:${months[month][1]}) (\\d{1,2})`,
      "i",
    ).exec(question);
  const number = date && Number(date.slice(1).find((v) => /^\d{1,2}$/.test(v || "")));
  if (number) {
    const year = Number(today.slice(0, 4)),
      at = (y) => `${y}-${String(month + 1).padStart(2, "0")}-${String(number).padStart(2, "0")}`,
      // Close to the turn of the year, "2 January" means the coming one.
      best = [at(year - 1), at(year), at(year + 1)].sort(
        (a, b) => Math.abs(Date.parse(a) - Date.parse(today)) - Math.abs(Date.parse(b) - Date.parse(today)),
      )[0];
    return Number.isFinite(Date.parse(best)) ? best : null;
  }
  // "On the 30th" names no month, so it is the closest 30th.
  const bare =
    month < 0 &&
    /\b(?:on|by|for|before|till|until) the (\d{1,2})(?:st|nd|rd|th)\b|(\d{1,2}) ?(?:ஆம்|ம்)? ?தேதி|\b(\d{1,2}) ?(?:a?a?m|th|m)? ?the+th?i\b/i.exec(
      question,
    );
  if (bare) {
    const on = String(bare.slice(1).find(Boolean)).padStart(2, "0"),
      first = Date.parse(today.slice(0, 7) + "-01"),
      near = [first - DAY, first, first + 32 * DAY]
        .map((at) => new Date(at).toISOString().slice(0, 7) + "-" + on)
        .filter((date) => new Date(Date.parse(date) || 0).toISOString().slice(0, 10) === date)
        .sort(
          (a, b) => Math.abs(Date.parse(a) - Date.parse(today)) - Math.abs(Date.parse(b) - Date.parse(today)),
        );
    return near[0] || null;
  }
  const weekday = named(question, weekdays);
  if (weekday < 0) return null;
  return addDays(today, (weekday - new Date(Date.parse(today)).getUTCDay() + 7) % 7);
}
/** The days a phrase such as "this week" or "at the weekend" covers, or null. */
function askedSpan(question, today = indianDate()) {
  if (/this week|next few days|coming days|இந்த வார|வரும் நாட்கள்|\b(indha|intha) va+ra/i.test(question))
    return { from: today, to: addDays(today, 6) };
  if (!/weekend|வார இறுதி/i.test(question)) return null;
  const weekday = new Date(Date.parse(today)).getUTCDay(),
    sunday = addDays(today, (7 - weekday) % 7);
  return {
    from: /before|until|till|\bby\b|வரை|முன்/i.test(question) || !weekday ? today : addDays(sunday, -1),
    to: sunday,
  };
}
/** "And the day after that?" counts on from the day named before it. */
function dayAfter(question, previous, today = indianDate()) {
  if (
    !/day after( that)?\b(?! tomorrow)|(next|following) day\b|மறுநாள்|அடுத்த நாள்|\badutha na+l\b/i.test(
      question,
    )
  )
    return null;
  const before = askedDay(question, today) ?? askedDay(previous || "", today);
  return before && !/tomorrow|நாளை/i.test(question) ? addDays(before, 1) : null;
}
/** Month number for a sowing question, or null. */
const askedMonth = (question, today = indianDate()) => {
  if (/next month|அடுத்த மாத/i.test(question)) return (Number(today.slice(5, 7)) % 12) + 1;
  return named(question, months) + 1 || null;
};
const tamilDistricts = {
  அரியலூர்: "Ariyalur",
  செங்கல்பட்டு: "Chengalpattu",
  சென்னை: "Chennai",
  கோயம்புத்தூர்: "Coimbatore",
  கடலூர்: "Cuddalore",
  தர்மபுரி: "Dharmapuri",
  திண்டுக்கல்: "Dindigul",
  ஈரோடு: "Erode",
  கள்ளக்குறிச்சி: "Kallakurichi",
  காஞ்சிபுரம்: "Kancheepuram",
  கன்னியாகுமரி: "Kanniyakumari",
  கரூர்: "Karur",
  கிருஷ்ணகிரி: "Krishnagiri",
  மதுரை: "Madurai",
  மயிலாடுதுறை: "Mayiladuthurai",
  நாகப்பட்டினம்: "Nagapattinam",
  நாமக்கல்: "Namakkal",
  நீலகிரி: "Nilgiris",
  பெரம்பலூர்: "Perambalur",
  புதுக்கோட்டை: "Pudukkottai",
  ராமநாதபுரம்: "Ramanathapuram",
  ராணிப்பேட்டை: "Ranipet",
  சேலம்: "Salem",
  சிவகங்கை: "Sivaganga",
  தென்காசி: "Tenkasi",
  தஞ்சாவூர்: "Thanjavur",
  தேனி: "Theni",
  தூத்துக்குடி: "Thoothukudi",
  திருச்சி: "Tiruchirappalli",
  திருநெல்வேலி: "Tirunelveli",
  திருப்பத்தூர்: "Tirupathur",
  திருப்பூர்: "Tiruppur",
  திருவள்ளூர்: "Tiruvallur",
  திருவண்ணாமலை: "Tiruvannamalai",
  திருவாரூர்: "Tiruvarur",
  வேலூர்: "Vellore",
  விழுப்புரம்: "Viluppuram",
  விருதுநகர்: "Virudhunagar",
};
/** The Tamil spelling of a district, or the name as given. */
const tamilDistrict = (name) =>
  Object.keys(tamilDistricts).find((word) => tamilDistricts[word] === officialDistrict(name)) ??
  officialDistrict(name);
// Tamil case endings change the last letter: சேலம் → சேலத்தில், ஈரோடு → ஈரோட்டில்.
const stem = (word) => (/ம்$/u.test(word) ? word.replace(/ம்$/u, "(?:ம்|த்)") : word.replace(/(டு|ர்|ல்|ு)$/u, ""));
const districtPatterns = [
  ...[...districtWords]
    .filter((word) => !["tamil", "nadu"].includes(word))
    .map((word) => [
      new RegExp(`\\b${word}\\b`, "i"),
      officialDistrict(word.replace(/\b\w/g, (letter) => letter.toUpperCase())),
    ]),
  // Short names that are also everyday words count only with a place ending: நெல்லை is also "the paddy".
  [/(?<![\p{L}\p{M}])நெல்லை(யில்|க்கு| மாவட்ட)[\p{L}\p{M}]*/u, "Tirunelveli"],
  [/(?<![\p{L}\p{M}])கோவை(?!க்காய்)[\p{L}\p{M}]*/u, "Coimbatore"],
  ...Object.entries(tamilDistricts).map(([word, name]) => [
    new RegExp(`(?<![\\p{L}\\p{M}])${stem(word)}[\\p{L}\\p{M}]*`, "u"),
    officialDistrict(name),
  ]),
];
/** The Tamil Nadu district named in a question, in its official spelling, and the question without it. */
function askedDistrict(question) {
  for (const [pattern, name] of districtPatterns)
    if (pattern.test(question)) return { district: name, rest: question.replace(pattern, " ") };
  return { district: null, rest: question };
}
const work = {
  irrigation: /irrigat|water(ed|ing)|பாசன|நீர் பாய்ச்ச|தண்ணீர் (விட்ட|பாய்ச்ச)|தண்ணீர்.{0,12}பாய்ச்சி/i,
  input: /fertili[sz]|urea|\bdap\b|potash|manure|spray|seeds?\b|உரம்|உரத்|உரமிட்ட|யூரியா|தெளித்த|மருந்து|விதைக்கு/i,
  harvest: /harvest|அறுவடை/i,
  sale: /\bs(old|ale|ell)\b|விற்ற|விற்பனை/i,
  labour: /labou?r|wages|workers|கூலி|ஆட்கள்/i,
  machinery: /machin|tractor|இயந்திர|டிராக்டர்/i,
  scouting: /scout|பூச்சி ஆய்வு/i,
  transport: /transport|போக்குவரத்து/i,
};
const askedWork = (question) => Object.keys(work).find((kind) => work[kind].test(question)) || null;
/** Whether an expense belongs to a kind of work. Farmers type the category themselves, in either language. */
const spentOn = (kind, event) =>
  event.kind === "expense" && work[kind].test(`${event.category || ""} ${event.note || ""}`);
module.exports = {
  spentOn,
  tamilDistrict,
  askedSpan,
  dayAfter,
  askedDay,
  askedMonth,
  askedDistrict,
  askedWork,
};
