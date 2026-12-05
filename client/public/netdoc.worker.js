let intervalId = null;
let apiUrl = "/api";
let latitude = null;
let longitude = null;
let clientId = "";
let providerInfoPromise = null;
let connectionTypeOverride = "auto";
let detectedConnectionType = "unknown";
const PROBE_INTERVAL_MS = 50 * 1000;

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
  const runWithTimeout = async (test) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10_000);
    try {
      return await test(controller.signal);
    } finally {
      clearTimeout(timeoutId);
    }
  };
  const randomQuery = () => {
    const value = new Uint32Array(1);
    self.crypto.getRandomValues(value);
    return value[0];
  };

  let latency;
  let downloadSpeed;
  let uploadSpeed;
  try {
    // Measure latency with sequential requests, excluding the warm-up request.
    latency = await runWithTimeout(async (signal) => {
      const samples = [];
      for (let index = 0; index < 6; index += 1) {
        const startTime = performance.now();
        const response = await fetch(
          `https://speed.cloudflare.com/__down?bytes=0&r=${randomQuery()}`,
          { cache: "no-store", signal },
        );
        if (!response.ok) throw new Error("Latency request failed");
        await response.arrayBuffer();
        if (index > 0) samples.push(performance.now() - startTime);
      }
      samples.sort((first, second) => first - second);
      return samples[2];
    });

    // Measure download speed using the full response body size.
    downloadSpeed = await runWithTimeout(async (signal) => {
      const startTime = performance.now();
      const response = await fetch(
        `https://speed.cloudflare.com/__down?bytes=1000000&r=${randomQuery()}`,
        { cache: "no-store", signal },
      );
      if (!response.ok) throw new Error("Download request failed");
      const body = await response.arrayBuffer();
      const seconds = (performance.now() - startTime) / 1000;
      if (!body.byteLength || !seconds) throw new Error("Download measurement failed");
      return (body.byteLength * 8) / seconds / 1_000_000;
    });

    // Measure upload speed and fall back to the API endpoint on any failure.
    const payload = new Uint8Array(1_000_000);
    for (let offset = 0; offset < payload.length; offset += 65_536) {
      self.crypto.getRandomValues(payload.subarray(offset, offset + 65_536));
    }
    let startTime = performance.now();
    try {
      await runWithTimeout(async (signal) => {
        const response = await fetch("https://speed.cloudflare.com/__up", {
          method: "POST",
          body: payload,
          signal,
        });
        if (!response.ok) throw new Error("Cloudflare upload failed");
      });
    } catch {
      startTime = performance.now();
      await runWithTimeout(async (signal) => {
        const response = await fetch(`${apiUrl}/speedtest/upload`, {
          method: "POST",
          body: payload,
          signal,
        });
        if (!response.ok) throw new Error("Upload request failed");
      });
    }
    const seconds = (performance.now() - startTime) / 1000;
    if (!seconds) throw new Error("Upload measurement failed");
    uploadSpeed = (payload.byteLength * 8) / seconds / 1_000_000;
  } catch {
    throw new Error("Speed test failed. Check your connection; retrying on the next check.");
  }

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
    intervalId = setInterval(probe, PROBE_INTERVAL_MS);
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
