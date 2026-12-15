"use strict";

// mix 依次为耳熟能详、进阶、较冷门的句数。只公开规则。
const DUEL_LEVELS = [
  { label: "简单", authors: 5, mix: [6, 2, 0] },
  { label: "普通", authors: 7, mix: [2, 7, 1] },
  { label: "困难", authors: 9, mix: [1, 6, 5] },
  { label: "非常困难", authors: 12, mix: [1, 3, 10] }
].map(level => ({ ...level, count: level.mix.reduce((sum, n) => sum + n, 0) }));

if (typeof module !== "undefined") module.exports = DUEL_LEVELS;
