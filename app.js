const GDELT_ENDPOINT = "https://api.gdeltproject.org/api/v2/doc/doc";

const TIME_WINDOWS = {
  "1D": "1day",
  "7D": "1week",
  "30D": "1month"
};

const CATEGORY_QUERIES = {
  humanoids: [
    '"humanoid robot"',
    '"humanoid robots"',
    '"Tesla Optimus"',
    '"Figure AI"',
    '"Agility Robotics"',
    '"Apptronik Apollo"',
    '"Unitree G1"',
    '"Unitree R1"',
    '"UBTECH Walker"',
    '"Fourier GR-1"',
    '"1X NEO"',
    '"Sanctuary AI Phoenix"',
    '"XPENG Iron"'
  ],
  quadrupeds: [
    '"quadruped robot"',
    '"quadruped robots"',
    '"robot dog"',
    '"Unitree Go2"',
    '"Unitree B2"',
    '"Boston Dynamics Spot"',
    '"ANYmal robot"',
    '"Deep Robotics"',
    '"Ghost Robotics"',
    '"MagicDog"'
  ]
};

const SIGNAL_DEFS = [
  {
    key: "newsTone",
    label: "News Tone",
    note: "Sentiment of current coverage",
    weight: 25,
    icon: "news"
  },
  {
    key: "coverageMomentum",
    label: "Coverage Momentum",
    note: "Recent volume versus prior period",
    weight: 20,
    icon: "trend"
  },
  {
    key: "buyerIntent",
    label: "Buyer Intent",
    note: "Orders, pilots, RFQs, search-like demand",
    weight: 20,
    icon: "buyers"
  },
  {
    key: "marketProxy",
    label: "Market Proxy",
    note: "Robotics ETF and related equities",
    weight: 15,
    icon: "market"
  },
  {
    key: "availability",
    label: "Product Availability",
    note: "Launch, shipping, distributor, inventory terms",
    weight: 10,
    icon: "box"
  },
  {
    key: "eventRisk",
    label: "Event Risk",
    note: "Policy, safety, delay, lawsuit, recall drag",
    weight: 10,
    icon: "risk"
  }
];

const POSITIVE_TERMS = [
  "adopt", "adoption", "available", "award", "backlog", "boost", "breakthrough",
  "contract", "customer", "deal", "deploy", "deployment", "demand", "expands",
  "funding", "growth", "launch", "order", "partnership", "pilot", "production",
  "raise", "raises", "rollout", "sales", "scale", "shipping", "sold", "surge"
];

const NEGATIVE_TERMS = [
  "accident", "ban", "concern", "creepy", "crash", "delay", "delayed", "fear",
  "halt", "injury", "lawsuit", "probe", "recall", "risk", "safety", "scrutiny",
  "slows", "threat", "warning", "weak", "war", "weapon"
];

const BUYER_TERMS = [
  "buy", "buyer", "customer", "customers", "deal", "deploy", "deployment",
  "distributor", "fleet", "lease", "order", "pilot", "preorder", "pricing",
  "procurement", "purchase", "rfq", "sales", "subscription", "warehouse"
];

const AVAILABILITY_TERMS = [
  "available", "backorder", "catalog", "dealer", "delivery", "distributor",
  "inventory", "launch", "lead time", "model", "preorder", "price", "pricing",
  "production", "release", "retail", "ship", "shipping", "stock", "warehouse"
];

const RISK_TERMS = [
  "accident", "ban", "compliance", "delay", "delayed", "export control",
  "injury", "lawsuit", "policy", "privacy", "probe", "recall", "regulation",
  "risk", "safety", "scrutiny", "security", "tariff", "weapon"
];

const MARKET_TICKERS = ["BOTZ", "ROBO", "TSLA", "ISRG", "TER"];

const state = {
  window: "7D",
  segment: "global",
  categories: {
    humanoids: null,
    quadrupeds: null
  },
  market: { available: false, score: null, label: "Unavailable", tickers: [] },
  lastUpdated: null,
  errors: [],
  loading: false
};

const els = {
  body: document.body,
  snapshotLabel: document.getElementById("snapshotLabel"),
  liveState: document.getElementById("liveState"),
  liveStateText: document.getElementById("liveStateText"),
  refreshButton: document.getElementById("refreshButton"),
  copyButton: document.getElementById("copyButton"),
  signalList: document.getElementById("signalList"),
  gaugeRing: document.getElementById("gaugeRing"),
  mainScore: document.getElementById("mainScore"),
  mainState: document.getElementById("mainState"),
  mainCaption: document.getElementById("mainCaption"),
  confidenceLabel: document.getElementById("confidenceLabel"),
  confidenceScore: document.getElementById("confidenceScore"),
  confidenceBars: document.getElementById("confidenceBars"),
  sourceRows: document.getElementById("sourceRows"),
  sourceSubhead: document.getElementById("sourceSubhead"),
  signalFilter: document.getElementById("signalFilter"),
  toast: document.getElementById("toast")
};

