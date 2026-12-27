const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { parse } = require("dotenv");

const backend = path.resolve(__dirname, "..");
const science = path.resolve(backend, "../ai-service");
const configFile = path.join(backend, ".env");
try {
  const stored = fs.existsSync(configFile) ? parse(fs.readFileSync(configFile)) : {};
  const key = process.env.INTELLIGENCE_API_KEY || stored.INTELLIGENCE_API_KEY;
  if (!key || key.length < 32)
    throw new Error(
      "Configure the existing internal intelligence key in backend/.env or the process environment.",
    );
  const port = process.env.AGRIVISION_INTELLIGENCE_PORT || "8000";
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)
    throw new Error("Invalid intelligence port.");
  const environment = process.env.AGRIVISION_ENV || process.env.NODE_ENV || stored.NODE_ENV || "development";
  // Local development is noncommercial use under Open-Meteo's free terms. Production must declare it itself.
  const weather =
    process.env.OPEN_METEO_NONCOMMERCIAL ||
    stored.OPEN_METEO_NONCOMMERCIAL ||
    (environment === "production" ? "false" : "true");
  console.log(
    weather === "true"
      ? "Weather: Open-Meteo, noncommercial use."
      : "Weather is OFF. Set OPEN_METEO_NONCOMMERCIAL=true for noncommercial use.",
  );
  const child = spawn(
    path.join(science, ".venv", "Scripts", "python.exe"),
    ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", port],
    {
      cwd: science,
      stdio: "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        INTELLIGENCE_API_KEY: key,
        AGRIVISION_ENV: environment,
        OPEN_METEO_NONCOMMERCIAL: weather,
        MET_NORWAY_CONTACT: process.env.MET_NORWAY_CONTACT || stored.MET_NORWAY_CONTACT || "",
        COMMODITY_PROVIDER: process.env.COMMODITY_PROVIDER || "mandi",
      },
    },
  );
  // On Windows Ctrl+C reaches both foreground processes in the same console.
  if (process.platform === "win32") process.on("SIGINT", () => {});
  child.once("error", () => {
    console.error("Could not start the project's Python virtual environment.");
    process.exitCode = 1;
  });
  child.once("exit", (code, signal) => {
    process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1);
  });
} catch (err) {
  console.error(err.code ? "Could not read local intelligence configuration." : err.message);
  process.exitCode = 1;
}
