<div align="center">
  <img src="./app/icon.png" alt="ATELIER Logo" width="72" height="72" />
  <h1>ATELIER — Fashion &amp; Apparel E-Commerce</h1>
  <p>
    Production-grade Indian D2C fashion storefront built with Next.js 16 (App Router), ES6+ JavaScript, MongoDB/Mongoose, NextAuth v5, Razorpay, Groq AI, and multi-layer security hardening.
  </p>
  <p>
    <a href="https://ecommerce-store-yw8r.vercel.app"><strong>Live Storefront</strong></a>
    &nbsp;•&nbsp;
    <a href="https://github.com/Harshit872/ecommerce-store"><strong>GitHub</strong></a>
    &nbsp;•&nbsp;
    <a href="#security--anti-abuse-architecture"><strong>Security Architecture</strong></a>
    &nbsp;•&nbsp;
    <a href="#getting-started"><strong>Local Setup</strong></a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/Next.js-16.5.2-000000?style=flat-square&logo=next.js" alt="Next.js 16.5.2" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB" />
    <img src="https://img.shields.io/badge/Vitest-113%2F113_Passing-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest 113 Passing" />
    <img src="https://img.shields.io/badge/Deployed_on-Vercel-000000?style=flat-square&logo=vercel" alt="Vercel" />
  </p>
</div>

---

## Overview

**ATELIER** is a full-stack Indian D2C apparel storefront engineered around real-world e-commerce invariants: **zero overselling**, **server-authoritative INR pricing**, **webhook-verified payments**, **account-isolated AI shopping assistance**, and **Defense-in-Depth bot/spam protection**.

Built in pure ES6+ JavaScript (`.js`/`.jsx` with `jsconfig.json`) on a **$0 free-tier infrastructure stack**.

---

## Key Features

- **Live Variant Inventory & 10-Min Checkout Locks:** Tracks per-`Size × Color` SKU stock in MongoDB (`lib/inventory.js`, `lib/checkout.js`) with atomic 10-minute `InventoryLock` holds, lazy expiration, and a live `/checkout` countdown timer to prevent race-condition overselling.
- **Server-Authoritative INR Pricing:** Computes all rupee/paise totals strictly on the server (`lib/pricing.js`) — 12% GST-inclusive breakdown, free shipping on post-discount subtotals `>= ₹999` (`₹79` below), and atomic promo coupons (`FIRST20`).
- **Razorpay + COD Checkout & Webhooks:** Supports Razorpay Checkout (integer paise) and Cash on Delivery (`COD`). Verifies raw-body HMAC SHA-256 webhooks (`crypto.timingSafeEqual`) with `x-razorpay-event-id` idempotency, pending order reuse/supersession, and automatic late-capture refunds (`lib/orderConfirmation.js`).
- **Persistent Guest Cart & Merge:** Guest bags persist in `localStorage` (`CartProvider.jsx`, `lib/cartClient.js`) and merge automatically into MongoDB `Cart` on sign-in, clamped to live available stock.
- **Order Tracking & Admin Console (`/admin`):** Authenticated `/orders` history, rate-limited guest lookup (`POST /api/orders/lookup`) with PII masking, and RBAC-protected `/admin` KPIs, low-stock alerts (`<= 5`), variant matrix CRUD, coupons, and `Placed → Packed → Shipped → Delivered` fulfillment.
- **Actionable Groq AI Assistant:** Floating `Atelier Assistant` (`POST /api/chat`, `lib/groqChat.js`, `lib/chatTools.js`) with 4 whitelisted read/cart tools, inline product cards, silent `ADD_TO_CART`, guest-to-account chat merge, and per-user MongoDB history (`ChatHistory`). Automatically suppressed on `/admin` and `/checkout`.

---

## Security & Anti-Abuse Architecture

ATELIER applies **Defense-in-Depth** across edge, application, bot-mitigation, and verification layers:

| Layer | Implementation | Threat Mitigated |
| :--- | :--- | :--- |
| **Edge Firewall** | **Vercel WAF** Fixed-Window Rule on `POST /api/auth/send-otp` (`10 req / 60s` per IP → `429`) | Volumetric single-IP flooding before serverless execution |
| **Distributed Rate Limiting** | **Upstash Redis** sliding-window limiter (`@upstash/ratelimit`) with automatic **MongoDB TTL `RateLimitBucket`** fallback (`lib/rateLimit.js`) | High-frequency API abuse without overloading the primary database |
| **Bot Mitigation** | **Cloudflare Turnstile** (`lib/turnstile.js`) verified server-side via `siteverify` (*fail-closed* before DB/bcrypt/SMTP) | Distributed/rotating-IP automated signup scripts & credential floods |
| **Email OTP Quarantine** | **Gmail SMTP + Nodemailer** (`lib/mailer.js`) with `PendingVerification` MongoDB TTL collection (10-min auto-expiry), 60s resend cooldown, disposable domain blocklist, and `crypto.timingSafeEqual` SHA-256 hash comparison (5-attempt lockout) | Fake/spam accounts polluting the primary `users` collection and timing attacks |
| **Route Hardening** | Legacy `POST /api/auth/register` returns **`410 Gone`** immediately; Zod v4 strict `.max()` bounds (including `.max(72)` on passwords); `skipPasswordHash` prevents double-hashing | Direct OTP bypass, oversized payload DoS, and credential bugs |
| **Checkout & AI Security** | Razorpay HMAC SHA-256 webhook verification, `escapeRegExp` against ReDoS in search/chat tools, strict 4-tool AI allowlist, and XSS-safe output sanitization | Forged payments, ReDoS, privilege escalation, and XSS |

> **Note:** Email OTP verification is intentionally scoped to **Signup (`/register`)** to eliminate spam accounts while keeping **Login (`/login`)** frictionless with standard email + password authentication.

---

## Tech Stack

- **Framework & UI:** Next.js 16.5.2 (App Router, Turbopack), React 19, ES6+ JavaScript (`.js`/`.jsx` + `jsconfig.json`), Tailwind CSS v4, Lucide Icons
- **Backend & Data:** Next.js Route Handlers, `proxy.js` auth boundary, MongoDB Atlas + Mongoose 9, Zod v4
- **Auth & Security:** NextAuth v5 (`Credentials` + JWT, `bcryptjs`), Vercel WAF, Upstash Redis, Cloudflare Turnstile, Nodemailer (Gmail SMTP)
- **Payments & AI:** Razorpay Node SDK, Groq SDK (`groq-sdk`)
- **Testing & Quality:** Vitest (`113/113` tests across 18 suites), ESLint (`0` errors)

---

## Getting Started

### Prerequisites

- Node.js `>= 20.19.0` and npm
- MongoDB Atlas URI (replica-set enabled for transactions)
- Groq API key (`console.groq.com`)
- Cloudflare Turnstile keys (free tier) & Gmail App Password (for signup OTP)
- Optional: Upstash Redis REST credentials (automatically falls back to MongoDB `RateLimitBucket` if omitted) and Razorpay test keys

### Installation

```bash
git clone https://github.com/Harshit872/ecommerce-store.git
cd ecommerce-store
npm install
```

Create `.env.local` in the project root:

```env
# Database & Auth
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/ecommerce-store?retryWrites=true&w=majority
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=replace_with_a_random_32_char_secret

# Payments (Razorpay Test Mode)
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
RAZORPAY_KEY_SECRET=your_razorpay_key_secret
RAZORPAY_WEBHOOK_SECRET=your_razorpay_webhook_secret

# Groq AI Assistant
GROQ_API_KEY=gsk_xxxxxxxxxxxx

# Bot Protection (Cloudflare Turnstile)
NEXT_PUBLIC_TURNSTILE_SITE_KEY=your_turnstile_site_key
TURNSTILE_SECRET_KEY=your_turnstile_secret_key

# Signup Email OTP (Gmail SMTP App Password)
GMAIL_SMTP_USER=your_store_email@gmail.com
GMAIL_SMTP_APP_PASSWORD=xxxx xxxx xxxx xxxx

# Optional: Fast Rate Limiting (Upstash Redis — falls back to MongoDB if omitted)
UPSTASH_REDIS_REST_URL=https://your-db.upstash.io
UPSTASH_REDIS_REST_TOKEN=your_upstash_rest_token
```

Seed the initial catalog (`FIRST20` coupon + admin user) and start the dev server:

```bash
npm run seed
npm run dev
```

---

## Scripts

```bash
npm run dev     # Start development server (http://localhost:3000)
npm test        # Run Vitest suite (18 files, 113 tests)
npm run lint    # Run ESLint (0 errors)
npm run build   # Build for production
```

---

<div align="center">
  Built by <a href="https://github.com/Harshit872"><strong>Harshit</strong></a> • <a href="https://ecommerce-store-yw8r.vercel.app"><strong>ecommerce-store-yw8r.vercel.app</strong></a>
</div>