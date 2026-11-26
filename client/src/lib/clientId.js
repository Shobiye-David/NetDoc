let memoryClientId = null;

function createClientId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `netdoc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function getClientId() {
  try {
    const storedClientId = window.localStorage.getItem("netdoc_client_id");
    if (storedClientId) return storedClientId;

    const clientId = createClientId();
    window.localStorage.setItem("netdoc_client_id", clientId);
    return clientId;
  } catch {
    if (!memoryClientId) memoryClientId = createClientId();
    return memoryClientId;
  }
}
