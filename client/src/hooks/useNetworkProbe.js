import { useState, useEffect, useRef, useCallback } from "react";
import { getClientId } from "../lib/clientId";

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
  if (type === "none") return "offline";

  const effectiveType = connection?.effectiveType?.toLowerCase();
  if (["slow-2g", "2g", "3g"].includes(effectiveType)) return "mobile";
  const isMobileDevice = navigator.userAgentData?.mobile ??
    /Android.*Mobile|iPhone|iPod|Windows Phone/i.test(navigator.userAgent);
  if (effectiveType === "4g" && isMobileDevice) return "mobile";
  return "unknown";
}

function distanceMeters(lat1, lng1, lat2, lng2) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const deltaLat = radians(lat2 - lat1);
  const deltaLng = radians(lng2 - lng1);
  const a = Math.sin(deltaLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(deltaLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default function useNetworkProbe() {
  const [clientId] = useState(getClientId);
  const [currentReading, setCurrentReading] = useState(null);
  const [isProbing, setIsProbing] = useState(false);
  const [error, setError] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [connectionTypeOverride, setConnectionTypeOverride] = useState("auto");
  const [locationStatus, setLocationStatus] = useState("requesting");
  const workerRef = useRef(null);
  const wsRef = useRef(null);
  const locationRef = useRef({ lat: null, lng: null, accuracy: null });
  const locationWatchIdRef = useRef(null);
  const restartLocationWatchRef = useRef(null);
  const connectionTypeOverrideRef = useRef("auto");

  const requestLocation = useCallback(() => {
    restartLocationWatchRef.current?.();
  }, []);

  // Setup worker and a continuously watched, accuracy-filtered location.
  useEffect(() => {
    const worker = new Worker("/netdoc.worker.js?v=connection-label-2");
    workerRef.current = worker;
    let disposed = false;

    worker.onmessage = (event) => {
      if (event.data.type === "reading") {
        if (event.data.payload.client_id !== clientId) return;
        setCurrentReading(event.data.payload);
        setIsProbing(false);
        setError(null);
      }
      if (event.data.type === "error") {
        setError(event.data.payload);
        setIsProbing(false);
      }
      if (event.data.type === "status") {
        console.log("Worker:", event.data.payload);
      }
    };

    worker.postMessage({ type: "location", lat: null, lng: null });
    worker.postMessage({
      type: "connection-type",
      connectionType: connectionTypeOverrideRef.current,
      detectedType: detectConnectionType(),
    });
    worker.postMessage({ type: "start", apiUrl: API_URL, clientId });

    const startLocationWatch = () => {
      if (!navigator.geolocation) {
        setLocationStatus("unsupported");
        return;
      }
      if (locationWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(locationWatchIdRef.current);
        locationWatchIdRef.current = null;
      }

      setLocationStatus("requesting");
      try {
        locationWatchIdRef.current = navigator.geolocation.watchPosition(
          ({ coords }) => {
            if (disposed || !Number.isFinite(coords.accuracy) || coords.accuracy > 100) return;

            const previous = locationRef.current;
            const movedMeters = previous.lat === null
              ? Infinity
              : distanceMeters(previous.lat, previous.lng, coords.latitude, coords.longitude);
            const moreAccurate = previous.accuracy === null || coords.accuracy < previous.accuracy;
            if (previous.lat !== null && !moreAccurate && movedMeters <= 150) return;

            locationRef.current = {
              lat: coords.latitude,
              lng: coords.longitude,
              accuracy: coords.accuracy,
            };
            setLocationStatus("available");
            worker.postMessage({ type: "location", ...locationRef.current });
            worker.postMessage({ type: "probe" });
          },
          (geoError) => {
            if (disposed || locationRef.current.lat !== null) return;
            setLocationStatus(geoError.code === 1 ? "denied" : "unavailable");
            worker.postMessage({ type: "location", lat: null, lng: null });
          },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
        );
      } catch {
        setLocationStatus("unavailable");
      }
    };
    restartLocationWatchRef.current = startLocationWatch;
    startLocationWatch();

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
      disposed = true;
      connection?.removeEventListener?.("change", updateConnectionType);
      restartLocationWatchRef.current = null;
      if (locationWatchIdRef.current !== null) {
        navigator.geolocation?.clearWatch(locationWatchIdRef.current);
        locationWatchIdRef.current = null;
      }
      worker.postMessage({ type: "stop" });
      worker.terminate();
    };
  }, [clientId]);

  // Setup a WebSocket that only accepts messages scoped to this browser ID.
  useEffect(() => {
    let stopped = false;
    let reconnectTimer = null;

    const connect = () => {
      if (stopped) return;
      const ws = new WebSocket(`${WS_URL}?client_id=${encodeURIComponent(clientId)}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        console.log("WebSocket connected ✅");
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.client_id !== clientId) return;
          setCurrentReading((previous) => ({
            ...previous,
            ...data,
            timestamp: new Date().toISOString(),
          }));
        } catch {
          // Ignore malformed WebSocket messages.
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!stopped) reconnectTimer = setTimeout(connect, 3000);
      };

      ws.onerror = () => ws.close();
    };

    connect();
    return () => {
      stopped = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [clientId]);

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
    clientId,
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
