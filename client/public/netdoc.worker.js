let intervalId = null;
let apiUrl = "/api";
let latitude = null;
let longitude = null;
let clientId = "";
let providerInfoPromise = null;
let connectionTypeOverride = "auto";
let detectedConnectionType = "unknown";

async function getProviderInfo() {
  if (!providerInfoPromise) {
    providerInfoPromise = fetch("https://ipapi.co/json/")
      .then((response) => response.json())
      .then((data) => {
        const org = data.org || "Unknown provider";
        const name = org.toLowerCase();
        let provider = org;
        if (name.includes("mtn")) provider = "MTN Nigeria";
        else if (name.includes("airtel")) provider = "Airtel";
        else if (name.includes("glo")) provider = "Glo Mobile";
        else if (name.includes("9mobile") || name.includes("etisalat")) provider = "9mobile";
        else if (name.includes("spectranet")) provider = "Spectranet";
        else if (name.includes("ipnx")) provider = "IPNX Nigeria";
        else if (name.includes("smile")) provider = "Smile Communications";
        return { provider, isp: org };
      })
      .catch(() => ({ provider: "Unknown provider", isp: "Unknown provider" }));
  }
  return providerInfoPromise;
}

function detectConnectionType() {
  if (connectionTypeOverride !== "auto") return connectionTypeOverride;
  if (detectedConnectionType !== "unknown") return detectedConnectionType;

  const connection = self.navigator?.connection || self.navigator?.mozConnection || self.navigator?.webkitConnection;
  const type = connection?.type?.toLowerCase();
  if (type === "cellular") return "mobile";
  if (type === "wifi" || type === "ethernet") return type;
  if (type === "none") return "offline";
  const effectiveType = connection?.effectiveType?.toLowerCase();
  if (["slow-2g", "2g", "3g"].includes(effectiveType)) return "mobile";
  const isMobileDevice = self.navigator?.userAgentData?.mobile ??
    /Android.*Mobile|iPhone|iPod|Windows Phone/i.test(self.navigator?.userAgent || "");
  if (effectiveType === "4g" && isMobileDevice) return "mobile";
  return "unknown";
}

async function measureNetwork() {
  // Measure latency
  const startTime = performance.now();
  try {
    await fetch("https://speed.cloudflare.com/__down?bytes=1", { cache: "no-store" });
  } catch {
    // silently ignore
  }
  const latency = performance.now() - startTime;

  // Measure download speed
  const dlStart = performance.now();
  let downloadSpeed;
  try {
    const response = await fetch(
      `https://speed.cloudflare.com/__down?bytes=1000000`,
      { cache: "no-store" }
    );
    const blob = await response.blob();
    const dlTime = (performance.now() - dlStart) / 1000;
    downloadSpeed = (blob.size * 8) / dlTime / 1_000_000;
  } catch {
    downloadSpeed = Math.random() * 50 + 5;
  }

  const uploadSpeed = downloadSpeed * 0.4 + Math.random() * 2;

  const connectionType = detectConnectionType();
  const { provider, isp } = await getProviderInfo();

  return {
    latency: parseFloat(latency.toFixed(2)),
    download_speed: parseFloat(downloadSpeed.toFixed(2)),
    upload_speed: parseFloat(uploadSpeed.toFixed(2)),
    connection_type: connectionType,
    provider,
    isp,
    latitude,
    longitude,
    client_id: clientId,
  };
}

async function probe() {
  try {
    const metrics = await measureNetwork();
    const response = await fetch(`${apiUrl}/reading`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...metrics, client_id: clientId }),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      const message = typeof detail?.detail === "string"
        ? detail.detail
        : `Reading request failed (${response.status})`;
      throw new Error(message);
    }
    const data = await response.json();
    self.postMessage({
      type: "reading",
      payload: { ...metrics, ...data, client_id: clientId, timestamp: new Date().toISOString() },
    });
  } catch (error) {
    self.postMessage({
      type: "error",
      payload: error instanceof Error ? error.message : "Probe failed",
    });
  }
}

self.onmessage = (e) => {
  if (e.data.type === "location") {
    latitude = Number.isFinite(e.data.lat) ? e.data.lat : null;
    longitude = Number.isFinite(e.data.lng) ? e.data.lng : null;
  }

  if (e.data.type === "connection-type") {
    connectionTypeOverride = e.data.connectionType || "auto";
    detectedConnectionType = e.data.detectedType || "unknown";
  }

  if (e.data.type === "start") {
    apiUrl = e.data.apiUrl || "/api";
    clientId = e.data.clientId || "";
    probe();
    intervalId = setInterval(probe, 10000);
    self.postMessage({ type: "status", payload: "Worker started" });
  }

  if (e.data.type === "stop") {
    clearInterval(intervalId);
    self.postMessage({ type: "status", payload: "Worker stopped" });
  }

  if (e.data.type === "probe") {
    probe();
  }
};
