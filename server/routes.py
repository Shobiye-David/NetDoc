from fastapi import APIRouter, Query, Request
from database import get_connection
from pydantic import BaseModel, Field, field_validator
from model import predict_congestion, predict_congestion_rf
import httpx
from math import radians, sin, cos, sqrt, atan2
from time import monotonic
from typing import Optional

router = APIRouter()

@router.post("/speedtest/upload")
async def speedtest_upload(request: Request):
    body = await request.body()
    return {"received": len(body)}

@router.get("/speedtest/ping")
async def speedtest_ping():
    return {"ok": True}

class NetworkReading(BaseModel):
    latency: float
    download_speed: float
    upload_speed: float
    connection_type: str
    client_id: str = Field(..., min_length=1, max_length=64)
    provider: str = "Unknown provider"
    isp: str = "Unknown provider"
    latitude: Optional[float] = None
    longitude: Optional[float] = None

    @field_validator("client_id")
    @classmethod
    def client_id_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("client_id must not be empty")
        return value

LOCATION_CACHE = {}
CACHE_TTL_SECONDS = 60 * 60
LAST_CLIENT_LOCATIONS = {}

def has_location(latitude: Optional[float], longitude: Optional[float]) -> bool:
    return (
        latitude is not None
        and longitude is not None
        and latitude != 0.0
        and longitude != 0.0
    )

def distance_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    earth_radius = 6_371_000
    delta_lat = radians(lat2 - lat1)
    delta_lon = radians(lon2 - lon1)
    a = sin(delta_lat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(delta_lon / 2) ** 2
    return earth_radius * 2 * atan2(sqrt(a), sqrt(1 - a))

async def get_location_name(latitude: Optional[float], longitude: Optional[float]) -> str:
    if not has_location(latitude, longitude):
        return ""

    cache_key = (round(latitude, 3), round(longitude, 3))
    cached = LOCATION_CACHE.get(cache_key)
    if cached and monotonic() - cached[0] < CACHE_TTL_SECONDS:
        return cached[1]

    location = ""
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={
                    "lat": latitude,
                    "lon": longitude,
                    "format": "json",
                    "zoom": 18,
                    "addressdetails": 1,
                },
                headers={"User-Agent": "NetDoc/1.0"},
            )
        response.raise_for_status()
        address = response.json().get("address", {})
        if not isinstance(address, dict):
            address = {}
        amenity = address.get("amenity")
        building = address.get("building")
        leisure = address.get("leisure")
        road = address.get("road")
        suburb = address.get("suburb")
        neighbourhood = address.get("neighbourhood")
        city = address.get("city")
        town = address.get("town")

        if amenity:
            location = f"in {amenity}"
        elif building:
            location = f"in {building}"
        elif leisure:
            location = f"in {leisure}"
        elif road and suburb:
            location = f"on {road}, {suburb}"
        elif neighbourhood and suburb:
            location = f"in {neighbourhood}, {suburb}"
        elif suburb and city:
            location = f"in {suburb}, {city}"
        elif town or city:
            location = f"in {town or city}"
    except (httpx.HTTPError, ValueError, TypeError, AttributeError):
        location = ""

    LOCATION_CACHE[cache_key] = (monotonic(), location)
    return location

async def get_stable_location_name(client_id: str, latitude: Optional[float], longitude: Optional[float]) -> str:
    if not has_location(latitude, longitude):
        return ""

    previous = LAST_CLIENT_LOCATIONS.get(client_id)
    if previous and distance_meters(previous["latitude"], previous["longitude"], latitude, longitude) <= 150:
        return previous["label"]

    location = await get_location_name(latitude, longitude)
    LAST_CLIENT_LOCATIONS[client_id] = {
        "latitude": latitude,
        "longitude": longitude,
        "label": location,
    }
    return location

