"""
models.py - SQLAlchemy ORM models matching `postgres/schema.sql` for Elisa.ai.

Tables:
  1. users
  2. email_verification
  3. chat_sessions
  4. chat_messages       (includes JSONB metadata + TSVECTOR full-text search)
  5. user_settings       (1-to-1 with users)
  6. ai_usage_history    (tracks model tokens; preserves history on chat delete)
"""

import uuid
from datetime import datetime, timezone
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

db = SQLAlchemy()


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "account_status IN ('pending', 'active', 'suspended', 'deleted')",
            name="ck_users_account_status",
        ),
        Index("idx_users_account_status", "account_status"),
    )

    user_id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    public_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), nullable=False, unique=True, server_default=func.gen_random_uuid()
    )
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    email_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    account_status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=utc_now
    )

    # Relationships with cascade deletes
    verifications: Mapped[list["EmailVerification"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    chat_sessions: Mapped[list["ChatSession"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    settings: Mapped["UserSetting | None"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )
    usage_history: Mapped[list["AIUsageHistory"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )

    def to_safe_dict(self) -> dict:
        """Return safe user profile fields (never exposes password_hash)."""
        return {
            "user_id": self.user_id,
            "public_id": str(self.public_id),
            "full_name": self.full_name,
            "email": self.email,
            "email_verified": self.email_verified,
            "account_status": self.account_status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


# Case-insensitive unique index on User.email (matches postgres/schema.sql)
Index("uq_users_email_lower", func.lower(User.email), unique=True)


class EmailVerification(db.Model):
    __tablename__ = "email_verification"
    __table_args__ = (
        CheckConstraint("attempts >= 0 AND attempts <= 10", name="ck_email_verification_attempts"),
        Index(
            "idx_email_verification_user_active",
            "user_id",
            "is_verified",
            "expires_at",
        ),
        Index("idx_email_verification_expires_at", "expires_at"),
    )

    verification_id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False
    )
    verification_code_hash: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    attempts: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="verifications")


class ChatSession(db.Model):
    __tablename__ = "chat_sessions"
    __table_args__ = (
        Index("idx_chat_sessions_user_updated", "user_id", "updated_at"),
        Index("idx_chat_sessions_metadata_gin", "metadata_json", postgresql_using="gin"),
    )

    chat_id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    chat_uuid: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), nullable=False, unique=True, server_default=func.gen_random_uuid()
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False
    )
    chat_title: Mapped[str] = mapped_column(String(200), nullable=False, default="New Chat")
    metadata_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=utc_now
    )

    user: Mapped["User"] = relationship(back_populates="chat_sessions")
    messages: Mapped[list["ChatMessage"]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ChatMessage.created_at.asc(), ChatMessage.message_id.asc()",
    )

    def to_dict(self, include_messages: bool = False) -> dict:
        data = {
            "chat_id": self.chat_id,
            "chat_uuid": str(self.chat_uuid),
            "user_id": self.user_id,
            "chat_title": self.chat_title,
            "metadata_json": self.metadata_json or {},
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_messages:
            data["messages"] = [m.to_dict() for m in self.messages]
        return data


class ChatMessage(db.Model):
    __tablename__ = "chat_messages"
    __table_args__ = (
        CheckConstraint("sender IN ('user', 'assistant', 'system')", name="ck_chat_messages_sender"),
        CheckConstraint(
            "response_status IN ('pending', 'completed', 'error', 'stopped')",
            name="ck_chat_messages_response_status",
        ),
        Index("idx_chat_messages_chat_created", "chat_id", "created_at", "message_id"),
        Index("idx_chat_messages_search_gin", "search_vector", postgresql_using="gin"),
        Index("idx_chat_messages_metadata_gin", "ai_metadata", postgresql_using="gin"),
    )

    message_id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    chat_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("chat_sessions.chat_id", ondelete="CASCADE"), nullable=False
    )
    sender: Mapped[str] = mapped_column(String(20), nullable=False)
    message_content: Mapped[str] = mapped_column(Text, nullable=False)
    response_status: Mapped[str] = mapped_column(String(20), nullable=False, default="completed")
    ai_metadata: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    # Generated column kept in sync by PostgreSQL automatically for full-text search
    search_vector: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed("to_tsvector('english', COALESCE(message_content, ''))", persisted=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    # Future pgvector support:
    # from pgvector.sqlalchemy import Vector
    # embedding: Mapped[list[float] | None] = mapped_column(Vector(768), nullable=True)

    session: Mapped["ChatSession"] = relationship(back_populates="messages")

    def to_dict(self) -> dict:
        return {
            "message_id": self.message_id,
            "chat_id": self.chat_id,
            "sender": self.sender,
            "message_content": self.message_content,
            "response_status": self.response_status,
            "ai_metadata": self.ai_metadata or {},
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class UserSetting(db.Model):
    __tablename__ = "user_settings"
    __table_args__ = (
        CheckConstraint("theme IN ('light', 'dark', 'system')", name="ck_user_settings_theme"),
    )

    setting_id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, unique=True
    )
    preferred_language: Mapped[str] = mapped_column(String(40), nullable=False, default="auto")
    theme: Mapped[str] = mapped_column(String(20), nullable=False, default="light")
    preferences: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=utc_now
    )

    user: Mapped["User"] = relationship(back_populates="settings")

    def to_dict(self) -> dict:
        return {
            "setting_id": self.setting_id,
            "user_id": self.user_id,
            "preferred_language": self.preferred_language,
            "theme": self.theme,
            "preferences": self.preferences or {},
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class AIUsageHistory(db.Model):
    __tablename__ = "ai_usage_history"
    __table_args__ = (
        CheckConstraint("input_tokens >= 0", name="ck_ai_usage_input_tokens"),
        CheckConstraint("output_tokens >= 0", name="ck_ai_usage_output_tokens"),
        Index("idx_ai_usage_user_created", "user_id", "created_at"),
        Index("idx_ai_usage_chat", "chat_id"),
        Index("idx_ai_usage_model", "model_name", "created_at"),
    )

    usage_id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False
    )
    chat_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("chat_sessions.chat_id", ondelete="SET NULL"), nullable=True
    )
    model_name: Mapped[str] = mapped_column(String(100), nullable=False)
    input_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_tokens: Mapped[int] = mapped_column(
        Integer, Computed("input_tokens + output_tokens", persisted=True), nullable=False
    )
    request_metadata: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    user: Mapped["User"] = relationship(back_populates="usage_history")

    def to_dict(self) -> dict:
        return {
            "usage_id": self.usage_id,
            "user_id": self.user_id,
            "chat_id": self.chat_id,
            "model_name": self.model_name,
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "total_tokens": self.total_tokens,
            "request_metadata": self.request_metadata or {},
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
