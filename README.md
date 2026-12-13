# NEXUS OS — Your Life. Connected.

A ₹0, privacy-focused, cloud-first personal operating system built with React, TypeScript, Vite, Tailwind CSS, Supabase (PostgreSQL, Auth, Storage, Realtime), Dexie.js (IndexedDB offline cache), Ollama (local AI), Tesseract.js (OCR), and PWA support.

## Features
- **Command Center**: Customisable personal dashboard with persistent widget layout, live clock, financial overview, tasks, habits, projects, memories, events, and activity feed.
- **NEXUS Intelligence**: Local Ollama AI assistant with conversation history, markdown rendering, explicit personal context consent, source citations, and deterministic rule-based fallback when Ollama is offline.
- **Memory Vault**: Second brain for notes, ideas, links, images, PDFs, and documents with pinning, archiving, full-text search, related memories, and private attachments.
- **Finance Intelligence**: Multi-account INR finance manager with accurate balance calculation, budgets, Recharts analytics, CSV import/export, Bank SMS text parser, and duplicate detection.
- **Studio Manager**: Freelance & agency CRM with clients, 6-stage lead pipeline (`New -> Contacted -> Interested -> Proposal -> Won / Lost`), quotations, invoices, and revenue tracking.
- **Project Lab**: Technical workspace for ESP32, Arduino, electronics, software, and website projects with tasks, BOM components, budgets, and code snippets.
- **Life Planner**: Tasks (including recurring tasks), habits with streaks, goals, calendar events, and browser notification reminders.
- **Knowledge Graph**: Interactive SVG network connecting memories, projects, tasks, and clients with manual relationships.
- **Smart Scanner**: Client-side Tesseract.js OCR with editable output, Save as Memory, and Attach to Project.
- **Device Hub**: Honest browser-reported system, display, storage, network, and battery telemetry.
- **Analytics**: Spending, income trends, project progress, task completion, and activity timeline.
- **Backup & Restore**: Full JSON & ZIP (with attachments) export, Zod schema validation, duplicate detection, and safe restore preview.

## Quick Start

```bash
npm install
cp .env.example .env
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env (optional for Local Dev Mode)
npm run dev
```

## Scripts
- `npm run dev` — Start Vite dev server
- `npm run build` — TypeScript check + production build + PWA service worker
- `npm run lint` — Run oxlint
- `npx vitest run` — Run unit & integration tests
- `npx playwright test` — Run end-to-end tests