async def get_advice(provider: str, isp: str, connection_type: str, congestion: str,
                     latency: float, download_speed: float, has_history: bool,
                     alternative_providers: list, latitude: float = 0.0,
                     longitude: float = 0.0, multiple_providers_bad: bool = False,
                     resolved_location: str | None = None) -> str:
    connection = connection_type.lower()
    is_mobile = any(kind in connection for kind in ("4g", "5g", "3g", "2g", "cellular", "mobile"))
    is_wifi = any(kind in connection for kind in ("wifi", "wi-fi", "ethernet", "broadband"))
    network_name = provider or "your provider"
    alternatives = alternative_providers or ["Airtel", "MTN", "Glo", "9mobile"]
    alternatives = [name for name in alternatives if name and name.lower() != network_name.lower()]
    alternative_text = ", ".join(alternatives) or "another available network"
    location = resolved_location if resolved_location is not None else await get_location_name(latitude, longitude)
    location_text = f" {location}" if location else ""

    if congestion in ("High", "Moderate") and multiple_providers_bad:
        return f"Multiple providers are congested{location_text}. WiFi is strongly recommended."
    if congestion in ("High", "Moderate") and has_history:
        location_part = f" {location}" if location else ""
        return (f"Your {network_name} connection{location_part} has shown poor performance here before. "
                f"Consider switching to {alternative_text}.")

    first_reading_note = (f" Try switching to {alternative_text} to compare providers." if not has_history else "")
    network_description = f"{network_name} broadband" if is_wifi else f"{network_name} connection"

    if congestion == "Low":
        if is_mobile:
            return f"Your {network_name} connection{location_text} is running great! Strong signal, enjoy your connection 📶"
        if is_wifi:
            return f"Your {network_description}{location_text} is healthy. All systems running smoothly ✅"
        return f"Your {network_description}{location_text} is healthy. Enjoy your connection ✅"
    if is_mobile:
        if congestion == "High":
            return (f"Your {network_name} connection{location_text} is heavily congested ({round(latency)}ms latency, "
                    f"{round(download_speed, 1)} Mbps download). Try switching to {alternative_text} if available, "
                    f"connect to WiFi, or toggle airplane mode and reconnect.{first_reading_note}")
        return (f"Your {network_name} connection{location_text} is moderately congested. Avoid video calls or "
                f"large downloads. Try moving to an open area.{first_reading_note}")

    if is_wifi:
        if congestion == "High":
            return (f"Your {network_description}{location_text} is heavily congested. Restart your router, "
                    f"reduce connected devices, or contact {network_name} support.{first_reading_note}")
        return (f"Your {network_description}{location_text} is experiencing moderate congestion. "
                f"Reduce connected devices and avoid large downloads.{first_reading_note}")
    return (f"Your {network_description}{location_text} has {congestion.lower()} congestion "
            f"({round(latency)}ms latency). Consider switching to {alternative_text}.{first_reading_note}")

def get_rule_based_congestion(latency: float, download_speed: float) -> str:
    if latency > 800 or download_speed < 1:
        return "High"
    elif latency > 400 or download_speed < 3:
        return "Moderate"
    else:
        return "Low"

