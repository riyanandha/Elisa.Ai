# Elisa.ai — PostgreSQL + Flask + SQLAlchemy Setup Guide

> **Project note:** Your live preview in this workspace currently runs on **Node.js/Express (`server.ts`) + React/Vite (`src/`)** with local JSON persistence (`data/elisa_db.json`). All existing live functionality was left untouched. The complete **PostgreSQL + Python Flask + SQLAlchemy** architecture has been added cleanly alongside it in `postgres/` and `flask_backend/`.

---

## 1. Files Added

| Path | Purpose |
| :--- | :--- |
| `postgres/schema.sql` | Full PostgreSQL 14+ DDL for database `elisa_ai` (6 tables, constraints, triggers, JSONB, GIN full-text search, `pgvector`-ready template) |
| `postgres/seed.sql` | Idempotent sample test data & verification queries |
| `flask_backend/config.py` | Environment-based PostgreSQL, JWT, CORS, and SMTP config (no hardcoded secrets) |
| `flask_backend/models.py` | SQLAlchemy 2.x ORM models matching `schema.sql` |
| `flask_backend/crud.py` | Safe, parameterized CRUD operations, hashed OTP verification, full-text search, usage tracking |
| `flask_backend/app.py` | Flask REST API with JWT authentication, ownership checks, and sanitized error handling |
| `requirements.txt` | Updated Python dependencies (`Flask-SQLAlchemy`, `psycopg[binary]`, `PyJWT`, `Flask-CORS`, etc.) |
| `.env.example` | Updated template with `PG_*`, `SECRET_KEY`, `JWT_SECRET_KEY`, and `ALLOWED_ORIGINS` placeholders |

---

## 2. Database Schema & Relationships (`elisa_ai`)

```text
users (1) ─────────── (N) email_verification   [ON DELETE CASCADE]
users (1) ─────────── (N) chat_sessions        [ON DELETE CASCADE]
users (1) ─────────── (1) user_settings        [UNIQUE FK, ON DELETE CASCADE]
users (1) ─────────── (N) ai_usage_history     [ON DELETE CASCADE]
chat_sessions (1) ─── (N) chat_messages        [ON DELETE CASCADE]
chat_sessions (1) ─── (N) ai_usage_history     [ON DELETE SET NULL]
```

### Key PostgreSQL Design Choices
- **Identity PKs:** `BIGINT GENERATED ALWAYS AS IDENTITY` on every table.
- **UUIDs:** `public_id` (`users`) and `chat_uuid` (`chat_sessions`) via `gen_random_uuid()` so internal numeric IDs don't have to be exposed publicly.
- **Timestamps:** `TIMESTAMPTZ` everywhere, plus a trigger (`set_updated_at()`) to keep `updated_at` current automatically.
- **Case-insensitive unique email:** Unique index `uq_users_email_lower` on `LOWER(email)`.
- **Flexible metadata:** `JSONB` columns (`metadata_json`, `ai_metadata`, `preferences`, `request_metadata`) with `GIN` indexes.
- **Full-text search:** Stored generated `search_vector` (`TSVECTOR`) on `chat_messages` with a `GIN` index (`idx_chat_messages_search_gin`).
- **Cascading rules:** Deleting a user removes their OTP records, chats, messages, settings, and usage logs. Deleting a chat deletes its messages while setting `ai_usage_history.chat_id = NULL` so token analytics stay accurate.
- **pgvector ready:** `postgres/schema.sql` and `flask_backend/models.py` include commented `CREATE EXTENSION vector`, `embedding VECTOR(768)`, and `HNSW` index lines so you can enable semantic search later.

---

## 3. Create & Connect `elisa_ai` in pgAdmin

