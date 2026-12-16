<div align="center">
  <img src="./app/icon.png" alt="ATELIER Logo" width="72" height="72" />
  <h1>ATELIER — Fashion &amp; Apparel E-Commerce</h1>
  <p>
    Full-stack Indian D2C fashion storefront built with Next.js 16 (App Router), ES6+ JavaScript, MongoDB/Mongoose, NextAuth v5, Razorpay, and Groq AI.
  </p>
  <p>
    <a href="https://ecommerce-store-yw8r.vercel.app"><strong>Live Storefront</strong></a>
    &nbsp;•&nbsp;
    <a href="https://github.com/Harshit872/ecommerce-store"><strong>GitHub</strong></a>
    &nbsp;•&nbsp;
    <a href="#getting-started"><strong>Local Setup</strong></a>
  </p>
</div>

---

## Key Features

- **Live Variant Inventory & 10-Min Checkout Locks:** Tracks per-`Size × Color` SKU stock in MongoDB (`lib/inventory.js`, `lib/checkout.js`) with atomic 10-minute `InventoryLock` holds, lazy expiration, and a live `/checkout` countdown timer.
- **Server-Authoritative INR Pricing:** Computes all rupee/paise totals strictly on the server (`lib/pricing.js`) — 12% GST-inclusive breakdown, free shipping on post-discount subtotals `>= ₹999` (`₹79` below), and atomic promo coupons (`FIRST20`).
- **Razorpay + COD Checkout & Webhooks:** Supports Razorpay Checkout (integer paise) and Cash on Delivery (`COD`). Verifies raw-body HMAC SHA-256 webhooks (`crypto.timingSafeEqual`) with `x-razorpay-event-id` idempotency, pending order reuse/supersession, and automatic late-capture refunds (`lib/orderConfirmation.js`).
- **Persistent Guest Cart & Merge:** Guest bags persist in `localStorage` (`CartProvider.jsx`, `lib/cartClient.js`) and merge once into MongoDB `Cart` on sign-in, clamped to live available stock.
- **Order Tracking & Admin Console (`/admin`):** Authenticated `/orders` history, rate-limited guest lookup (`POST /api/orders/lookup`) with PII masking, and Edge/Node RBAC-protected `/admin` KPIs, low-stock alerts (`<= 5`), variant matrix CRUD, coupons, and `Placed → Packed → Shipped → Delivered` fulfillment.
- **Actionable Groq AI Assistant:** Floating `Atelier Assistant` (`POST /api/chat`, `lib/groqChat.js`, `lib/chatTools.js`) with 4 whitelisted read/cart tools, inline product cards, disambiguation pills, silent `ADD_TO_CART`, and per-account MongoDB chat history.
- **Distributed Rate Limiting:** MongoDB TTL `RateLimitBucket` (`lib/rateLimit.js`) protects `/api/chat`, `/api/orders/lookup`, `/api/checkout/lock`, and `/api/orders`.

## Tech Stack

- **Framework & UI:** Next.js 16 (App Router, Turbopack), React 19, ES6+ JavaScript (`.js`/`.jsx` + `jsconfig.json`), Tailwind CSS v4, Lucide icons
- **Backend & Data:** Next.js Route Handlers, `proxy.js` Edge/Node auth boundary, MongoDB + Mongoose 9, Zod v4
- **Auth, Payments & AI:** NextAuth v5 (`Credentials` + JWT, `bcryptjs`), Razorpay Node SDK, Groq SDK (`groq-sdk`)
- **Testing:** Vitest (`99/99` tests across 17 suites), ESLint

## Getting Started

### Prerequisites

- Node.js `>= 20.19.0` and npm
- MongoDB Atlas URI (replica-set enabled for transactions)
- Groq API key (`console.groq.com`) and optional Razorpay test keys

### Setup

```bash
git clone https://github.com/Harshit872/ecommerce-store.git
cd ecommerce-store
npm install
```

Create `.env.local` in the project root:

```env
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/ecommerce-store?retryWrites=true&w=majority
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=replace_with_a_random_32_char_secret

RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
RAZORPAY_KEY_SECRET=your_razorpay_key_secret
RAZORPAY_WEBHOOK_SECRET=your_razorpay_webhook_secret

GROQ_API_KEY=gsk_xxxxxxxxxxxx
```

Seed the catalog (`FIRST20` coupon + admin user) and start the dev server:

```bash
npm run seed
npm run dev
```

## Scripts

```bash
npm run dev     # Start development server (http://localhost:3000)
npm test        # Run Vitest suite (17 files, 99 tests)
npm run lint    # Run ESLint
npm run build   # Build for production
```

---

<div align="center">
  Built by <a href="https://github.com/Harshit872"><strong>Harshit</strong></a> • <a href="https://ecommerce-store-yw8r.vercel.app"><strong>ecommerce-store-yw8r.vercel.app</strong></a>
</div>