@router.post("/reading")
async def save_reading(reading: NetworkReading):
    conn = await get_connection()
    location_is_available = has_location(reading.latitude, reading.longitude)

    # Rule based congestion
    congestion = get_rule_based_congestion(reading.latency, reading.download_speed)

    has_history = False
    alternative_providers = []
    if location_is_available:
        prior = await conn.fetchrow('''
            SELECT AVG(latency) AS average_latency FROM network_sessions
            WHERE provider = $1 AND latitude BETWEEN $2 - 0.01 AND $2 + 0.01
              AND longitude BETWEEN $3 - 0.01 AND $3 + 0.01
        ''', reading.provider, reading.latitude, reading.longitude)
        has_history = bool(prior and prior["average_latency"] is not None and prior["average_latency"] > 150)
        providers = await conn.fetch('''
            SELECT DISTINCT provider FROM network_sessions
            WHERE provider IS NOT NULL AND provider <> $1
              AND latitude BETWEEN $2 - 0.01 AND $2 + 0.01
              AND longitude BETWEEN $3 - 0.01 AND $3 + 0.01
        ''', reading.provider, reading.latitude, reading.longitude)
        alternative_providers = [row["provider"] for row in providers]

    # ANN prediction (primary)
    predicted = predict_congestion(
        reading.latency, reading.download_speed, reading.upload_speed
    )

    # Random Forest prediction (baseline)
    predicted_rf = predict_congestion_rf(
        reading.latency, reading.download_speed, reading.upload_speed
    )

    # Advice follows the rule-based congestion thresholds.
    provider_health = await conn.fetch('''
        SELECT provider, AVG(latency) AS average_latency, AVG(download_speed) AS average_download
        FROM network_sessions
        WHERE latitude BETWEEN $1 - 0.01 AND $1 + 0.01
          AND longitude BETWEEN $2 - 0.01 AND $2 + 0.01
          AND provider IS NOT NULL
        GROUP BY provider
    ''', reading.latitude, reading.longitude) if location_is_available else []
    bad_provider_count = sum(
        1 for row in provider_health
        if row["average_latency"] is not None and row["average_download"] is not None
        and (row["average_latency"] > 400 or row["average_download"] < 3)
    )
    multiple_providers_bad = bad_provider_count > 1
    resolved_location = await get_stable_location_name(
        reading.client_id, reading.latitude, reading.longitude
    )
    location_name = resolved_location.removeprefix("in ").removeprefix("on ") or None

    advice = await get_advice(
        reading.provider, reading.isp, reading.connection_type, predicted,
        reading.latency, reading.download_speed, has_history, alternative_providers,
        reading.latitude, reading.longitude, multiple_providers_bad, resolved_location,
    )

    await conn.execute('''
        INSERT INTO network_sessions 
        (latency, download_speed, upload_speed, connection_type, congestion_level, predicted_level,
         provider, isp, location_name, latitude, longitude, client_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    ''', reading.latency, reading.download_speed,
        reading.upload_speed, reading.connection_type, congestion, predicted, reading.provider,
        reading.isp, location_name, reading.latitude, reading.longitude, reading.client_id)

    await conn.close()

    result = {
        "status": "saved",
        "congestion_level": congestion,
        "predicted_level_ann": predicted,
        "predicted_level_rf": predicted_rf,
        "advice": advice,
        "location": location_name
    }

    # Broadcast to all connected WebSocket clients
    await manager.broadcast(reading.client_id, {**result, "client_id": reading.client_id})

    return result

@router.get("/history")
async def get_history(client_id: str = Query(..., min_length=1, max_length=64),
                      limit: int = Query(default=50, ge=1, le=2160)):
    conn = await get_connection()
    rows = await conn.fetch('''
        SELECT id, timestamp, latency, download_speed, upload_speed, connection_type,
               congestion_level, predicted_level, provider, isp, location_name, latitude, longitude
        FROM network_sessions
        WHERE client_id = $1
        ORDER BY timestamp DESC
        LIMIT $2
    ''', client_id, limit)
    await conn.close()
    return [dict(row) for row in rows]

@router.get("/latest")
async def get_latest(client_id: str = Query(..., min_length=1, max_length=64)):
    conn = await get_connection()
    row = await conn.fetchrow('''
        SELECT id, timestamp, latency, download_speed, upload_speed, connection_type,
               congestion_level, predicted_level, provider, isp, location_name, latitude, longitude
        FROM network_sessions
        WHERE client_id = $1
        ORDER BY timestamp DESC
        LIMIT 1
    ''', client_id)
    await conn.close()
    return dict(row) if row else None

@router.get("/nearby-providers")
async def get_nearby_providers(lat: float, lng: float, radius: float = 0.01):
    conn = await get_connection()
    rows = await conn.fetch('''
        SELECT provider, AVG(latency) AS average_latency, COUNT(*) AS readings
        FROM network_sessions
        WHERE provider IS NOT NULL AND latitude BETWEEN $1 - $3 AND $1 + $3
          AND longitude BETWEEN $2 - $3 AND $2 + $3
        GROUP BY provider ORDER BY average_latency ASC
    ''', lat, lng, radius)
    await conn.close()
    return [dict(row) for row in rows]

