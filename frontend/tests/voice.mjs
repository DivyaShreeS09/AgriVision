import assert from "node:assert/strict";

/** Replaces the browser's speech engines, so every microphone and playback state can be produced on demand. */
function standInSpeech() {
  localStorage.setItem("agrivision.language", "en");
  window.engines = [];
  window.SpeechRecognition = class {
    constructor() {
      window.engines.push(this);
    }
    start() {}
    stop() {
      setTimeout(() => this.onend?.(), 50);
    }
    abort() {
      setTimeout(() => {
        this.onerror?.({ error: "aborted" });
        this.onend?.();
      }, 50);
    }
  };
  window.webkitSpeechRecognition = undefined;
  window.spoken = [];
  window.voices = [{ lang: "en-IN", localService: true, name: "Local" }];
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  Object.defineProperty(window, "speechSynthesis", {
    value: {
      getVoices: () => window.voices,
      speak(utterance) {
        window.current = utterance;
        window.spoken.push({ text: utterance.text, rate: utterance.rate, voice: utterance.voice?.name });
      },
      cancel() {
        const utterance = window.current;
        window.current = null;
        if (utterance) setTimeout(() => utterance.onerror?.({ error: "canceled" }), 10);
      },
    },
  });
}

const answer = {
  mode: "answer",
  notice: null,
  facts: [
    {
      en: "Rain of 12 mm is forecast on 2025-02-10.",
      ta: "மழை 12 மி.மீ. எதிர்பார்க்கப்படுகிறது.",
      source: "Weather",
      time: "2025-02-10",
      direct: true,
    },
  ],
  unavailable: [],
  draft: null,
  farm: null,
};

export async function voiceAcceptance(signedIn, origin) {
  const context = await signedIn.browser().newContext({ storageState: await signedIn.storageState() });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(standInSpeech);
  let questions = 0;
  await page.route("**/api/assistant/ask", (route) => {
    questions += 1;
    return route.fulfill({ json: { data: answer } });
  });
  await page.goto(origin + "/assistant");

  const box = page.locator("#assistant-question");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const status = (text) => page.locator(".vision-voice [role=status]").filter({ hasText: text }).waitFor();
  const engine = (act, value) =>
    page.evaluate(
      ([act, value]) => {
        const current = window.engines.at(-1);
        if (act === "ready") current.onaudiostart();
        if (act === "words") current.onresult({ results: value.map((text) => [{ transcript: text }]) });
        if (act === "error") {
          current.onerror({ error: value });
          current.onend();
        }
        return current.lang;
      },
      [act, value],
    );
  const spoken = () => page.evaluate(() => window.spoken);

  await box.fill("Please tell me");
  await button("Speak").click();
  await status("Allow the microphone");
  assert.equal(await engine("ready"), "en-IN");
  await status("Listening");
  assert.notEqual(await box.getAttribute("readonly"), null);
  assert.equal(await button("Send question").isDisabled(), true);

  // The words are shown as they arrive and are never sent until the person presses Send.
  await engine("words", ["will it rain", "this week"]);
  assert.equal(await box.inputValue(), "Please tell me will it rain this week");
  await button("Stop").click();
  await status("Check the words");
  assert.equal(questions, 0);
  await box.fill("Will it rain this week?");

  await button("Speak").click();
  await engine("words", ["wrong words"]);
  await button("Cancel").click();
  await status("cancelled");
  assert.equal(await box.inputValue(), "Will it rain this week?");

  for (const [error, message] of [
    ["not-allowed", "blocked"],
    ["audio-capture", "No microphone"],
    ["network", "could not be reached"],
    ["no-speech", "No words"],
    ["language-not-supported", "cannot turn speech"],
  ]) {
    await button("Speak").click();
    await engine("error", error);
    await status(message);
    assert.equal(await button("Send question").isDisabled(), false, error);
  }

  await button("Speak").click();
  await engine("words", ["."]);
  await button("Stop").click();
  await status("No words");
  assert.equal(await box.inputValue(), "Will it rain this week?");

  await page.getByLabel("Speaking in").selectOption("ta-IN");
  await button("Speak").click();
  assert.equal(await engine("ready"), "ta-IN");
  await button("Cancel").click();
  await status("cancelled");

  await page.evaluate(() => {
    window.SpeechRecognition = undefined;
  });
  await button("Speak").click();
  await status("cannot turn speech");
  console.log("PASS microphone states, live transcription and explicit confirmation");

  await button("Send question").click();
  await button("Listen").waitFor();
  assert.equal(questions, 1);
  assert.equal((await spoken()).length, 0, "Nothing plays before the person asks for it");
  await button("Listen").click();
  await button("Pause").waitFor();
  assert.equal((await spoken())[0].text, "Rain of 12 mm is forecast on 10 Feb 2025.");
  await page.evaluate(() => window.current.onend());
  await button("Pause").click();
  await button("Continue").click();
  const lines = await spoken();
  assert.equal(lines[2].text, lines[1].text, "Playback continues from the line it paused on");
  await page.getByLabel("Speed").selectOption("1.25");
  assert.equal((await spoken()).at(-1).rate, 1.25);
  await button("From the start").click();
  assert.equal((await spoken()).at(-1).text, "Rain of 12 mm is forecast on 10 Feb 2025.");
  await button("Stop").click();
  await button("Listen").waitFor();

  await page.evaluate(() => {
    window.voices = [];
  });
  await button("Listen").click();
  await page.getByText("This browser has no English voice").waitFor();
  const before = await page.evaluate(() => {
    window.voices = [{ lang: "en-IN", localService: false }];
    return window.spoken.length;
  });
  await button("Listen").click();
  await page.getByText("only voice here is an online one").waitFor();
  assert.equal((await spoken()).length, before, "An online voice needs a separate choice");
  await button("Use the online voice").click();
  await button("Pause").waitFor();
  await button("Stop").click();

  // Chrome answers with an empty list first and announces its voices a moment later.
  await page.evaluate(() => {
    window.voices = [];
    setTimeout(() => {
      window.voices = [{ lang: "en-IN", localService: true, name: "Late" }];
    }, 400);
  });
  await button("Listen").click();
  await button("Pause").waitFor();
  assert.equal((await spoken()).at(-1).voice, "Late", "Voices that load late are used");
  await context.close();
  console.log("PASS read-aloud controls, missing, late and online voices");
}
