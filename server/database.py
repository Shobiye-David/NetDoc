import asyncpg
import os
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

async def get_connection():
    conn = await asyncpg.connect(DATABASE_URL)
    return conn

async def create_tables():
    conn = await get_connection()
    await conn.execute('''
        CREATE TABLE IF NOT EXISTS network_sessions (
            id SERIAL PRIMARY KEY,
            timestamp TIMESTAMPTZ DEFAULT NOW(),
            latency FLOAT,
            download_speed FLOAT,
            upload_speed FLOAT,
            connection_type VARCHAR(50),
            congestion_level VARCHAR(20),
            predicted_level VARCHAR(20)
        );
    ''')
    await conn.close()
    print("Tables created successfully!")