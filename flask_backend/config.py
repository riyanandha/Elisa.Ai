"""
config.py - Environment-based configuration for Elisa.ai Flask + PostgreSQL.

Never hardcode database passwords, JWT secrets, or SMTP credentials in code.
Place real values in a local `.env` file (excluded from Git via `.gitignore`).
"""

import os
import secrets
from urllib.parse import quote_plus
from dotenv import load_dotenv

# Load variables from `.env` in project root
load_dotenv()


def build_postgres_uri() -> str:
    """
    Construct the SQLAlchemy PostgreSQL connection URI from environment variables.
    If DATABASE_URL is explicitly set, normalize `postgres://` -> `postgresql+psycopg://`.
    Otherwise build safely from discrete PG_* variables.
    """
    raw_url = os.getenv("DATABASE_URL", "").strip()
    if raw_url:
        if raw_url.startswith("postgres://"):
            return raw_url.replace("postgres://", "postgresql+psycopg://", 1)
        if raw_url.startswith("postgresql://"):
            return raw_url.replace("postgresql://", "postgresql+psycopg://", 1)
        return raw_url

    host = os.getenv("PG_HOST", "localhost").strip()
    port = os.getenv("PG_PORT", "5432").strip()
    db_name = os.getenv("PG_DB", "elisa_ai").strip()
    user = os.getenv("PG_USER", "postgres").strip()
    password = os.getenv("PG_PASSWORD", "")

    if not password:
        raise RuntimeError(
            "PG_PASSWORD is missing. Set PG_HOST, PG_PORT, PG_DB, PG_USER, and "
            "PG_PASSWORD in your `.env` file before starting the Flask backend."
        )

    encoded_user = quote_plus(user)
    encoded_password = quote_plus(password)
    return f"postgresql+psycopg://{encoded_user}:{encoded_password}@{host}:{port}/{db_name}"


class Config:
    # Security keys (fall back to random per-process key for local dev only)
    SECRET_KEY: str = os.getenv("SECRET_KEY") or secrets.token_hex(32)
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY") or secrets.token_hex(32)
    JWT_EXPIRY_HOURS: int = int(os.getenv("JWT_EXPIRY_HOURS", "24"))

    # PostgreSQL / SQLAlchemy configuration
    SQLALCHEMY_DATABASE_URI: str = build_postgres_uri()
    SQLALCHEMY_TRACK_MODIFICATIONS: bool = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,   # Verify stale connections before executing a query
        "pool_size": int(os.getenv("PG_POOL_SIZE", "5")),
        "max_overflow": int(os.getenv("PG_MAX_OVERFLOW", "10")),
        "pool_recycle": 1800,    # Recycle connections every 30 minutes
    }

    # CORS origins (comma-separated list; never use '*' on authenticated endpoints)
    ALLOWED_ORIGINS = [
        origin.strip()
        for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
        if origin.strip()
    ]

    # SMTP Email Configuration for OTP Verification
    SMTP_HOST: str = (os.getenv("MAIL_SERVER") or os.getenv("SMTP_HOST") or "smtp.gmail.com").strip()
    SMTP_PORT: int = int(os.getenv("MAIL_PORT") or os.getenv("SMTP_PORT") or "587")
    SMTP_USER: str = (os.getenv("MAIL_USERNAME") or os.getenv("SMTP_USER") or "").strip()
    SMTP_PASSWORD: str = (os.getenv("MAIL_PASSWORD") or os.getenv("SMTP_PASS") or "").strip()
    SMTP_FROM_NAME: str = (os.getenv("SMTP_FROM_NAME") or "Elisa.ai Team").strip()
    SMTP_FROM_EMAIL: str = (os.getenv("SMTP_FROM_EMAIL") or SMTP_USER or "no-reply@elisa.ai").strip()
    SMTP_USE_TLS: bool = (os.getenv("MAIL_USE_TLS") or "true").lower() in ("true", "1", "yes")

    # OTP Security Rules
    OTP_VALIDITY_MINUTES: int = 5
    OTP_MAX_ATTEMPTS: int = 5
