"use strict";

/**
 * Lightweight sentiment lexicon used to approximate bullish/bearish tone.
 * The lexicon purposefully focuses on finance specific vocabulary so that
 * we can execute the aggregation inside the extension without another
 * network call to an LLM.
 */
const POSITIVE_TERMS = new Set([
  "beat",
  "beats",
  "beating",
  "bullish",
  "buy",
  "buys",
  "buying",
  "climb",
  "climbed",
  "climbing",
  "expansion",
  "growth",
  "growing",
  "improve",
  "improved",
  "improving",
  "outperform",
  "outperforms",
  "outperforming",
  "positive",
  "profit",
  "profits",
  "rally",
  "rallied",
  "resilient",
  "rise",
  "rises",
  "rising",
  "strong",
  "surge",
  "surged",
  "upbeat",
  "upgrade",
  "upgrades",
  "upgraded",
  "winner"
]);

const NEGATIVE_TERMS = new Set([
  "bearish",
  "concern",
  "concerns",
  "cut",
  "cuts",
  "cutting",
  "decline",
  "declines",
  "declining",
  "downgrade",
  "downgraded",
  "downgrades",
  "drop",
  "dropped",
  "fall",
  "falling",
  "falls",
  "fear",
  "fears",
  "headwind",
  "loss",
  "losses",
  "negative",
  "plunge",
  "plunged",
  "risk",
  "risks",
  "sell",
  "selling",
  "selloff",
  "slow",
  "slowing",
  "sluggish",
  "volatile",
  "weak",
  "weaker",
  "worst"
]);

/**
 * Normalizes a raw sentiment score (between -1 and 1) to a 0-100 integer.
 */
function normalizeScore(rawScore) {
  const bounded = Math.max(-1, Math.min(1, rawScore));
  return Math.round(((bounded + 1) / 2) * 100);
}

/**
 * Given a block of text, returns a normalized sentiment score (0-100)
 * alongside the original counts so the UI can show debug tooltips if needed.
 * @param {string} text
 */
function scoreTextSentiment(text) {
  if (!text || typeof text !== "string") {
    return { score: 50, positives: 0, negatives: 0 };
  }

  const tokens = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return { score: 50, positives: 0, negatives: 0 };
  }

  let positives = 0;
  let negatives = 0;

  for (const token of tokens) {
    if (POSITIVE_TERMS.has(token)) {
      positives += 1;
    }
    if (NEGATIVE_TERMS.has(token)) {
      negatives += 1;
    }
  }

  if (positives === 0 && negatives === 0) {
    return { score: 50, positives: 0, negatives: 0 };
  }

  const rawScore = (positives - negatives) / (positives + negatives);
  return { score: normalizeScore(rawScore), positives, negatives };
}

/**
 * Transforms a numeric score into semantic label buckets. The thresholds can
 * be fine tuned later without touching the rendering logic.
 */
function labelFromScore(score) {
  if (score >= 60) return "Bullish";
  if (score <= 40) return "Bearish";
  return "Neutral";
}

/**
 * Converts a 0-100 score into an array describing a five segment bar.
 * Each entry is either "positive", "neutral" or "negative". The bar can then
 * be rendered by the popup using simple CSS classes.
 */
function scoreToBarModel(score) {
  const segments = 5;
  const filled = Math.round((score / 100) * segments);
  const model = [];
  for (let i = 0; i < segments; i += 1) {
    if (i < filled) {
      model.push(score >= 60 ? "positive" : score <= 40 ? "negative" : "neutral");
    } else {
      model.push("empty");
    }
  }
  return model;
}

/**
 * Aggregates sentiment from a collection of samples. Samples can be a mix of
 * external analyst quotes and on-page snippets. Each sample should include an
 * optional weight so that analysts opinions count more heavily than headlines.
 *
 * @param {Array<{ text: string, weight?: number }>} samples
 */
