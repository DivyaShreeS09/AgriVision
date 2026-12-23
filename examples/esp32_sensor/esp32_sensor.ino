// AgriVision: compile-only integration example, not physical-device acceptance.
// Arduino ESP32 core supplies these libraries. No purchase or paid API required.
// Send ONLY an actual calibrated sensor value through Serial, followed by newline.
// Replace readSerialObservation() with your real instrument driver when available.
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <time.h>
#include <math.h>

const char *SSID = "YOUR_WIFI_SSID";
const char *PASSWORD = "YOUR_WIFI_PASSWORD";
const char *ENDPOINT = "https://YOUR_AGRIVISION_HOST/api/sensors/measurements";
const char *DEVICE_ID = "YOUR_REGISTERED_DEVICE_ID";
const char *DEVICE_KEY = "YOUR_ONCE_SHOWN_DEVICE_KEY";
// Paste the trusted issuing root CA for ENDPOINT. Never use setInsecure().
const char ROOT_CA[] PROGMEM = "YOUR_TRUSTED_ROOT_CA_PEM";
Preferences queue;
unsigned long nextAttempt = 0;
unsigned long retryMs = 5000;

float readSerialObservation() {
  if (!Serial.available()) return NAN;
  String input = Serial.readStringUntil('\n'); input.trim();
  char *end = nullptr;
  float value = strtof(input.c_str(), &end);
  return end != input.c_str() && *end == '\0' && isfinite(value) ? value : NAN;
}

void setup() {
  Serial.begin(115200);
  queue.begin("agrivision", false);
  WiFi.begin(SSID, PASSWORD);
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
}

void loop() {
  String pending = queue.getString("pending", "");
  if (pending.isEmpty()) {
    time_t now = time(nullptr);
    // Refuse to timestamp a reading before the clock has synchronized.
    if (now < 1704067200) { delay(250); return; }
    float value = readSerialObservation();
    if (!isfinite(value)) { delay(100); return; }
    char observed[32], sample[48]; struct tm utc;
    gmtime_r(&now, &utc); strftime(observed, sizeof(observed), "%Y-%m-%dT%H:%M:%SZ", &utc);
    snprintf(sample, sizeof(sample), "%lx_%lx", (unsigned long)now, (unsigned long)esp_random());
    // Register a temperature device (degC) for this example. Rainfall devices
    // additionally require the genuine accumulation periodMinutes field.
    pending = String("{\"deviceId\":\"") + DEVICE_ID + "\",\"readings\":[{\"sampleId\":\"" + sample + "\",\"observedAt\":\"" + observed + "\",\"value\":" + String(value, 3) + "}]}";
    queue.putString("pending", pending); // Same ID/value survives offline retries/reboots.
  }
  if (WiFi.status() != WL_CONNECTED || (long)(millis() - nextAttempt) < 0) { delay(250); return; }
  WiFiClientSecure tls; tls.setCACert(ROOT_CA);
  HTTPClient http;
  if (http.begin(tls, ENDPOINT)) {
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-Key", DEVICE_KEY);
    int status = http.POST(pending);
    Serial.printf("AgriVision response: %d\n", status); // Never print credentials/payload.
    if (status == 200) { queue.remove("pending"); retryMs = 5000; }
    else retryMs = min(retryMs * 2, 60000UL);
    http.end();
  }
  nextAttempt = millis() + retryMs;
}
