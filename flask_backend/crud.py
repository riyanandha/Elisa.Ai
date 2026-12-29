"""
crud.py - Database CRUD operations for Elisa.ai using SQLAlchemy ORM + PostgreSQL.

All queries use SQLAlchemy ORM / bound parameters (never raw string interpolation)
and enforce strict per-user ownership checks on every chat/message operation.
"""

from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple, List, Dict, Any

from sqlalchemy import func, select, update, desc
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from werkzeug.security import check_password_hash, generate_password_hash

from flask_backend.models import (
    AIUsageHistory,
    ChatMessage,
    ChatSession,
    EmailVerification,
    User,
    UserSetting,
    db,
)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


# =============================================================================
# 1. USERS & AUTHENTICATION
# =============================================================================

def register_user(full_name: str, email: str, plain_password: str) -> Tuple[Optional[User], Optional[str]]:
    """
    Create a new user with a securely hashed password and default settings row.
    Returns (User, None) on success or (None, error_message) on failure.
    """
    normalized_email = email.strip().lower()
    cleaned_name = full_name.strip()

    try:
        existing = db.session.execute(
            select(User).where(func.lower(User.email) == normalized_email)
        ).scalar_one_or_none()

        if existing:
            if existing.email_verified:
                return None, "An account with this email already exists."
            # Allow refreshing pending registration details without creating duplicates
            existing.full_name = cleaned_name
            existing.password_hash = generate_password_hash(plain_password, method="scrypt")
            db.session.commit()
            return existing, None

        user = User(
            full_name=cleaned_name,
            email=normalized_email,
            password_hash=generate_password_hash(plain_password, method="scrypt"),
            email_verified=False,
            account_status="pending",
        )
        db.session.add(user)
        db.session.flush()  # Populate user.user_id before creating settings

        settings = UserSetting(user_id=user.user_id, preferred_language="auto", theme="light")
        db.session.add(settings)
        db.session.commit()
        return user, None

    except IntegrityError:
        db.session.rollback()
        return None, "An account with this email already exists."
    except SQLAlchemyError:
        db.session.rollback()
        return None, "Could not create user account right now."


def get_user_by_email(email: str) -> Optional[User]:
    normalized_email = email.strip().lower()
    return db.session.execute(
        select(User).where(func.lower(User.email) == normalized_email)
    ).scalar_one_or_none()


def get_user_by_id(user_id: int) -> Optional[User]:
    return db.session.get(User, user_id)


def authenticate_user(email: str, plain_password: str) -> Tuple[Optional[User], Optional[str]]:
    """
    Verify email + password using Werkzeug's constant-time salted hash check.
    """
    user = get_user_by_email(email)
    if not user or not check_password_hash(user.password_hash, plain_password):
        return None, "Invalid email or password."

    if user.account_status == "suspended":
        return None, "This account has been suspended."
    if user.account_status == "deleted":
        return None, "Account not found."

    return user, None


# =============================================================================
# 2. EMAIL OTP VERIFICATION (HASHED CODES, EXPIRY, ATTEMPT LIMIT)
# =============================================================================

def store_verification_otp(user_id: int, otp_code: str, validity_minutes: int = 5) -> EmailVerification:
    """
    Store a securely hashed OTP code and invalidate previous unverified codes.
    """
    try:
        # Invalidate older active codes by setting expires_at to now
        db.session.execute(
            update(EmailVerification)
            .where(
                EmailVerification.user_id == user_id,
                EmailVerification.is_verified.is_(False),
                EmailVerification.expires_at > _utc_now(),
            )
            .values(expires_at=_utc_now())
        )

        record = EmailVerification(
            user_id=user_id,
            verification_code_hash=generate_password_hash(otp_code, method="pbkdf2:sha256"),
            expires_at=_utc_now() + timedelta(minutes=validity_minutes),
            is_verified=False,
            attempts=0,
        )
        db.session.add(record)
        db.session.commit()
        return record
    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError("Failed to store verification code.") from exc


