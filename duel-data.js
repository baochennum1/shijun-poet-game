"use strict";

const { randomInt } = require("node:crypto");
const levels = require("./duel-levels");
const DUEL_LINES = require("./duel-bank.json").map(([tier, author, work, text]) => ({
  tier, author, work, text,
  // Treat numbered poems in a sequence and unnumbered versions as one work for sampling.
  group: work.replace(/·其[一二三四五六七八九十百]+$/, "").replace(/[一二三四五六七八九十百]+首$/, "")
    .replace(/^活水亭观书有感$/, "观书有感")
}));
const byAuthor = new Map();
for (const line of DUEL_LINES) {
  if (!byAuthor.has(line.author)) byAuthor.set(line.author, [[], [], []]);
  byAuthor.get(line.author)[line.tier - 1].push(line);
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; --i) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function pick(items) {
  return items[randomInt(items.length)];
}

// Precompute viable first lines. A second line by the same poet must be from another work.
const pools = [0, 1, 2].map(first => [0, 1, 2, null].map(second =>
  DUEL_LINES.filter(line => line.tier === first + 1 && (second === null ||
    byAuthor.get(line.author)[second].some(other => other.group !== line.group)))
));

function drawRound(difficulty) {
  const { authors, mix } = levels[difficulty - 1];
  const slots = shuffle(mix.flatMap((n, tier) => Array(n).fill(tier)));
  const chosen = new Set();
  const lines = [];
  // Randomly pair the extra slots first, then fill single slots with distinct poets.
  for (let i = 0; i < authors; ++i) {
    const second = slots[authors + i];
    const line = pick(pools[slots[i]][second ?? 3].filter(({ author }) =>
      !chosen.has(author) && (difficulty !== 1 || byAuthor.get(author)[0].length)
    ));
    chosen.add(line.author);
    lines.push(line);
    if (second !== undefined) {
      lines.push(pick(byAuthor.get(line.author)[second].filter(other => other.group !== line.group)));
    }
  }
  return { lines: shuffle(lines), authors: shuffle(chosen) };
}

module.exports = { DUEL_LINES, drawRound };
