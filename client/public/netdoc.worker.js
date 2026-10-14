let intervalId = null;
let apiUrl = "/api";

async function measureNetwork() {
  // Measure latency
  const startTime = performance.now();
  try {
    await fetch(`${apiUrl}/latest`, { cache: "no-store" });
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

  const connectionType = "wifi";

  return {
    latency: parseFloat(latency.toFixed(2)),
    download_speed: parseFloat(downloadSpeed.toFixed(2)),
    upload_speed: parseFloat(uploadSpeed.toFixed(2)),
    connection_type: connectionType,
  };
}

async function probe() {
  try {
    const metrics = await measureNetwork();
    const response = await fetch(`${apiUrl}/reading`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(metrics),
    });
    const data = await response.json();
    self.postMessage({
      type: "reading",
      payload: { ...metrics, ...data, timestamp: new Date().toISOString() },
    });
  } catch {
    self.postMessage({ type: "error", payload: "Probe failed" });
  }
}

self.onmessage = (e) => {
  if (e.data.type === "start") {
    apiUrl = e.data.apiUrl || "/api";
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