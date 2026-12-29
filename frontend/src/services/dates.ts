/** "28 hours ago", so nobody has to divide 1,679 minutes. */
export function ago(seconds: number, language: "en" | "ta") {
  const [amount, unit] =
    seconds < 3600
      ? ([seconds / 60, "minute"] as const)
      : seconds < 172800
        ? ([seconds / 3600, "hour"] as const)
        : ([seconds / 86400, "day"] as const);
  return new Intl.RelativeTimeFormat(language === "ta" ? "ta-IN" : "en-IN").format(-Math.floor(amount), unit);
}
