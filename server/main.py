from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from fastapi.responses import FileResponse
from database import create_tables
from routes import router
from model import train_model
from pathlib import Path
import os
from dotenv import load_dotenv

load_dotenv()

ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")

@asynccontextmanager
async def lifespan(app: FastAPI):
    await create_tables()
    await train_model()
    yield

app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api")

CLIENT_DIST = Path(__file__).resolve().parent.parent / "client" / "dist"

@app.get("/")
async def root():
    if CLIENT_DIST.exists():
        return FileResponse(CLIENT_DIST / "index.html")
    return {"message": "NetDoc API is running 🩺"}


@app.get("/{file_path:path}")
async def frontend(file_path: str):
    """Serve Vite assets and let React Router handle client-side routes."""
    if CLIENT_DIST.exists():
        requested_file = (CLIENT_DIST / file_path).resolve()
        if requested_file.is_relative_to(CLIENT_DIST.resolve()) and requested_file.is_file():
            return FileResponse(requested_file)
        return FileResponse(CLIENT_DIST / "index.html")
    return {"detail": "Not found"}
