"use client";
import { useEffect, useSyncExternalStore } from "react";
import { useLanguage } from "./Language";
const key = "agrivision.experience",
  event = "agrivision:experience";
const read = (): "farmer" | "professional" => {
  try {
    return localStorage.getItem(key) === "professional" ? "professional" : "farmer";
  } catch {
    return "farmer";
  }
};
const subscribe = (update: () => void) => {
  window.addEventListener(event, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(event, update);
    window.removeEventListener("storage", update);
  };
};
export function useExperience() {
  const mode = useSyncExternalStore(subscribe, read, () => "farmer" as const);
  return mode;
}
export default function ExperienceControl() {
  const mode = useExperience(),
    { text } = useLanguage();
  useEffect(() => {
    document.documentElement.dataset.experience = mode;
  }, [mode]);
  return (
    <label className="vision-experience">
      {text("Workspace detail", "பணியிட விவர நிலை")}
      <select
        className="metal-field"
        value={mode}
        onChange={(e) => {
          try {
            localStorage.setItem(key, e.target.value);
            window.dispatchEvent(new Event(event));
          } catch {
            /* Storage-disabled browsers retain the current view. */
          }
        }}
      >
        <option value="farmer">{text("Farmer view", "விவசாயி பார்வை")}</option>
        <option value="professional">{text("Professional view", "நிபுணர் பார்வை")}</option>
      </select>
      <span>
        {text(
          "Both views use the same records. Scientific detail remains available.",
          "இரு காட்சிகளும் ஒரே பதிவுகளைப் பயன்படுத்துகின்றன. அறிவியல் விவரங்கள் தொடர்ந்து கிடைக்கும்.",
        )}
      </span>
    </label>
  );
}
