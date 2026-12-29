"""
server.py - Python server for Elisa.ai authentication and SQLite integration.

Endpoints:
- POST /api/auth/register / POST /api/register       - Register a new user and dispatch 4-digit OTP via SMTP.
- POST /api/auth/verify-otp / POST /api/verify-otp   - Verify 4-digit OTP and activate user account.
- POST /api/auth/login / POST /api/login             - Authenticate existing users with email + password (no OTP).
- POST /api/auth/resend-otp / POST /api/resend-otp   - Resend a fresh 4-digit OTP to user's email via SMTP.
- GET  /api/health                                   - Server status and SQLite health check.
"""

import os
import sys
import json
import random
import smtplib
import ssl
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from datetime import datetime
from typing import Tuple, Dict, Any

# Optional python-dotenv support
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

import database

# ==============================================================================
# Configuration from Environment Variables (.env)
# ==============================================================================

DATABASE_PATH = os.getenv("DATABASE_PATH", "elisa.db")

# SMTP Configuration (Supports both MAIL_* and SMTP_* naming conventions)
SMTP_HOST = os.getenv("MAIL_SERVER") or os.getenv("SMTP_HOST") or "smtp.gmail.com"
SMTP_PORT = int(os.getenv("MAIL_PORT") or os.getenv("SMTP_PORT") or 587)
SMTP_USER = os.getenv("MAIL_USERNAME") or os.getenv("SMTP_USER") or os.getenv("GMAIL_USER") or ""
SMTP_PASS = os.getenv("MAIL_PASSWORD") or os.getenv("SMTP_PASS") or os.getenv("GMAIL_APP_PASSWORD") or ""
SMTP_FROM_NAME = os.getenv("SMTP_FROM_NAME") or "Elisa.ai Team"
SMTP_FROM_EMAIL = os.getenv("SMTP_FROM_EMAIL") or SMTP_USER or "no-reply@elisa.ai"
USE_TLS = os.getenv("MAIL_USE_TLS", "true").lower() in ("true", "1", "yes")

# Ensure SQLite database is initialized at startup
database.init_db(DATABASE_PATH)


# ==============================================================================
# Email Dispatch Function
# ==============================================================================

def get_smtp_config():
    raw_host = os.getenv("MAIL_SERVER") or os.getenv("SMTP_HOST") or "smtp.gmail.com"
    host = raw_host.strip().strip("'\"").lower()
    
    # Auto-correct common typos in host
    if host.endswith(".con"):
        host = host[:-4] + ".com"
    if "gmail" in host and not host.startswith("smtp."):
        host = "smtp.gmail.com"

    port = int(os.getenv("MAIL_PORT") or os.getenv("SMTP_PORT") or 587)
    raw_user = os.getenv("MAIL_USERNAME") or os.getenv("SMTP_USER") or os.getenv("GMAIL_USER") or ""
    user = raw_user.strip().strip("'\"")
    raw_pass = os.getenv("MAIL_PASSWORD") or os.getenv("SMTP_PASS") or os.getenv("GMAIL_APP_PASSWORD") or ""
    passw = raw_pass.strip().strip("'\"")
    if "gmail.com" in host.lower() and " " in passw:
        passw = passw.replace(" ", "")
    from_name = (os.getenv("SMTP_FROM_NAME") or "Elisa.ai Team").strip().strip("'\"")
    from_email = (os.getenv("SMTP_FROM_EMAIL") or user or "no-reply@elisa.ai").strip().strip("'\"")
    use_tls = (os.getenv("MAIL_USE_TLS") or "true").lower() in ("true", "1", "yes")
    return host, port, user, passw, from_name, from_email, use_tls


def send_verification_email(recipient_email: str, recipient_name: str, otp_code: str) -> bool:
    """
    Connects to the configured SMTP server and delivers the 4-digit verification code.
    Returns True if successfully sent; False on failure.
    The OTP is never returned to the frontend or exposed.
    """
    host, port, user, passw, from_name, from_email, use_tls = get_smtp_config()

    if not user or not passw:
        print("[SMTP NOTICE] SMTP credentials not set in environment (MAIL_USERNAME/MAIL_PASSWORD).")
        return False

    subject = "Elisa.ai - Email Verification Code"

    # Exact plain text body specified in requirements
    plain_body = f"""Hello {recipient_name},

Your Elisa.ai verification code is:

{otp_code}

This code will expire in 5 minutes.

If you did not request this code, you can ignore this email.

Regards,
Elisa.ai Team
"""

    # Elegant HTML body with warm brown palette matching Elisa.ai branding
    html_body = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Elisa.ai - Email Verification Code</title>
