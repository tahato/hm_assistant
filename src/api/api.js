// Home Assistant configuration
export const HA_IP = "192.168.0.237";
const HA_BASE_URL = `http://${HA_IP}:8123`;
const TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJlZTcxZjc2MmJiZjE0OTZiYmJhMzI5ODBjZGUxY2IzYSIsImlhdCI6MTc3NDg2NzMzMCwiZXhwIjoyMDkwMjI3MzMwfQ.G246JzVOygbBpP_2YC2GIYBh5haNUGxCpJihtrbEu9A";
const ENTITY_ID = "switch.zc_xz_ou_biao_16a_wificha_zuo_ji_liang_ban_socket_1";

// Backend API (Replit server for AI/voice features)
// EXPO_PUBLIC_DOMAIN is set in dev; fall back to the stable Replit dev domain for APK builds
const BACKEND_URL = process.env.EXPO_PUBLIC_DOMAIN
  ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
  : "https://f6b4214e-3a77-428b-bd2a-aa7ced19a86b-00-20n0vlgoxgp7c.riker.replit.dev";

// Common headers for Home Assistant API requests
const haHeaders = () => ({
  Authorization: `Bearer ${TOKEN}`,
  "Content-Type": "application/json",
});

/**
 * Get the current state of the smart plug.
 * Returns the full HA state object (.state is "on" or "off").
 */
export async function getPlugState() {
  const response = await fetch(`${HA_BASE_URL}/api/states/${ENTITY_ID}`, {
    method: "GET",
    headers: haHeaders(),
  });
  if (!response.ok) {
    throw new Error(`Failed to get plug state: ${response.status}`);
  }
  return response.json();
}

/**
 * Turn the smart plug ON.
 */
export async function turnOn() {
  const response = await fetch(`${HA_BASE_URL}/api/services/switch/turn_on`, {
    method: "POST",
    headers: haHeaders(),
    body: JSON.stringify({ entity_id: ENTITY_ID }),
  });
  if (!response.ok) {
    throw new Error(`Failed to turn on: ${response.status}`);
  }
  return response.json();
}

/**
 * Turn the smart plug OFF.
 */
export async function turnOff() {
  const response = await fetch(`${HA_BASE_URL}/api/services/switch/turn_off`, {
    method: "POST",
    headers: haHeaders(),
    body: JSON.stringify({ entity_id: ENTITY_ID }),
  });
  if (!response.ok) {
    throw new Error(`Failed to turn off: ${response.status}`);
  }
  return response.json();
}

/**
 * Send a recorded audio file to the backend for voice command transcription.
 * Returns { command: "turn_on" | "turn_off" | "status" | "unknown", transcript: string }
 */
export async function sendVoiceCommand(audioUri) {
  const formData = new FormData();
  formData.append("audio", {
    uri: audioUri,
    type: "audio/m4a",
    name: "command.m4a",
  });

  const response = await fetch(`${BACKEND_URL}/api/voice/command`, {
    method: "POST",
    body: formData,
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Voice API error: ${response.status}`);
  }
  return response.json();
}
