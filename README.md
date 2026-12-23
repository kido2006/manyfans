# ManyFans — Electric Fan Store Website

Full-stack retail storefront and administrator console built directly from **`ManyFans_Design_Report_Updated.docx`** (HUST — Systems Analysis & Design).

## Live Demo

- **Frontend (Cloudflare Pages):** https://manyfans-2ra.pages.dev
- **Backend API (Render):** https://manyfans-api.onrender.com (Health check: https://manyfans-api.onrender.com/api/health)

> **Note:** The backend runs on Render's free tier and spins down after 15 minutes of inactivity. The first visit after idle may take ~25–45 seconds to wake up; subsequent requests respond immediately.

## Highlights
- **19/19 Primary Use Cases + S1 & S2** implemented end-to-end (`U1–U5`, `C1–C7`, `A1–A7`, `S1`, `S2`).
- **30/30 UI Screens** from Section 4.4 matching the architectural Swiss-minimalist ManyFans design system (using the actual extracted hero & product photography, plus working `VI | EN` switch).
- **Exact 19-table relational schema** (Section 4.3.2):
  - Ready-to-run **SQLite** via Node.js 24 native `node:sqlite` (`server/db/sqlite_schema.sql`) with `BEGIN IMMEDIATE` atomic stock reservation transactions (zero native C++ build needed).
  - Matching **MySQL 8 DDL** (`server/db/mysql_schema.sql`) wired into `docker-compose.yml`.
- **Built-in External Services Sandbox** (bottom-right floating `Sandbox` pill in dev mode):
  - **Email Service (`S1` / `U4`)**: Live inbox with clickable single-use verification & password-reset links + toggle to **simulate `S1` delivery failure** and verify the `sd U1` Retry loop.
  - **Payment Service Webhook (`C4`)**: Dispatch exact-match VietQR confirmations, partial/shortfall transfers (`TransferUnmatched`), duplicate notifications (idempotent), or late transfers on cancelled orders (never reopened).
  - Optional real SMTP via `nodemailer` when `SMTP_HOST` is configured in `.env`.

## Quick Start (Local Development)

> Requires **Node.js >= 22.13** (verified on Node v24.15.0).

```bash
# 1. Install dependencies
npm install
npm run install:all

# 2. Run API (http://127.0.0.1:4000) + React Vite Web (http://127.0.0.1:5173)
npm run dev
```

Other useful commands:
```bash
npm run test       # Run automated end-to-end API integration tests (all 19 UCs + guards)
npm run build      # Type-check & build production SPA into client/dist/
npm run start      # Serve both API and built client/dist/ on http://127.0.0.1:4000
npm run db:reset   # Wipe & re-seed local SQLite database
```

## Seeded Demo Accounts

| Role | Email | Password | Notes |
|---|---|---|---|
| **Administrator** | `khoi.nguyen@manyfans.vn` | `Admin@12345` | Sole active admin (`Last Active Admin` guard enabled) |
| **Customer** | `minhquan@manyfans.vn` | `Customer@123` | Pre-filled Cart (2) + 5 orders across all stages (incl. `MF-2026-0842` eligible for C7 return) |
| **Customer** | `bao.tran@gmail.com` | `Customer@123` | Delivered COD order `MF-2026-0841` & submitted return `MF-2026-0833` |
| Customer *(Pending)* | `nguyen.le@studio.vn` | `Customer@123` | Ready to approve in Admin A5 |
| Customer *(Disabled)* | `nam.dang@outlook.com` | `Customer@123` | Ready to reactivate in Admin A5 |

## Use Case Coverage Matrix