@router.get("/stats")
async def get_stats(client_id: str = Query(..., min_length=1, max_length=64)):
    conn = await get_connection()
    rows = await conn.fetch('''
        SELECT congestion_level, COUNT(*) as count
        FROM network_sessions
        WHERE client_id = $1
        GROUP BY congestion_level
    ''', client_id)
    await conn.close()
    return [dict(row) for row in rows]

from fastapi import WebSocket, WebSocketDisconnect
from typing import Dict, List

# Store active websocket connections
class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, List[WebSocket]] = {}

    async def connect(self, client_id: str, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.setdefault(client_id, []).append(websocket)
        print(f"Client connected for {client_id[:8]}. Total: {len(self.active_connections[client_id])}")

    def disconnect(self, client_id: str, websocket: WebSocket):
        sockets = self.active_connections.get(client_id)
        if not sockets:
            return
        if websocket in sockets:
            sockets.remove(websocket)
        if not sockets:
            self.active_connections.pop(client_id, None)

    async def broadcast(self, client_id: str, message: dict):
        import json
        for connection in list(self.active_connections.get(client_id, [])):
            try:
                await connection.send_text(json.dumps(message))
            except Exception:
                self.disconnect(client_id, connection)

manager = ConnectionManager()

@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    client_id = websocket.query_params.get("client_id", "").strip()
    if not client_id or len(client_id) > 64:
        await websocket.close(code=1008, reason="A valid client_id is required")
        return

    await manager.connect(client_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(client_id, websocket)

@router.get("/accuracy")
async def get_accuracy(client_id: str = Query(..., min_length=1, max_length=64)):
    conn = await get_connection()
    
    # Get total readings
    total = await conn.fetchval(
        'SELECT COUNT(*) FROM network_sessions WHERE client_id = $1', client_id
    )
    
    # Get congestion distribution
    rows = await conn.fetch('''
        SELECT congestion_level, COUNT(*) as count
        FROM network_sessions
        WHERE client_id = $1
        GROUP BY congestion_level
    ''', client_id)

    # Get agreement between rule-based and ANN
    agreement = await conn.fetchval('''
        SELECT COUNT(*) FROM network_sessions
        WHERE client_id = $1
        AND congestion_level = predicted_level
        AND predicted_level IS NOT NULL
    ''', client_id)

    await conn.close()

    distribution = {row['congestion_level']: row['count'] for row in rows}
    agreement_rate = round((agreement / total) * 100, 2) if total > 0 else 0

    return {
        "total_readings": total,
        "distribution": distribution,
        "model_agreement_rate": agreement_rate,
    }

from fastapi.responses import StreamingResponse
import csv
import io

@router.get("/export")
async def export_csv(client_id: str = Query(..., min_length=1, max_length=64)):
    conn = await get_connection()
    rows = await conn.fetch('''
        SELECT id, timestamp, latency, download_speed, upload_speed, connection_type,
               congestion_level, predicted_level, provider, isp, location_name, latitude, longitude
        FROM network_sessions
        WHERE client_id = $1
        ORDER BY timestamp DESC
    ''', client_id)
    await conn.close()

    output = io.StringIO()
    writer = csv.writer(output)

    # Header
    writer.writerow([
        "id", "timestamp", "latency", "download_speed",
        "upload_speed", "connection_type",
        "congestion_level", "predicted_level", "provider", "isp", "location_name", "latitude", "longitude"
    ])

    # Rows
    for row in rows:
        writer.writerow([
            row['id'],
            row['timestamp'],
            row['latency'],
            row['download_speed'],
            row['upload_speed'],
            row['connection_type'],
            row['congestion_level'],
            row['predicted_level'],
            row['provider'],
            row['isp'],
            row['location_name'],
            row['latitude'],
            row['longitude'],
        ])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=netdoc_history.csv"}
    )
