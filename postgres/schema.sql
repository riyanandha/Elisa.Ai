-- =============================================================================
-- Elisa.ai - Complete PostgreSQL Database Schema (Database: elisa_ai)
-- =============================================================================
-- Tested for PostgreSQL 14+ (supports GENERATED ALWAYS AS IDENTITY,
-- gen_random_uuid(), JSONB, STORED generated columns, and GIN full-text search).
--
-- How to run in pgAdmin:
--   1. Create database: elisa_ai
--   2. Open Query Tool on the `elisa_ai` database
--   3. Paste or open this file and press F5 (Execute)
-- =============================================================================

-- Required for gen_random_uuid() on older PostgreSQL versions (built-in on PG 13+)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Optional Future AI Semantic Search (pgvector)
-- Uncomment these lines ONLY after installing the pgvector extension on your
-- PostgreSQL server (https://github.com/pgvector/pgvector).
-- -----------------------------------------------------------------------------
-- CREATE EXTENSION IF NOT EXISTS vector;

-- -----------------------------------------------------------------------------
-- Helper trigger function to automatically keep `updated_at` current on UPDATE
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- 1. USERS TABLE
-- Stores registered accounts, securely hashed passwords, and verification state.
-- =============================================================================
CREATE TABLE IF NOT EXISTS users (
    user_id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id       UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    full_name       VARCHAR(120) NOT NULL CHECK (char_length(trim(full_name)) >= 1),
    email           VARCHAR(255) NOT NULL CHECK (position('@' IN email) > 1),
    password_hash   TEXT NOT NULL,
    email_verified  BOOLEAN NOT NULL DEFAULT FALSE,
    account_status  VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (account_status IN ('pending', 'active', 'suspended', 'deleted')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce case-insensitive uniqueness on email so "Riya@Mail.com" and "riya@mail.com" cannot duplicate
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower
    ON users (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_users_account_status
    ON users (account_status);

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- 2. EMAIL VERIFICATION TABLE
-- Stores HASHED OTP verification codes (never plaintext) with expiration.
-- =============================================================================
CREATE TABLE IF NOT EXISTS email_verification (
    verification_id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id                 BIGINT NOT NULL
                            REFERENCES users(user_id) ON DELETE CASCADE,
    verification_code_hash  TEXT NOT NULL,
    expires_at              TIMESTAMPTZ NOT NULL,
    is_verified             BOOLEAN NOT NULL DEFAULT FALSE,
    attempts                SMALLINT NOT NULL DEFAULT 0
                            CHECK (attempts >= 0 AND attempts <= 10),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_verification_user_active
    ON email_verification (user_id, is_verified, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_verification_expires_at
    ON email_verification (expires_at);

-- =============================================================================
-- 3. CHAT SESSIONS TABLE
-- Represents each conversation thread belonging to a user.
-- =============================================================================
CREATE TABLE IF NOT EXISTS chat_sessions (
    chat_id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    chat_uuid       UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    user_id         BIGINT NOT NULL
                    REFERENCES users(user_id) ON DELETE CASCADE,
    chat_title      VARCHAR(200) NOT NULL DEFAULT 'New Chat',
    metadata_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fast sidebar listing: newest updated chats for a specific user
CREATE INDEX IF NOT EXISTS idx_chat_sessions_user_updated
    ON chat_sessions (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_sessions_metadata_gin
    ON chat_sessions USING GIN (metadata_json);

DROP TRIGGER IF EXISTS trg_chat_sessions_updated_at ON chat_sessions;
CREATE TRIGGER trg_chat_sessions_updated_at
    BEFORE UPDATE ON chat_sessions
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- 4. CHAT MESSAGES TABLE
-- Stores every user/assistant/system message with full-text search & JSONB meta.
-- =============================================================================
CREATE TABLE IF NOT EXISTS chat_messages (
    message_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    chat_id          BIGINT NOT NULL
                     REFERENCES chat_sessions(chat_id) ON DELETE CASCADE,
    sender           VARCHAR(20) NOT NULL
                     CHECK (sender IN ('user', 'assistant', 'system')),
    message_content  TEXT NOT NULL,
    response_status  VARCHAR(20) NOT NULL DEFAULT 'completed'
                     CHECK (response_status IN ('pending', 'completed', 'error', 'stopped')),
    ai_metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Automatic full-text search vector generated by PostgreSQL
    search_vector    TSVECTOR GENERATED ALWAYS AS (
                         to_tsvector('english', COALESCE(message_content, ''))
                     ) STORED,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()

    -- Optional pgvector column for future AI semantic search (after enabling extension):
    -- , embedding VECTOR(768)
);

-- Fast chronological message retrieval for opening a chat thread
CREATE INDEX IF NOT EXISTS idx_chat_messages_chat_created
    ON chat_messages (chat_id, created_at ASC, message_id ASC);

-- Fast full-text search across all message content
CREATE INDEX IF NOT EXISTS idx_chat_messages_search_gin
    ON chat_messages USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS idx_chat_messages_metadata_gin
    ON chat_messages USING GIN (ai_metadata);

-- Optional pgvector HNSW similarity index (uncomment when pgvector is enabled):
-- CREATE INDEX IF NOT EXISTS idx_chat_messages_embedding_hnsw
--     ON chat_messages USING hnsw (embedding vector_cosine_ops);

-- =============================================================================
-- 5. USER SETTINGS TABLE
-- One-to-one preference record per user (language, theme, extra JSONB prefs).
-- =============================================================================
CREATE TABLE IF NOT EXISTS user_settings (
    setting_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id             BIGINT NOT NULL UNIQUE
                        REFERENCES users(user_id) ON DELETE CASCADE,
    preferred_language  VARCHAR(40) NOT NULL DEFAULT 'auto',
    theme               VARCHAR(20) NOT NULL DEFAULT 'light'
                        CHECK (theme IN ('light', 'dark', 'system')),
    preferences         JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_user_settings_updated_at ON user_settings;
CREATE TRIGGER trg_user_settings_updated_at
    BEFORE UPDATE ON user_settings
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- =============================================================================
-- 6. AI USAGE HISTORY TABLE
-- Tracks token counts and model usage per request.
-- Uses ON DELETE SET NULL on chat_id so billing/analytics stay accurate even
-- if a user deletes a conversation thread.
-- =============================================================================
CREATE TABLE IF NOT EXISTS ai_usage_history (
    usage_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id           BIGINT NOT NULL
                      REFERENCES users(user_id) ON DELETE CASCADE,
    chat_id           BIGINT
                      REFERENCES chat_sessions(chat_id) ON DELETE SET NULL,
    model_name        VARCHAR(100) NOT NULL,
    input_tokens      INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
    output_tokens     INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
    total_tokens      INTEGER GENERATED ALWAYS AS (input_tokens + output_tokens) STORED,
    request_metadata  JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user_created
    ON ai_usage_history (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_usage_chat
    ON ai_usage_history (chat_id);

CREATE INDEX IF NOT EXISTS idx_ai_usage_model
    ON ai_usage_history (model_name, created_at DESC);

-- =============================================================================
-- Schema Relationships Summary
-- =============================================================================
-- users (1) ──── (N) email_verification   [ON DELETE CASCADE]
-- users (1) ──── (N) chat_sessions        [ON DELETE CASCADE]
-- users (1) ──── (1) user_settings        [UNIQUE FK, ON DELETE CASCADE]
-- users (1) ──── (N) ai_usage_history     [ON DELETE CASCADE]
-- chat_sessions (1) ──── (N) chat_messages     [ON DELETE CASCADE]
-- chat_sessions (1) ──── (N) ai_usage_history  [ON DELETE SET NULL]