document.addEventListener("DOMContentLoaded", init);

function init() {
  buildConfidenceBars();
  bindControls();
  refreshDashboard();
}

function bindControls() {
  document.querySelectorAll("[data-window]").forEach((button) => {
    button.addEventListener("click", () => {
      state.window = button.dataset.window;
      setActive("[data-window]", button);
      refreshDashboard();
    });
  });

  document.querySelectorAll("[data-segment]").forEach((button) => {
    button.addEventListener("click", () => {
      state.segment = button.dataset.segment;
      setActive("[data-segment]", button);
      render();
    });
  });

  els.refreshButton.addEventListener("click", refreshDashboard);
  els.signalFilter.addEventListener("change", renderSourceRows);

  els.copyButton.addEventListener("click", async () => {
    const snapshot = buildSnapshot();
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      showToast("Snapshot JSON copied.");
    } catch (error) {
      showToast("Clipboard blocked by this browser.");
    }
  });
}

function setActive(selector, activeButton) {
  document.querySelectorAll(selector).forEach((button) => {
    button.classList.toggle("active", button === activeButton);
  });
}

async function refreshDashboard() {
  state.loading = true;
  state.errors = [];
  setLoading(true);
  setLiveState("loading", "Fetching live feeds");

  const [marketResult, humanoidResult, quadrupedResult] = await Promise.allSettled([
    fetchMarketProxy(),
    fetchCategoryRaw("humanoids"),
    fetchCategoryRaw("quadrupeds")
  ]);

  state.market = marketResult.status === "fulfilled"
    ? marketResult.value
    : { available: false, score: null, label: "Market proxy unavailable", tickers: [] };

  if (marketResult.status === "rejected") {
    state.errors.push(marketResult.reason.message || "Market proxy failed");
  }

  const humanoidRaw = normalizeSettledRaw(humanoidResult, "humanoids");
  const quadrupedRaw = normalizeSettledRaw(quadrupedResult, "quadrupeds");

  state.categories.humanoids = buildCategoryScore(humanoidRaw, state.market);
  state.categories.quadrupeds = buildCategoryScore(quadrupedRaw, state.market);
  state.lastUpdated = new Date();
  state.loading = false;

  render();
  setLoading(false);
}

function normalizeSettledRaw(result, key) {
  if (result.status === "fulfilled") {
    return result.value;
  }

  state.errors.push(result.reason.message || `${key} feed failed`);
  return offlineRaw(key, result.reason.message || "Feed failed");
}

async function fetchCategoryRaw(key) {
  const query = `(${CATEGORY_QUERIES[key].join(" OR ")})`;
  const timespan = TIME_WINDOWS[state.window] || "1week";

  const [articleResult, volumeResult, toneResult] = await Promise.allSettled([
    fetchGdelt(query, "artlist", { maxrecords: "75", sort: "datedesc", timespan }),
    fetchGdelt(query, "timelinevolraw", { timespan }),
    fetchGdelt(query, "timelinetone", { timespan })
  ]);

  const errors = [];
  const articles = articleResult.status === "fulfilled"
    ? normalizeArticles(articleResult.value, key)
    : [];
  const volumePoints = volumeResult.status === "fulfilled"
    ? extractTimelinePoints(volumeResult.value)
    : [];
  const gdeltTone = toneResult.status === "fulfilled"
    ? extractToneValue(toneResult.value)
    : null;

  if (articleResult.status === "rejected") {
    errors.push(`article feed: ${articleResult.reason.message}`);
  }
  if (volumeResult.status === "rejected") {
    errors.push(`volume feed: ${volumeResult.reason.message}`);
  }
  if (toneResult.status === "rejected") {
    errors.push(`tone feed: ${toneResult.reason.message}`);
  }

  if (!articles.length && !volumePoints.length) {
    return offlineRaw(key, errors.join("; ") || "No live articles returned");
  }

  return {
    key,
    live: true,
    articles,
    volumePoints,
    gdeltTone,
    errors
  };
}

function buildGdeltUrl(query, mode, params) {
  const search = new URLSearchParams({
    query,
    mode,
    format: "json"
  });

  Object.entries(params || {}).forEach(([key, value]) => search.set(key, value));
  return `${GDELT_ENDPOINT}?${search.toString()}`;
}

function buildProxyUrl(provider, params) {
  const search = new URLSearchParams(params);
  return `/api/${provider}?${search.toString()}`;
}

async function fetchGdelt(query, mode, params) {
  const directUrl = buildGdeltUrl(query, mode, params);
  const proxyUrl = buildProxyUrl("gdelt", {
    query,
    mode,
    format: "json",
    ...params
  });

  return fetchJsonFromCandidates(localProxyPreferred() ? [proxyUrl, directUrl] : [directUrl]);
}

