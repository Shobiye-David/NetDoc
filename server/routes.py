from fastapi import APIRouter
from database import get_connection
from pydantic import BaseModel
from model import predict_congestion, predict_congestion_rf

router = APIRouter()

class NetworkReading(BaseModel):
    latency: float
    download_speed: float
    upload_speed: float
    connection_type: str

def get_advice(congestion: str, latency: float, download_speed: float, connection_type: str) -> str:
    is_mobile = connection_type.lower() in ["4g", "5g", "3g", "2g", "cellular", "mobile"]
    is_wifi = connection_type.lower() in ["wifi", "wi-fi", "ethernet", "broadband"]

    if congestion == "High":
        if is_mobile:
            return (
                f"Your mobile data is heavily congested! Latency is {round(latency)}ms and "
                f"download speed is {round(download_speed, 1)} Mbps. "
                "Try switching to WiFi if available, or move to an open area for better signal. "
                "You may be in a high-traffic zone with many users on the same tower."
            )
        else:
            return (
                f"Your network is heavily congested! Latency is {round(latency)}ms and "
                f"download speed is {round(download_speed, 1)} Mbps. "
                "Try restarting your router, moving closer to it, or disconnecting other devices."
            )
    elif congestion == "Moderate":
        if is_mobile:
            return (
                f"Moderate congestion on your mobile data. Latency is {round(latency)}ms and "
                f"download speed is {round(download_speed, 1)} Mbps. "
                "Avoid video calls or large downloads. Moving to a different location may improve your signal."
            )
        else:
            return (
                f"Moderate congestion detected. Latency is {round(latency)}ms and "
                f"download speed is {round(download_speed, 1)} Mbps. "
                "Avoid large downloads or video calls for now. Things should improve soon."
            )
    else:
        if is_mobile:
            return (
                f"Your mobile data is running great! Latency is {round(latency)}ms and "
                f"download speed is {round(download_speed, 1)} Mbps. "
                "You have a strong signal. Enjoy your connection! 📶"
            )
        else:
            return (
                f"Your network is healthy! Latency is {round(latency)}ms and "
                f"download speed is {round(download_speed, 1)} Mbps. "
                "All systems are running smoothly. No action needed. ✅"
            )

def get_rule_based_congestion(latency: float, download_speed: float) -> str:
    if latency > 150 or download_speed < 1:
        return "High"
    elif latency > 80 or download_speed < 5:
        return "Moderate"
    else:
        return "Low"

@router.post("/reading")
async def save_reading(reading: NetworkReading):
    conn = await get_connection()

    # Rule based congestion
    congestion = get_rule_based_congestion(reading.latency, reading.download_speed)

    # ANN prediction (primary)
    predicted = predict_congestion(
        reading.latency, reading.download_speed, reading.upload_speed
    )

    # Random Forest prediction (baseline)
    predicted_rf = predict_congestion_rf(
        reading.latency, reading.download_speed, reading.upload_speed
    )

    # Friendly advice based on ANN
    advice = get_advice(predicted, reading.latency, reading.download_speed, reading.connection_type)

    await conn.execute('''
        INSERT INTO network_sessions 
        (latency, download_speed, upload_speed, connection_type, congestion_level, predicted_level)
        VALUES ($1, $2, $3, $4, $5, $6)
    ''', reading.latency, reading.download_speed,
        reading.upload_speed, reading.connection_type, congestion, predicted)

    await conn.close()

    result = {
        "status": "saved",
        "congestion_level": congestion,
        "predicted_level_ann": predicted,
        "predicted_level_rf": predicted_rf,
        "advice": advice
    }

    # Broadcast to all connected WebSocket clients
    await manager.broadcast(result)

    return result

@router.get("/history")
async def get_history():
    conn = await get_connection()
    rows = await conn.fetch('''
        SELECT * FROM network_sessions 
        ORDER BY timestamp DESC 
        LIMIT 50
    ''')
    await conn.close()
    return [dict(row) for row in rows]

@router.get("/latest")
async def get_latest():
    conn = await get_connection()
    row = await conn.fetchrow('''
        SELECT * FROM network_sessions 
        ORDER BY timestamp DESC 
        LIMIT 1
    ''')
    await conn.close()
    return dict(row) if row else {"message": "No data yet"}

@router.get("/stats")
async def get_stats():
    conn = await get_connection()
    rows = await conn.fetch('''
        SELECT congestion_level, COUNT(*) as count
        FROM network_sessions
        GROUP BY congestion_level
    ''')
    await conn.close()
    return [dict(row) for row in rows]

from fastapi import WebSocket, WebSocketDisconnect
from typing import List

# Store active websocket connections
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
        print(f"Client connected. Total: {len(self.active_connections)}")

    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)
        print(f"Client disconnected. Total: {len(self.active_connections)}")

    async def broadcast(self, message: dict):
        import json
        for connection in self.active_connections:
            try:
                await connection.send_text(json.dumps(message))
            except Exception:
                pass

manager = ConnectionManager()

@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)

@router.get("/accuracy")
async def get_accuracy():
    conn = await get_connection()
    
    # Get total readings
    total = await conn.fetchval('SELECT COUNT(*) FROM network_sessions')
    
    # Get congestion distribution
    rows = await conn.fetch('''
        SELECT congestion_level, COUNT(*) as count
        FROM network_sessions
        GROUP BY congestion_level
    ''')

    # Get agreement between rule-based and ANN
    agreement = await conn.fetchval('''
        SELECT COUNT(*) FROM network_sessions
        WHERE congestion_level = predicted_level
        AND predicted_level IS NOT NULL
    ''')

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
async def export_csv():
    conn = await get_connection()
    rows = await conn.fetch('''
        SELECT * FROM network_sessions
        ORDER BY timestamp DESC
    ''')
    await conn.close()

    output = io.StringIO()
    writer = csv.writer(output)

    # Header
    writer.writerow([
        "id", "timestamp", "latency", "download_speed",
        "upload_speed", "connection_type",
        "congestion_level", "predicted_level"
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
        ])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=netdoc_history.csv"}
    )