/** A field's size in hectares and in acres. One hectare is 2.47105 international acres. */
export const landArea = (language: "en" | "ta", hectares: number) => {
  const n = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const acres = n(hectares * 2.47105);
  return language === "ta" ? `${n(hectares)} ஹெக்டேர் (${acres} ஏக்கர்)` : `${n(hectares)} ha (${acres} acres)`;
};
