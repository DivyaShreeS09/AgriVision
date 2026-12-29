"use client";
import { useEffect, useRef, useState } from "react";
import { CircleStop, Mic, Pause, Play, RotateCcw, Volume2, X } from "lucide-react";
import { useLanguage } from "./providers/Language";
import { quietActionClass } from "./ui/Workspace";

type Spoken = ArrayLike<ArrayLike<{ transcript: string }>>;
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onaudiostart: (() => void) | null;
  onresult: ((event: { results: Spoken }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type Tongue = "ta-IN" | "en-IN";
const longest = 60;
const heard = (results: Spoken) =>
  Array.from(results, (result) => result[0].transcript.trim())
    .join(" ")
    .trim();
/** Some browsers return only a full stop when they hear nothing. */
const hasWords = (words: string) => /[\p{L}\p{N}]/u.test(words);

/**
 * Speech to text through the browser's own service. The words go into the question box, where they can be corrected.
 * Nothing is sent until the person presses send, and AgriVision never receives or keeps the sound.
 */
export function VoiceInput({
  value,
  onText,
  onBusy,
  disabled,
}: {
  value: string;
  onText: (words: string) => void;
  onBusy: (listening: boolean) => void;
  disabled: boolean;
}) {
  const { language, text } = useLanguage();
  const [chosen, setChosen] = useState<Tongue | null>(null);
  const [stage, setStage] = useState<"idle" | "opening" | "listening" | "finishing">("idle");
  const [notice, setNotice] = useState("");
  const [seconds, setSeconds] = useState(0);
  const engine = useRef<Recognition | null>(null);
  const before = useRef("");
  const tongue = chosen ?? (language === "ta" ? "ta-IN" : "en-IN");
  const busy = stage !== "idle";

  useEffect(
    () => () => {
      const running = engine.current;
      engine.current = null;
      running?.abort();
    },
    [],
  );
  useEffect(() => {
    if (stage !== "listening") return;
    const timer = setInterval(() => setSeconds((now) => now + 1), 1000);
    const limit = setTimeout(() => engine.current?.stop(), longest * 1000);
    return () => {
      clearInterval(timer);
      clearTimeout(limit);
    };
  }, [stage]);

  function finish(outcome: string) {
    engine.current = null;
    setStage("idle");
    setNotice(outcome);
    onBusy(false);
  }
  function start() {
    const browser = window as unknown as Record<string, (new () => Recognition) | undefined>;
    const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Engine) return setNotice("unsupported");
    window.speechSynthesis?.cancel();
    const mine = new Engine();
    let words = "";
    let problem = "";
    before.current = value;
    mine.lang = tongue;
    // Chrome on Android repeats earlier words in continuous mode.
    mine.continuous = !/Android/i.test(navigator.userAgent);
    mine.interimResults = true;
    mine.onaudiostart = () => {
      if (engine.current === mine) setStage("listening");
    };
    mine.onresult = (event) => {
      if (engine.current !== mine) return;
      words = heard(event.results);
      if (hasWords(words)) onText([before.current.trim(), words].filter(Boolean).join(" ").slice(0, 500));
    };
    mine.onerror = (event) => {
      problem = event.error;
    };
    mine.onend = () => {
      if (engine.current !== mine) return;
      finish(hasWords(words) ? "review" : problem && problem !== "aborted" ? problem : "no-speech");
    };
    engine.current = mine;
    setNotice("");
    setSeconds(0);
    setStage("opening");
    onBusy(true);
    try {
      mine.start();
    } catch {
      finish("unsupported");
    }
  }
  function cancel() {
    const running = engine.current;
    onText(before.current);
    finish("cancelled");
    running?.abort();
  }

  const denied = text(
    "The microphone is blocked. Allow it for this site in your browser settings, or type your question.",
    "மைக்ரோஃபோன் தடுக்கப்பட்டுள்ளது. உலாவி அமைப்புகளில் இத்தளத்துக்கு அனுமதி தாருங்கள், அல்லது கேள்வியைத் தட்டச்சு செய்யுங்கள்.",
  );
  const unavailable = text(
    "This browser cannot turn speech into text here. Type your question, or use the microphone key on your phone's keyboard.",
    "இந்த உலாவியால் இங்கு பேச்சை எழுத்தாக மாற்ற முடியவில்லை. கேள்வியைத் தட்டச்சு செய்யுங்கள், அல்லது கைபேசி விசைப்பலகையின் மைக் பொத்தானைப் பயன்படுத்துங்கள்.",
  );
  const notices: Record<string, string> = {
    review: text("Check the words, then press send.", "சொற்களைச் சரிபார்த்து, பின்னர் அனுப்பவும்."),
    cancelled: text("Recording cancelled.", "பதிவு ரத்து செய்யப்பட்டது."),
    "no-speech": text(
      "No words were heard. Move closer, reduce the noise around you and try again, or type.",
      "சொற்கள் எதுவும் கேட்கவில்லை. அருகில் வந்து, சத்தம் குறைந்த இடத்தில் மீண்டும் பேசுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.",
    ),
    "audio-capture": text(
      "No microphone was found. Connect one or type your question.",
      "மைக்ரோஃபோன் கிடைக்கவில்லை. ஒன்றை இணைக்கவும் அல்லது கேள்வியைத் தட்டச்சு செய்யவும்.",
    ),
    network: text(
      "Your browser's speech service could not be reached. Type your question or try again later.",
      "உலாவியின் பேச்சுச் சேவையை அணுக முடியவில்லை. கேள்வியைத் தட்டச்சு செய்யுங்கள் அல்லது பிறகு முயலுங்கள்.",
    ),
    "not-allowed": denied,
    "service-not-allowed": denied,
  };
  const status = {
    idle: notice && (notices[notice] ?? unavailable),
    opening: text("Allow the microphone if your browser asks.", "உலாவி கேட்டால் மைக்ரோஃபோனை அனுமதிக்கவும்."),
    listening: text("Listening. Speak now.", "கேட்கிறது. இப்போது பேசுங்கள்."),
    finishing: text("Writing down your words.", "உங்கள் சொற்களை எழுதுகிறது."),
  }[stage];

  return (
    <div className="vision-voice" data-stage={stage}>
      <button
        type="button"
        className="metal-action metal-gold"
        disabled={disabled || stage === "finishing"}
        onClick={() => {
          if (!busy) return start();
          setStage("finishing");
          engine.current?.stop();
        }}
      >
        {busy ? <CircleStop size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
        {busy ? text("Stop", "நிறுத்து") : text("Speak", "பேசுங்கள்")}
      </button>
      {busy ? (
        <button type="button" className={quietActionClass} onClick={cancel}>
          <X size={18} aria-hidden="true" />
          {text("Cancel", "ரத்து")}
        </button>
      ) : (
        <label>
          <span>{text("Speaking in", "பேசும் மொழி")}</span>
          <select value={tongue} disabled={disabled} onChange={(e) => setChosen(e.target.value as Tongue)}>
            <option value="ta-IN" lang="ta">
              தமிழ்
            </option>
            <option value="en-IN" lang="en">
              English
            </option>
          </select>
        </label>
      )}
      {stage === "listening" && (
        <span className="vision-voice-time" aria-hidden="true">
          0:{String(Math.min(seconds, 59)).padStart(2, "0")}
        </span>
      )}
      <p role="status">{status}</p>
    </div>
  );
}

const rates = [0.75, 1, 1.25];

/** Browsers load their voices late and first answer with an empty list, so wait briefly before saying there are none. */
const installedVoices = () =>
  new Promise<SpeechSynthesisVoice[]>((resolve) => {
    const engine = window.speechSynthesis;
    const ready = engine.getVoices();
    if (ready.length) return resolve(ready);
    const finish = () => {
      clearTimeout(limit);
      engine.removeEventListener?.("voiceschanged", finish);
      resolve(engine.getVoices());
    };
    const limit = setTimeout(finish, 2000);
    engine.addEventListener?.("voiceschanged", finish);
  });

/** Reads the visible answer aloud, one line at a time, only after the person asks. */
export function ReadAloud({ answer }: { answer: () => string }) {
  const { language, text } = useLanguage();
  const [state, setState] = useState<"idle" | "playing" | "paused">("idle");
  const [notice, setNotice] = useState("");
  const [rate, setRate] = useState(1);
  const [allowed, setAllowed] = useState(false);
  const run = useRef(0);
  const line = useRef(0);
  const lines = useRef<string[]>([]);

  useEffect(
    () => () => {
      run.current++;
      window.speechSynthesis?.cancel();
    },
    [language],
  );

  /** Prefers a voice stored on the device. An online one receives the words, so it needs a clear yes. */
  async function voice() {
    const matching = (await installedVoices())
      .filter((entry) => entry.lang.toLowerCase().startsWith(language))
      .sort((a, b) => Number(/IN$/i.test(b.lang)) - Number(/IN$/i.test(a.lang)));
    return matching.find((entry) => entry.localService) ?? matching[0];
  }
  async function play(from: number, speed = rate, online = allowed) {
    if (!window.speechSynthesis) return setNotice("none");
    const mine = ++run.current;
    setNotice("");
    const chosen = await voice();
    if (run.current !== mine) return;
    if (!chosen) return setNotice("none");
    if (!chosen.localService && !online) return setNotice("online");
    window.speechSynthesis.cancel();
    if (from === 0) lines.current = answer().split("\n").filter(hasWords);
    setState("playing");
    const speak = (index: number) => {
      line.current = index;
      if (index >= lines.current.length) return setState("idle");
      const words = new SpeechSynthesisUtterance(lines.current[index]);
      words.voice = chosen;
      words.lang = chosen.lang;
      words.rate = speed;
      words.onend = () => {
        if (run.current === mine) speak(index + 1);
      };
      words.onerror = (event) => {
        if (run.current !== mine) return;
        setState("idle");
        if (!["interrupted", "canceled"].includes(event.error)) setNotice("failed");
      };
      window.speechSynthesis.speak(words);
    };
    speak(from);
  }
  /** Phones treat the built-in pause as a stop, so pausing stops here and resuming repeats the current line. */
  function halt(next: "idle" | "paused") {
    run.current++;
    window.speechSynthesis.cancel();
    setState(next);
  }

  const notices: Record<string, string> = {
    none: text(
      "This browser has no English voice, so the answer stays as text. To add a free one: on Android, Settings, Text-to-speech, Install voice data. On Windows, Settings, Time and language, Speech, Add voices. Then reopen the browser.",
      "இந்த உலாவியில் தமிழ்க் குரல் இல்லை; பதில் எழுத்தாகவே இருக்கும். இலவசக் குரலைச் சேர்க்க: Android-இல் Settings, Text-to-speech, Install voice data. Windows-இல் Settings, Time and language, Speech, Add voices. பிறகு உலாவியை மீண்டும் திறக்கவும்.",
    ),
    failed: text("Reading stopped. Try again.", "படிப்பது நின்றுவிட்டது. மீண்டும் முயலவும்."),
  };
  return (
    <div className="vision-read">
      {state === "idle" ? (
        <button type="button" onClick={() => play(0)}>
          <Volume2 size={18} aria-hidden="true" />
          {text("Listen", "கேளுங்கள்")}
        </button>
      ) : (
        <>
          {state === "playing" ? (
            <button type="button" onClick={() => halt("paused")}>
              <Pause size={18} aria-hidden="true" />
              {text("Pause", "இடைநிறுத்து")}
            </button>
          ) : (
            <button type="button" onClick={() => play(line.current)}>
              <Play size={18} aria-hidden="true" />
              {text("Continue", "தொடரவும்")}
            </button>
          )}
          <button type="button" onClick={() => halt("idle")}>
            <CircleStop size={18} aria-hidden="true" />
            {text("Stop", "நிறுத்து")}
          </button>
          <button type="button" onClick={() => play(0)}>
            <RotateCcw size={18} aria-hidden="true" />
            {text("From the start", "முதலிலிருந்து")}
          </button>
          <label>
            <span>{text("Speed", "வேகம்")}</span>
            <select
              value={rate}
              onChange={(e) => {
                const speed = Number(e.target.value);
                setRate(speed);
                if (state === "playing") play(line.current, speed);
              }}
            >
              {rates.map((speed) => (
                <option key={speed} value={speed}>
                  {speed}×
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {notice === "online" ? (
        <p role="status">
          {text(
            "The only voice here is an online one. Your browser would send this answer to its maker to be spoken. ",
            "இங்கு இணையக் குரல் மட்டுமே உள்ளது. பதிலைப் பேச, உலாவி அதை அதன் நிறுவனத்துக்கு அனுப்பும். ",
          )}
          <button
            type="button"
            onClick={() => {
              setAllowed(true);
              play(0, rate, true);
            }}
          >
            {text("Use the online voice", "இணையக் குரலைப் பயன்படுத்து")}
          </button>
        </p>
      ) : (
        <p role="status">{notices[notice]}</p>
      )}
    </div>
  );
}
