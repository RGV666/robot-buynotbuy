# Robot Fear & Greed Dashboard

Static dashboard for tracking public-signal sentiment and buyer-interest pressure around humanoid and quadruped robots.

Open `index.html` in a browser for a static preview. For the most reliable live feed path, run the included dependency-free local server:

```powershell
node server.mjs
```

Then open `http://127.0.0.1:8787/`. The local server serves the app and provides same-origin proxy routes for GDELT and optional market-proxy requests. If a feed is blocked or unavailable, the app falls back to neutral offline sample rows and marks the state clearly.

## Signals

- News Tone: title sentiment plus GDELT tone when available.
- Coverage Momentum: recent article volume versus the prior period.
- Buyer Intent: orders, pilots, RFQs, deployment, procurement, pricing, and customer terms.
- Market Proxy: optional robotics ETF and related public-equity momentum when browser access is allowed.
- Product Availability: launch, shipping, distributor, inventory, production, and lead-time terms.
- Event Risk: safety, regulation, lawsuits, bans, delays, recalls, and macro risk drag.

## Important Boundary

This is not a verified purchase ledger. Actual robot orders, deposits, cancellations, distributor inventory, and RFQ volume are usually private. The index is a confluence layer over public signals until stronger source feeds are connected.
