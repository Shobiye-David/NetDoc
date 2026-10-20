import { useState, useEffect, useRef, useCallback } from "react";

const API_URL = import.meta.env.VITE_API_URL || "/api";
const API_ORIGIN = new URL(
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://127.0.0.1:8000/api" : "/api"),
  window.location.origin,
);
const WS_URL = `${API_ORIGIN.protocol === "https:" ? "wss:" : "ws:"}//${API_ORIGIN.host}${API_ORIGIN.pathname.replace(/\/$/, "")}/ws`;

function detectConnectionType() {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const type = connection?.type?.toLowerCase();
  if (type === "cellular") return "mobile";
  if (type === "wifi") return "wifi";
  if (type === "ethernet") return "broadband";

  // Some browsers expose only effectiveType. Slow links map to mobile; on a
  // phone, 4G is a useful best-effort hint (but can also describe Wi-Fi).
  const effectiveType = connection?.effectiveType?.toLowerCase();
  if (["slow-2g", "2g", "3g"].includes(effectiveType)) {
    return "mobile";
  }
  const isMobileDevice = navigator.userAgentData?.mobile ??
    /Android.*Mobile|iPhone|iPod|Windows Phone/i.test(navigator.userAgent);
  if (effectiveType === "4g" && isMobileDevice) return "mobile";
  return "unknown";
}

export default function useNetworkProbe() {
  const [currentReading, setCurrentReading] = useState(null);
  const [isProbing, setIsProbing] = useState(false);
  const [error, setError] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [connectionTypeOverride, setConnectionTypeOverride] = useState("auto");
  const [locationStatus, setLocationStatus] = useState("requesting");
  const workerRef = useRef(null);
  const wsRef = useRef(null);
  const locationRef = useRef({ lat: 0.0, lng: 0.0 });
  const connectionTypeOverrideRef = useRef("auto");

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationStatus("unsupported");
      return;
    }

    setLocationStatus("requesting");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        locationRef.current = { lat: coords.latitude, lng: coords.longitude };
        setLocationStatus("available");
        workerRef.current?.postMessage({ type: "location", ...locationRef.current });
        workerRef.current?.postMessage({ type: "probe" });
      },
      (geoError) => {
        setLocationStatus(geoError.code === 1 ? "denied" : "unavailable");
        locationRef.current = { lat: 0.0, lng: 0.0 };
        workerRef.current?.postMessage({ type: "location", ...locationRef.current });
      },
      { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 10000 },
    );
  }, []);

  // Setup Web Worker
  useEffect(() => {
    const worker = new Worker("/netdoc.worker.js");
    workerRef.current = worker;
    worker.postMessage({ type: "location", ...locationRef.current });

    worker.onmessage = (e) => {
      if (e.data.type === "reading") {
        setCurrentReading(e.data.payload);
        setIsProbing(false);
        setError(null);
      }
      if (e.data.type === "error") {
        setError(e.data.payload);
        setIsProbing(false);
      }
      if (e.data.type === "status") {
        console.log("Worker:", e.data.payload);
      }
    };

    worker.postMessage({
      type: "connection-type",
      connectionType: connectionTypeOverride,
      detectedType: detectConnectionType(),
    });
    worker.postMessage({ type: "start", apiUrl: API_URL });
    requestLocation();

    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const updateConnectionType = () => {
      worker.postMessage({
        type: "connection-type",
        connectionType: connectionTypeOverrideRef.current,
        detectedType: detectConnectionType(),
      });
      worker.postMessage({ type: "probe" });
    };
    connection?.addEventListener?.("change", updateConnectionType);

    return () => {
      connection?.removeEventListener?.("change", updateConnectionType);
      worker.postMessage({ type: "stop" });
      worker.terminate();
    };
  }, [requestLocation]);

  // Setup WebSocket
  useEffect(() => {
    const connect = () => {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        console.log("WebSocket connected ✅");
      };

      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          setCurrentReading((prev) => ({
            ...prev,
            ...data,
            timestamp: new Date().toISOString(),
          }));
        } catch {
          // ignore parse errors
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        console.log("WebSocket disconnected, retrying in 3s...");
        setTimeout(connect, 3000);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      wsRef.current?.close();
    };
  }, []);

  const probe = useCallback(() => {
    setIsProbing(true);
    workerRef.current?.postMessage({ type: "probe" });
  }, []);

  const setConnectionType = useCallback((connectionType) => {
    connectionTypeOverrideRef.current = connectionType;
    setConnectionTypeOverride(connectionType);
    workerRef.current?.postMessage({
      type: "connection-type",
      connectionType,
      detectedType: detectConnectionType(),
    });
    workerRef.current?.postMessage({ type: "probe" });
  }, []);

  return {
    currentReading,
    isProbing,
    error,
    probe,
    wsConnected,
    connectionTypeOverride,
    setConnectionType,
    locationStatus,
    requestLocation,
  };
}
