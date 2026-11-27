# DevSpot Official Submission Package — Mandate

> **Copy-paste ready fields for the DevSpot Hackathon Submission Portal**  
> **Event:** True Markets: Call for Builders  
> **Portal URL:** https://truemarkets.devspot.app/  
> **Prize Target:** 1st Place ($1,000 USD Cash + 1:1 with True Markets CEO + Investor Intros)

---

## 1. Basic Project Information

### Project Name
`Mandate`

### Tagline / One-Liner (Max 120 chars)
`Autonomous AI trading agents for tokenized U.S. stocks & crypto — locked inside your cryptographic guardrails.`

### Short Description (Max 280 chars)
`Give an AI agent a wallet. Keep the cryptographic leash. Mandate pairs autonomous natural-language portfolio strategies across 2,297+ tokenized stocks and crypto with True Markets Gateway's 2-of-2 Turnkey P-256 signing to mathematically block rogue AI attacks and enforce human co-signing.`

### Submission Links
- **Live Application URL:** `https://mandate-truemarkets.vercel.app` *(or custom domain)*
- **Public GitHub Repository:** `https://github.com/akuraposo/mandate`
- **Demo Video (<= 3 min):** `https://youtu.be/your-demo-video-id` *(Runtime: 2:25)*

---

## 2. Problem Statement

Every investor and developer wants an AI agent capable of executing plain-English strategies across the modern financial spectrum:
> *"Split $20 across Nvidia (NVDAX), Apple (AAPLX), and Solana (SOL), block memecoins, cap single trades at $25, and keep 20% in USDC."*

Yet today, real capital does not flow to autonomous AI agents due to a catastrophic **AI Custody Dilemma**:
1. **Full-Key Custody (Terrifying):** Handing an AI agent an API key or private key means a single prompt injection, model hallucination, or misparsed ticker can drain 100% of the wallet.
2. **Chat-Only Copilots (Friction-Heavy):** Confining AI to text suggestions forces users back to manual trade entry across fragmented brokerages and DEXs.

Furthermore, most AI hackathon projects suffer from **"Security Theater"** — co-locating the LLM and signing keys in the same backend behind an `if` statement. If the server is compromised or the prompt overrides internal rules, funds are lost.

---

## 3. Solution Overview

**Mandate** transforms True Markets Gateway's non-custodial **2-of-2 Turnkey P-256 architecture** into a user-facing security primitive:
- **Zero-Key AI Planner (`/api/agent/plan`):** Understands natural language, queries live catalog assets and prices, and constructs unsigned transaction payloads. It has **physical zero access** to signing keys.
- **Deterministic Policy Firewall (`evaluateMandate`):** Enforces user-defined spending caps, blue-chip allowlists, default `150 bps` slippage, and memecoin bans deterministically before any signature is emitted.
- **Two-Tier Signing Boundary:**
  - **🟢 Green Lane (Autonomous ≤ $25):** Evaluated and signed by a capped autonomous signer key (`SIGNATURE_SCHEME_TK_API_P256`). Action: **`Execute Autonomous`**. Gas sponsored by True Markets.
  - **🔴 Red Lane (Rogue AI Blocked):** Prompt injections are intercepted before signing. Emits a `0x00` signature stamp. Dollars moved: `$0.00`.
  - **🟡 Yellow Lane (Human Co-Sign > $25):** The server is mathematically incapable of signing. Escalates to the user's browser device, where a non-extractable WebCrypto P-256 hardware/device key stamps the order with a live 2-minute quote timer. Action: **`Sign with Browser P-256 Key`**.

---

## 4. How True Markets Gateway API is Integrated

Mandate integrates the entire True Markets Gateway lifecycle end-to-end:

1. **Organization Authentication (`POST /v1/auth/api-key/token`):**
   - Implements automated ES256 signing (P-256 + SHA-256 over `{key_id}.{timestamp}`) to mint 1-hour scoped Bearer tokens. Tokens are auto-refreshed server-side with zero user friction.
2. **Live Catalog Grounding (`GET /v1/gateway/assets`):**
   - Connects to the public catalog of **2,297+ live assets** across tokenized U.S. stocks (`NVDAX`, `AAPLX`, `SPYX`, `TSLAX`), crypto (`SOL`, `BTC`, `ETH`), and stablecoins (`USDC`). Tickers are grounded directly against the API so the AI never trades fake symbols.
3. **Live Price Feeds (`GET /v1/defi/market/prices`):**
   - Powers unauthenticated live pricing and candle data for both tokenized stocks and crypto, ensuring Preview Mode never fails even without active credentials.