async function fetchYahooChart(ticker) {
  const directUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=1mo&interval=1d`;
  const proxyUrl = buildProxyUrl("yahoo", {
    ticker,
    range: "1mo",
    interval: "1d"
  });

  return fetchJsonFromCandidates(localProxyPreferred() ? [proxyUrl, directUrl] : [directUrl]);
}

async function fetchJsonFromCandidates(urls) {
  let lastError = null;
  for (const url of urls) {
    try {
      return await fetchJson(url);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("No data endpoint available");
}

function localProxyPreferred() {
  return ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
}

async function fetchJson(url, timeoutMs = 12000) {
  if (typeof window.fetch === "function") {
    return fetchJsonWithFetch(url, timeoutMs);
  }

  if (typeof window.XMLHttpRequest === "function") {
    return fetchJsonWithXhr(url, timeoutMs);
  }

  if (canUseScriptRequest(url)) {
    return fetchJsonWithScript(url, timeoutMs);
  }

  throw new Error("This browser does not expose HTTP request APIs");
}

async function fetchJsonWithFetch(url, timeoutMs) {
  let timeout = null;
  let controller = null;
  const options = { cache: "no-store" };

  if (typeof window.AbortController === "function") {
    controller = new AbortController();
    options.signal = controller.signal;
    timeout = setTimeout(() => controller.abort(), timeoutMs);
  }

  try {
    const responsePromise = window.fetch(url, options);
    const response = controller
      ? await responsePromise
      : await withTimeout(responsePromise, timeoutMs, "Request timed out");
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

function fetchJsonWithXhr(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const xhr = new window.XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.responseType = "json";
    xhr.timeout = timeoutMs;
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`HTTP ${xhr.status}`));
        return;
      }

      if (xhr.response) {
        resolve(xhr.response);
        return;
      }

      try {
        resolve(JSON.parse(xhr.responseText));
      } catch (error) {
        reject(new Error("Invalid JSON response"));
      }
    };
    xhr.onerror = () => reject(new Error("Network request failed"));
    xhr.ontimeout = () => reject(new Error("Request timed out"));
    xhr.send();
  });
}

function fetchJsonWithScript(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const callbackName = `__robotFearJsonp_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const script = document.createElement("script");
    const target = new URL(url, window.location.href);
    target.searchParams.set("callback", callbackName);

    const cleanup = () => {
      delete window[callbackName];
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
      clearTimeout(timeout);
    };

    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Request timed out"));
    }, timeoutMs);

    window[callbackName] = (payload) => {
      cleanup();
      resolve(payload);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error("Script request failed"));
    };

    script.src = target.toString();
    document.head.appendChild(script);
  });
}

function canUseScriptRequest(url) {
  try {
    const parsed = new URL(url, window.location.href);
    return parsed.origin === window.location.origin && parsed.pathname.startsWith("/api/");
  } catch (error) {
    return false;
  }
}

function withTimeout(promise, timeoutMs, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), timeoutMs);
    })
  ]);
}

async function fetchMarketProxy() {
  const results = await Promise.allSettled(MARKET_TICKERS.map(fetchTickerMomentum));
  const tickers = results
    .filter((result) => result.status === "fulfilled" && result.value)
    .map((result) => result.value);

  if (!tickers.length) {
    return {
      available: false,
      score: null,
      label: "Unavailable",
      tickers: []
    };
  }

  const avgChange = average(tickers.map((item) => item.changePct));
  const score = clamp(50 + avgChange * 3.2, 15, 85);

  return {
    available: true,
    score: Math.round(score),
    label: `${formatSigned(avgChange, 1)}% 1M proxy`,
    tickers
  };
}

async function fetchTickerMomentum(ticker) {
  const json = await fetchYahooChart(ticker);
  const result = json.chart && json.chart.result && json.chart.result[0];
  const closes = result && result.indicators && result.indicators.quote && result.indicators.quote[0].close;
  const clean = Array.isArray(closes) ? closes.filter((value) => Number.isFinite(value)) : [];

  if (clean.length < 2) {
    return null;
  }

  const first = clean[0];
  const last = clean[clean.length - 1];
  return {
    ticker,
    changePct: ((last - first) / first) * 100
  };
}

function normalizeArticles(payload, segment) {
  const articles = Array.isArray(payload && payload.articles) ? payload.articles : [];
  return articles
    .map((article) => {
      const title = String(article.title || "Untitled signal").trim();
      const date = parseGdeltDate(article.seendate || article.date || article.datetime);
      const sentiment = titleSentiment(title);
      const signal = detectSignal(title);

      return {
        id: `${segment}-${article.url || title}`,
        segment,
        title,
        url: article.url || "",
        domain: article.domain || article.source || hostFromUrl(article.url) || "GDELT",
        country: article.sourcecountry || article.country || "Global",
        language: article.language || "",
        date,
        sentiment,
        signal,
        sample: false
      };
    })
    .filter((article) => article.title);
}

