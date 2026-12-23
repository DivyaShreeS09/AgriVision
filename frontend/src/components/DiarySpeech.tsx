"use client";
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { useLanguage } from "./providers/Language";
import { actionClass } from "./ui/Workspace";
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};
export default function DiarySpeech({ input }: { input: RefObject<HTMLTextAreaElement | null> }) {
  const { language, text } = useLanguage(),
    active = useRef<Recognition | null>(null),
    [listening, setListening] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(
    () => () => {
      if (active.current) {
        active.current.onresult = null;
        active.current.onerror = null;
        active.current.onend = null;
        active.current.stop();
      }
      window.speechSynthesis?.cancel();
    },
    [],
  );
  function dictate() {
    if (active.current) {
      active.current.stop();
      return;
    }
    const platform = window as unknown as {
        SpeechRecognition?: new () => Recognition;
        webkitSpeechRecognition?: new () => Recognition;
      },
      Engine = platform.SpeechRecognition || platform.webkitSpeechRecognition;
    if (!Engine) {
      setNotice("unavailable");
      return;
    }
    const engine = new Engine();
    engine.lang = language === "ta" ? "ta-IN" : "en-IN";
    engine.continuous = false;
    engine.interimResults = false;
    const accepted = new Set<number>();
    engine.onresult = (event) => {
      const words = [];
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal && !accepted.has(i)) {
          accepted.add(i);
          words.push(result[0].transcript);
        }
      }
      if (words.length && input.current)
        input.current.value = (input.current.value + " " + words.join(" ")).trim().slice(0, 500);
      setNotice("review");
    };
    engine.onend = () => {
      if (active.current === engine) {
        active.current = null;
        setListening(false);
      }
    };
    engine.onerror = () => {
      if (active.current !== engine) return;
      active.current = null;
      setListening(false);
      engine.onresult = null;
      engine.onend = null;
      setNotice("unavailable");
      try {
        engine.stop();
      } catch {
        /* Some engines have already stopped after an error. */
      }
    };
    try {
      active.current = engine;
      engine.start();
      setListening(true);
      setNotice("");
    } catch {
      active.current = null;
      setListening(false);
      setNotice("unavailable");
    }
  }
  function read() {
    if (!window.speechSynthesis) {
      setNotice("unavailable");
      return;
    }
    const voice = window.speechSynthesis
      .getVoices()
      .find((v) => v.localService && v.lang.toLowerCase().startsWith(language === "ta" ? "ta" : "en"));
    if (!voice) {
      setNotice("voice");
      return;
    }
    const words = input.current?.value.trim();
    if (!words) {
      setNotice("empty");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(words);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    window.speechSynthesis.speak(utterance);
    setNotice("");
  }
  const messages: Record<string, string> = {
    unavailable: text(
      "Speech input is unavailable or permission was denied. You can type instead.",
      "குரல் உள்ளீடு கிடைக்கவில்லை அல்லது அனுமதி மறுக்கப்பட்டது. தட்டச்சு செய்யலாம்.",
    ),
    voice: text(
      "No installed local voice for this language. Read-aloud is unavailable.",
      "இந்த மொழிக்கான உள்ளூர் குரல் நிறுவப்படவில்லை. ஒலித்துப் படிக்க இயலாது.",
    ),
    empty: text("Enter a note first.", "முதலில் ஒரு குறிப்பை உள்ளிடவும்."),
    review: text(
      "Review the transcribed words before saving. Nothing has been submitted.",
      "சேமிக்கும் முன் குரலிலிருந்து மாற்றிய சொற்களைச் சரிபார்க்கவும். எதுவும் அனுப்பப்படவில்லை.",
    ),
  };
  return (
    <div className="sm:col-span-2 space-y-2">
      <p className="text-sm text-muted-foreground">
        {text(
          "Optional speech tools. Dictation may use your browser provider and need internet; do not dictate private identifiers. Read-aloud uses an installed local voice only.",
          "விருப்பக் குரல் கருவிகள். குரல் உள்ளீடு உலாவிச் சேவையைப் பயன்படுத்தலாம்; இணையம் தேவைப்படலாம். தனிப்பட்ட அடையாளங்களைப் பேச வேண்டாம். ஒலித்துப் படிக்க நிறுவப்பட்ட உள்ளூர் குரல் மட்டுமே பயன்படும்.",
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={actionClass} aria-pressed={listening} onClick={dictate}>
          {listening
            ? text("Stop dictation", "குரல் உள்ளீட்டை நிறுத்தவும்")
            : text("Dictate this note", "இந்தக் குறிப்பைப் பேசவும்")}
        </button>
        <button type="button" className={actionClass} onClick={read}>
          {text("Read note aloud", "குறிப்பை ஒலித்துப் படிக்கவும்")}
        </button>
        <button type="button" className={actionClass} onClick={() => window.speechSynthesis?.cancel()}>
          {text("Stop reading", "படிப்பதை நிறுத்தவும்")}
        </button>
      </div>
      <p role="status">{messages[notice]}</p>
    </div>
  );
}
