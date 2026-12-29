"""
app.py - Flask API server connected to PostgreSQL via SQLAlchemy for Elisa.ai.

Run locally after creating the `elisa_ai` database and configuring `.env`:
    pip install -r requirements.txt
    python -m flask_backend.app
"""

import os
import secrets
import smtplib
import ssl
from datetime import datetime, timedelta, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from functools import wraps

import jwt
from flask import Flask, g, jsonify, request
from flask_cors import CORS
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from flask_backend import crud
from flask_backend.config import Config
from flask_backend.models import db


def create_app() -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)

    # Allow only explicitly configured origins (never '*' for authenticated routes)
    CORS(
        app,
        resources={r"/api/*": {"origins": app.config["ALLOWED_ORIGINS"]}},
        supports_credentials=False,
        allow_headers=["Content-Type", "Authorization"],
        methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    )

    db.init_app(app)

    # ------------------------------------------------------------------
    # JWT Authentication Helpers
    # ------------------------------------------------------------------
    def issue_token(user_id: int, email: str) -> str:
        payload = {
            "sub": str(user_id),
            "email": email,
            "iat": datetime.now(timezone.utc),
            "exp": datetime.now(timezone.utc) + timedelta(hours=app.config["JWT_EXPIRY_HOURS"]),
        }
        return jwt.encode(payload, app.config["JWT_SECRET_KEY"], algorithm="HS256")

    def require_auth(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            auth_header = request.headers.get("Authorization", "")
            if not auth_header.startswith("Bearer "):
                return jsonify({"error": "Authentication required."}), 401
            token = auth_header.split(" ", 1)[1].strip()
            try:
                payload = jwt.decode(token, app.config["JWT_SECRET_KEY"], algorithms=["HS256"])
                user_id = int(payload["sub"])
            except (jwt.InvalidTokenError, KeyError, ValueError):
                return jsonify({"error": "Invalid or expired session token."}), 401

            user = crud.get_user_by_id(user_id)
            if not user or user.account_status != "active":
                return jsonify({"error": "User account is inactive or not found."}), 401

            g.current_user = user
            return fn(*args, **kwargs)

        return wrapper

    # ------------------------------------------------------------------
    # SMTP OTP Email Dispatch (reads credentials from environment only)
    # ------------------------------------------------------------------
    def send_otp_email(recipient_email: str, recipient_name: str, otp_code: str) -> bool:
        user = app.config["SMTP_USER"]
        password = app.config["SMTP_PASSWORD"]
        if not user or not password:
            return False

        msg = MIMEMultipart("alternative")
        msg["Subject"] = "Elisa.ai - Email Verification Code"
        msg["From"] = f"{app.config['SMTP_FROM_NAME']} <{app.config['SMTP_FROM_EMAIL']}>"
        msg["To"] = recipient_email
        msg.attach(
            MIMEText(
                f"Hello {recipient_name},\n\n"
                f"Your Elisa.ai verification code is: {otp_code}\n"
                f"This code expires in {app.config['OTP_VALIDITY_MINUTES']} minutes.\n\n"
                f"If you did not request this, please ignore this email.\n",
                "plain",
            )
        )

        try:
            ctx = ssl.create_default_context()
            host = app.config["SMTP_HOST"]
            port = app.config["SMTP_PORT"]
            if port == 465:
                with smtplib.SMTP_SSL(host, port, context=ctx, timeout=12) as server:
                    server.login(user, password)
                    server.sendmail(app.config["SMTP_FROM_EMAIL"], recipient_email, msg.as_string())
            else:
                with smtplib.SMTP(host, port, timeout=12) as server:
                    if app.config["SMTP_USE_TLS"]:
                        server.starttls(context=ctx)
                    server.login(user, password)
                    server.sendmail(app.config["SMTP_FROM_EMAIL"], recipient_email, msg.as_string())
            return True
        except Exception:
            app.logger.exception("SMTP delivery failed")
            return False

    # ------------------------------------------------------------------
    # Global Sanitized Error Handlers (never leak SQL/internal stack traces)
    # ------------------------------------------------------------------
    @app.errorhandler(SQLAlchemyError)
    def handle_db_error(_err):
        db.session.rollback()
        return jsonify({"error": "A database error occurred. Please try again."}), 500

    # ------------------------------------------------------------------
    # Health Endpoint
    # ------------------------------------------------------------------
    @app.get("/api/health")
    def health():
        try:
            db.session.execute(text("SELECT 1"))
            return jsonify({"status": "healthy", "database": "postgresql"}), 200
        except SQLAlchemyError:
            return jsonify({"status": "error", "database": "unavailable"}), 503

    # ------------------------------------------------------------------
    # Auth Endpoints: Register, Verify OTP, Resend OTP, Login, Me
    # ------------------------------------------------------------------
    @app.post("/api/auth/register")
    def register():
        data = request.get_json(silent=True) or {}
        full_name = str(data.get("full_name") or data.get("name") or "").strip()
        email = str(data.get("email") or "").strip().lower()
        password = str(data.get("password") or "")

        if not full_name:
            return jsonify({"error": "Full name is required."}), 400
        if not email or "@" not in email:
            return jsonify({"error": "A valid email address is required."}), 400
        if len(password) < 8:
            return jsonify({"error": "Password must be at least 8 characters long."}), 400

        user, err = crud.register_user(full_name, email, password)
        if err or not user:
            status = 409 if err and "already exists" in err else 500
            return jsonify({"error": err or "Registration failed."}), status

        # Cryptographically secure 4-digit OTP (never returned in JSON!)
        otp_code = f"{secrets.randbelow(9000) + 1000}"
        crud.store_verification_otp(user.user_id, otp_code, app.config["OTP_VALIDITY_MINUTES"])
        email_sent = send_otp_email(user.email, user.full_name, otp_code)

        if not email_sent:
            return jsonify(
                {"error": "Could not dispatch verification email. Check SMTP settings in .env."}
            ), 500

        return jsonify({"success": True, "message": "Verification code sent to your email."}), 201

    @app.post("/api/auth/verify-otp")
    def verify_otp():
        data = request.get_json(silent=True) or {}
        email = str(data.get("email") or "").strip().lower()
        otp_code = str(data.get("otp") or data.get("otp_code") or "").strip()

        if not email or not otp_code:
            return jsonify({"error": "Email and verification code are required."}), 400

        user, message = crud.verify_email_otp(email, otp_code, app.config["OTP_MAX_ATTEMPTS"])
        if not user:
            return jsonify({"error": message}), 400

        token = issue_token(user.user_id, user.email)
        return jsonify(
            {"success": True, "message": message, "token": token, "user": user.to_safe_dict()}
        ), 200

    @app.post("/api/auth/resend-otp")
    def resend_otp():
        data = request.get_json(silent=True) or {}
        email = str(data.get("email") or "").strip().lower()
        if not email:
            return jsonify({"error": "Email is required."}), 400

        user = crud.get_user_by_email(email)
        if not user:
            # Generic message prevents email enumeration
            return jsonify({"success": True, "message": "If an account exists, a code has been sent."}), 200

        otp_code = f"{secrets.randbelow(9000) + 1000}"
        crud.store_verification_otp(user.user_id, otp_code, app.config["OTP_VALIDITY_MINUTES"])
        if not send_otp_email(user.email, user.full_name, otp_code):
            return jsonify({"error": "Could not send verification email right now."}), 500

        return jsonify({"success": True, "message": "A new verification code has been sent."}), 200

    @app.post("/api/auth/login")
    def login():
        data = request.get_json(silent=True) or {}
        email = str(data.get("email") or "").strip().lower()
        password = str(data.get("password") or "")

        if not email or not password:
            return jsonify({"error": "Email and password are required."}), 400

        user, err = crud.authenticate_user(email, password)
        if err or not user:
            return jsonify({"error": err or "Invalid credentials."}), 401

        if not user.email_verified:
            return jsonify({"error": "Please verify your email before signing in."}), 403

        token = issue_token(user.user_id, user.email)
        return jsonify({"success": True, "token": token, "user": user.to_safe_dict()}), 200

    @app.get("/api/auth/me")
    @require_auth
    def me():
        return jsonify({"user": g.current_user.to_safe_dict()}), 200

    # ------------------------------------------------------------------
    # Chat Sessions & Messages (Strict Per-User Ownership)
    # ------------------------------------------------------------------
    @app.get("/api/chats")
    @require_auth
    def list_chats():
        include_messages = request.args.get("include_messages", "false").lower() == "true"
        chats = crud.list_user_chat_sessions(g.current_user.user_id, include_messages=include_messages)
        return jsonify({"chats": chats}), 200

    @app.post("/api/chats")
    @require_auth
    def create_chat():
        data = request.get_json(silent=True) or {}
        title = str(data.get("chat_title") or "New Chat").strip()
        metadata_json = data.get("metadata_json") if isinstance(data.get("metadata_json"), dict) else {}
        session = crud.create_chat_session(g.current_user.user_id, title, metadata_json)
        return jsonify({"chat": session.to_dict()}), 201

    @app.patch("/api/chats/<int:chat_id>")
    @require_auth
    def rename_chat(chat_id: int):
        data = request.get_json(silent=True) or {}
        new_title = str(data.get("chat_title") or "").strip()
        if not new_title:
            return jsonify({"error": "chat_title is required."}), 400
        updated = crud.rename_chat_session(chat_id, g.current_user.user_id, new_title)
        if not updated:
            return jsonify({"error": "Chat session not found."}), 404
        return jsonify({"chat": updated.to_dict()}), 200

    @app.delete("/api/chats/<int:chat_id>")
    @require_auth
    def delete_chat(chat_id: int):
        deleted = crud.delete_chat_session(chat_id, g.current_user.user_id)
        if not deleted:
            return jsonify({"error": "Chat session not found."}), 404
        return jsonify({"success": True}), 200

    @app.get("/api/chats/<int:chat_id>/messages")
    @require_auth
    def list_messages(chat_id: int):
        messages = crud.get_chat_messages(chat_id, g.current_user.user_id)
        if messages is None:
            return jsonify({"error": "Chat session not found."}), 404
        return jsonify({"messages": messages}), 200

    @app.post("/api/chats/<int:chat_id>/messages")
    @require_auth
    def add_message(chat_id: int):
        data = request.get_json(silent=True) or {}
        sender = str(data.get("sender") or "user").strip()
        content = str(data.get("message_content") or "").strip()
        response_status = str(data.get("response_status") or "completed").strip()
        ai_metadata = data.get("ai_metadata") if isinstance(data.get("ai_metadata"), dict) else {}

        if not content:
            return jsonify({"error": "message_content is required."}), 400

        try:
            msg = crud.save_chat_message(
                chat_id=chat_id,
                user_id=g.current_user.user_id,
                sender=sender,
                message_content=content,
                response_status=response_status,
                ai_metadata=ai_metadata,
            )
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        if not msg:
            return jsonify({"error": "Chat session not found."}), 404

        # Optionally record AI token usage in the same request flow
        usage = data.get("usage")
        if sender == "assistant" and isinstance(usage, dict):
            crud.record_ai_usage(
                user_id=g.current_user.user_id,
                chat_id=chat_id,
                model_name=str(usage.get("model_name") or "gemini-3.5-flash-lite"),
                input_tokens=int(usage.get("input_tokens") or 0),
                output_tokens=int(usage.get("output_tokens") or 0),
                request_metadata={"message_id": msg.message_id},
            )

        return jsonify({"message": msg.to_dict()}), 201

    @app.get("/api/chats/search")
    @require_auth
    def search_messages():
        query_text = str(request.args.get("q") or "").strip()
        if not query_text:
            return jsonify({"results": []}), 200
        results = crud.search_user_messages(g.current_user.user_id, query_text)
        return jsonify({"results": results}), 200

    # ------------------------------------------------------------------
    # User Settings & AI Usage History
    # ------------------------------------------------------------------
    @app.get("/api/settings")
    @require_auth
    def get_settings():
        settings = crud.get_or_create_user_settings(g.current_user.user_id)
        return jsonify({"settings": settings.to_dict()}), 200

    @app.patch("/api/settings")
    @require_auth
    def patch_settings():
        data = request.get_json(silent=True) or {}
        try:
            settings = crud.update_user_settings(
                user_id=g.current_user.user_id,
                preferred_language=data.get("preferred_language"),
                theme=data.get("theme"),
                preferences=data.get("preferences"),
            )
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        return jsonify({"settings": settings.to_dict()}), 200

    @app.get("/api/usage")
    @require_auth
    def get_usage():
        summary = crud.get_user_usage_summary(g.current_user.user_id)
        return jsonify({"usage": summary}), 200

    return app


app = create_app()

if __name__ == "__main__":
    # Run with: python -m flask_backend.app
    # Schema is managed via postgres/schema.sql (run once in pgAdmin)
    port = int(os.getenv("FLASK_PORT", "5000"))
    host = os.getenv("FLASK_HOST", "127.0.0.1")
    app.run(host=host, port=port, debug=False)
