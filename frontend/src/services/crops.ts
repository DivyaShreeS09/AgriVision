/** Crops farmers sell most, with their Tamil names. */
export const commonCrops: [string, string][] = [
  ["Paddy", "நெல்"],
  ["Tomato", "தக்காளி"],
  ["Onion", "வெங்காயம்"],
  ["Banana", "வாழை"],
  ["Coconut", "தேங்காய்"],
  ["Groundnut", "நிலக்கடலை"],
  ["Brinjal", "கத்தரிக்காய்"],
  ["Green Chilli", "பச்சை மிளகாய்"],
  ["Okra", "வெண்டைக்காய்"],
  ["Maize", "மக்காச்சோளம்"],
  ["Ragi", "கேழ்வரகு"],
  ["Tapioca", "மரவள்ளி"],
  ["Potato", "உருளைக்கிழங்கு"],
  ["Red gram", "துவரை"],
  ["Black gram", "உளுந்து"],
  ["Green gram", "பாசிப்பயறு"],
];

const tamil = new Map([...commonCrops, ["Rice", "அரிசி"]].map(([en, ta]) => [en.toLowerCase(), ta]));
/** The Tamil name, or the farmer's own wording when it is not a known crop. */
export const cropInTamil = (name: string) => tamil.get(name.trim().toLowerCase()) ?? name;