4. **Pre-Trade Quoting (`POST /v1/gateway/quotes`):**
   - Generates live RFQ quotes for order notionals, estimated quantity, and execution pricing.
5. **Non-Custodial Order Creation (`POST /v1/gateway/orders`):**
   - Emits orders with `TM-On-Behalf-Of: <user_id>`. Returns `order_id` and unsigned transaction `payloads[]`. Zero funds move at this stage.
6. **Dual-Key P-256 Stamping & Execution (`POST /v1/gateway/orders/{id}/execute`):**
   - Formats user ECDSA P-256 signatures into base64url Turnkey headers (`SIGNATURE_SCHEME_TK_API_P256`). True Markets' enclave co-signs and broadcasts the transaction. Gas fees are **100% sponsored by True Markets**.
7. **Settlement Polling & Ledger Audit (`GET /v1/gateway/organizations/{org}/transactions`):**
   - Polls execution status and cross-references the organization transaction ledger to display the immutable on-chain audit receipt and Solscan link.
8. **Emergency Kill-Switch & Non-Custodial Sweep (`POST /v1/gateway/orders/all/cancel` + `POST /v1/gateway/transfers`):**
   - Allows users to freeze the agent instantly, cancel all open orders, and sweep 100% of remaining funds out to their personal cold wallet. Action: **`Freeze + Sweep Funds to Self-Custody`**.

---

## 5. Key Innovations & Competitive Moat

### Category-of-1 Positioning (0 of 6 Competitors)
True Markets' Gateway homepage explicitly highlights:
> *"AI agent platforms: let an agent trade for each of your users, from that user's own wallet."*

While **4 of 6 existing hackathon submissions** built nearly identical savings jars and paycheck splitters (`Jarful`, `usetenth`, `Allot`, `Stow App`), Mandate is the **only submission** that addresses autonomous AI agents and turns True Markets' dual-key architecture into a visual security superpower.

| Competitor Comparison | Existing Submissions (Jarful, Allot, Stow, etc.) | Mandate |
| :--- | :--- | :--- |
| **Product Concept** | Paycheck splitter / Savings jar | **Autonomous AI Portfolio Agent** |
| **Asset Universe** | Static single stocks or crypto | **2,297+ Tokenized U.S. Stocks + Crypto** |
| **AI Integration** | None | **Natural Language Strategy Engine** |
| **Adversarial Safety** | None | **Rogue AI Block (0x00 Stamp / $0.00 Moved)** |
| **Human Co-Signing** | None | **Browser WebCrypto P-256 Key Signing** |
| **Key Isolation** | No isolation | **Strict Separation of Planner and Signer** |
| **Emergency Controls**| None | **Instant Kill Switch + Non-Custodial Sweep** |

---

## 6. Technical Stack

- **Frontend & Workspace:** Next.js 15 (App Router), React 19, TypeScript strict mode, Tailwind CSS v4, Lucide Icons.
- **Fintech UI/UX Craft:** Custom Obsidian & Emerald institutional theme (`#090B10`), tabular-nums typography, live animated budget exposure bars, and responsive 3-column layout.
- **Cryptography & Signing:**
  - Server: `node:crypto` (`createECDH("prime256v1")`, `sign("sha256")`) implementing True Markets' zero-dependency Turnkey `SIGNATURE_SCHEME_TK_API_P256` X-Stamp.
  - Browser Client: WebCrypto API (`crypto.subtle`) generating non-extractable P-256 keys, signing trade payloads locally, and converting to ASN.1 DER hex.
  - Verification: In-browser `crypto.subtle.verify` allowing judges to verify DER signatures with 1 click.
- **AI Intent Engine:** Hybrid architecture with structured-output LLM planner grounded against True Markets catalog, backed by a deterministic `<400ms` fallback parser for 100% uptime.

---

## 7. Official Judging Criteria Highlights (DevSpot Rules §10)

### 1. Technical Implementation (20%)
- Implements strict physical key isolation: `/api/agent/plan` has zero signer keys.
- Complete 2-of-2 Turnkey P-256 non-custodial signing lifecycle with ASN.1 DER encoding.
- Robust deterministic policy engine checking per-trade caps, daily spend, asset class allowlists, and slippage (`150 bps`).
- Fully operational Solana mainnet execution verified on Solscan (Tx: `585tzh1vBvj5iH2VLPW8XY7Y1coDsz7bQTHL9W967c9AyJnQU7FhZqhUJALU6bf6VYDZJ1dAodLK9Mrayoe4JgvB`, Order ID: `8bd492f7-2e62-4925-834f-b871cca26125`).