function parseGdeltDate(value) {
  if (!value) {
    return new Date();
  }

  const text = String(value);
  if (/^\d{14}$/.test(text)) {
    const iso = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}T${text.slice(8, 10)}:${text.slice(10, 12)}:${text.slice(12, 14)}Z`;
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function extractTimelinePoints(payload) {
  const points = [];

  function walk(value) {
    if (!value) {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }

    if (typeof value === "object") {
      if (Array.isArray(value.data)) {
        value.data.forEach(walk);
      }

      const rawValue = value.value ?? value.Volume ?? value.volume ?? value.tone ?? value.averageTone;
      if (rawValue !== undefined) {
        const numeric = Number(rawValue);
        if (Number.isFinite(numeric)) {
          points.push({
            date: value.date || value.datetime || value.timestamp || "",
            value: numeric
          });
        }
      }

      Object.keys(value).forEach((key) => {
        if (key !== "data") {
          const child = value[key];
          if (Array.isArray(child)) {
            walk(child);
          }
        }
      });
    }
  }

  walk(payload && (payload.timeline || payload.timelinevol || payload));

  return points
    .filter((point) => Number.isFinite(point.value))
    .slice(-96);
}

function extractToneValue(payload) {
  const tonePoints = [];

  function walk(value, seriesName) {
    if (!value) {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach((item) => walk(item, seriesName));
      return;
    }

    if (typeof value !== "object") {
      return;
    }

    const currentName = String(value.series || value.name || value.label || seriesName || "").toLowerCase();
    if (Array.isArray(value.data)) {
      value.data.forEach((item) => walk(item, currentName));
    }

    const rawValue = value.value ?? value.tone ?? value.averageTone;
    const looksLikeTone = currentName.includes("tone") || value.tone !== undefined || value.averageTone !== undefined;
    if (looksLikeTone && rawValue !== undefined) {
      const numeric = Number(rawValue);
      if (Number.isFinite(numeric)) {
        tonePoints.push(numeric);
      }
    }
  }

  walk(payload && (payload.timeline || payload));
  if (!tonePoints.length) {
    return null;
  }

  return average(tonePoints.slice(-24));
}

function buildCategoryScore(raw, market) {
  if (!raw.live) {
    return buildOfflineCategory(raw);
  }

  const titleScores = raw.articles.map((article) => article.sentiment.score);
  const newsTitleScore = titleScores.length ? average(titleScores) : 50;
  const gdeltToneScore = raw.gdeltTone === null ? null : clamp(50 + raw.gdeltTone * 5, 0, 100);
  const newsTone = gdeltToneScore === null ? newsTitleScore : average([newsTitleScore, gdeltToneScore]);
  const coverageMomentum = momentumScore(raw.volumePoints, raw.articles.length);
  const buyerIntent = keywordSignalScore(raw.articles, BUYER_TERMS, 38, 94);
  const availability = keywordSignalScore(raw.articles, AVAILABILITY_TERMS, 38, 90);
  const eventRisk = eventRiskScore(raw.articles);

  const signals = mapSignals({
    newsTone,
    coverageMomentum,
    buyerIntent,
    marketProxy: market.available ? market.score : null,
    availability,
    eventRisk
  }, {
    marketProxy: market.available ? market.label : "Unavailable"
  });

  const score = weightedAverage(signals);
  const trend = trendFromVolume(raw.volumePoints, score);
  const confidence = confidenceScore(raw, market.available);

  return {
    key: raw.key,
    live: true,
    score,
    state: classifyScore(score).label,
    color: classifyScore(score).color,
    signals,
    articles: raw.articles,
    trend,
    delta: trendDelta(raw.volumePoints),
    confidence,
    tone: Math.round(newsTone),
    errors: raw.errors
  };
}

function buildOfflineCategory(raw) {
  const signals = mapSignals({
    newsTone: 50,
    coverageMomentum: 50,
    buyerIntent: 50,
    marketProxy: null,
    availability: 50,
    eventRisk: 50
  }, {
    marketProxy: "Unavailable"
  });

  const articles = offlineArticles(raw.key, raw.reason);
  return {
    key: raw.key,
    live: false,
    score: 50,
    state: "Neutral",
    color: "var(--amber)",
    signals,
    articles,
    trend: [49, 50, 50, 51, 50, 50, 50],
    delta: 0,
    confidence: 2,
    tone: 50,
    errors: raw.reason ? [raw.reason] : []
  };
}

function mapSignals(values, notes) {
  return SIGNAL_DEFS.map((def) => {
    const score = values[def.key];
    const available = Number.isFinite(score);
    return {
      ...def,
      score: available ? Math.round(score) : null,
      available,
      note: notes && notes[def.key] ? notes[def.key] : def.note
    };
  });
}

function weightedAverage(signals) {
  const available = signals.filter((signal) => signal.available);
  const weightSum = available.reduce((sum, signal) => sum + signal.weight, 0);
  if (!available.length || !weightSum) {
    return 50;
  }

  const raw = available.reduce((sum, signal) => sum + signal.score * signal.weight, 0) / weightSum;
  return Math.round(clamp(raw, 0, 100));
}

function momentumScore(points, articleCount) {
  const values = points.map((point) => point.value).filter(Number.isFinite);
  if (values.length >= 6) {
    const third = Math.max(2, Math.floor(values.length / 3));
    const latest = average(values.slice(-third));
    const prior = average(values.slice(-third * 2, -third));
    const delta = (latest - prior) / Math.max(Math.abs(prior), 0.01);
    return clamp(50 + delta * 100, 12, 88);
  }

  return clamp(40 + articleCount * 0.85, 35, 78);
}

function keywordSignalScore(articles, terms, floor, ceiling) {
  if (!articles.length) {
    return 50;
  }

  const matches = articles.reduce((sum, article) => {
    return sum + Math.min(3, countTerms(article.title, terms));
  }, 0);
  const ratio = matches / Math.max(articles.length, 1);
  return clamp(floor + ratio * 68, floor, ceiling);
}

function eventRiskScore(articles) {
  if (!articles.length) {
    return 50;
  }

  const matches = articles.reduce((sum, article) => {
    return sum + Math.min(3, countTerms(article.title, RISK_TERMS));
  }, 0);
  const ratio = matches / Math.max(articles.length, 1);
  return clamp(72 - ratio * 85, 12, 78);
}

function titleSentiment(title) {
  const positive = countTerms(title, POSITIVE_TERMS);
  const negative = countTerms(title, NEGATIVE_TERMS);
  const total = positive + negative;
  const score = total ? 50 + ((positive - negative) / total) * 34 : 50;
  const label = score > 58 ? "Positive" : score < 42 ? "Negative" : "Neutral";
  return {
    score: Math.round(clamp(score, 0, 100)),
    label,
    className: label.toLowerCase()
  };
}

function detectSignal(title) {
  const lower = title.toLowerCase();
  if (matchesAny(lower, RISK_TERMS)) {
    return { label: "Event risk", className: "negative", filter: "risk" };
  }
  if (matchesAny(lower, BUYER_TERMS)) {
    return { label: "Buyer intent", className: "positive", filter: "buyer" };
  }
  if (matchesAny(lower, AVAILABILITY_TERMS)) {
    return { label: "Availability", className: "positive", filter: "availability" };
  }
  return { label: "Coverage", className: "neutral", filter: "coverage" };
}

function countTerms(text, terms) {
  const lower = String(text || "").toLowerCase();
  return terms.reduce((sum, term) => sum + (termMatches(lower, term) ? 1 : 0), 0);
}

function matchesAny(lower, terms) {
  return terms.some((term) => termMatches(lower, term));
}

function termMatches(lower, term) {
  const escaped = String(term).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = `(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`;
  return new RegExp(pattern).test(lower);
}

function confidenceScore(raw, marketAvailable) {
  let score = raw.live ? 3 : 1;
  score += Math.min(3, Math.floor(raw.articles.length / 12));
  if (raw.volumePoints.length >= 6) {
    score += 1;
  }
  if (raw.gdeltTone !== null) {
    score += 1;
  }
  if (marketAvailable) {
    score += 1;
  }
  return clamp(Math.round(score), 1, 10);
}

function trendFromVolume(points, score) {
  const values = points.map((point) => point.value).filter(Number.isFinite).slice(-12);
  if (values.length >= 2) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (max !== min) {
      return values.map((value) => Math.round(28 + ((value - min) / (max - min)) * 54));
    }
  }

  return [score - 8, score - 5, score - 2, score - 3, score + 1, score + 2, score].map((value) => clamp(Math.round(value), 10, 90));
}

function trendDelta(points) {
  const values = points.map((point) => point.value).filter(Number.isFinite);
  if (values.length < 4) {
    return 0;
  }

  const half = Math.max(2, Math.floor(values.length / 2));
  const latest = average(values.slice(-half));
  const prior = average(values.slice(-half * 2, -half));
  if (!Number.isFinite(prior) || prior === 0) {
    return 0;
  }
  return Math.round(((latest - prior) / Math.abs(prior)) * 100);
}

function offlineRaw(key, reason) {
  return {
    key,
    live: false,
    articles: [],
    volumePoints: [],
    gdeltTone: null,
    reason
  };
}

function offlineArticles(segment, reason) {
  const date = new Date();
  const label = segment === "humanoids" ? "humanoid" : "quadruped";
  return [
    {
      id: `${segment}-offline-1`,
      segment,
      title: `Offline sample: ${label} buyer-intent signals would appear here`,
      url: "",
      domain: "local sample",
      country: "Offline",
      date,
      sentiment: { score: 50, label: "Neutral", className: "neutral" },
      signal: { label: "Buyer intent", className: "neutral", filter: "buyer" },
      sample: true,
      reason
    },
    {
      id: `${segment}-offline-2`,
      segment,
      title: `Offline sample: ${label} product availability signals would appear here`,
      url: "",
      domain: "local sample",
      country: "Offline",
      date,
      sentiment: { score: 50, label: "Neutral", className: "neutral" },
      signal: { label: "Availability", className: "neutral", filter: "availability" },
      sample: true,
      reason
    }
  ];
}

function render() {
  const active = getActiveCategory();
  renderHeader();
  renderMainScore(active);
  renderSignalList(active);
  renderSplit("humanoid", state.categories.humanoids);
  renderSplit("quadruped", state.categories.quadrupeds);
  renderSourceRows();
}

function renderHeader() {
  const liveCount = [state.categories.humanoids, state.categories.quadrupeds].filter((category) => category && category.live).length;
  const articleCount = getAllArticles().filter((article) => !article.sample).length;

  if (state.loading) {
    els.snapshotLabel.textContent = "Fetching live public signals";
  } else if (state.lastUpdated) {
    els.snapshotLabel.textContent = `Last updated ${formatDateTime(state.lastUpdated)} UTC | ${articleCount} live articles`;
  }

  if (state.loading) {
    setLiveState("loading", "Fetching live feeds");
  } else if (liveCount) {
    setLiveState("live", `${liveCount}/2 live feeds`);
  } else {
    setLiveState("error", "Offline sample");
  }
}

function renderMainScore(category) {
  const cls = classifyScore(category.score);
  els.gaugeRing.style.setProperty("--score", category.score);
  els.gaugeRing.style.setProperty("--score-color", cls.color);
  els.mainScore.textContent = category.score;
  els.mainState.textContent = cls.label;
  els.mainCaption.textContent = state.segment === "global"
    ? "Humanoid and quadruped confluence"
    : `${capitalize(state.segment)} public-signal confluence`;
  els.mainState.style.color = cls.color;
  els.mainScore.style.color = cls.color;

  const confidence = category.confidence;
  els.confidenceLabel.textContent = confidence >= 8 ? "High" : confidence >= 5 ? "Medium" : "Low";
  els.confidenceScore.textContent = `${confidence} / 10`;
  Array.from(els.confidenceBars.children).forEach((bar, index) => {
    bar.classList.toggle("active", index < confidence);
  });
}

function renderSignalList(category) {
  els.signalList.innerHTML = category.signals.map((signal) => {
    const color = signal.available ? classifyScore(signal.score).color : "var(--muted-2)";
    const scoreLabel = signal.available ? signal.score : "--";
    const note = signal.available ? signal.note : `${signal.note} unavailable`;

    return `
      <div class="signal-row" style="--score-color: ${color}">
        <span class="signal-icon" aria-hidden="true">${signalIcon(signal.icon)}</span>
        <span class="signal-copy">
          <strong>${escapeHtml(signal.label)}</strong>
          <span>${escapeHtml(note)}</span>
        </span>
        <span class="weight">${signal.weight}%</span>
        <span class="impact" title="${escapeHtml(impactForSignal(signal).label)}">${impactForSignal(signal).icon}</span>
        <span class="row-score">${scoreLabel}</span>
      </div>
    `;
  }).join("");
}

function renderSplit(prefix, category) {
  if (!category) {
    return;
  }

  const scoreEl = document.getElementById(`${prefix}Score`);
  const stateEl = document.getElementById(`${prefix}State`);
  const deltaEl = document.getElementById(`${prefix}Delta`);
  const countEl = document.getElementById(`${prefix}ArticleCount`);
  const toneEl = document.getElementById(`${prefix}Tone`);
  const gauge = scoreEl.closest(".mini-gauge");
  const cls = classifyScore(category.score);

  scoreEl.textContent = category.score;
  stateEl.textContent = cls.label;
  stateEl.style.color = cls.color;
  gauge.style.setProperty("--mini-score", category.score);
  gauge.style.setProperty("--mini-color", cls.color);
  deltaEl.textContent = category.delta === 0 ? "flat" : `${formatSigned(category.delta, 0)}% vol`;
  deltaEl.style.color = category.delta < 0 ? "var(--red)" : category.delta > 0 ? "var(--green)" : "var(--muted)";
  countEl.textContent = `${category.articles.filter((article) => !article.sample).length} articles`;
  toneEl.textContent = `Tone ${category.tone}`;
  renderSparkline(document.getElementById(`${prefix}Sparkline`), category.trend);
}

function renderSourceRows() {
  const filter = els.signalFilter.value;
  let rows = getAllArticles();

  if (state.segment !== "global") {
    rows = rows.filter((article) => article.segment === state.segment);
  }

  rows = rows.filter((article) => {
    if (filter === "all") {
      return true;
    }
    if (filter === "positive" || filter === "negative") {
      return article.sentiment.className === filter;
    }
    return article.signal.filter === filter;
  });

  rows = rows
    .sort((a, b) => b.date - a.date)
    .slice(0, 18);

  els.sourceSubhead.textContent = rows.some((article) => !article.sample)
    ? "Latest robot market signals from public feeds"
    : `Offline sample rows shown: ${friendlyFeedReason()}`;

  if (!rows.length) {
    els.sourceRows.innerHTML = `<tr><td colspan="8" class="empty-row">No signals match the current filter.</td></tr>`;
    return;
  }

  els.sourceRows.innerHTML = rows.map((article) => `
    <tr>
      <td>${escapeHtml(formatTime(article.date))}</td>
      <td class="headline-cell">${escapeHtml(article.title)}</td>
      <td>${escapeHtml(segmentLabel(article.segment))}</td>
      <td><span class="signal-pill ${article.signal.className}">${escapeHtml(article.signal.label)}</span></td>
      <td>${escapeHtml(article.domain)}</td>
      <td>${escapeHtml(article.country || "Global")}</td>
      <td><span class="tone-pill ${article.sentiment.className}">${escapeHtml(article.sentiment.label)}</span></td>
      <td>${article.url ? linkButton(article.url) : '<span class="row-link" aria-label="No link">--</span>'}</td>
    </tr>
  `).join("");
}

function renderSparkline(svg, values) {
  const width = 260;
  const height = 82;
  const pad = 7;
  const safe = values.length ? values : [50, 50, 50, 50];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const span = Math.max(1, max - min);

  const points = safe.map((value, index) => {
    const x = pad + (index / Math.max(1, safe.length - 1)) * (width - pad * 2);
    const y = height - pad - ((value - min) / span) * (height - pad * 2);
    return [x, y];
  });

  const line = points.map(([x, y], index) => `${index ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L ${points[points.length - 1][0].toFixed(1)} ${height - pad} L ${points[0][0].toFixed(1)} ${height - pad} Z`;
  const last = points[points.length - 1];

  svg.innerHTML = `
    <path class="area" d="${area}"></path>
    <path class="line" d="${line}"></path>
    <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4"></circle>
  `;
}

function getActiveCategory() {
  if (state.segment === "humanoids") {
    return state.categories.humanoids || buildOfflineCategory(offlineRaw("humanoids", "Not loaded"));
  }
  if (state.segment === "quadrupeds") {
    return state.categories.quadrupeds || buildOfflineCategory(offlineRaw("quadrupeds", "Not loaded"));
  }

  return composeGlobalCategory();
}

function composeGlobalCategory() {
  const categories = [state.categories.humanoids, state.categories.quadrupeds].filter(Boolean);
  if (!categories.length) {
    return buildOfflineCategory(offlineRaw("global", "Not loaded"));
  }

  const signals = SIGNAL_DEFS.map((def) => {
    const values = categories
      .map((category) => category.signals.find((signal) => signal.key === def.key))
      .filter((signal) => signal && signal.available);

    return {
      ...def,
      score: values.length ? Math.round(average(values.map((signal) => signal.score))) : null,
      available: Boolean(values.length)
    };
  });

  const score = weightedAverage(signals);
  return {
    key: "global",
    live: categories.some((category) => category.live),
    score,
    state: classifyScore(score).label,
    color: classifyScore(score).color,
    signals,
    articles: getAllArticles(),
    trend: averageTrend(categories),
    delta: Math.round(average(categories.map((category) => category.delta))),
    confidence: Math.round(average(categories.map((category) => category.confidence))),
    tone: Math.round(average(categories.map((category) => category.tone))),
    errors: categories.flatMap((category) => category.errors || [])
  };
}

function averageTrend(categories) {
  const longest = Math.max(...categories.map((category) => category.trend.length));
  const trend = [];
  for (let index = 0; index < longest; index += 1) {
    const values = categories
      .map((category) => category.trend[index] ?? category.trend[category.trend.length - 1])
      .filter(Number.isFinite);
    trend.push(Math.round(average(values)));
  }
  return trend;
}

function getAllArticles() {
  return [state.categories.humanoids, state.categories.quadrupeds]
    .filter(Boolean)
    .flatMap((category) => category.articles || []);
}

function friendlyFeedReason() {
  const errors = [state.categories.humanoids, state.categories.quadrupeds]
    .filter(Boolean)
    .flatMap((category) => category.errors || [])
    .concat(state.errors || [])
    .filter(Boolean);

  const joined = errors.join(" ").toLowerCase();
  if (!errors.length) {
    return "live feeds are unavailable";
  }
  if (joined.includes("does not expose http request")) {
    return "this browser cannot make live HTTP requests";
  }
  if (joined.includes("failed to fetch") || joined.includes("network request failed")) {
    return "network or CORS access is blocked";
  }
  if (joined.includes("timed out")) {
    return "the live feed timed out";
  }
  return "live feeds are unavailable";
}

function buildSnapshot() {
  const active = getActiveCategory();
  return {
    generatedAt: state.lastUpdated ? state.lastUpdated.toISOString() : new Date().toISOString(),
    window: state.window,
    segment: state.segment,
    index: active.score,
    state: classifyScore(active.score).label,
    confidence: active.confidence,
    signals: active.signals.map((signal) => ({
      key: signal.key,
      label: signal.label,
      weight: signal.weight,
      score: signal.score,
      available: signal.available
    })),
    marketProxy: state.market,
    articleCount: getAllArticles().filter((article) => !article.sample).length,
    sources: getAllArticles().slice(0, 25).map((article) => ({
      title: article.title,
      url: article.url,
      domain: article.domain,
      country: article.country,
      segment: article.segment,
      signal: article.signal.label,
      sentiment: article.sentiment.label,
      seenAt: article.date.toISOString()
    }))
  };
}

function setLoading(isLoading) {
  state.loading = isLoading;
  document.body.classList.toggle("is-loading", isLoading);
  els.refreshButton.disabled = isLoading;
}

function setLiveState(mode, label) {
  els.liveState.classList.toggle("is-live", mode === "live");
  els.liveState.classList.toggle("is-error", mode === "error");
  els.liveStateText.textContent = label;
}

function buildConfidenceBars() {
  els.confidenceBars.innerHTML = Array.from({ length: 10 }, () => "<span></span>").join("");
}

function classifyScore(score) {
  if (score >= 76) {
    return { label: "Extreme Greed", color: "var(--green)" };
  }
  if (score >= 56) {
    return { label: "Greed", color: "var(--green)" };
  }
  if (score >= 45) {
    return { label: "Neutral", color: "var(--amber)" };
  }
  if (score >= 25) {
    return { label: "Fear", color: "var(--red)" };
  }
  return { label: "Extreme Fear", color: "var(--red)" };
}

function impactForSignal(signal) {
  if (!signal.available) {
    return {
      label: "Unavailable",
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12h10"></path></svg>'
    };
  }

  if (signal.score > 55) {
    return {
      label: "Positive pressure",
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5"></path><path d="m6 11 6-6 6 6"></path></svg>'
    };
  }

  if (signal.score < 45) {
    return {
      label: "Negative pressure",
      icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"></path><path d="m18 13-6 6-6-6"></path></svg>'
    };
  }

  return {
    label: "Neutral pressure",
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12h10"></path></svg>'
  };
}

function signalIcon(name) {
  const icons = {
    news: '<svg viewBox="0 0 24 24"><path d="M6 4h9l3 3v13H6Z"></path><path d="M14 4v4h4"></path><path d="M9 12h6"></path><path d="M9 16h5"></path></svg>',
    trend: '<svg viewBox="0 0 24 24"><path d="M4 19V5"></path><path d="M4 19h16"></path><path d="m7 15 4-4 3 3 5-7"></path></svg>',
    buyers: '<svg viewBox="0 0 24 24"><path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"></path><path d="M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"></path><path d="M3 20a5 5 0 0 1 10 0"></path><path d="M11 20a5 5 0 0 1 10 0"></path></svg>',
    market: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"></circle><path d="M12 7v10"></path><path d="M9 10c0-1.4 1.4-2.1 3-2.1s3 .7 3 2.1-1.4 2-3 2-3 .7-3 2.1 1.4 2.1 3 2.1 3-.7 3-2.1"></path></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M12 3 4 7.2v9.6L12 21l8-4.2V7.2Z"></path><path d="m4 7.2 8 4.2 8-4.2"></path><path d="M12 11.4V21"></path></svg>',
    risk: '<svg viewBox="0 0 24 24"><path d="M12 4 3 20h18Z"></path><path d="M12 9v5"></path><path d="M12 17h.01"></path></svg>'
  };
  return icons[name] || icons.news;
}

function linkButton(url) {
  return `
    <a class="row-link" href="${escapeAttribute(url)}" target="_blank" rel="noreferrer" aria-label="Open source">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 4h6v6"></path>
        <path d="M10 14 20 4"></path>
        <path d="M20 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5"></path>
      </svg>
    </a>
  `;
}

function hostFromUrl(url) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : "";
  } catch (error) {
    return "";
  }
}

function segmentLabel(segment) {
  if (segment === "humanoids") {
    return "Humanoids";
  }
  if (segment === "quadrupeds") {
    return "Quadrupeds";
  }
  return "Global";
}

function formatDateTime(date) {
  return date.toISOString().replace("T", " ").slice(0, 16);
}

function formatTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return "--";
  }
  return date.toISOString().slice(11, 16);
}

function formatSigned(value, digits) {
  const rounded = Number(value || 0).toFixed(digits);
  return Number(rounded) > 0 ? `+${rounded}` : rounded;
}

function average(values) {
  const clean = values.filter(Number.isFinite);
  if (!clean.length) {
    return 0;
  }
  return clean.reduce((sum, value) => sum + value, 0) / clean.length;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function capitalize(text) {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => {
    els.toast.classList.remove("show");
  }, 2400);
}
