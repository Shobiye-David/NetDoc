import { useState, useEffect, useRef, useCallback } from "react";

const API_URL = import.meta.env.VITE_API_URL || "/api";
const API_ORIGIN = new URL(
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://127.0.0.1:8000/api" : "/api"),
  window.location.origin,
);
const WS_URL = `${API_ORIGIN.protocol === "https:" ? "wss:" : "ws:"}//${API_ORIGIN.host}${API_ORIGIN.pathname.replace(/\/$/, "")}/ws`;

export default function useNetworkProbe() {
  const [currentReading, setCurrentReading] = useState(null);
  const [isProbing, setIsProbing] = useState(false);
  const [error, setError] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [connectionTypeOverride, setConnectionTypeOverride] = useState("auto");
  const [locationStatus, setLocationStatus] = useState("requesting");
  const workerRef = useRef(null);
  const wsRef = useRef(null);

  // Setup Web Worker
  useEffect(() => {
    const worker = new Worker("/netdoc.worker.js");
    workerRef.current = worker;

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          setLocationStatus("available");
          worker.postMessage({ type: "location", lat: coords.latitude, lng: coords.longitude });
        },
        () => {
          setLocationStatus("denied");
          worker.postMessage({ type: "location", lat: 0.0, lng: 0.0 });
        },
        { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 },
      );
    } else {
      setLocationStatus("unsupported");
      worker.postMessage({ type: "location", lat: 0.0, lng: 0.0 });
    }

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

    worker.postMessage({ type: "start", apiUrl: API_URL });

    return () => {
      worker.postMessage({ type: "stop" });
      worker.terminate();
    };
  }, []);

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
    setConnectionTypeOverride(connectionType);
    workerRef.current?.postMessage({ type: "connection-type", connectionType });
    workerRef.current?.postMessage({ type: "probe" });
  }, []);

  return { currentReading, isProbing, error, probe, wsConnected, connectionTypeOverride, setConnectionType, locationStatus };
}
