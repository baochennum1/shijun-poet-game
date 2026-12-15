(function () {
  "use strict";

  const people = window.LITERATI || [];
  const meta = window.LITERATI_META || {};
  const difficultyLabels = meta.difficultyLabels || { 1: "简单", 2: "中等", 3: "困难", 4: "非常困难" };
  const MAX_CLUES = 8;

  const els = {
    gameBoard: document.querySelector("#gameBoard"),
    introCopy: document.querySelector("#introCopy"),
    clueModePanel: document.querySelector("#clueModePanel"),
    attributeModeIntro: document.querySelector("#attributeModeIntro"),
    attributeRoundNumber: document.querySelector("#attributeRoundNumber"),
    attributeCapBadge: document.querySelector("#attributeCapBadge"),
    clueList: document.querySelector("#clueList"),
    clueCount: document.querySelector("#clueCount"),
    progressTrack: document.querySelector("#progressTrack"),
    nextClueNote: document.querySelector("#nextClueNote"),
    nextClueButton: document.querySelector("#nextClueButton"),
    hintUseCount: document.querySelector("#hintUseCount"),
    roundNumber: document.querySelector("#roundNumber"),
    eraBadge: document.querySelector("#eraBadge"),
    form: document.querySelector("#guessForm"),
    input: document.querySelector("#guessInput"),
    personOptions: document.querySelector("#personOptions"),
    feedback: document.querySelector("#guessFeedback"),
    submit: document.querySelector("#submitGuess"),
    historyWrap: document.querySelector("#guessHistoryWrap"),
    history: document.querySelector("#guessHistory"),
    guessUseCount: document.querySelector("#guessUseCount"),
    giveUp: document.querySelector("#giveUpButton"),
    comparePanel: document.querySelector("#comparePanel"),
    compareTable: document.querySelector("#compareTable"),
    streak: document.querySelector("#streakValue"),
    best: document.querySelector("#bestValue"),
    solved: document.querySelector("#solvedValue"),
    sound: document.querySelector("#soundButton"),
    howToButton: document.querySelector("#howToButton"),
    modeButton: document.querySelector("#modeButton"),
    difficultyButton: document.querySelector("#difficultyButton"),
    modeButtonValue: document.querySelector("#modeButtonValue"),
    difficultyButtonValue: document.querySelector("#difficultyButtonValue"),
    libraryButton: document.querySelector("#libraryButton"),
    backgroundButton: document.querySelector("#backgroundButton"),
    sourceInfoButton: document.querySelector("#sourceInfoButton"),
    howToDialog: document.querySelector("#howToDialog"),
    startDialog: document.querySelector("#startDialog"),
    difficultyOptions: document.querySelector("#difficultyOptions"),
    modeOptions: document.querySelector("#modeOptions"),
    difficultyClose: document.querySelector("#difficultyClose"),
    libraryDialog: document.querySelector("#libraryDialog"),
    backgroundDialog: document.querySelector("#backgroundDialog"),
    backgroundOptions: document.querySelector("#backgroundOptions"),
    sourceDialog: document.querySelector("#sourceDialog"),
    libraryGrid: document.querySelector("#libraryGrid"),
    libraryIntro: document.querySelector("#libraryIntro"),
    librarySearch: document.querySelector("#librarySearch"),
    resultDialog: document.querySelector("#resultDialog"),
    resultMark: document.querySelector("#resultMark"),
    resultOverline: document.querySelector("#resultOverline"),
    resultName: document.querySelector("#resultName"),
    resultAlias: document.querySelector("#resultAlias"),
    resultMeta: document.querySelector("#resultMeta"),
    resultSummary: document.querySelector("#resultSummary"),
    resultAuxLabel: document.querySelector("#resultAuxLabel"),
    usedClues: document.querySelector("#usedClues"),
    usedGuesses: document.querySelector("#usedGuesses"),
    resultSources: document.querySelector("#resultSources"),
    nextRound: document.querySelector("#nextRoundButton"),
    returnToRound: document.querySelector("#returnToRoundButton"),
    reopenResult: document.querySelector("#reopenResultButton"),
    nextRoundInline: document.querySelector("#nextRoundInlineButton"),
    finishedActions: document.querySelector("#finishedActions"),
    applySetup: document.querySelector("#applySetupButton"),
    clueDifficultyHint: document.querySelector("#clueDifficultyHint"),
    clueHintRevealButton: document.querySelector("#clueHintRevealButton"),
    clueHintRevealed: document.querySelector("#clueHintRevealed"),
    clueDifficultyPhrase: document.querySelector("#clueDifficultyPhrase"),
    clueDifficultySource: document.querySelector("#clueDifficultySource"),
    attributeDifficultyHint: document.querySelector("#attributeDifficultyHint"),
    attributeHintRevealButton: document.querySelector("#attributeHintRevealButton"),
    attributeHintRevealed: document.querySelector("#attributeHintRevealed"),
    attributeDifficultyPhrase: document.querySelector("#attributeDifficultyPhrase"),
    attributeDifficultySource: document.querySelector("#attributeDifficultySource")
  };

  const defaultStats = { streak: 0, best: 0, solved: 0, round: 0 };
  let stats = readStats();
  let maxDifficulty = readDifficulty();
  let gameMode = readMode();
  let pendingMode = gameMode;
  let pendingDifficulty = maxDifficulty;
  let currentPerson = null;
  let roundClues = [];
  let revealedCount = 1;
  let hintUseCount = 0;
  let attemptCount = 0;
  let guesses = [];
  let guessKeys = [];
  let comparisons = [];
  let recentIds = [];
  let roundFinished = false;
  let hintPhraseRevealed = false;
  let gameStarted = false;
  let pageBackground = readBackground();
  let soundEnabled = true;
  let audioContext = null;

  function readStats() {
    try {
      const saved = JSON.parse(localStorage.getItem("shijun-stats") || "{}");
      return Object.fromEntries(Object.keys(defaultStats).map((key) => [
        key, Number.isSafeInteger(saved?.[key]) && saved[key] >= 0 ? saved[key] : 0
      ]));
    } catch (_) {
      return { ...defaultStats };
    }
  }

  function readDifficulty() {
    try {
      const saved = Number(localStorage.getItem("shijun-max-difficulty"));
      return Number.isInteger(saved) && saved >= 1 && saved <= 4 ? saved : 2;
    } catch (_) {
      return 2;
    }
  }

  function readMode() {
    try {
      return localStorage.getItem("shijun-game-mode") === "attribute" ? "attribute" : "clue";
    } catch (_) {
      return "clue";
    }
  }

  function readBackground() {
    try {
      const saved = localStorage.getItem("shijun-background");
      return ["paper", "ink", "bluegreen"].includes(saved) ? saved : "paper";
    } catch (_) {
      return "paper";
    }
  }

  function saveStats() {
    try {
      localStorage.setItem("shijun-stats", JSON.stringify(stats));
    } catch (_) {
      // 隐私模式下无法持久化，不影响本局。
    }
  }

  function saveDifficulty() {
    try {
      localStorage.setItem("shijun-max-difficulty", String(maxDifficulty));
    } catch (_) {
      // 隐私模式下无法持久化，不影响本局。
    }
  }

  function saveMode() {
    try {
      localStorage.setItem("shijun-game-mode", gameMode);
    } catch (_) {
      // 隐私模式下无法持久化，不影响本局。
    }
  }

  function saveBackground() {
    try {
      localStorage.setItem("shijun-background", pageBackground);
    } catch (_) {
      // 隐私模式下无法持久化，不影响当前页面。
    }
  }

  function applyBackground(background, closeDialog = false) {
    pageBackground = ["paper", "ink", "bluegreen"].includes(background) ? background : "paper";
    document.body.dataset.background = pageBackground;
    saveBackground();
    if (els.backgroundOptions) {
      els.backgroundOptions.querySelectorAll("[data-background]").forEach((button) => {
        const selected = button.dataset.background === pageBackground;
        button.classList.toggle("selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    }
    if (closeDialog && els.backgroundDialog?.open) els.backgroundDialog.close();
  }

  function sample(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function eligiblePeople() {
    return people.filter((person) => Number(person.difficulty || 3) <= maxDifficulty);
  }

  function selectPerson() {
    const eligible = eligiblePeople();
    let candidates = eligible.filter((person) => !recentIds.includes(person.id));
    if (!candidates.length) candidates = eligible;
    const chosen = sample(candidates);
    recentIds = [chosen.id, ...recentIds].slice(0, Math.min(7, Math.max(eligible.length - 1, 0)));
    return chosen;
  }

  function selectClues(person) {
    const chosen = [];
    for (let tier = 1; tier <= MAX_CLUES; tier += 1) {
      const options = person.clues.filter((clue) => clue.tier === tier);
      if (options.length) chosen.push(sample(options));
    }
    return chosen;
  }

  function normalizeAnswer(value) {
    const commonTraditional = {
      軾: "轼", 義: "义", 顯: "显", 歐: "欧", 陽: "阳", 蘇: "苏", 禮: "礼",
      傳: "传", 謝: "谢", 識: "识", 號: "号", 體: "体", 龍: "龙", 齋: "斋",
      錄: "录", 書: "书", 聖: "圣", 間: "间", 後: "后", 國: "国", 華: "华"
    };
    return String(value || "")
      .trim()
      .toLowerCase()
      .split("")
      .map((char) => commonTraditional[char] || char)
      .join("")
      .replace(/[·•\s　_—\-，。！？,.!?“”‘’'"《》〈〉]/g, "")
      .replace(/先生$|居士$|诗人$|词人$/g, "");
  }

  function acceptedAnswers(person) {
    return [person.name, ...(person.aliases || [])].map(normalizeAnswer);
  }

  function resolvePerson(value) {
    const normalized = normalizeAnswer(value);
    return people.find((person) => acceptedAnswers(person).includes(normalized)) || null;
  }

  function updateStatsView() {
    els.streak.textContent = stats.streak;
    els.best.textContent = stats.best;
    els.solved.textContent = stats.solved;
  }

  // Keep the original titles in the source data. Use parentheses for subtitles on screen.
  function displayTitle(text) {
    return text
      .replace(/《(晋书|宋书|旧唐书|新唐书|宋史|新五代史|史记|典论)·([^》]+)》/g, "《$1》中的《$2》")
      .replace(/《([^《》·]+)·([^《》]+)》/g, "《$1（$2）》");
  }

  function displayEra(person) {
    return person.era === "三国·魏" ? "曹魏" : person.era;
  }

  function updateDifficultyBadge() {
    els.eraBadge.className = "era-badge";
    els.attributeCapBadge.className = "era-badge";
    els.clueDifficultyHint.hidden = true;
    els.attributeDifficultyHint.hidden = true;
    els.clueHintRevealButton.hidden = false;
    els.attributeHintRevealButton.hidden = false;
    els.clueHintRevealed.hidden = true;
    els.attributeHintRevealed.hidden = true;
    if (!currentPerson) return;

    const level = Number(currentPerson.difficulty || 3);
    const clueRevealed = revealedCount >= 2;
    const attributeRevealed = gameMode === "attribute" && attemptCount >= 4;

    if (gameMode === "clue" && clueRevealed) {
      els.eraBadge.textContent = `本题难度 ${difficultyLabels[level]}`;
      els.eraBadge.classList.add(`difficulty-${level}`);
      if (level > 1) {
        els.clueDifficultyPhrase.textContent = displayTitle(currentPerson.difficultyHint);
        els.clueDifficultySource.textContent = "出处 " + displayTitle(currentPerson.difficultyHintSource);
        els.clueDifficultyHint.hidden = false;
        els.clueHintRevealButton.hidden = hintPhraseRevealed;
        els.clueHintRevealed.hidden = !hintPhraseRevealed;
      }
    } else {
      els.eraBadge.textContent = "看第 2 条线索后显示难度";
    }

    if (attributeRevealed) {
      els.attributeCapBadge.textContent = `本题难度 ${difficultyLabels[level]}`;
      els.attributeCapBadge.classList.add(`difficulty-${level}`);
      if (level > 1) {
        els.attributeDifficultyPhrase.textContent = displayTitle(currentPerson.difficultyHint);
        els.attributeDifficultySource.textContent = "出处 " + displayTitle(currentPerson.difficultyHintSource);
        els.attributeDifficultyHint.hidden = false;
        els.attributeHintRevealButton.hidden = hintPhraseRevealed;
        els.attributeHintRevealed.hidden = !hintPhraseRevealed;
      }
    } else {
      els.attributeCapBadge.textContent = `猜 4 次后显示难度（${attemptCount}/4）`;
    }
  }

  function revealDifficultyHint() {
    if (!currentPerson || Number(currentPerson.difficulty || 3) <= 1) return;
    hintPhraseRevealed = true;
    updateDifficultyBadge();
    playTone("tap");
  }

  function buildProgress() {
    els.progressTrack.innerHTML = "";
    for (let i = 0; i < MAX_CLUES; i += 1) {
      const bar = document.createElement("span");
      if (i < revealedCount) bar.className = "active";
      bar.setAttribute("aria-hidden", "true");
      els.progressTrack.appendChild(bar);
    }
    els.progressTrack.setAttribute("aria-label", `已展示 ${revealedCount} 条，共 ${MAX_CLUES} 条线索`);
  }

  function renderClues() {
    els.clueList.innerHTML = "";
    roundClues.slice(0, revealedCount).forEach((clue, index) => {
      const card = document.createElement("article");
      card.className = `clue-card${index === revealedCount - 1 ? " newest" : ""}`;
      card.style.animationDelay = `${Math.min(index * 35, 140)}ms`;
      const clueNumber = document.createElement("span");
      clueNumber.className = "clue-number";
      clueNumber.textContent = index + 1;
      const clueText = document.createElement("p");
      clueText.textContent = displayTitle(clue.text);
      card.append(clueNumber, clueText);
      els.clueList.appendChild(card);
    });
    els.clueCount.textContent = revealedCount;
    els.hintUseCount.textContent = hintUseCount;
    els.nextClueNote.hidden = false;
    els.nextClueButton.disabled = roundFinished || revealedCount >= MAX_CLUES;
    els.nextClueButton.querySelector("span").textContent = revealedCount >= MAX_CLUES ? "已看完全部线索" : "看下一条";
    els.nextClueButton.lastElementChild.hidden = revealedCount >= MAX_CLUES;
    updateDifficultyBadge();
    buildProgress();
  }

  function renderHistory() {
    els.history.innerHTML = "";
    guesses.forEach((guess) => {
      const tag = document.createElement("span");
      tag.textContent = guess.replace(/[·•‧・…⋅∙●○]/g, "");
      els.history.appendChild(tag);
    });
    els.guessUseCount.textContent = attemptCount;
    els.historyWrap.hidden = false;
  }

  function renderMode() {
    const isAttribute = gameMode === "attribute";
    els.clueModePanel.hidden = isAttribute;
    els.attributeModeIntro.hidden = !isAttribute;
    els.gameBoard.classList.toggle("attribute-mode", isAttribute);
    els.introCopy.hidden = isAttribute;
    els.input.placeholder = isAttribute ? "输入或选择文人" : "例如 苏轼或东坡居士";
    if (isAttribute) {
      els.input.setAttribute("list", "personOptions");
    } else {
      els.input.removeAttribute("list");
    }
    updateDifficultyBadge();
  }

  function buildDatalist() {
    els.personOptions.innerHTML = "";
    people.forEach((person) => {
      const option = document.createElement("option");
      option.value = person.name;
      option.label = `${displayEra(person)}（${difficultyLabels[person.difficulty]}）`;
      els.personOptions.appendChild(option);
    });
  }

  function startRound() {
    currentPerson = selectPerson();
    if (!currentPerson) {
      els.feedback.textContent = "当前难度暂无人物，请重新选择难度。";
      return;
    }
    roundClues = selectClues(currentPerson);
    revealedCount = 1;
    hintUseCount = 0;
    attemptCount = 0;
    guesses = [];
    guessKeys = [];
    comparisons = [];
    roundFinished = false;
    hintPhraseRevealed = false;
    stats.round += 1;
    saveStats();

    els.roundNumber.textContent = stats.round;
    els.attributeRoundNumber.textContent = els.roundNumber.textContent;
    els.feedback.textContent = "";
    els.clueList.replaceChildren();
    els.resultDialog.querySelector("details").open = false;
    els.input.value = "";
    els.input.disabled = false;
    els.submit.disabled = false;
    els.giveUp.disabled = false;
    els.giveUp.hidden = false;
    els.finishedActions.hidden = true;
    els.compareTable.innerHTML = "";
    renderMode();
    if (gameMode === "clue") {
      els.comparePanel.hidden = true;
      renderClues();
    } else {
      renderComparisons();
    }
    renderHistory();
    updateStatsView();

    window.setTimeout(() => els.input.focus({ preventScroll: true }), 100);
  }

  function revealNextClue() {
    if (gameMode !== "clue" || roundFinished || revealedCount >= MAX_CLUES) return;
    revealedCount += 1;
    hintUseCount += 1;
    renderClues();
    playTone("tap");
    els.feedback.textContent = "";
    const newest = els.clueList.lastElementChild;
    if (newest && window.innerWidth < 900) {
      newest.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function setCell(row, value, status, detail) {
    const cell = document.createElement("div");
    cell.className = `compare-cell ${status}`;
    const text = document.createElement("span");
    text.textContent = value;
    cell.appendChild(text);
    if (detail) {
      const small = document.createElement("small");
      small.textContent = detail;
      cell.appendChild(small);
    }
    row.appendChild(cell);
  }

  const relatedTagGroups = {
    forms: [
      ["诗", "词", "散曲"],
      ["散文", "辞赋", "楚辞", "骈文", "文论"],
      ["书法", "绘画"]
    ],
    specialties: [
      ["五言绝句", "七言绝句"],
      ["五言律诗", "七言律诗"],
      ["五言古诗", "七言歌行", "边塞歌行", "乐府"],
      ["小令", "慢词"],
      ["骈文", "古文", "辞赋"],
      ["散曲", "杂剧"]
    ],
    roles: [
      ["诗人", "词人", "散曲家"],
      ["文学家", "文论家", "诗论家", "思想家"],
      ["政治家", "官员"],
      ["书法家", "画家", "篆刻家"],
      ["军事家", "将领"]
    ],
    careerTags: [
      ["科举入仕", "进士", "状元", "榜眼", "少年入仕"],
      ["宫廷文职", "朝廷文职", "宰辅执政", "晚年宰辅", "王府文职", "宫廷侍从", "御前侍卫", "辞赋侍从"],
      ["地方官", "地方小官", "县尉", "低级文官", "地方教职"],
      ["幕府经历", "幕府文职", "幕府武职", "节度使", "武职军旅", "武职出身", "主战文官", "两度出塞", "曹魏幕府"],
      ["贬谪流放", "屡遭贬谪", "多次罢黜", "长沙谪居", "南渡漂泊", "战乱漂泊", "南渡流离", "放逐流浪"],
      ["隐居退仕", "归隐", "辞官退隐", "退居苏州", "晚年退居", "亦官亦隐", "闭门著述", "退隐养病", "晚年闲居"],
      ["布衣未仕", "布衣诗人", "科举未第", "布衣讲学"]
    ],
    styleTags: [
      ["山水", "田园", "隐逸", "登临", "山河", "题画", "咏物"],
      ["边塞", "军旅", "军旅叙事", "豪放"],
      ["宫廷", "宫怨", "闺情", "爱情", "婉约", "悼亡", "哀怨"],
      ["咏史", "家国", "政论", "讽谕", "民生", "叙事"],
      ["羁旅", "送别", "乡思"],
      ["咏怀", "哲理", "玄理", "禅意", "清谈"],
      ["乐府", "民歌"]
    ]
  };

  function tagStatus(value, targetValues, groupName) {
    const target = [...new Set(targetValues || [])];
    if (target.includes(value)) return "exact";
    const groups = relatedTagGroups[groupName] || [];
    const related = groups.some((group) => group.includes(value) && target.some((targetValue) => group.includes(targetValue)));
    return related ? "near" : "miss";
  }

  function setTagCell(row, guessedValues, targetValues, groupName, fallback) {
    const cell = document.createElement("div");
    cell.className = "compare-cell tag-cell";
    const values = [...new Set(guessedValues?.length ? guessedValues : [fallback])];
    values.forEach((value) => {
      const status = tagStatus(value, targetValues, groupName);
      const tag = document.createElement("span");
      tag.className = `compare-tag ${status}`;
      tag.textContent = value;
      tag.title = status === "exact" ? "吻合" : status === "near" ? "接近或有交集" : "不符";
      tag.setAttribute("aria-label", `${value}：${tag.title}`);
      cell.appendChild(tag);
    });
    row.appendChild(cell);
  }

  function eraDirection(guessed, target) {
    const gap = Number(target.eraRank) - Number(guessed.eraRank);
    if (Math.abs(gap) < 0.35) return { status: "exact", detail: "同期" };
    return { status: Math.abs(gap) <= 1.5 ? "near" : "miss", detail: gap < 0 ? "← 更早" : "→ 更晚" };
  }

  function setQuantityCell(row, guessed, target) {
    const guessedRank = Number(guessed.workCountRank || 3);
    const targetRank = Number(target.workCountRank || 3);
    const gap = targetRank - guessedRank;
    const status = gap === 0 ? "exact" : Math.abs(gap) === 1 ? "near" : "miss";
    const detail = gap === 0 ? "同档" : gap > 0 ? "↑ 答案更多" : "↓ 答案更少";
    const cell = document.createElement("div");
    cell.className = `compare-cell quantity-cell ${status}`;
    const label = document.createElement("span");
    label.textContent = guessed.workCountLabel || "约 50 至 199 篇";
    const small = document.createElement("small");
    small.textContent = detail;
    cell.append(label, small);
    row.appendChild(cell);
  }

  function renderComparisons() {
    els.compareTable.innerHTML = "";
    if (!comparisons.length) {
      if (gameMode === "attribute") {
        const empty = document.createElement("div");
        empty.className = "compare-empty";
        empty.textContent = "猜一位文人，这里会显示对比结果";
        els.compareTable.appendChild(empty);
        els.comparePanel.hidden = false;
      } else {
        els.comparePanel.hidden = true;
      }
      return;
    }

    const header = document.createElement("div");
    header.className = "compare-row header";
    const headings = ["你猜的人", "朝代", "时期", "作品类型", "传世作品数", "擅长体裁", "身份", "生平经历", "创作特点"];
    headings.forEach((label) => {
      const span = document.createElement("span");
      span.textContent = label;
      header.appendChild(span);
    });
    els.compareTable.appendChild(header);

    [...comparisons].reverse().forEach((guessed) => {
      const row = document.createElement("div");
      row.className = "compare-row";
      const name = document.createElement("div");
      name.className = "compare-name";
      name.textContent = guessed.name;
      row.appendChild(name);

      const time = eraDirection(guessed, currentPerson);
      const dynastyStatus = guessed.eraGroup === currentPerson.eraGroup
        ? "exact"
        : Math.abs(Number(guessed.eraRank) - Number(currentPerson.eraRank)) <= 1.5 ? "near" : "miss";
      setCell(row, guessed.eraGroup, dynastyStatus);
      setCell(row, displayEra(guessed), time.status, time.detail);
      setTagCell(row, guessed.forms, currentPerson.forms, "forms", "文章");
      setQuantityCell(row, guessed, currentPerson);
      setTagCell(row, guessed.specialties || guessed.forms, currentPerson.specialties, "specialties", "文章");
      setTagCell(row, guessed.roles, currentPerson.roles, "roles", "文人");
      setTagCell(row, guessed.careerTags, currentPerson.careerTags, "careerTags", "文士生涯");
      setTagCell(row, guessed.styleTags, currentPerson.styleTags, "styleTags", "抒情");
      Array.from(row.children).forEach((cell, index) => { cell.dataset.heading = headings[index]; });
      els.compareTable.appendChild(row);
    });
    els.comparePanel.hidden = false;
  }

  function wrongGuess(value, guessedPerson, identity) {
    const cleanValue = value.trim();
    guesses.push(cleanValue);
    guessKeys.push(identity);
    if (gameMode === "attribute" && guessedPerson) comparisons.push(guessedPerson);
    renderHistory();
    if (gameMode === "attribute") renderComparisons();
    updateDifficultyBadge();
    playTone("wrong");
    if (gameMode === "attribute") {
      els.feedback.textContent = "";
    } else {
      els.gameBoard.classList.remove("shake");
      void els.gameBoard.offsetWidth;
      els.gameBoard.classList.add("shake");
      els.feedback.textContent = "没猜对，再试一次吧。";
    }
  }

  function handleGuess(event) {
    event.preventDefault();
    if (roundFinished || !currentPerson) return;

    const value = els.input.value;
    const normalized = normalizeAnswer(value);
    if (!normalized) {
      els.feedback.textContent = "请先输入名字。";
      els.input.focus();
      return;
    }

    const guessedPerson = resolvePerson(value);
    if (gameMode === "attribute" && !guessedPerson) {
      els.feedback.textContent = "人物库中没有这个名字，请从列表中选择。";
      els.input.focus();
      return;
    }
    const identity = guessedPerson ? guessedPerson.id : normalized;
    if (guessKeys.includes(identity)) {
      els.feedback.textContent = "这位已经猜过了，换一个试试。";
      playTone("tap");
      return;
    }

    attemptCount += 1;
    els.guessUseCount.textContent = attemptCount;
    if (acceptedAnswers(currentPerson).includes(normalized)) {
      updateDifficultyBadge();
      renderHistory();
      finishRound(true);
      return;
    }

    wrongGuess(value, guessedPerson, identity);
    els.input.value = "";
    els.input.focus();
  }

  function finishRound(won) {
    if (roundFinished || !currentPerson) return;
    roundFinished = true;
    els.feedback.textContent = "";
    els.input.disabled = true;
    els.submit.disabled = true;
    els.giveUp.disabled = true;
    els.giveUp.hidden = true;
    els.finishedActions.hidden = false;
    els.nextClueButton.disabled = true;

    if (won) {
      stats.streak += 1;
      stats.best = Math.max(stats.best, stats.streak);
      stats.solved += 1;
      playTone("win");
    } else {
      stats.streak = 0;
      playTone("reveal");
    }
    saveStats();
    updateStatsView();

    const difficulty = difficultyLabels[Number(currentPerson.difficulty || 3)];
    els.resultMark.textContent = won ? "对" : "答";
    els.resultOverline.textContent = won ? "猜对了" : "本局答案";
    els.resultName.textContent = currentPerson.name;
    els.resultAlias.textContent = currentPerson.aliasLine.replaceAll(" · ", "，");
    els.resultMeta.textContent = `${displayEra(currentPerson)}　难度 ${difficulty}`;
    els.resultSummary.textContent = displayTitle(currentPerson.summary);
    els.resultAuxLabel.textContent = gameMode === "attribute" ? "对比人物" : "追加线索";
    els.usedClues.textContent = gameMode === "attribute" ? comparisons.length : hintUseCount;
    els.usedGuesses.textContent = attemptCount;
    els.resultSources.innerHTML = "";
    (currentPerson.sources || []).forEach(([label, url]) => {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = displayTitle(label);
      els.resultSources.appendChild(link);
    });

    const topLine = els.resultDialog.querySelector(".result-topline");
    if (won) {
      topLine.style.background = "var(--vermilion)";
      els.resultMark.style.background = "var(--vermilion)";
    } else {
      topLine.style.background = "var(--jade)";
      els.resultMark.style.background = "var(--jade)";
    }

    openDialog(els.resultDialog);
  }

  function buildLibrary(query = "") {
    els.libraryGrid.innerHTML = "";
    const needle = normalizeAnswer(query);
    const matches = people.filter((person) => {
      if (!needle) return true;
      return [person.name, person.era, displayEra(person), person.aliasLine, ...(person.aliases || [])]
        .some((value) => normalizeAnswer(value).includes(needle));
    });
    const clueCounts = people.map((person) => person.clues.length);
    const range = clueCounts.length ? `${Math.min(...clueCounts)}—${Math.max(...clueCounts)}` : "0";
    els.libraryIntro.textContent = needle
      ? `找到 ${matches.length} 位文人`
      : `共收录 ${people.length} 位文人，每人有 ${range} 条线索。`;
    matches.forEach((person) => {
      const item = document.createElement("div");
      item.className = "library-person";
      const name = document.createElement("b");
      name.textContent = person.name;
      const detail = document.createElement("span");
      detail.textContent = `${displayEra(person)}（${difficultyLabels[person.difficulty]}）`;
      item.append(name, detail);
      els.libraryGrid.appendChild(item);
    });
    if (!matches.length) {
      const empty = document.createElement("div");
      empty.className = "library-empty";
      empty.textContent = "未找到这位文人，换个姓名或朝代试试。";
      els.libraryGrid.appendChild(empty);
    }
  }

  function refreshDifficultyChooser() {
    els.modeOptions.querySelectorAll("[data-mode]").forEach((button) => {
      const selected = button.dataset.mode === pendingMode;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    els.difficultyOptions.querySelectorAll("[data-difficulty]").forEach((button) => {
      const level = Number(button.dataset.difficulty);
      const bandCount = people.filter((person) => Number(person.difficulty || 3) === level).length;
      const eligibleCount = people.filter((person) => Number(person.difficulty || 3) <= level).length;
      const band = document.createElement("span");
      const pool = document.createElement("span");
      band.textContent = `本档 ${bandCount} 人`;
      pool.textContent = `共 ${eligibleCount} 人`;
      button.querySelector("em").replaceChildren(band, pool);
      button.classList.toggle("selected", level === pendingDifficulty);
      button.setAttribute("aria-pressed", String(level === pendingDifficulty));
    });
    els.modeButtonValue.textContent = gameMode === "attribute" ? "属性模式" : "线索模式";
    els.difficultyButtonValue.textContent = difficultyLabels[maxDifficulty];
    els.applySetup.textContent = gameStarted ? "开始新一局" : "开始单人游戏";
    if (els.difficultyClose) els.difficultyClose.hidden = !gameStarted;
  }

  function openDifficultyChooser() {
    pendingMode = gameMode;
    pendingDifficulty = maxDifficulty;
    refreshDifficultyChooser();
    openDialog(els.startDialog);
    window.requestAnimationFrame(() => {
      const selected = els.modeOptions.querySelector(".mode-option.selected");
      if (selected) selected.focus({ preventScroll: true });
    });
  }

  function chooseDifficulty(level) {
    pendingDifficulty = level;
    refreshDifficultyChooser();
  }

  function applySetup() {
    maxDifficulty = pendingDifficulty;
    gameMode = pendingMode;
    saveDifficulty();
    saveMode();
    if (els.startDialog.open) els.startDialog.close();
    gameStarted = true;
    refreshDifficultyChooser();
    startRound();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function beginNextRound() {
    if (els.resultDialog.open) els.resultDialog.close();
    startRound();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openDialog(dialog) {
    if (dialog && typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
  }

  function playTone(type) {
    if (!soundEnabled) return;
    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      const now = audioContext.currentTime;
      const gain = audioContext.createGain();
      gain.connect(audioContext.destination);
      gain.gain.setValueAtTime(0.0001, now);

      if (type === "win") {
        [392, 523.25, 659.25].forEach((frequency, index) => {
          const oscillator = audioContext.createOscillator();
          oscillator.type = "sine";
          oscillator.frequency.value = frequency;
          oscillator.connect(gain);
          oscillator.start(now + index * 0.09);
          oscillator.stop(now + index * 0.09 + 0.35);
        });
        gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
      } else {
        const oscillator = audioContext.createOscillator();
        oscillator.type = type === "wrong" ? "triangle" : "sine";
        oscillator.frequency.setValueAtTime(type === "wrong" ? 180 : 260, now);
        oscillator.frequency.exponentialRampToValueAtTime(type === "wrong" ? 135 : 210, now + 0.18);
        oscillator.connect(gain);
        oscillator.start(now);
        oscillator.stop(now + 0.2);
        gain.gain.exponentialRampToValueAtTime(0.055, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      }
    } catch (_) {
      // 浏览器阻止声音时静默继续。
    }
  }

  els.form.addEventListener("submit", handleGuess);
  els.nextClueButton.addEventListener("click", revealNextClue);
  els.clueHintRevealButton.addEventListener("click", revealDifficultyHint);
  els.attributeHintRevealButton.addEventListener("click", revealDifficultyHint);
  els.giveUp.addEventListener("click", () => finishRound(false));
  els.nextRound.addEventListener("click", beginNextRound);
  els.nextRoundInline.addEventListener("click", beginNextRound);
  els.returnToRound.addEventListener("click", () => els.resultDialog.close());
  els.reopenResult.addEventListener("click", () => openDialog(els.resultDialog));
  els.resultDialog.addEventListener("cancel", (event) => event.preventDefault());
  els.startDialog.addEventListener("cancel", (event) => {
    if (!gameStarted) event.preventDefault();
  });

  els.sound.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    els.sound.setAttribute("aria-pressed", String(soundEnabled));
    els.sound.setAttribute("aria-label", soundEnabled ? "关闭音效" : "开启音效");
    if (soundEnabled) playTone("tap");
  });

  els.howToButton.addEventListener("click", () => openDialog(els.howToDialog));
  els.modeButton.addEventListener("click", openDifficultyChooser);
  els.difficultyButton.addEventListener("click", openDifficultyChooser);
  els.libraryButton.addEventListener("click", () => openDialog(els.libraryDialog));
  els.backgroundButton.addEventListener("click", () => openDialog(els.backgroundDialog));
  els.sourceInfoButton.addEventListener("click", () => openDialog(els.sourceDialog));
  if (els.difficultyClose) els.difficultyClose.addEventListener("click", () => {
    pendingMode = gameMode;
    pendingDifficulty = maxDifficulty;
    els.startDialog.close();
  });

  els.modeOptions.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      pendingMode = button.dataset.mode;
      refreshDifficultyChooser();
    });
  });

  els.difficultyOptions.querySelectorAll("[data-difficulty]").forEach((button) => {
    button.addEventListener("click", () => chooseDifficulty(Number(button.dataset.difficulty)));
  });
  els.applySetup.addEventListener("click", applySetup);

  els.backgroundOptions.querySelectorAll("[data-background]").forEach((button) => {
    button.addEventListener("click", () => applyBackground(button.dataset.background, true));
  });

  document.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => button.closest("dialog").close());
  });

  document.querySelectorAll(".app-dialog").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (dialog === els.startDialog || !event.detail || dialog.querySelector("#duelWaiting:not([hidden])")) return;
      const bounds = dialog.getBoundingClientRect();
      const outside = event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom;
      if (outside) dialog.close();
    });
  });

  els.librarySearch.addEventListener("input", (event) => buildLibrary(event.target.value));

  buildDatalist();
  buildLibrary();
  applyBackground(pageBackground);
  updateStatsView();
  refreshDifficultyChooser();
  openDifficultyChooser();
})();
