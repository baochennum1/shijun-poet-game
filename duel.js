(function () {
  "use strict";

  const $ = selector => document.querySelector(selector);
  const els = {
    startButton: $("#startDuelButton"),
    levels: $("#duelLevels"),
    choices: $("#duelLevelOptions"),
    summary: $("#duelLevelSummary"),
    waitingTitle: $("#waitingTitle"),
    network: $("#duelConnectionStatus"),
    lineTitle: $("#duelLinesTitle"),
    authorTitle: $("#duelAuthorsTitle"),
    minimize: $("#minimizeDuel"),
    openButton: $("#duelButton"),
    lobbyDialog: $("#duelLobbyDialog"),
    lobbyHome: $("#duelLobbyHome"),
    waiting: $("#duelWaiting"),
    nameInput: $("#duelNameInput"),
    roomCodeInput: $("#roomCodeInput"),
    createButton: $("#createRoomButton"),
    joinButton: $("#joinRoomButton"),
    lobbyFeedback: $("#duelLobbyFeedback"),
    waitingRoomCode: $("#duelRoomCode"),
    copyNote: $("#duelCopyNote"),
    waitingPlayers: $("#duelWaitingPlayers"),
    leaveWaiting: $("#leaveWaitingRoomButton"),
    gameDialog: $("#duelGameDialog"),
    gameRoomCode: $("#duelGameRoomCode"),
    setTitle: $("#duelSetTitle"),
    clock: $("#duelClockValue"),
    scoreboard: $("#duelScoreboard"),
    lines: $("#duelLines"),
    authors: $("#duelAuthors"),
    gameFeedback: $("#duelGameFeedback"),
    finishButton: $("#finishDuelButton"),
    result: $("#duelResult"),
    resultMark: $("#duelResultMark"),
    resultTitle: $("#duelResultTitle"),
    resultReason: $("#duelResultReason"),
    finalScores: $("#duelFinalScores"),
    closeResult: $("#closeDuelResultButton")
  };

  const SESSION_KEY = "shijun-duel-session";
  const NAME_KEY = "shijun-duel-name";
  let session = null;
  let connection = null;
  let roomState = null;
  let selectedLineId = null;
  let pending = null;
  let serverOffsetMs = 0;
  let networkStatus = "";
  let difficulty = 2;
  let lobbyBusy = false;

  function restore() {
    try {
      els.nameInput.value = localStorage.getItem(NAME_KEY) || "";
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
      if (saved && /^[A-Z2-9]{6}$/.test(saved.code) && saved.playerId && saved.token) saveSession(saved);
    } catch { /* Private browsing may disallow storage. */ }
  }

  function saveSession(value) {
    session = value;
    try {
      if (value) sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch { /* Play remains available in memory. */ }
    for (const button of [els.openButton, els.startButton]) {
      button.classList.toggle("has-room", !!value);
      button.textContent = value ? "返回对局" : "双人对抗";
    }
  }

  function openDialog(dialog) {
    if (!dialog.open) dialog.showModal();
  }

  function setLobbyBusy(busy) {
    lobbyBusy = busy;
    for (const control of [els.createButton, els.joinButton, els.nameInput, els.roomCodeInput, els.levels]) {
      control.disabled = busy;
    }
  }

  function showLobbyHome(message = "") {
    els.lobbyHome.hidden = false;
    els.waiting.hidden = true;
    els.lobbyFeedback.textContent = message;
    els.lobbyFeedback.classList.toggle("error", Boolean(message));
    els.copyNote.textContent = "点击房间码即可复制";
  }

  function updateSummary() {
    const [familiar, medium, rare] = DUEL_LEVELS[difficulty - 1].mix;
    els.summary.textContent = "常见 " + familiar + " 句，进阶 " + medium + " 句" +
      (rare ? "，较冷门 " + rare + " 句" : "");
  }

  DUEL_LEVELS.forEach((level, index) => {
    const item = document.createElement("label");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "duelDifficulty";
    input.value = index + 1;
    input.checked = difficulty === index + 1;
    input.addEventListener("change", () => {
      difficulty = index + 1;
      updateSummary();
    });
    const label = document.createElement("b");
    label.textContent = level.label;
    const detail = document.createElement("span");
    detail.textContent = level.count + " 句，" + level.authors + " 位作者";
    item.append(input, label, detail);
    els.choices.append(item);
  });
  updateSummary();

  function formatTime(milliseconds) {
    const safe = Math.max(0, milliseconds || 0);
    const totalSeconds = Math.floor(safe / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function selfPlayer() {
    return roomState?.players.find((player) => player.id === roomState.selfPlayerId) || null;
  }

  function renderWaiting() {
    els.lobbyHome.hidden = true;
    els.waiting.hidden = false;
    els.waitingRoomCode.textContent = session.code;
    const level = DUEL_LEVELS[(roomState?.difficulty ?? difficulty) - 1];
    els.waitingTitle.textContent = roomState ? level.label + "（" + level.count + " 句，" + level.authors + " 位作者）" : "正在返回房间";
    els.waitingPlayers.replaceChildren();
    const names = [selfPlayer()?.name || els.nameInput.value, "等待好友加入"];
    names.forEach((name, index) => {
      const item = document.createElement("div");
      item.className = index ? "duel-waiting-player empty" : "duel-waiting-player";
      item.innerHTML = "<span aria-hidden='true'></span><b></b><small></small>";
      item.firstChild.textContent = index ? "友" : "我";
      item.querySelector("b").textContent = name;
      item.lastChild.textContent = index ? "好友输入房间码" : networkStatus || "已连接";
      els.waitingPlayers.append(item);
    });
  }

  function renderScoreboard() {
    els.scoreboard.innerHTML = "";
    roomState.players.forEach((player) => {
      const card = document.createElement("article");
      card.className = `duel-score-card${player.id === roomState.selfPlayerId ? " self" : ""}${player.finished ? " finished" : ""}`;
      card.dataset.playerId = player.id;
      const name = document.createElement("span");
      name.textContent = player.id === roomState.selfPlayerId ? `我　${player.name}` : player.name;
      name.title = player.name;
      const score = document.createElement("b");
      score.textContent = player.score;
      const meta = document.createElement("small");
      meta.innerHTML = `<span class="duel-player-time">${formatTime(player.elapsedMs)}</span> ${player.finished ? "已结束" : "答题中"}`;
      card.append(name, score, meta);
      els.scoreboard.appendChild(card);
    });
  }

  function makeChoices() {
    els.lines.replaceChildren();
    els.authors.replaceChildren();
    els.lines.parentElement.scrollTop = 0;
    els.authors.parentElement.scrollTop = 0;
    roomState.game.lines.forEach((line, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.lineId = line.id;
      button.innerHTML = "<span></span><b></b><small></small>";
      button.firstChild.textContent = String(index + 1).padStart(2, "0");
      button.querySelector("b").textContent = line.text;
      button.addEventListener("click", () => {
        selectedLineId = line.id === selectedLineId ? null : line.id;
        feedback(selectedLineId ? "已选第 " + (index + 1) + " 句，请点作者" : "请选择诗句");
        renderChoices();
      });
      els.lines.append(button);
    });
    for (const author of roomState.game.authors) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "duel-author-button";
      button.dataset.authorId = author.id;
      button.textContent = author.name;
      button.addEventListener("click", () => submit("answer", author));
      els.authors.append(button);
    }
  }

  function feedback(message, type = "") {
    els.gameFeedback.className = "duel-feedback " + type;
    els.gameFeedback.textContent = message;
  }

  function renderChoices() {
    const self = selfPlayer();
    const disabled = roomState.status !== "active" || self.finished || !!pending;
    const lines = roomState.game.lines;
    const left = lines.filter(line => !line.claimedBy).length;
    els.lineTitle.textContent = "还剩 " + left + " / " + lines.length + " 句";
    if (selectedLineId && lines.find(line => line.id === selectedLineId)?.claimedBy) {
      if (!pending) feedback("这句已被抢答，请另选一句");
      selectedLineId = null;
    }
    lines.forEach((line, index) => {
      const button = els.lines.children[index];
      const selected = line.id === selectedLineId;
      const mine = line.claimedBy === self.id;
      button.className = "duel-line-button";
      if (selected) button.classList.add("selected");
      if (line.claimedBy) button.classList.add(mine ? "claimed-self" : "claimed-other");
      button.setAttribute("aria-pressed", selected);
      button.disabled = disabled || Boolean(line.claimedBy);
      button.lastChild.textContent = line.claimedBy ? (mine ? "我" : "对手") : selected ? (pending ? "判定中" : "已选") : "";
    });
    els.authorTitle.textContent = selectedLineId ? "请选作者" : "候选作者";
    for (const button of els.authors.children) {
      button.disabled = disabled || !selectedLineId;
      button.classList.toggle("pending", button.dataset.authorId === pending?.authorId);
    }
    els.finishButton.disabled = disabled;
    els.finishButton.textContent = self.finished ? "等待对手结束" : "结束作答";
    els.minimize.disabled = Boolean(pending);
  }

  function renderResult() {
    const result = roomState.game.result;
    const winner = roomState.players.find((player) => player.id === result?.winnerPlayerId);
    const selfWon = winner?.id === roomState.selfPlayerId;
    els.result.hidden = false;
    els.closeResult.focus({ preventScroll: true });
    els.resultMark.textContent = winner ? selfWon ? "胜" : "负" : "和";
    els.resultMark.style.background = winner && !selfWon ? "var(--jade)" : "var(--vermilion)";
    els.resultTitle.textContent = winner ? selfWon ? "你获胜了" : `${winner.name}获胜` : "本局平局";
    els.resultReason.textContent = !winner
      ? "双方分数与用时完全相同。"
      : result.reason === "time"
        ? "双方同分，" + (selfWon ? "你" : "对手") + "用时更短。"
        : (selfWon ? "你的分数更高。" : "对手的分数更高。");
    const ranked = [...roomState.players].sort((left, right) => right.score - left.score || left.elapsedMs - right.elapsedMs);
    els.finalScores.innerHTML = "";
    ranked.forEach((player, index) => {
      const row = document.createElement("div");
      row.innerHTML = `<span>${winner ? index + 1 : "平"}</span><b></b><strong>${player.score} 分</strong><small>${formatTime(player.elapsedMs)}.${String(player.elapsedMs % 1000).padStart(3, "0")}</small>`;
      row.querySelector("b").textContent = player.id === roomState.selfPlayerId ? `${player.name}（你）` : player.name;
      els.finalScores.appendChild(row);
    });
  }

  function applyState(state) {
    if (!session || state.code !== session.code || state.selfPlayerId !== session.playerId) return;
    if (roomState && (roomState.revision > state.revision ||
        (roomState.revision === state.revision && roomState.serverNow > state.serverNow))) return;
    const firstGame = !roomState?.game;
    roomState = state;
    serverOffsetMs = state.serverNow - Date.now();
    if (state.status === "waiting") {
      renderWaiting();
      openDialog(els.lobbyDialog);
      return;
    }
    if (els.lobbyDialog.open) els.lobbyDialog.close();
    els.gameRoomCode.textContent = state.code;
    els.setTitle.textContent = state.game.title;
    els.result.hidden = state.status !== "ended";
    if (firstGame) {
      makeChoices();
      feedback("先选诗句，再点作者");
    }
    if (selfPlayer().finished) feedback("你已结束作答");
    renderScoreboard();
    renderChoices();
    updateLiveTime();
    openDialog(els.gameDialog);
    if (state.status === "ended") {
      stopConnection();
      renderResult();
    }
  }

  function stopConnection() {
    connection?.close();
    connection = null;
    els.network.textContent = networkStatus = "";
  }

  function resetRoom(message = "") {
    stopConnection();
    saveSession(null);
    roomState = selectedLineId = pending = null;
    els.gameDialog.close();
    els.result.hidden = true;
    showLobbyHome(message);
    if (message) openDialog(els.lobbyDialog);
  }

  function connect() {
    if (connection || !session) return;
    connection = new DuelConnection(session, applyState, resetRoom, status => {
      els.network.textContent = networkStatus = status;
      if (els.lobbyDialog.open && !els.waiting.hidden) renderWaiting();
    });
    connection.start();
  }

  async function enterRoom(join) {
    if (lobbyBusy || session) return;
    const name = els.nameInput.value.trim();
    const code = els.roomCodeInput.value.trim().toUpperCase();
    if (!name) {
      els.nameInput.focus();
      return showLobbyHome("请先输入昵称");
    }
    if (join && !/^[A-Z2-9]{6}$/.test(code)) return showLobbyHome("请输入六位房间码");
    setLobbyBusy(true);
    showLobbyHome();
    els.lobbyFeedback.textContent = join ? "正在加入房间" : "正在创建房间";
    try {
      const data = await duelPost(join ? "/api/rooms/" + code + "/join" : "/api/rooms",
        join ? { name } : { name, difficulty }, 60000);
      if (data.error) return showLobbyHome(data.error);
      try { localStorage.setItem(NAME_KEY, name); } catch { /* Optional. */ }
      saveSession({ code: data.code, playerId: data.playerId, token: data.token });
      els.roomCodeInput.value = "";
      if (els.lobbyDialog.open) {
        applyState(data.state);
        connect();
      }
    } catch (error) {
      showLobbyHome(error.message);
    } finally {
      setLobbyBusy(false);
    }
  }

  async function submit(type, author) {
    if (!connection || pending || selfPlayer()?.finished || roomState?.status !== "active") return;
    if (type === "answer" && !selectedLineId) return;
    const action = type === "answer" ? { lineId: selectedLineId, authorId: author.id } : {};
    pending = action;
    feedback(author ? "判定中" : "正在提交", "busy");
    renderChoices();
    try {
      const data = await connection.submit(type, action);
      if (pending !== action) return;
      pending = selectedLineId = null;
      if (data.error) feedback(data.error, "error");
      else if (author) feedback((data.correct ? "答对 ＋2" : "答错 －1") + "（" + author.name + "）", data.correct ? "" : "error");
      if (data.state) applyState(data.state);
    } catch (error) {
      if (pending === action) feedback(error.message, "error");
    } finally {
      if (pending === action) pending = null;
      if (roomState?.game && !pending) renderChoices();
    }
  }

  function finishDuel() {
    if (pending || selfPlayer()?.finished) return;
    if (window.confirm("确定结束作答吗？结束后就不能继续答题了。")) submit("finish");
  }

  function leaveWaitingRoom() {
    if (!session) return;
    const current = session;
    resetRoom();
    duelPost("/api/rooms/" + current.code + "/leave", current).catch(() => {});
  }

  async function copyRoomCode() {
    if (!session) return;
    try {
      await navigator.clipboard.writeText(session.code);
      els.copyNote.textContent = "房间码已复制";
    } catch {
      els.copyNote.textContent = "请手动复制 " + session.code;
    }
  }

  function updateLiveTime() {
    if (!roomState?.game || !els.result.hidden) return;
    const serverNow = Date.now() + serverOffsetMs;
    const remaining = Math.max(0, roomState.game.deadlineAt - serverNow);
    els.clock.textContent = formatTime(Math.ceil(remaining / 1000) * 1000);
    roomState.players.forEach((player, index) => {
      const card = els.scoreboard.children[index].querySelector(".duel-player-time");
      const elapsed = player.finished ? player.elapsedMs :
        Math.min(serverNow, roomState.game.deadlineAt) - roomState.game.startedAt;
      card.textContent = formatTime(elapsed);
    });
  }

  function minimize() {
    if (pending) return;
    if (roomState?.status === "ended") return resetRoom();
    stopConnection();
    roomState = selectedLineId = null;
    els.gameDialog.close();
    els.lobbyDialog.close();
  }

  function openLobby() {
    if (lobbyBusy) return openDialog(els.lobbyDialog);
    if (session) {
      networkStatus = "正在连接";
      renderWaiting();
      openDialog(els.lobbyDialog);
      connect();
    } else {
      showLobbyHome();
      openDialog(els.lobbyDialog);
      if (!els.nameInput.value && !matchMedia("(pointer: coarse)").matches) els.nameInput.focus({ preventScroll: true });
    }
  }

  els.openButton.addEventListener("click", openLobby);
  els.startButton.addEventListener("click", openLobby);
  els.createButton.addEventListener("click", () => enterRoom(false));
  els.joinButton.addEventListener("click", () => enterRoom(true));
  els.roomCodeInput.addEventListener("input", () => {
    els.roomCodeInput.value = els.roomCodeInput.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  });
  for (const field of [els.nameInput, els.roomCodeInput]) {
    field.addEventListener("keydown", event => {
      if (!event.isComposing && event.key === "Enter") enterRoom(field === els.roomCodeInput || !!els.roomCodeInput.value);
    });
  }
  els.waitingRoomCode.addEventListener("click", copyRoomCode);
  els.leaveWaiting.addEventListener("click", leaveWaitingRoom);
  els.finishButton.addEventListener("click", finishDuel);
  els.minimize.addEventListener("click", minimize);
  els.closeResult.addEventListener("click", () => resetRoom());
  els.lobbyDialog.addEventListener("close", () => {
    if (!els.lobbyDialog.open && !roomState?.game && session) minimize();
  });
  els.gameDialog.addEventListener("cancel", event => {
    event.preventDefault();
    minimize();
  });
  window.addEventListener("online", () => connection?.start());
  window.addEventListener("pageshow", event => {
    if (event.persisted && session && roomState?.status !== "ended" && (els.gameDialog.open || els.lobbyDialog.open)) {
      stopConnection();
      connect();
    }
  });

  restore();
  if (session) openLobby();
  window.setInterval(updateLiveTime, 250);
})();
