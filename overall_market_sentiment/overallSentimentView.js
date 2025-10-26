"use strict";

/**
 * Renders the sentiment result inside a container element. The renderer avoids
 * any third-party dependencies so that it can be injected directly into the
 * Chrome extension popup or an in-page component.
 *
 * @param {HTMLElement} container
 * @param {{
 *   title?: string,
 *   result: {
 *     targets: string[],
 *     sentiment: { score: number, label: string, bar: string[] },
 *     samples: Array<{ text: string }>
 *   }
 * }} payload
 */
function renderOverallSentiment(container, payload) {
  if (!(container instanceof HTMLElement)) {
    throw new Error("A valid container element is required for rendering");
  }

  const { title = "Overall Market Sentiment", result } = payload ?? {};
  if (!result) {
    container.textContent = "Sentiment data unavailable";
    return;
  }

  const header = document.createElement("div");
  header.className = "overall-sentiment__header";
  header.textContent = title;

  const targetLine = document.createElement("div");
  targetLine.className = "overall-sentiment__targets";
  targetLine.textContent = result.targets && result.targets.length > 0
    ? result.targets.join(", ")
    : "General market";

  const barWrapper = document.createElement("div");
  barWrapper.className = "overall-sentiment__bar";

  result.sentiment.bar.forEach((segment, index) => {
    const segmentEl = document.createElement("span");
    segmentEl.className = `overall-sentiment__segment overall-sentiment__segment--${segment}`;
    segmentEl.dataset.index = String(index);
    barWrapper.appendChild(segmentEl);
  });

  const label = document.createElement("div");
  label.className = "overall-sentiment__label";
  label.textContent = `${result.sentiment.label} ${result.sentiment.score}%`;

  const tooltipList = document.createElement("ul");
  tooltipList.className = "overall-sentiment__samples";
  result.samples.slice(0, 3).forEach((sample) => {
    const item = document.createElement("li");
    item.textContent = sample.text.length > 180
      ? `${sample.text.slice(0, 177)}...`
      : sample.text;
    tooltipList.appendChild(item);
  });

  container.innerHTML = "";
  container.append(header, targetLine, barWrapper, label, tooltipList);
}

module.exports = {
  renderOverallSentiment
};