def verify_email_otp(email: str, submitted_otp: str, max_attempts: int = 5) -> Tuple[Optional[User], str]:
    """
    Verify a submitted OTP against the user's latest unverified hashed OTP record.
    Returns (User, message) when valid, or (None, error_message) when invalid/expired.
    """
    user = get_user_by_email(email)
    if not user:
        return None, "No matching account found."

    try:
        record = db.session.execute(
            select(EmailVerification)
            .where(
                EmailVerification.user_id == user.user_id,
                EmailVerification.is_verified.is_(False),
            )
            .order_by(desc(EmailVerification.created_at))
            .limit(1)
        ).scalar_one_or_none()

        if not record:
            return None, "No active verification code found. Please request a new code."

        if record.attempts >= max_attempts:
            return None, "Maximum verification attempts exceeded. Please request a new code."

        if _utc_now() > record.expires_at:
            return None, "Verification code has expired. Please request a new code."

        if not check_password_hash(record.verification_code_hash, submitted_otp.strip()):
            record.attempts += 1
            db.session.commit()
            remaining = max(0, max_attempts - record.attempts)
            return None, f"Incorrect verification code. ({remaining} attempts remaining)"

        # Success: mark both OTP record and user account verified
        record.is_verified = True
        user.email_verified = True
        if user.account_status == "pending":
            user.account_status = "active"
        db.session.commit()
        return user, "Email verified successfully."

    except SQLAlchemyError:
        db.session.rollback()
        return None, "Verification failed due to a database error."


# =============================================================================
# 3. CHAT SESSIONS (STRICT OWNER ISOLATION)
# =============================================================================

def create_chat_session(
    user_id: int,
    chat_title: str = "New Chat",
    metadata_json: Optional[dict] = None,
) -> ChatSession:
    try:
        session = ChatSession(
            user_id=user_id,
            chat_title=(chat_title or "New Chat").strip()[:200],
            metadata_json=metadata_json or {},
        )
        db.session.add(session)
        db.session.commit()
        return session
    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError("Failed to create chat session.") from exc


def list_user_chat_sessions(user_id: int, include_messages: bool = False) -> List[Dict[str, Any]]:
    sessions = db.session.execute(
        select(ChatSession)
        .where(ChatSession.user_id == user_id)
        .order_by(desc(ChatSession.updated_at))
    ).scalars().all()
    return [s.to_dict(include_messages=include_messages) for s in sessions]


def get_owned_chat_session(chat_id: int, user_id: int) -> Optional[ChatSession]:
    """Fetch a chat session ONLY if it belongs to `user_id`."""
    return db.session.execute(
        select(ChatSession).where(
            ChatSession.chat_id == chat_id,
            ChatSession.user_id == user_id,
        )
    ).scalar_one_or_none()


def rename_chat_session(chat_id: int, user_id: int, new_title: str) -> Optional[ChatSession]:
    session = get_owned_chat_session(chat_id, user_id)
    if not session:
        return None
    try:
        session.chat_title = new_title.strip()[:200]
        session.updated_at = _utc_now()
        db.session.commit()
        return session
    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError("Failed to rename chat session.") from exc


def delete_chat_session(chat_id: int, user_id: int) -> bool:
    """Delete a chat session (and cascade its messages) ONLY if owned by `user_id`."""
    session = get_owned_chat_session(chat_id, user_id)
    if not session:
        return False
    try:
        db.session.delete(session)
        db.session.commit()
        return True
    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError("Failed to delete chat session.") from exc


# =============================================================================
# 4. CHAT MESSAGES & FULL-TEXT SEARCH
# =============================================================================

def save_chat_message(
    chat_id: int,
    user_id: int,
    sender: str,
    message_content: str,
    response_status: str = "completed",
    ai_metadata: Optional[dict] = None,
) -> Optional[ChatMessage]:
    """Save a message after verifying the user owns the target chat session."""
    session = get_owned_chat_session(chat_id, user_id)
    if not session:
        return None
    if sender not in ("user", "assistant", "system"):
        raise ValueError("Invalid sender value.")
    if response_status not in ("pending", "completed", "error", "stopped"):
        raise ValueError("Invalid response_status value.")

    try:
        msg = ChatMessage(
            chat_id=chat_id,
            sender=sender,
            message_content=message_content,
            response_status=response_status,
            ai_metadata=ai_metadata or {},
        )
        db.session.add(msg)
        session.updated_at = _utc_now()
        db.session.commit()
        return msg
    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError("Failed to save message.") from exc


