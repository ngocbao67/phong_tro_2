# AGENTS.md — PhongTro Thai Nguyen

Guide for AI coding agents and developers working in this repository.

## Overview

Full-stack TypeScript web application for searching, mapping, comparing, and managing rental rooms in **Thái Nguyên Province, Vietnam** (universities, hospitals, and industrial zones).

- **Backend:** Express + TypeScript (`tsx`) + Node.js built-in SQLite (`node:sqlite`, persisted in `data/phongtro.sqlite`)
- **Frontend:** React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Leaflet
- **AI Search & Chatbot:** Vietnamese NLP parser + optional LLM (`API_HNQ` OpenAI-compatible or Google Gemini) with deterministic SQLite filtering & SSE streaming
- **Storage:** Local `uploads/` folder by default, or Supabase Storage when `SUPABASE_SERVICE_ROLE_KEY` is configured

## Directory Structure

```text
.
├── server/                     # Backend application (Express + SQLite + AI)
│   ├── index.ts                # Server entry point (mounts Express + Vite dev middleware or dist/)
│   ├── app.ts                  # Express app, CORS, and all /api/* routes
│   ├── db.ts                   # SQLite schema, migrations, seed data, and repository functions
│   ├── storage.ts              # Room image upload/delete (Supabase Storage or local /uploads)
│   ├── auth/                   # Authentication & session security
│   │   ├── sessions.ts         # JWT access tokens (15m), rotating HttpOnly refresh cookies (30d), origin check
│   │   └── validation.ts       # Email normalization & password validation
│   └── ai/                     # AI Room Search & Multi-turn Chatbot Engine
│       ├── service.ts          # Main orchestrator: intent detection, Vietnamese parser, LLM calls, chat loop
│       ├── vietnamese.ts       # Vietnamese slang/shorthand parser (3000k, củ, lít, xị, quay đầu) & troll handler
│       ├── search.ts           # Criteria validation, room evaluation, cost estimation, search replies
│       ├── scope.ts            # Domain scope guard (housing vs social vs off-topic)
│       ├── conversation.ts     # Multi-turn follow-up resolution, room ordinals, room fact Q&A
│       ├── comparison.ts       # Side-by-side room comparison & recommendation logic
│       ├── actions.ts          # Validated follow-up action chips
│       ├── followups.ts        # Safe LLM ranking of backend-generated action chips
│       ├── history.ts          # Chat transcript restoration
│       ├── memory.ts           # Bounded conversation memory summary
│       ├── sessions.ts         # Per-session concurrency lock
│       ├── stream.ts           # SSE streaming transport helper
│       └── deadline.ts         # Per-request AI timeout budget (AsyncLocalStorage)
│
├── src/                        # Frontend SPA (React 19 + Vite + Tailwind v4)
│   ├── main.tsx                # React bootstrap
│   ├── App.tsx                 # Router & global providers (Toast, Auth, Compare)
│   ├── index.css               # Tailwind v4 @theme (Be Vietnam Pro), robot keyframes, utility styles
│   ├── types.ts                # Frontend domain types
│   ├── pages/                  # Route pages (Home, Rooms, RoomDetail, AiSearch, Compare, Favorites, Owner, Admin)
│   ├── components/
│   │   ├── layout/             # Navbar, Footer, BrandLogo, ErrorBoundary, ScrollReveal
│   │   ├── rooms/              # RoomCard, RoomCardSkeleton, RoomEditModal, RoomLocationPicker, LeafletMap, ContactModal, ReportModal
│   │   ├── ai/                 # FloatingAiChat, AiMarkdownRenderer
│   │   └── auth/               # AuthModal (email + Google Identity Services)
│   ├── context/                # AuthContext, CompareContext, ToastContext
│   ├── hooks/                  # useSpeech (Web Speech TTS & voice input)
│   ├── services/               # api.ts (REST + SSE client), auth.ts (in-memory token + refresh lock)
│   └── utils/                  # formatPrice.ts, travelEstimates.ts, aiRoomsUrl.ts
│
├── shared/                     # Contracts shared between server/ and src/
│   ├── ai.ts                   # StructuredQuery, AiChatMessage, AiChatAction, AiChatResponse types
│   └── sse.ts                  # Shared SSE chunk parser
│
├── tests/
│   ├── unit/                   # Node test runner suites (AI, auth, admin, price/radius filters)
│   │   └── runAiTests.ts       # Runs all 5 AI test suites against isolated temp SQLite DBs
│   └── browser/                # Playwright E2E specs (desktop & mobile) + browserServer.ts
│
├── docs/                       # Specifications (ai-search-spec.md)
├── public/                     # Static SVG brand assets
├── data/                       # Runtime SQLite database (gitignored backups/WAL)
└── uploads/                    # Runtime locally uploaded images (gitignored)
```

## Key Commands

- **Run local server (dev Vite middleware + Express):** `npm start` *(Note: on Node 24 + Windows, `npm start` via `tsx server/index.ts` is reliable with Vite 8 HMR; `tsx watch` in `npm run dev` may stall during Vite startup.)*
- **Type check:** `npm run lint` (`tsc --noEmit`)
- **Production build:** `npm run build` (`vite build`)
- **Production serve:** set `NODE_ENV=production` and `SERVE_DIST=true`, then run `npm start`
- **Tests:**
  - `npm run test:ai` — full AI regression, Vietnamese shorthand/troll, price, radius, and multi-turn suites
  - `npm run test:auth` — auth sessions, refresh rotation, migration backup, and client lock tests
  - `npm run test:admin` — admin API authorization, moderation, and report tests
  - `npm run test:browser` — Playwright E2E tests (desktop + mobile)

## Where to Edit

- **Add/modify API endpoints:** `server/app.ts` and `src/services/api.ts`
- **Database schema or seed data:** `server/db.ts`
- **Vietnamese slang, currency shorthand, or troll query handling:** `server/ai/vietnamese.ts` and `server/ai/service.ts`
- **Room matching rules, cost estimates, or criteria validation:** `server/ai/search.ts`
- **Auth cookies, CORS, or allowed origins:** `server/auth/sessions.ts` and `.env` (`APP_ORIGIN`)
- **UI pages & feature components:** `src/pages/*` and `src/components/{layout,rooms,ai,auth}/*`

## Invariants & Guardrails

1. **Geographic scope:** Only rooms in **Thái Nguyên** are supported. Never fabricate rooms, prices, or GPS coordinates (`0, 0` is invalid).
2. **Auth security:** Access tokens stay in memory only (never `localStorage`). Refresh cookies require `Origin` to match `APP_ORIGIN`.
3. **Database safety:** Tests always run against isolated temporary SQLite databases (`SQLITE_DB_PATH`). Never wipe `data/phongtro.sqlite`.
4. **Playwright hooks:** Keep accessible labels/titles tested in `tests/browser/` intact (e.g., button `"Tìm phòng bằng AI"`, sender label `"Trợ lý"`, chat trigger title `"Trò chuyện với trợ lý tìm phòng Thái Nguyên"`, `"Nghe đọc phản hồi"`).
5. **Cloudflare / reverse proxy:** If exposing via custom domain, add the origin to `APP_ORIGIN` in `.env` and `server.allowedHosts` in `vite.config.ts`.
