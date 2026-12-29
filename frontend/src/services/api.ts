import axios from "axios";
import { forgetAll } from "./apiCache";
import { translateScientific } from "./scientificMessages";
export const backendApi = axios.create({
  baseURL: process.env.NEXT_PUBLIC_BACKEND_URL || "/api",
  timeout: 120000,
  withCredentials: true,
});
// Any sign-in, sign-out or rejected session drops saved answers, so one account never sees another's records.
const sessionPath = /\/users\/(login|register|demo|logout|logout-all|reset-password)$/;
const opensSession = /\/users\/(login|register|demo)$/;
/** Sent when the server rejects a session that a page was using. */
export const sessionEnded = "agrivision:session-ended";
const signedInKey = "agrivision.session";
/** Remembers only that this browser was signed in, so a returning visitor is not shown the sign-in page first. */
export function setSignedIn(value: boolean) {
  try {
    if (value) window.localStorage.setItem(signedInKey, "1");
    else window.localStorage.removeItem(signedInKey);
  } catch {
    /* Storage can be disabled. */
  }
}
export function signedInBefore() {
  try {
    return window.localStorage.getItem(signedInKey) === "1";
  } catch {
    return false;
  }
}
backendApi.interceptors.response.use(
  (response) => {
    const url = response.config.url || "";
    if (sessionPath.test(url)) {
      forgetAll();
      setSignedIn(opensSession.test(url));
    }
    return response;
  },
  async (error) => {
    if (!axios.isAxiosError(error) || !error.config) throw error;
    if (error.response?.status === 401) {
      forgetAll();
      if (!/\/users\/(me|login)$/.test(error.config.url || "")) window.dispatchEvent(new Event(sessionEnded));
    }
    // A short rate-limit wait is served once for reads. Longer waits are shown to the user.
    const wait = Number(error.response?.headers?.["retry-after"]),
      config = error.config as typeof error.config & { waited?: boolean };
    if (
      error.response?.status !== 429 ||
      config.method !== "get" ||
      config.waited ||
      !(wait > 0 && wait <= 15)
    )
      throw error;
    config.waited = true;
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    if (config.signal?.aborted) throw error;
    return backendApi(config);
  },
);
export const failureStatus = (error: unknown) =>
  axios.isAxiosError(error) ? error.response?.status : undefined;
export function errorMessage(error: unknown): string {
  const isApi = axios.isAxiosError<{ message?: string }>(error),
    message = isApi
      ? error.response?.data?.message || "Service unavailable. Please try again."
      : "Request failed. Please try again.";
  let tamil = false;
  try {
    tamil = typeof window !== "undefined" && window.localStorage.getItem("agrivision.language") === "ta";
  } catch {
    /* Storage can be disabled. */
  }
  if (!tamil) return message;
  const known: Record<string, string> = {
    "The demo is read-only. Create an account to save your own records.":
      "இது பார்வைக்கு மட்டுமான மாதிரி. உங்கள் பதிவுகளைச் சேமிக்க ஒரு கணக்கை உருவாக்குங்கள்.",
    "The demo is not available right now.": "மாதிரி இப்போது கிடைக்கவில்லை. சிறிது நேரம் கழித்து முயலவும்.",
    "Service unavailable. Please try again.": "சேவை கிடைக்கவில்லை. சிறிது நேரம் கழித்து மீண்டும் முயலவும்.",
    "Request failed. Please try again.": "கோரிக்கை நிறைவேறவில்லை. மீண்டும் முயலவும்.",
    "Local provider request capacity reached. Retry shortly.":
      "சேவையின் ஒரேநேரக் கோரிக்கை வரம்பை அடைந்தது. சிறிது நேரம் கழித்து முயலவும்.",
    "Season closed, changed or reached its record limit":
      "பருவம் முடிக்கப்பட்டது, மாற்றப்பட்டது அல்லது பதிவு வரம்பை அடைந்தது. பதிவுகளைப் புதுப்பித்துச் சரிபார்க்கவும்.",
    "Lot changed; refresh": "தொகுப்புப் பதிவு மாறியுள்ளது. புதுப்பித்துப் பார்க்கவும்.",
    "Contribution changed": "பங்களிப்புப் பதிவு மாறியுள்ளது. புதுப்பித்துப் பார்க்கவும்.",
    "Sample identifier already used with different values":
      "அதே அளவீட்டு அடையாளம் வேறு மதிப்புகளுடன் ஏற்கெனவே பயன்படுத்தப்பட்டுள்ளது.",
    "Device credentials changed, revoked or10000sample storage limit reached":
      "சாதனச் சான்று மாறியுள்ளது, ரத்து செய்யப்பட்டுள்ளது அல்லது 10000 அளவீட்டு வரம்பை அடைந்தது.",
    "Your records cannot be reached right now. Try again in a minute.":
      "உங்கள் பதிவுகளை இப்போது அணுக முடியவில்லை. ஒரு நிமிடம் கழித்து மீண்டும் முயலவும்.",
    "Field not found": "வயல் கிடைக்கவில்லை அல்லது இந்தக் கணக்கிற்கு அனுமதி இல்லை.",
    "Season not found": "பருவம் கிடைக்கவில்லை அல்லது இந்தக் கணக்கிற்கு அனுமதி இல்லை.",
  };
  if (known[message]) return known[message];
  const translated = translateScientific("ta", message);
  if (translated !== message) return translated;
  const status = isApi ? error.response?.status : undefined;
  const explanation =
    status === 401
      ? "மீண்டும் உள்நுழைந்து முயலவும்."
      : status === 403
        ? "இந்தச் செயலுக்கு அனுமதி இல்லை."
        : status === 409
          ? "பதிவு மாறியுள்ளது. புதுப்பித்துச் சரிபார்க்கவும்."
          : status === 429
            ? "கோரிக்கை வரம்பை அடைந்தது. காத்திருந்து மீண்டும் முயலவும்."
            : status === 400 || status === 422
              ? "உள்ளிட்ட விவரங்களைச் சரிபார்க்கவும்."
              : "கோரிக்கை நிறைவேறவில்லை. மீண்டும் முயலவும்.";
  // Preserve unfamiliar provider/validation details as explicitly original text.
  return explanation + " சேவையின் அசல் காரணம்: " + message;
}