| Code | Use Case | Backend Endpoint(s) | UI Location |
|---|---|---|---|
| **U1 + S1** | Register & email verification (incl. Retry loop) | `POST /api/auth/register`, `/resend-verification`, `/verify-email` | Auth Modal → `/verify-email` + Dev Inbox |
| **U2** | Log in (JWT + revocable `account_session`) | `POST /api/auth/login` | Auth Modal |
| **U3** | Log out | `POST /api/auth/logout` | Navbar Account Menu / Admin Sidebar |
| **U4** | Reset password (generic unknown-email response) | `POST /api/auth/forgot-password`, `/reset-password` | Auth Modal → `/reset-password` |
| **U5** | Update personal profile | `PUT /api/auth/profile` | `/profile` |
| **C1** | Search, filter, sort & view fan details | `GET /api/fans`, `/api/fans/:modelId` | `/` + Filter Drawer + Product Detail Modal |
| **C2** | Compare 2–3 distinct active models | `GET /api/fans/compare?ids=1,2,3` | Compare Modal (best-in-class highlight) |
| **C3** | Manage shopping cart (no early stock hold) | `GET/POST/PATCH/DELETE /api/cart*` | Cart Slide-over Drawer |
| **C4 + S2** | Place order, reserve stock atomically, VietQR/COD | `POST /api/orders`, `POST /api/payments/webhook` | `/checkout`, `/orders/:no/transfer`, `/confirmed` |
| **C5** | Track own orders (ownership enforced) | `GET /api/orders`, `/api/orders/:orderNo` | `/orders` + Tracking Modal |
| **C6** | Cancel before dispatch (+ auto refund if paid) | `POST /api/orders/:orderNo/cancel` | `/orders` → Cancel Order Modal |
| **C7** | Whole-order return request (+ file uploads) | `POST /api/orders/:orderNo/return` | `/orders` → Return Request Modal |
| **A1** | Manage fan catalogue & SKUs + audit log + CSV | `/api/admin/catalogue*`, `/models*`, `/variants/:sku/status` | `/admin/products` |
| **A2** | Stock receipts (idempotent) & adjustments (reserved guard) | `/api/admin/inventory*` | `/admin/inventory` |
| **A3** | Dispatch, confirm delivery, post-delivery COD | `/api/admin/orders/:no/(dispatch|deliver|cod)` | `/admin/orders` |
| **A4** | Approve/reject return, whole-order inspect, full refund (`order_no`) | `/api/admin/returns*`, `/api/admin/refunds/:orderNo` | `/admin/returns` |
| **A5** | Account access & last-admin guard + session revoke | `/api/admin/accounts*` | `/admin/accounts` |
| **A6** | Versioned store policies (preserve order snapshots) | `/api/admin/policies` | `/admin/policies` |
| **A7** | Sales, refunds, orders-by-status & stock reports + CSV | `/api/admin/reports*` | `/admin/reports` |

## Deployment

### Cloud Deployment (Active)
- **Frontend:** Deployed on **Cloudflare Pages** (`Root directory: client`, `Build command: npm run build`, `Output directory: dist`, `VITE_API_URL=https://manyfans-api.onrender.com`) → https://manyfans-2ra.pages.dev
- **Backend API:** Deployed on **Render** via `render.yaml` (`Docker`, `Root directory: server`, health check `/api/health`) → https://manyfans-api.onrender.com

### Self-Hosted Docker Compose
All container artifacts are also included (`docker-compose.yml`, `server/Dockerfile`, `client/Dockerfile`, `client/nginx.conf`, `.env.example`, `server/db/mysql_schema.sql`):

1. Copy `.env.example` to `.env` and fill strong production secrets:
   - `JWT_SECRET` (minimum 32 random chars)
   - `CLIENT_URL` (your production domain)
   - `ENABLE_DEV_SANDBOX=false`
   - Real `SMTP_*` credentials for Nodemailer
2. Build & start containers via Docker Compose:
   ```bash
   docker compose up -d --build
   ```
   - Frontend (Nginx): port `8080` (proxies `/api` and `/uploads` to `api:4000`)
   - API server: port `4000` (health check at `/api/health`)
   - MySQL 8: port `3306` (auto-initialized with `server/db/mysql_schema.sql`)
3. Put a reverse proxy with HTTPS/TLS (Caddy, Cloudflare Tunnel, or Nginx + Let's Encrypt) in front of port `8080`.
4. Set up scheduled backups for `api_data` (SQLite volume) or `mysqldump` (when migrating to MySQL) and `api_uploads`.

*(Note: The `server/db/mysql_schema.sql` file initializes MySQL 8 identically to the 19-table spec; the current API runtime uses `node:sqlite` out of the box for instant zero-config operation.)*
