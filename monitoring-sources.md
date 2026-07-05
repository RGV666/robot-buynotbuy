---
type: output
status: seed
created: 2026-07-05
updated: 2026-07-05
tags:
  - robots
  - sentiment
  - dashboard
---

# Robot Fear & Greed Monitoring Sources

## Live sources in v1

- GDELT DOC 2.0 API: global article search, article lists, coverage timelines, and tone timelines.
- Optional public market proxy: browser-side Yahoo chart endpoint for `BOTZ`, `ROBO`, `TSLA`, `ISRG`, and `TER`. This may be blocked by browser/CORS rules and is treated as unavailable when blocked.
- Local proxy mode: `server.mjs` exposes `/api/gdelt` and `/api/yahoo` as same-origin JSON/JSONP routes when the dashboard is served from `http://127.0.0.1:8787/`.

## Better future source feeds

- Distributor quote and RFQ logs.
- Retail and marketplace availability feeds.
- Official robot product pages and price pages.
- Robotics job posts and warehouse/manufacturing deployment announcements.
- Search trends by geography.
- Social/community sentiment with bot and spam filtering.
- Tender/procurement portals.

## Scoring rule

The confluence score is a weighted average of available signal categories. If a category is unavailable, its weight is redistributed across available categories rather than silently using invented data.

Weights:

| Signal | Weight |
|---|---:|
| News Tone | 25% |
| Coverage Momentum | 20% |
| Buyer Intent | 20% |
| Market Proxy | 15% |
| Product Availability | 10% |
| Event Risk | 10% |

## Caveat

Scores should be treated as a directional market-sentiment screen. They should not be used as evidence of confirmed sales, purchase orders, robot shipments, or company financial performance without direct source verification.