def get_chat_messages(chat_id: int, user_id: int) -> Optional[List[Dict[str, Any]]]:
    """Return chronological messages ONLY if the user owns the chat session."""
    session = get_owned_chat_session(chat_id, user_id)
    if not session:
        return None
    messages = db.session.execute(
        select(ChatMessage)
        .where(ChatMessage.chat_id == chat_id)
        .order_by(ChatMessage.created_at.asc(), ChatMessage.message_id.asc())
    ).scalars().all()
    return [m.to_dict() for m in messages]


def search_user_messages(user_id: int, query_text: str, limit: int = 20) -> List[Dict[str, Any]]:
    """
    Full-text search across ONLY the authenticated user's chat messages
    using PostgreSQL's generated `search_vector` and GIN index.
    """
    cleaned = query_text.strip()
    if not cleaned:
        return []

    ts_query = func.plainto_tsquery("english", cleaned)
    stmt = (
        select(ChatMessage, ChatSession.chat_title, func.ts_rank(ChatMessage.search_vector, ts_query).label("rank"))
        .join(ChatSession, ChatMessage.chat_id == ChatSession.chat_id)
        .where(
            ChatSession.user_id == user_id,
            ChatMessage.search_vector.op("@@")(ts_query),
        )
        .order_by(desc("rank"), desc(ChatMessage.created_at))
        .limit(min(max(limit, 1), 50))
    )
    rows = db.session.execute(stmt).all()
    return [
        {
            **msg.to_dict(),
            "chat_title": title,
            "relevance": round(float(rank or 0), 4),
        }
        for msg, title, rank in rows
    ]


# =============================================================================
# 5. USER SETTINGS
# =============================================================================

def get_or_create_user_settings(user_id: int) -> UserSetting:
    settings = db.session.execute(
        select(UserSetting).where(UserSetting.user_id == user_id)
    ).scalar_one_or_none()
    if settings:
        return settings
    try:
        settings = UserSetting(user_id=user_id, preferred_language="auto", theme="light")
        db.session.add(settings)
        db.session.commit()
        return settings
    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError("Failed to initialize user settings.") from exc


def update_user_settings(
    user_id: int,
    preferred_language: Optional[str] = None,
    theme: Optional[str] = None,
    preferences: Optional[dict] = None,
) -> UserSetting:
    settings = get_or_create_user_settings(user_id)
    try:
        if preferred_language is not None:
            settings.preferred_language = preferred_language.strip()[:40] or "auto"
        if theme is not None:
            if theme not in ("light", "dark", "system"):
                raise ValueError("Theme must be 'light', 'dark', or 'system'.")
            settings.theme = theme
        if isinstance(preferences, dict):
            merged = dict(settings.preferences or {})
            merged.update(preferences)
            settings.preferences = merged
        db.session.commit()
        return settings
    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError("Failed to update user settings.") from exc


# =============================================================================
# 6. AI USAGE HISTORY
# =============================================================================

def record_ai_usage(
    user_id: int,
    model_name: str,
    input_tokens: int,
    output_tokens: int,
    chat_id: Optional[int] = None,
    request_metadata: Optional[dict] = None,
) -> AIUsageHistory:
    try:
        safe_chat_id = None
        if chat_id is not None and get_owned_chat_session(chat_id, user_id):
            safe_chat_id = chat_id

        usage = AIUsageHistory(
            user_id=user_id,
            chat_id=safe_chat_id,
            model_name=model_name[:100],
            input_tokens=max(0, int(input_tokens)),
            output_tokens=max(0, int(output_tokens)),
            request_metadata=request_metadata or {},
        )
        db.session.add(usage)
        db.session.commit()
        return usage
    except SQLAlchemyError as exc:
        db.session.rollback()
        raise RuntimeError("Failed to record AI usage.") from exc


def get_user_usage_summary(user_id: int) -> Dict[str, Any]:
    row = db.session.execute(
        select(
            func.count(AIUsageHistory.usage_id),
            func.coalesce(func.sum(AIUsageHistory.input_tokens), 0),
            func.coalesce(func.sum(AIUsageHistory.output_tokens), 0),
            func.coalesce(func.sum(AIUsageHistory.total_tokens), 0),
        ).where(AIUsageHistory.user_id == user_id)
    ).one()

    return {
        "total_requests": int(row[0] or 0),
        "input_tokens": int(row[1] or 0),
        "output_tokens": int(row[2] or 0),
        "total_tokens": int(row[3] or 0),
    }
