-- =============================================================================
-- Elisa.ai - Sample Testing Data (Database: elisa_ai)
-- =============================================================================
-- Run AFTER schema.sql in pgAdmin Query Tool.
-- Note: Password and OTP hashes below are placeholder demo strings generated
-- purely for schema testing — NOT usable plaintext credentials. Always create
-- real accounts via Flask (/api/auth/register) so Werkzeug hashes passwords.
-- =============================================================================

BEGIN;

-- 1. Insert sample users (idempotent via ON CONFLICT DO NOTHING)
INSERT INTO users (full_name, email, password_hash, email_verified, account_status)
VALUES
    ('Riya Nandha', 'riya.demo@elisa.ai', 'DEMO_HASH_REPLACE_VIA_APP_REGISTER_1', TRUE, 'active'),
    ('Aarav Patel', 'aarav.demo@elisa.ai', 'DEMO_HASH_REPLACE_VIA_APP_REGISTER_2', FALSE, 'pending')
ON CONFLICT ((LOWER(email))) DO NOTHING;

-- 2. Insert user settings for sample users
INSERT INTO user_settings (user_id, preferred_language, theme, preferences)
SELECT u.user_id, 'auto', 'light', '{"auto_speech": false, "enter_to_send": true}'::jsonb
FROM users u
WHERE LOWER(u.email) = 'riya.demo@elisa.ai'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO user_settings (user_id, preferred_language, theme, preferences)
SELECT u.user_id, 'en', 'dark', '{"auto_speech": false, "enter_to_send": true}'::jsonb
FROM users u
WHERE LOWER(u.email) = 'aarav.demo@elisa.ai'
ON CONFLICT (user_id) DO NOTHING;

-- 3. Insert a sample hashed OTP record (unverified, expires in 5 minutes)
INSERT INTO email_verification (user_id, verification_code_hash, expires_at, is_verified, attempts)
SELECT u.user_id, 'DEMO_OTP_HASH_NOT_REAL_CODE', NOW() + INTERVAL '5 minutes', FALSE, 0
FROM users u
WHERE LOWER(u.email) = 'aarav.demo@elisa.ai';

-- 4. Insert sample chat sessions for Riya
INSERT INTO chat_sessions (user_id, chat_title, metadata_json)
SELECT u.user_id, 'Python For Loop Basics', '{"mode": "coding", "tags": ["python", "loops"]}'::jsonb
FROM users u
WHERE LOWER(u.email) = 'riya.demo@elisa.ai'
  AND NOT EXISTS (
      SELECT 1 FROM chat_sessions cs
      WHERE cs.user_id = u.user_id AND cs.chat_title = 'Python For Loop Basics'
  );

INSERT INTO chat_sessions (user_id, chat_title, metadata_json)
SELECT u.user_id, 'Ahmedabad Current Weather', '{"mode": "default", "tags": ["weather"]}'::jsonb
FROM users u
WHERE LOWER(u.email) = 'riya.demo@elisa.ai'
  AND NOT EXISTS (
      SELECT 1 FROM chat_sessions cs
      WHERE cs.user_id = u.user_id AND cs.chat_title = 'Ahmedabad Current Weather'
  );

-- 5. Insert sample chat messages
INSERT INTO chat_messages (chat_id, sender, message_content, response_status, ai_metadata)
SELECT cs.chat_id, 'user', 'Explain Python for loops with a simple example.', 'completed', '{}'::jsonb
FROM chat_sessions cs
WHERE cs.chat_title = 'Python For Loop Basics'
  AND NOT EXISTS (SELECT 1 FROM chat_messages cm WHERE cm.chat_id = cs.chat_id);

INSERT INTO chat_messages (chat_id, sender, message_content, response_status, ai_metadata)
SELECT cs.chat_id,
       'assistant',
       'A `for` loop in Python iterates over each item in a sequence (like a list or `range`). Example:\n```python\nfor i in range(1, 4):\n    print(i)\n```',
       'completed',
       '{"model": "gemini-3.5-flash-lite", "latency_ms": 640}'::jsonb
FROM chat_sessions cs
WHERE cs.chat_title = 'Python For Loop Basics'
  AND (SELECT COUNT(*) FROM chat_messages cm WHERE cm.chat_id = cs.chat_id) = 1;

-- 6. Insert sample AI usage history record
INSERT INTO ai_usage_history (user_id, chat_id, model_name, input_tokens, output_tokens, request_metadata)
SELECT cs.user_id, cs.chat_id, 'gemini-3.5-flash-lite', 42, 68, '{"endpoint": "/api/chat"}'::jsonb
FROM chat_sessions cs
WHERE cs.chat_title = 'Python For Loop Basics'
  AND NOT EXISTS (SELECT 1 FROM ai_usage_history au WHERE au.chat_id = cs.chat_id);

COMMIT;

-- =============================================================================
-- Quick Verification Queries (Optional — run individually in pgAdmin)
-- =============================================================================
-- 1. Check all row counts:
--    SELECT 'users' AS tbl, COUNT(*) FROM users
--    UNION ALL SELECT 'email_verification', COUNT(*) FROM email_verification
--    UNION ALL SELECT 'chat_sessions', COUNT(*) FROM chat_sessions
--    UNION ALL SELECT 'chat_messages', COUNT(*) FROM chat_messages
--    UNION ALL SELECT 'user_settings', COUNT(*) FROM user_settings
--    UNION ALL SELECT 'ai_usage_history', COUNT(*) FROM ai_usage_history;
--
-- 2. Test full-text search across messages:
--    SELECT cm.message_id, cs.chat_title, cm.sender, cm.message_content
--    FROM chat_messages cm
--    JOIN chat_sessions cs ON cs.chat_id = cm.chat_id
--    WHERE cm.search_vector @@ plainto_tsquery('english', 'python loop');