### 2. Creativity and Originality (20%)
- Zero overlap with the crowded savings-jar / paycheck-splitter category.
- First project to turn True Markets' dual-key infrastructure into a visible anti-rogue AI firewall.
- Innovative interactive budget preview bar showing which prompts flip between 🟢 Auto, 🟡 Co-Sign, and 🔴 Blocked in real time.

### 3. Design and User Experience (15%)
- Institutional-grade Obsidian and Emerald interface inspired by Mercury, Linear, and Perplexity Finance.
- Zero-login instant start: judges can interact with live assets and simulated balances immediately without wallet friction.
- Live animated signing seal and 2-minute quote countdown bar for co-signed orders.

### 4. Quality of Integration with Sponsor Technologies (20%)
- Exercises 9 distinct True Markets Gateway endpoints (auth, assets, prices, quotes, orders, execute, cancel, transfers, transactions).
- Seamless dual-mode architecture (Live Solana Mainnet Mode + Zero-Login Preview Mode).
- Gas fees fully sponsored by True Markets on Solana.

### 5. Completeness of Submission (10%)
- 100% functional live web application deployed on Vercel (`regions: ["sin1"]`).
- Clean, open-source GitHub repository with strict TypeScript typing and zero compile warnings.
- Comprehensive verification guide with instructions for running `npm run live:spike -- trade SOL 2` and sweeping funds.

### 6. Demo Quality (15%)
- Unforgettable 10-second opening hook: simulating a rogue AI prompt injection and proving mathematical `$0.00` fund interception.
- Crisp 2:20 high-fidelity video covering all three policy lanes, WebCrypto hardware signing, in-browser cryptographic verification, and the live Solana mainnet Solscan settlement receipt.

---

## 8. Verification & Instructions for Judges

### Path A: Zero-Login Interactive Preview Mode (Recommended — 10 Seconds)
1. Open the Live Demo URL: `https://mandate-truemarkets.vercel.app`.
2. Notice the live catalog badge: `2,297+ Live Assets` (fetched directly from True Markets Gateway).
3. Click the 3 signature demo scenario pills in the center column:
   - Click **`[🔴 Simulate Rogue AI Attack]`** → Watch the policy firewall intercept the attack, displaying `0x00` signature stamp and `$0.00` funds moved.
   - Click **`[🟢 Auto-Split $20]`** → See real Gateway quotes across `NVDAX`, `AAPLX`, and `SOL`, followed by autonomous P-256 stamping via **`Execute Autonomous`**. Inspect via **`Turnkey X-Stamp & DER Signature Inspector`**.
   - Click **`[🟡 Escalate $60 Co-Sign]`** → Watch the 2-minute quote countdown bar, click **`[Sign with Browser P-256 Key]`**, and click **`[Verify Signature Cryptographically]`** to verify the signature in your browser.

### Path B: Inspect Real Mainnet Proof & Live Settlement
1. Click the **"Verified Mainnet Proof"** button in the top navigation bar.
2. View the confirmed on-chain Solana mainnet settlement record:
   - **Order ID:** `8bd492f7-2e62-4925-834f-b871cca26125`
   - **Trade:** `$2.00 USDC → 0.0273131 SOL`
   - **Network:** `Solana Mainnet-Beta`
3. Click **"View on Solscan"** to view the live confirmed transaction receipt:  
   [`https://solscan.io/tx/585tzh1vBvj5iH2VLPW8XY7Y1coDsz7bQTHL9W967c9AyJnQU7FhZqhUJALU6bf6VYDZJ1dAodLK9Mrayoe4JgvB`](https://solscan.io/tx/585tzh1vBvj5iH2VLPW8XY7Y1coDsz7bQTHL9W967c9AyJnQU7FhZqhUJALU6bf6VYDZJ1dAodLK9Mrayoe4JgvB)
4. Or execute an additional live trade by entering your PIN in the Live Trade panel directly inside the drawer.

### Path C: Run Live Mainnet Spike CLI Locally
1. Clone the repository and run `npm install`.
2. Add your True Markets API credentials to `.env.local`.
3. Initialize the demo user:
   ```bash
   npm run live:spike -- init mandate_demo_user_1
   ```
4. Fund the wallet with `$2–$5 USDC` on Solana.
5. Check balance and execute a live $2.00 trade:
   ```bash
   npm run live:spike -- balance
   npm run live:spike -- trade SOL 2
   ```
6. Sweep 100% of funds back to your personal cold wallet:
   ```bash
   npm run live:spike -- withdraw <YOUR_SOLANA_WALLET_ADDRESS> all
   ```
   *(Or click **`Freeze + Sweep Funds to Self-Custody`** in the UI Emergency Freeze modal).*
