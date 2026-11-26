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
            predicted_level VARCHAR(20),
            provider VARCHAR(100),
            isp VARCHAR(100),
            location_name VARCHAR(255),
            latitude FLOAT,
            longitude FLOAT,
            client_id VARCHAR(64)
        );
    ''')
    await alter_table_add_columns(conn)
    await conn.execute('''
        CREATE INDEX IF NOT EXISTS idx_sessions_client
        ON network_sessions (client_id, timestamp DESC)
    ''')
    await conn.close()
    print("Tables created successfully!")

async def alter_table_add_columns(conn=None):
    should_close = conn is None
    if conn is None:
        conn = await get_connection()
    await conn.execute('''
        ALTER TABLE network_sessions
            ADD COLUMN IF NOT EXISTS provider VARCHAR(100),
            ADD COLUMN IF NOT EXISTS isp VARCHAR(100),
            ADD COLUMN IF NOT EXISTS location_name VARCHAR(255),
            ADD COLUMN IF NOT EXISTS latitude FLOAT,
            ADD COLUMN IF NOT EXISTS longitude FLOAT,
            ADD COLUMN IF NOT EXISTS client_id VARCHAR(64)
    ''')
    if should_close:
        await conn.close()