</head>
<body style="margin: 0; padding: 24px; background-color: #ede6db; font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <div style="max-width: 480px; margin: 0 auto; background-color: #fbf8f2; border-radius: 16px; border: 1px solid #dfcfb9; padding: 32px 24px; box-shadow: 0 8px 30px rgba(75, 50, 30, 0.08);">
    
    <!-- Logo Header -->
    <div style="text-align: center; margin-bottom: 24px;">
      <div style="display: inline-block; width: 48px; height: 48px; line-height: 48px; border-radius: 14px; background: linear-gradient(135deg, #8c5836, #60351a); color: #fbf8f2; font-size: 24px; font-weight: bold; border: 1px solid #a8744f;">
        E
      </div>
      <h1 style="color: #38281d; font-size: 22px; font-weight: 700; margin: 12px 0 2px 0; letter-spacing: -0.5px;">Elisa.ai</h1>
      <p style="color: #7a6b5d; font-size: 12px; margin: 0;">Your Personalised AI Assistant</p>
    </div>

    <!-- Body -->
    <div style="border-top: 1px solid #dfcfb9; padding-top: 20px; color: #38281d; font-size: 14px; line-height: 1.6;">
      <p style="margin: 0 0 12px 0;">Hello <strong>{recipient_name}</strong>,</p>
      <p style="margin: 0 0 20px 0; color: #5c4a3b;">
        Your Elisa.ai verification code is:
      </p>

      <!-- 4-Digit OTP Box -->
      <div style="text-align: center; margin: 28px 0;">
        <div style="display: inline-block; background-color: #f5ebd9; border: 2px dashed #8c5836; border-radius: 12px; padding: 14px 28px 14px 38px; font-family: 'Courier New', Courier, monospace; font-size: 36px; font-weight: 800; color: #38281d; letter-spacing: 10px;">
          {otp_code}
        </div>
      </div>

      <div style="text-align: center; margin-bottom: 20px;">
        <span style="display: inline-block; background-color: #ebdcc4; border: 1px solid #dfcfb9; color: #593318; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 20px;">
          ⏰ Valid for 5 minutes
        </span>
      </div>

      <p style="font-size: 12px; color: #7a6b5d; text-align: center; margin: 0;">
        If you did not request this code, you can ignore this email.
      </p>
    </div>

    <!-- Footer -->
    <div style="border-top: 1px solid #dfcfb9; margin-top: 28px; padding-top: 16px; text-align: center; font-size: 11px; color: #7a6b5d;">
      Regards,<br>
      <strong style="color: #8c5836;">Elisa.ai Team</strong>
    </div>

  </div>
