# Overall Market Sentiment Module

This folder contains a lightweight implementation of the **Overall Market Sentiment**
feature requested for the FinNews Summarizer Chrome extension. The module is
framework-agnostic and can be imported in the popup script or background worker
without additional build tooling.

## Files

| File | Description |
| --- | --- |
| `marketSentiment.js` | Core aggregation logic. It computes a 0–100 sentiment score from analyst/news snippets and converts the result into a five segment bar model. |
| `overallSentimentView.js` | DOM renderer for the popup. It transforms the aggregated sentiment into a header, the target entities and a colored bar with contextual snippets. |
| `overallSentiment.css` | Minimal styles for the renderer so it visually aligns with the existing popup layout. |

## Usage

```js
import {
  buildOverallMarketSentiment
} from "./overall_market_sentiment/marketSentiment";
import { renderOverallSentiment } from "./overall_market_sentiment/overallSentimentView";
import "./overall_market_sentiment/overallSentiment.css";

async function refreshSentimentSection({ companies, industries, summarySnippets }) {
  const root = document.getElementById("overall-market-sentiment");
  const result = await buildOverallMarketSentiment({
    targetCompanies: companies,
    targetIndustries: industries,
    localSamples: summarySnippets,
    sentimentEndpoint: "https://financialmodelingprep.com/api/v3/stock_news"
  });

  renderOverallSentiment(root, { result });
}
```

The `buildOverallMarketSentiment` helper accepts pre-computed local samples,
which can be generated from the existing summary and industry-chain modules.
When no company tickers are detected, it automatically falls back to industry
labels so that the same UI renders useful context.

The endpoint defaults to a placeholder (`https://api.example.com/sentiment`).
Replace it with a News API/FMP endpoint and append the required API key inside
the calling code (for example by pre-configuring the URL or injecting a custom
`fetcher`).
