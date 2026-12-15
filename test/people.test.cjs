const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const files = [
  "data.js",
  "data-poets-early.js",
  "data-poets-tang-1.js",
  "data-poets-tang-2.js",
  "data-poets-song-1.js",
  "data-poets-song-2.js",
  "data-poets-late.js",
  "data-poets-more.js",
  "data-poets-more-2.js",
  "data-poets-more-3.js",
  "metadata.js"
];
const context = vm.createContext({ window: {} });
files.forEach((file) => vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file }));
const people = context.window.LITERATI;
const errors = [];
const ids = new Set();
const names = new Set();

people.forEach((person) => {
  if (ids.has(person.id)) errors.push(`duplicate id: ${person.id}`);
  if (names.has(person.name)) errors.push(`duplicate name: ${person.name}`);
  ids.add(person.id);
  names.add(person.name);
  const tiers = new Set(person.clues.map((clue) => clue.tier));
  if (person.clues.some(clue => clue.text.includes(person.name))) errors.push(person.name + " 的线索含有答案");
  for (let tier = 1; tier <= 8; tier += 1) {
    if (!tiers.has(tier)) errors.push(`${person.name}: missing tier ${tier}`);
  }
  if (person.clues.length < 10) errors.push(`${person.name}: only ${person.clues.length} clues`);
  if (!(person.difficulty >= 1 && person.difficulty <= 4)) errors.push(`${person.name}: invalid difficulty`);
  if (person.eraRank === 99) errors.push(`${person.name}: unclassified era ${person.era}`);
  ["forms", "roles", "styleTags", "specialties", "careerTags"].forEach((key) => {
    if (!Array.isArray(person[key]) || !person[key].length) errors.push(`${person.name}: empty ${key}`);
  });
  if (person.difficulty >= 2) {
    if (typeof person.difficultyHint !== "string" || !person.difficultyHint.trim()) errors.push(`${person.name}: empty difficultyHint`);
    if (person.difficultyHint.includes(person.name)) errors.push(`${person.name}: revealing difficultyHint`);
    if (typeof person.difficultyHintSource !== "string" || !person.difficultyHintSource.trim()) errors.push(`${person.name}: empty difficultyHintSource`);
  }
  if (!(person.workCountRank >= 1 && person.workCountRank <= 5)) errors.push(`${person.name}: invalid workCountRank`);
  if (typeof person.workCountLabel !== "string" || !person.workCountLabel.trim()) errors.push(`${person.name}: empty workCountLabel`);
});

const assert = require("node:assert/strict");
const test = require("node:test");

test("人物库覆盖八级线索、有效属性和按需典故", () => {
  assert.ok(people.length >= 172);
  assert.deepEqual(errors, []);
});

test("题名保留间隔号，引用他人的文章时标明出处", () => {
  const byName = new Map(people.map(person => [person.name, person]));
  const su = byName.get("苏轼");
  assert.ok(su.clues.some(clue => clue.text.includes("《念奴娇·赤壁怀古》")));
  assert.match(su.summary, /《念奴娇·赤壁怀古》/);
  assert.equal(byName.get("徐干").difficultyHintSource, "曹丕《典论·论文》");
  assert.equal(byName.get("应玚").difficultyHintSource, "曹丕《与吴质书》");
  for (const person of people) {
    if (person.difficulty < 2) continue;
    assert.ok(!person.difficultyHintSource.includes(person.name), person.name + " 的出处直接给出了答案");
    if (person.difficultyHintKind === "quotation") {
      assert.match(person.difficultyHintSource, /《[^》]+》/, person.name + " 的诗句缺少篇名");
    }
  }
});
