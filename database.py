"""
database.py - SQLite database initialization and management for Elisa.ai.

Initializes the `elisa.db` database with:
- `users`: User account profiles, hashed credentials, and verification status.
- `email_verifications`: 4-digit OTP verification hashes, expiration timestamps, attempt counters, and status flags.
"""

import sqlite3
import os
import sys
import hashlib
from datetime import datetime, timedelta
from typing import Optional, Dict, Any, Tuple

DB_NAME = os.getenv("DATABASE_PATH", "elisa.db")


def get_db_connection(db_path: str = DB_NAME) -> sqlite3.Connection:
    """
    Establish and return a connection to the SQLite database.
    Configured with Row factory for dictionary-like column access.
    """
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: str = DB_NAME) -> None:
    """
    Initialize the SQLite database schema for Elisa.ai.
    Creates `users` and `email_verifications` tables if they do not already exist.
    """
    conn = get_db_connection(db_path)
    cursor = conn.cursor()

    # 1. Create `users` table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        email_verified INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # 2. Create `email_verifications` table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS email_verifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        email TEXT NOT NULL COLLATE NOCASE,
        otp_hash TEXT NOT NULL,
        expires_at TIMESTAMP NOT NULL,
        attempts INTEGER DEFAULT 0,
        is_used INTEGER DEFAULT 0,
        verified INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );
    """)

    # 3. Create indices for performance
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_verifications_email ON email_verifications(email);")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_verifications_expires ON email_verifications(expires_at);")

    conn.commit()
    conn.close()
    print(f"✅ Successfully initialized database '{db_path}' with 'users' and 'email_verifications' tables.")


# ==============================================================================
# Helper Functions for User & Verification Operations
# ==============================================================================

def hash_string(value: str) -> str:
    """Returns SHA-256 hash of a given string."""
    return hashlib.sha256(value.strip().encode("utf-8")).hexdigest()


def create_user(name: str, email: str, password_hash: str, email_verified: bool = False, db_path: str = DB_NAME) -> Optional[int]:
    """
    Insert a new user into the database. Returns the new user ID.
    """
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            INSERT INTO users (name, email, password_hash, email_verified, created_at, updated_at)
            VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            """,
            (name.strip(), email.strip().lower(), password_hash, 1 if email_verified else 0)
        )
        conn.commit()
        user_id = cursor.lastrowid
        return user_id
    except sqlite3.IntegrityError:
        return None
    finally:
        conn.close()


def get_user_by_email(email: str, db_path: str = DB_NAME) -> Optional[Dict[str, Any]]:
    """
    Retrieve user record by email address.
    """
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM users WHERE email = ? COLLATE NOCASE", (email.strip().lower(),))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None


def mark_user_verified(email: str, db_path: str = DB_NAME) -> bool:
    """
    Mark a user's email as verified in the database.
    """
    conn = get_db_connection(db_path)
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE users SET email_verified = 1, updated_at = CURRENT_TIMESTAMP WHERE email = ? COLLATE NOCASE",
        (email.strip().lower(),)
    )
    conn.commit()
    rows_affected = cursor.rowcount
    conn.close()
    return rows_affected > 0


def store_verification_otp(
    email: str,
    otp_code: str,
    validity_minutes: int = 5,
    user_id: Optional[int] = None,
    db_path: str = DB_NAME
) -> int:
    """
    Store an OTP hash for email verification with a 5-minute expiration time.
    Invalidates any previous active OTPs for this email.
    """
    expires_at = datetime.utcnow() + timedelta(minutes=validity_minutes)
    otp_hash = hash_string(otp_code)

    conn = get_db_connection(db_path)
    cursor = conn.cursor()

    # Invalidate previous unused codes for this email
    cursor.execute(
        "UPDATE email_verifications SET is_used = 1 WHERE email = ? COLLATE NOCASE AND is_used = 0",
        (email.strip().lower(),)
    )

    # Insert fresh pending verification record (storing hash only)
    cursor.execute(
        """
        INSERT INTO email_verifications (user_id, email, otp_hash, expires_at, attempts, is_used, verified)
        VALUES (?, ?, ?, ?, 0, 0, 0)
        """,
        (user_id, email.strip().lower(), otp_hash, expires_at.isoformat())
    )
    conn.commit()
    verification_id = cursor.lastrowid
    conn.close()
    return verification_id


def verify_otp_code(email: str, submitted_otp: str, db_path: str = DB_NAME) -> Tuple[bool, str]:
    """
    Validate an OTP code for a given email.
    Enforces 5-minute expiration and a limit of 5 incorrect attempts.
    Returns: (is_valid: bool, message: str)
    """
    submitted_hash = hash_string(submitted_otp)
    now_iso = datetime.utcnow().isoformat()

    conn = get_db_connection(db_path)
    cursor = conn.cursor()

    # Find the most recent active OTP record for this email
    cursor.execute(
        """
        SELECT id, otp_hash, expires_at, attempts, is_used FROM email_verifications
        WHERE email = ? COLLATE NOCASE
          AND is_used = 0
        ORDER BY created_at DESC
        LIMIT 1
        """,
        (email.strip().lower(),)
    )
    row = cursor.fetchone()

    if not row:
        conn.close()
        return False, "No active verification code found. Please request a new code."

    verification_id = row["id"]
    expires_at = row["expires_at"]
    attempts = row["attempts"]
    stored_hash = row["otp_hash"]

    # 1. Check expiration (5 minutes)
    if now_iso > expires_at:
        cursor.execute("UPDATE email_verifications SET is_used = 1 WHERE id = ?", (verification_id,))
        conn.commit()
        conn.close()
        return False, "This verification code has expired. Please request a new code."

    # 2. Check maximum incorrect attempts (max 5)
    if attempts >= 5:
        cursor.execute("UPDATE email_verifications SET is_used = 1 WHERE id = ?", (verification_id,))
        conn.commit()
        conn.close()
        return False, "Maximum attempts exceeded. This code is invalidated. Please request a new code."

    # 3. Compare hash
    if stored_hash == submitted_hash:
        cursor.execute(
            "UPDATE email_verifications SET is_used = 1, verified = 1 WHERE id = ?",
            (verification_id,)
        )
        conn.commit()
        conn.close()
        return True, "Email verified successfully!"

    # 4. Incorrect code -> Increment attempts
    new_attempts = attempts + 1
    if new_attempts >= 5:
        cursor.execute("UPDATE email_verifications SET attempts = ?, is_used = 1 WHERE id = ?", (new_attempts, verification_id))
        conn.commit()
        conn.close()
        return False, "Maximum verification attempts exceeded. Please request a new code."
    else:
        cursor.execute("UPDATE email_verifications SET attempts = ? WHERE id = ?", (new_attempts, verification_id))
        conn.commit()
        conn.close()
        remaining = 5 - new_attempts
        return False, f"Incorrect verification code. ({remaining} attempt{'s' if remaining > 1 else ''} remaining)"


if __name__ == "__main__":
    target_db = sys.argv[1] if len(sys.argv) > 1 else DB_NAME
    init_db(target_db)
