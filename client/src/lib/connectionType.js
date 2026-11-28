const CONNECTION_TYPE_LABELS = {
  mobile: "Mobile data",
  cellular: "Mobile data",
  "4g": "Mobile data",
  "5g": "Mobile data",
  "3g": "Mobile data",
  "2g": "Mobile data",
  wifi: "Wi-Fi",
  "wi-fi": "Wi-Fi",
  ethernet: "Broadband",
  broadband: "Broadband",
  offline: "Offline",
  none: "Offline",
};

export function getConnectionTypeLabel(connectionType) {
  const normalized = String(connectionType || "").trim().toLowerCase();
  return CONNECTION_TYPE_LABELS[normalized] || "Not detected";
}