function aggregateSentiment(samples) {
  if (!samples || samples.length === 0) {
    return {
      score: 50,
      label: "Neutral",
      bar: scoreToBarModel(50),
      positives: 0,
      negatives: 0,
      sampleCount: 0
    };
  }

  let weightedScore = 0;
  let totalWeight = 0;
  let positives = 0;
  let negatives = 0;

  for (const sample of samples) {
    const weight = typeof sample.weight === "number" ? sample.weight : 1;
    const { score, positives: pos, negatives: neg } = scoreTextSentiment(sample.text);
    weightedScore += score * weight;
    totalWeight += weight;
    positives += pos;
    negatives += neg;
  }

  if (totalWeight === 0) {
    return {
      score: 50,
      label: "Neutral",
      bar: scoreToBarModel(50),
      positives,
      negatives,
      sampleCount: samples.length
    };
  }

  const normalizedScore = Math.round(weightedScore / totalWeight);
  return {
    score: normalizedScore,
    label: labelFromScore(normalizedScore),
    bar: scoreToBarModel(normalizedScore),
    positives,
    negatives,
    sampleCount: samples.length
  };
}

/**
 * Fetches supporting sentiment samples by calling an injected fetch function.
 * The extension can re-use the same helper inside both the background worker
 * and popup depending on where the user is browsing from.
 *
 * @param {Object} params
 * @param {string[]} params.targets - Company tickers or industry slugs.
 * @param {string} params.endpoint - API endpoint that returns news articles.
 * @param {number} params.limit - How many samples should be requested.
 * @param {(url: string) => Promise<Response>} params.fetcher - Fetch function
 *   (defaults to the global fetch available in the extension runtime).
 */
async function fetchExternalSamples({ targets, endpoint, limit = 5, fetcher }) {
  if (!targets || targets.length === 0) {
    return [];
  }

  const url = new URL(endpoint);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("q", targets.join(","));

  const runtimeFetch = fetcher || (typeof fetch === "function" ? fetch : null);
  if (!runtimeFetch) {
    throw new Error("No fetch implementation available for sentiment request");
  }

  const response = await runtimeFetch(url.toString());
  if (!response.ok) {
    throw new Error(`Failed to pull sentiment samples: ${response.status}`);
  }

  const payload = await response.json();
  if (!Array.isArray(payload)) {
    return [];
  }

  return payload
    .filter((item) => typeof item?.title === "string" || typeof item?.summary === "string")
    .map((item) => ({
      text: `${item.title ?? ""} ${item.summary ?? ""}`.trim(),
      weight: 1.5
    }));
}

/**
 * Entry point used by the popup UI. The function receives the high level
 * context produced by the previous steps (summary + supply chain analysis)
 * along with optional seed samples generated locally. It returns the aggregated
 * model together with the raw samples so that the UI can display tooltips.
 *
 * @param {Object} params
 * @param {string[]} params.targetCompanies - Tickers referenced in the article.
 * @param {string[]} params.targetIndustries - Industry chain labels.
 * @param {Array<{ text: string, weight?: number }>} [params.localSamples]
 * @param {Function} [params.fetcher]
 * @param {string} [params.sentimentEndpoint]
 */
async function buildOverallMarketSentiment({
  targetCompanies = [],
  targetIndustries = [],
  localSamples = [],
  fetcher,
  sentimentEndpoint = "https://api.example.com/sentiment"
}) {
  const targets = targetCompanies.length > 0 ? targetCompanies : targetIndustries;
  const remoteSamples = await fetchExternalSamples({
    targets,
    endpoint: sentimentEndpoint,
    fetcher
  }).catch((error) => {
    console.warn("Unable to retrieve external sentiment samples", error);
    return [];
  });

  const mergedSamples = [...localSamples, ...remoteSamples];
  const aggregated = aggregateSentiment(mergedSamples);

  return {
    targets,
    samples: mergedSamples,
    sentiment: aggregated
  };
}

module.exports = {
  buildOverallMarketSentiment,
  aggregateSentiment,
  scoreTextSentiment,
  scoreToBarModel,
  labelFromScore,
  normalizeScore,
  fetchExternalSamples
};