1. **Install PostgreSQL 14+ (includes pgAdmin 4)** from [postgresql.org/download](https://www.postgresql.org/download/) and remember the `postgres` password you set during installation.
2. **Open pgAdmin 4** and connect to your local server (**Servers → PostgreSQL**).
3. **Create the database:**
   - Right-click **Databases → Create → Database…**
   - Enter **Database name:** `elisa_ai`
   - Click **Save**.
4. **Run the schema script:**
   - Click `elisa_ai` in the left panel.
   - Click **Tools → Query Tool**.
   - Click the **Open File** icon and select `postgres/schema.sql` (or paste its contents).
   - Press **F5** (Execute). You should see `Query returned successfully`.
5. **Load sample test data (optional):**
   - Open `postgres/seed.sql` in the Query Tool and press **F5**.
   - Refresh **Schemas → public → Tables** to confirm all 6 tables (`users`, `email_verification`, `chat_sessions`, `chat_messages`, `user_settings`, `ai_usage_history`) exist.
6. **Verify full-text search in pgAdmin:**
   ```sql
   SELECT cm.message_id, cs.chat_title, cm.sender, cm.message_content
   FROM chat_messages cm
   JOIN chat_sessions cs ON cs.chat_id = cm.chat_id
   WHERE cm.search_vector @@ plainto_tsquery('english', 'python loop');
   ```

---

## 4. Step-by-Step Flask Integration with Elisa.ai

1. **Create a Python virtual environment & install dependencies:**
   ```bash
   python -m venv venv
   # Windows: venv\Scripts\activate
   # macOS/Linux: source venv/bin/activate
   pip install -r requirements.txt
   ```
2. **Create a local `.env` file** (copy from `.env.example` — never commit `.env` to Git):
   ```env
   PG_HOST=localhost
   PG_PORT=5432
   PG_DB=elisa_ai
   PG_USER=postgres
   PG_PASSWORD=your_actual_postgres_password
   SECRET_KEY=generate_a_long_random_hex_string
   JWT_SECRET_KEY=generate_another_long_random_hex_string
   ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
   MAIL_USERNAME=your_email@gmail.com
   MAIL_PASSWORD=your_16_char_gmail_app_password
   ```
3. **Start the Flask PostgreSQL backend:**
   ```bash
   python -m flask_backend.app
   ```
   Open `http://127.0.0.1:5000/api/health` — it should return:
   ```json
   { "status": "healthy", "database": "postgresql" }
   ```
4. **Connect your frontend (`HTML/CSS/JS` or React) to the Flask endpoints:**
   - `POST /api/auth/register` — `{ full_name, email, password }` → creates pending user + sends hashed 4-digit OTP email.
   - `POST /api/auth/verify-otp` — `{ email, otp }` → verifies OTP hash, activates user, returns JWT `token`.
   - `POST /api/auth/resend-otp` — `{ email }` → invalidates old OTPs, sends fresh code.
   - `POST /api/auth/login` — `{ email, password }` → returns JWT `token` (send as `Authorization: Bearer <token>`).
   - `GET /api/auth/me` — returns safe profile fields for the signed-in user.
   - `GET /api/chats` / `POST /api/chats` — list or create sessions for the signed-in user only.
   - `PATCH /api/chats/<chat_id>` / `DELETE /api/chats/<chat_id>` — rename or delete owned chat (cascades messages, preserves usage rows with `chat_id = NULL`).
   - `GET /api/chats/<chat_id>/messages` / `POST /api/chats/<chat_id>/messages` — load or save messages (and optional `usage` token log).
   - `GET /api/chats/search?q=keyword` — PostgreSQL full-text search across the user's own messages.
   - `GET /api/settings` / `PATCH /api/settings` — read/update `preferred_language`, `theme`, and `preferences`.
   - `GET /api/usage` — token usage summary for the signed-in user.
5. **Security checklist built into the code:**
   - Passwords hashed with salted `scrypt` (`werkzeug.security`).
   - OTP codes generated with `secrets.randbelow` and stored as salted `pbkdf2:sha256` hashes (never plaintext, never returned in API JSON), with 5-minute expiry and 5-attempt cap.
   - All queries parameterized through SQLAlchemy ORM.
   - Every chat, message, search, settings, and usage route verifies the signed-in JWT user's ownership.
   - Database credentials, SMTP keys, and JWT secrets load strictly from environment variables.
6. **Note on existing files:**
   - The older `server.py`, `database.py`, and damaged `elisa.db` are left untouched so nothing breaks; once you move fully to Flask + PostgreSQL locally, you can retire those SQLite files.
   - Enabling `pgvector` later only requires installing the extension on PostgreSQL, uncommenting the `vector` lines in `postgres/schema.sql`, uncommenting `embedding` in `flask_backend/models.py`, and installing `pgvector` from `requirements.txt`.
