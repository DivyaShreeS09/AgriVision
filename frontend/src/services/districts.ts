/** Tamil names of the 38 districts, under their official spellings and the ones price reports use. */
const districts: Record<string, string> = {
  Ariyalur: "அரியலூர்",
  Chengalpattu: "செங்கல்பட்டு",
  Chennai: "சென்னை",
  Coimbatore: "கோயம்புத்தூர்",
  Cuddalore: "கடலூர்",
  Dharmapuri: "தர்மபுரி",
  Dindigul: "திண்டுக்கல்",
  Erode: "ஈரோடு",
  Kallakurichi: "கள்ளக்குறிச்சி",
  Kancheepuram: "காஞ்சிபுரம்",
  Kanniyakumari: "கன்னியாகுமரி",
  Karur: "கரூர்",
  Krishnagiri: "கிருஷ்ணகிரி",
  Madurai: "மதுரை",
  Mayiladuthurai: "மயிலாடுதுறை",
  Nagapattinam: "நாகப்பட்டினம்",
  Namakkal: "நாமக்கல்",
  Nilgiris: "நீலகிரி",
  Perambalur: "பெரம்பலூர்",
  Pudukkottai: "புதுக்கோட்டை",
  Ramanathapuram: "ராமநாதபுரம்",
  Ranipet: "ராணிப்பேட்டை",
  Salem: "சேலம்",
  Sivaganga: "சிவகங்கை",
  Tenkasi: "தென்காசி",
  Thanjavur: "தஞ்சாவூர்",
  Theni: "தேனி",
  Thoothukudi: "தூத்துக்குடி",
  Tiruchirappalli: "திருச்சி",
  Tirunelveli: "திருநெல்வேலி",
  Tirupathur: "திருப்பத்தூர்",
  Tiruppur: "திருப்பூர்",
  Tiruvallur: "திருவள்ளூர்",
  Tiruvannamalai: "திருவண்ணாமலை",
  Tiruvarur: "திருவாரூர்",
  Vellore: "வேலூர்",
  Viluppuram: "விழுப்புரம்",
  Virudhunagar: "விருதுநகர்",
  Chengalpet: "செங்கல்பட்டு",
  Kanchipuram: "காஞ்சிபுரம்",
  Kannyiakumari: "கன்னியாகுமரி",
  Kanyakumari: "கன்னியாகுமரி",
  "The Nilgiris": "நீலகிரி",
  Thenkasi: "தென்காசி",
  Thiruchirappalli: "திருச்சி",
  Thirupathur: "திருப்பத்தூர்",
  Thiruppur: "திருப்பூர்",
  Thiruvallur: "திருவள்ளூர்",
  Thiruvannamalai: "திருவண்ணாமலை",
  Villupuram: "விழுப்புரம்",
  Sivagangai: "சிவகங்கை",
  Thiruvarur: "திருவாரூர்",
};
const tamil = new Map(Object.entries(districts).map(([name, ta]) => [name.toLowerCase(), ta]));

/** A place outside the list, or one the farmer typed in Tamil, stays as it was written. */
export const districtLabel = (language: "en" | "ta", name: string) =>
  (language === "ta" &&
    tamil.get(
      name
        .trim()
        .toLowerCase()
        .replace(/ district$/, ""),
    )) ||
  name;