</body>
</html>
"""

    message = MIMEMultipart("alternative")
    message["Subject"] = subject
    message["From"] = f"{from_name} <{from_email}>"
    message["To"] = recipient_email
    message.attach(MIMEText(plain_body, "plain"))
    message.attach(MIMEText(html_body, "html"))

    try:
        if port == 465:
            context = ssl.create_default_context()
            with smtplib.SMTP_SSL(host, port, context=context, timeout=12) as server:
                server.login(user, passw)
                server.sendmail(from_email, recipient_email, message.as_string())
        else:
            context = ssl.create_default_context()
            with smtplib.SMTP(host, port, timeout=12) as server:
                if use_tls:
                    server.starttls(context=context)
                server.login(user, passw)
                server.sendmail(from_email, recipient_email, message.as_string())

        print(f"[EMAIL SUCCESS] Verification code successfully delivered to {recipient_email}")
        return True
    except Exception as e:
        # Log error securely on server only without revealing credentials
        print(f"[EMAIL ERROR] Failed to send email to {recipient_email}: {type(e).__name__} - {e}")
        if "535" in str(e) or "Username and Password not accepted" in str(e):
            print("💡 TIP: Gmail requires a 16-character 'App Password' instead of your regular account password.")
            print("   Go to: https://myaccount.google.com/apppasswords to create one.")
        return False


# ==============================================================================
# Request Handlers
# ==============================================================================

def handle_health() -> Tuple[Dict[str, Any], int]:
    try:
        conn = database.get_db_connection(DATABASE_PATH)
        cursor = conn.cursor()
        cursor.execute("SELECT count(*) as count FROM users")
        user_count = cursor.fetchone()["count"]
        conn.close()
        return {
            "status": "healthy",
            "service": "Elisa.ai Authentication API",
            "database": "sqlite3",
            "total_users": user_count,
            "timestamp": datetime.utcnow().isoformat()
        }, 200
    except Exception as err:
        return {"status": "error", "error": str(err)}, 500


def handle_register(data: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    email = (data.get("email") or "").strip().lower()
    name = (data.get("name") or "").strip()
    password = (data.get("password") or "").strip()

    if not name:
        return {"success": False, "error": "Please enter your full name."}, 400

    if not email or "@" not in email:
        return {"success": False, "error": "Please enter a valid email address."}, 400

    if not password or len(password) < 8:
        return {"success": False, "error": "Password must contain at least 8 characters."}, 400

    # Check if verified account already exists
    existing_user = database.get_user_by_email(email, DATABASE_PATH)
    password_hash = database.hash_string(password)

    if existing_user:
        if existing_user.get("email_verified") == 1:
            return {
                "success": False,
                "error": "An account with this email already exists. Please sign in instead."
            }, 409
        user_id = existing_user["id"]
    else:
        user_id = database.create_user(
            name=name,
            email=email,
            password_hash=password_hash,
            email_verified=False,
            db_path=DATABASE_PATH
        )
        if not user_id:
            return {"success": False, "error": "Failed to create account. Please try again."}, 500

    # Generate secure 4-digit numeric OTP (1000 - 9999)
    otp_code = str(random.randint(1000, 9999))

    # Store OTP hash with 5-minute expiration
    database.store_verification_otp(
        email=email,
        otp_code=otp_code,
        validity_minutes=5,
        user_id=user_id,
        db_path=DATABASE_PATH
    )

    # Deliver OTP via SMTP
    email_sent = send_verification_email(email, name, otp_code)

    if not email_sent:
        # Per requirement: If email sending fails, do not proceed and return clear error
        return {
            "success": False,
            "error": "We couldn't send the verification email. Please check your email address and try again."
        }, 500

    # Success: Never return the OTP in the JSON response
    return {
        "success": True,
        "message": "Verification code sent to your email."
    }, 200


def handle_verify_otp(data: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    email = (data.get("email") or "").strip().lower()
    otp_code = (data.get("otp") or data.get("otp_code") or "").strip()

    if not email or not otp_code:
        return {"success": False, "error": "Email and 4-digit verification code are required."}, 400

    is_valid, msg = database.verify_otp_code(email, otp_code, DATABASE_PATH)

    if not is_valid:
        return {"success": False, "error": msg}, 400

    # Mark user account as verified
    database.mark_user_verified(email, DATABASE_PATH)
    user = database.get_user_by_email(email, DATABASE_PATH)

    return {
        "success": True,
        "message": "Email successfully verified!",
        "user": {
            "id": user["id"] if user else None,
            "email": user["email"] if user else email,
            "name": user["name"] if user else "User",
            "email_verified": True
        }
    }, 200


def handle_login(data: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    email = (data.get("email") or "").strip().lower()
    password = (data.get("password") or "").strip()

    if not email or not password:
        return {"success": False, "error": "Email and password are required."}, 400

    user = database.get_user_by_email(email, DATABASE_PATH)
    if not user:
        return {"success": False, "error": "No account found with this email."}, 404

    password_hash = database.hash_string(password)
    if user["password_hash"] != password_hash:
        return {"success": False, "error": "Incorrect password. Please try again."}, 401

    # Normal login - No OTP required
    return {
        "success": True,
        "message": "Signed in successfully.",
        "user": {
            "id": user["id"],
            "email": user["email"],
            "name": user["name"],
            "email_verified": bool(user["email_verified"])
        }
    }, 200


def handle_resend_otp(data: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    email = (data.get("email") or "").strip().lower()
    if not email:
        return {"success": False, "error": "Email address is required."}, 400

    user = database.get_user_by_email(email, DATABASE_PATH)
    name = user["name"] if user else "User"
    user_id = user["id"] if user else None

    # Generate fresh 4-digit OTP and invalidate prior active ones
    otp_code = str(random.randint(1000, 9999))
    database.store_verification_otp(
        email=email,
        otp_code=otp_code,
        validity_minutes=5,
        user_id=user_id,
        db_path=DATABASE_PATH
    )

    email_sent = send_verification_email(email, name, otp_code)

    if not email_sent:
        return {
            "success": False,
            "error": "We couldn't send the verification email. Please check your email address and try again."
        }, 500

    # Never return OTP in JSON
    return {
        "success": True,
        "message": "Verification code sent to your email."
    }, 200


# ==============================================================================
# Flask App Setup (if Flask is available in the environment)
# ==============================================================================

try:
    from flask import Flask, request, jsonify
    flask_available = True
except ImportError:
    flask_available = False

if flask_available:
    flask_app = Flask(__name__)

    @flask_app.route("/api/health", methods=["GET"])
    def f_health():
        resp, code = handle_health()
        return jsonify(resp), code

    @flask_app.route("/api/auth/register", methods=["POST"])
    @flask_app.route("/api/register", methods=["POST"])
    def f_register():
        data = request.get_json(silent=True) or {}
        resp, code = handle_register(data)
        return jsonify(resp), code

    @flask_app.route("/api/auth/verify-otp", methods=["POST"])
    @flask_app.route("/api/verify-otp", methods=["POST"])
    def f_verify_otp():
        data = request.get_json(silent=True) or {}
        resp, code = handle_verify_otp(data)
        return jsonify(resp), code

    @flask_app.route("/api/auth/login", methods=["POST"])
    @flask_app.route("/api/login", methods=["POST"])
    def f_login():
        data = request.get_json(silent=True) or {}
        resp, code = handle_login(data)
        return jsonify(resp), code

    @flask_app.route("/api/auth/resend-otp", methods=["POST"])
    @flask_app.route("/api/resend-otp", methods=["POST"])
    def f_resend():
        data = request.get_json(silent=True) or {}
        resp, code = handle_resend_otp(data)
        return jsonify(resp), code


# ==============================================================================
# Native Python HTTP Server (Fallback)
# ==============================================================================

from http.server import HTTPServer, BaseHTTPRequestHandler

class AuthHTTPRequestHandler(BaseHTTPRequestHandler):
    def _send_json(self, data: Dict[str, Any], status: int = 200):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.end_headers()

    def do_GET(self):
        if self.path == "/api/health":
            resp, code = handle_health()
            self._send_json(resp, code)
        else:
            self._send_json({"error": "Endpoint not found"}, 404)

    def do_POST(self):
        content_length = int(self.headers.get("Content-Length", 0))
        post_data = self.rfile.read(content_length).decode("utf-8") if content_length > 0 else "{}"
        try:
            data = json.loads(post_data)
        except Exception:
            data = {}

        if self.path in ("/api/auth/register", "/api/register"):
            resp, code = handle_register(data)
            self._send_json(resp, code)
        elif self.path in ("/api/auth/verify-otp", "/api/verify-otp"):
            resp, code = handle_verify_otp(data)
            self._send_json(resp, code)
        elif self.path in ("/api/auth/login", "/api/login"):
            resp, code = handle_login(data)
            self._send_json(resp, code)
        elif self.path in ("/api/auth/resend-otp", "/api/resend-otp"):
            resp, code = handle_resend_otp(data)
            self._send_json(resp, code)
        else:
            self._send_json({"error": "Endpoint not found"}, 404)


def run_server(host: str = "0.0.0.0", port: int = 5000):
    if flask_available:
        print(f"🚀 Running with Flask on http://{host}:{port}")
        flask_app.run(host=host, port=port, debug=False)
    else:
        print(f"🚀 Running with native Python HTTP Server on http://{host}:{port}")
        httpd = HTTPServer((host, port), AuthHTTPRequestHandler)
        httpd.serve_forever()


if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    host = os.getenv("HOST", "0.0.0.0")
    run_server(host, port)
