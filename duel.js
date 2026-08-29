(function () {
  "use strict";

  const els = {
    openButton: document.querySelector("#duelButton"),
    lobbyDialog: document.querySelector("#duelLobbyDialog"),
    lobbyHome: document.querySelector("#duelLobbyHome"),
    waiting: document.querySelector("#duelWaiting"),
    nameInput: document.querySelector("#duelNameInput"),
    roomCodeInput: document.querySelector("#roomCodeInput"),
    createButton: document.querySelector("#createRoomButton"),
    joinButton: document.querySelector("#joinRoomButton"),
    lobbyFeedback: document.querySelector("#duelLobbyFeedback"),
    waitingRoomCode: document.querySelector("#duelRoomCode"),
    copyNote: document.querySelector("#duelCopyNote"),
    waitingPlayers: document.querySelector("#duelWaitingPlayers"),
    leaveWaiting: document.querySelector("#leaveWaitingRoomButton"),
    gameDialog: document.querySelector("#duelGameDialog"),
    gameRoomCode: document.querySelector("#duelGameRoomCode"),
    setTitle: document.querySelector("#duelSetTitle"),
    clock: document.querySelector("#duelClockValue"),
    scoreboard: document.querySelector("#duelScoreboard"),
    lines: document.querySelector("#duelLines"),
    authors: document.querySelector("#duelAuthors"),
    gameFeedback: document.querySelector("#duelGameFeedback"),
    finishButton: document.querySelector("#finishDuelButton"),
    result: document.querySelector("#duelResult"),
    resultMark: document.querySelector("#duelResultMark"),
    resultTitle: document.querySelector("#duelResultTitle"),
    resultReason: document.querySelector("#duelResultReason"),
    finalScores: document.querySelector("#duelFinalScores"),
    closeResult: document.querySelector("#closeDuelResultButton")
  };

  const SESSION_KEY = "shijun-duel-session";
  const NAME_KEY = "shijun-duel-name";
  let session = readSession();
  let roomState = null;
  let eventSource = null;
  let selectedLineId = null;
  let submitting = false;
  let serverOffsetMs = 0;

  function readSession() {
    try {
      const parsed = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      return parsed && parsed.code && parsed.playerId && parsed.token ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function saveSession(value) {
    session = value;
    try {
      if (value) localStorage.setItem(SESSION_KEY, JSON.stringify(value));
      else localStorage.removeItem(SESSION_KEY);
    } catch (_) {
      // 无法持久化时仍可继续当前对局。
    }
    els.openButton.classList.toggle("has-room", Boolean(value));
  }

  function saveName(name) {
    try {
      localStorage.setItem(NAME_KEY, name);
    } catch (_) {
      // 忽略隐私模式限制。
    }
  }

  function restoredName() {
    try {
      return localStorage.getItem(NAME_KEY) || "";
    } catch (_) {
      return "";
    }
  }

  function openDialog(dialog) {
    if (dialog && !dialog.open && typeof dialog.showModal === "function") dialog.showModal();
  }

  async function api(path, options = {}) {
    let response;
    try {
      response = await fetch(path, {
        ...options,
        headers: { "Content-Type": "application/json", ...(options.headers || {}) }
      });
    } catch (_) {
      throw new Error("无法连接对战服务器。请通过网站地址打开本页，而不是直接双击 HTML 文件。");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || "请求没有成功，请稍后再试");
      error.data = data;
      throw error;
    }
    return data;
  }

  function sessionQuery() {
    if (!session) return "";
    return new URLSearchParams({ playerId: session.playerId, token: session.token }).toString();
  }

  function sessionBody(extra = {}) {
    return JSON.stringify({ playerId: session.playerId, token: session.token, ...extra });
  }

  function setLobbyBusy(busy) {
    els.createButton.disabled = busy;
    els.joinButton.disabled = busy;
    els.nameInput.disabled = busy;
    els.roomCodeInput.disabled = busy;
  }

  function showLobbyHome() {
    els.lobbyHome.hidden = false;
    els.waiting.hidden = true;
    els.lobbyFeedback.innerHTML = "&nbsp;";
  }

  function showLobbyFeedback(message, isError = false) {
    els.lobbyFeedback.textContent = message;
    els.lobbyFeedback.classList.toggle("error", isError);
  }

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

  function connectEvents() {
    if (!session || typeof EventSource === "undefined") return;
    if (eventSource) eventSource.close();
    eventSource = new EventSource(`/api/rooms/${session.code}/events?${sessionQuery()}`);
    eventSource.addEventListener("state", (event) => {
      try {
        applyState(JSON.parse(event.data));
      } catch (_) {
        // 忽略不完整的网络事件，等待下一次状态同步。
      }
    });
    eventSource.onerror = () => {
      els.openButton.classList.add("reconnecting");
      if (roomState?.status === "active") els.gameFeedback.textContent = "正在重新连接房间……";
    };
    eventSource.onopen = () => els.openButton.classList.remove("reconnecting");
  }

  function closeEvents() {
    if (eventSource) eventSource.close();
    eventSource = null;
    els.openButton.classList.remove("reconnecting");
  }

  async function resumeRoom() {
    if (!session) return false;
    try {
      const data = await api(`/api/rooms/${session.code}/state?${sessionQuery()}`);
      applyState(data.state);
      connectEvents();
      return true;
    } catch (_) {
      closeEvents();
      saveSession(null);
      roomState = null;
      return false;
    }
  }

  function renderWaiting() {
    if (!roomState) return;
    els.lobbyHome.hidden = true;
    els.waiting.hidden = false;
    els.waitingRoomCode.textContent = roomState.code;
    els.waitingPlayers.innerHTML = "";
    roomState.players.forEach((player) => {
      const item = document.createElement("div");
      item.className = "duel-waiting-player";
      item.innerHTML = `<span aria-hidden="true">${player.id === roomState.selfPlayerId ? "我" : "友"}</span><b></b><small>${player.connected ? "已连接" : "等待连接"}</small>`;
      item.querySelector("b").textContent = player.name;
      els.waitingPlayers.appendChild(item);
    });
    const empty = document.createElement("div");
    empty.className = "duel-waiting-player empty";
    empty.innerHTML = "<span aria-hidden=\"true\">？</span><b>等待另一位玩家</b><small>房间可容纳两人</small>";
    if (roomState.players.length < 2) els.waitingPlayers.appendChild(empty);
  }

  function renderScoreboard() {
    els.scoreboard.innerHTML = "";
    roomState.players.forEach((player) => {
      const card = document.createElement("article");
      card.className = `duel-score-card${player.id === roomState.selfPlayerId ? " self" : ""}${player.finished ? " finished" : ""}`;
      card.dataset.playerId = player.id;
      const name = document.createElement("span");
      name.textContent = player.id === roomState.selfPlayerId ? `${player.name}（你）` : player.name;
      const score = document.createElement("b");
      score.textContent = player.score;
      const meta = document.createElement("small");
      meta.innerHTML = `<span class="duel-player-time">${formatTime(player.elapsedMs)}</span> · ${player.finished ? "已结束" : "作答中"}`;
      card.append(name, score, meta);
      els.scoreboard.appendChild(card);
    });
  }

  function renderLines() {
    const self = selfPlayer();
    const disabled = roomState.status !== "active" || self?.finished || submitting;
    if (!roomState.game.lines.some((line) => line.id === selectedLineId && !line.claimedBy)) selectedLineId = null;
    els.lines.innerHTML = "";
    roomState.game.lines.forEach((line, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "duel-line-button";
      button.dataset.lineId = line.id;
      if (line.id === selectedLineId) button.classList.add("selected");
      if (line.claimedBy) button.classList.add(line.claimedBy === roomState.selfPlayerId ? "claimed-self" : "claimed-other");
      button.disabled = disabled || Boolean(line.claimedBy);
      const number = document.createElement("span");
      number.textContent = String(index + 1).padStart(2, "0");
      const text = document.createElement("b");
      text.textContent = line.text;
      const owner = document.createElement("small");
      owner.textContent = line.claimedBy ? `${line.claimedBy === roomState.selfPlayerId ? "你" : line.claimedByName}已答出` : "待配对";
      button.append(number, text, owner);
      button.addEventListener("click", () => {
        selectedLineId = line.id;
        els.gameFeedback.textContent = "诗句已选，请点击右侧作者。";
        renderLines();
        renderAuthors();
      });
      els.lines.appendChild(button);
    });
  }

  function renderAuthors() {
    const self = selfPlayer();
    const disabled = roomState.status !== "active" || self?.finished || submitting || !selectedLineId;
    els.authors.innerHTML = "";
    roomState.game.authors.forEach((author) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "duel-author-button";
      button.dataset.authorId = author.id;
      button.textContent = author.name;
      button.disabled = disabled;
      button.addEventListener("click", () => submitAnswer(author));
      els.authors.appendChild(button);
    });
  }

  function renderResult() {
    const result = roomState.game.result;
    const winner = roomState.players.find((player) => player.id === result?.winnerPlayerId);
    const selfWon = winner?.id === roomState.selfPlayerId;
    els.result.hidden = false;
    els.resultMark.textContent = winner ? selfWon ? "胜" : "负" : "和";
    els.resultMark.style.background = winner && !selfWon ? "var(--jade)" : "var(--vermilion)";
    els.resultTitle.textContent = winner ? selfWon ? "你获胜了" : `${winner.name}获胜` : "本局平手";
    els.resultReason.textContent = !winner
      ? "双方分数与用时完全相同。"
      : result.reason === "time"
        ? "双方同分，以更短的作答时间决胜。"
        : "分数更高者获胜。";
    const ranked = [...roomState.players].sort((left, right) => right.score - left.score || left.elapsedMs - right.elapsedMs);
    els.finalScores.innerHTML = "";
    ranked.forEach((player, index) => {
      const row = document.createElement("div");
      row.innerHTML = `<span>${index + 1}</span><b></b><strong>${player.score} 分</strong><small>${formatTime(player.elapsedMs)}</small>`;
      row.querySelector("b").textContent = player.id === roomState.selfPlayerId ? `${player.name}（你）` : player.name;
      els.finalScores.appendChild(row);
    });
  }

  function renderGame() {
    if (!roomState?.game) return;
    els.gameRoomCode.textContent = roomState.code;
    els.setTitle.textContent = roomState.game.title;
    renderScoreboard();
    renderLines();
    renderAuthors();
    const self = selfPlayer();
    els.finishButton.disabled = roomState.status !== "active" || self?.finished;
    els.finishButton.textContent = self?.finished ? "等待对手结束" : "结束我的作答";
    els.result.hidden = roomState.status !== "ended";
    if (roomState.status === "ended") renderResult();
    updateLiveTime();
  }

  function applyState(nextState) {
    roomState = nextState;
    serverOffsetMs = Number(nextState.serverNow || Date.now()) - Date.now();
    els.openButton.classList.remove("reconnecting");
    if (nextState.status === "waiting") {
      renderWaiting();
      openDialog(els.lobbyDialog);
      return;
    }
    if (els.lobbyDialog.open) els.lobbyDialog.close();
    renderGame();
    openDialog(els.gameDialog);
  }

  async function createRoom() {
    const name = els.nameInput.value.trim();
    if (!name) return showLobbyFeedback("请先写下你的称呼。", true);
    setLobbyBusy(true);
    showLobbyFeedback("正在布置房间……");
    try {
      const data = await api("/api/rooms", { method: "POST", body: JSON.stringify({ name }) });
      saveName(name);
      saveSession({ code: data.code, playerId: data.playerId, token: data.token });
      applyState(data.state);
      connectEvents();
    } catch (error) {
      showLobbyFeedback(error.message, true);
    } finally {
      setLobbyBusy(false);
    }
  }

  async function joinRoom() {
    const name = els.nameInput.value.trim();
    const code = els.roomCodeInput.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    els.roomCodeInput.value = code;
    if (!name) return showLobbyFeedback("请先写下你的称呼。", true);
    if (code.length !== 6) return showLobbyFeedback("房间码应为六位字母或数字。", true);
    setLobbyBusy(true);
    showLobbyFeedback("正在叩门……");
    try {
      const data = await api(`/api/rooms/${code}/join`, { method: "POST", body: JSON.stringify({ name }) });
      saveName(name);
      saveSession({ code: data.code, playerId: data.playerId, token: data.token });
      applyState(data.state);
      connectEvents();
    } catch (error) {
      showLobbyFeedback(error.message, true);
    } finally {
      setLobbyBusy(false);
    }
  }

  async function submitAnswer(author) {
    if (!session || !selectedLineId || submitting) return;
    submitting = true;
    renderLines();
    renderAuthors();
    try {
      const data = await api(`/api/rooms/${session.code}/answer`, {
        method: "POST",
        body: sessionBody({ lineId: selectedLineId, authorId: author.id })
      });
      els.gameFeedback.textContent = data.correct ? `对应正确：${author.name}，加 2 分。` : `并非 ${author.name}，扣 1 分。`;
      selectedLineId = null;
      applyState(data.state);
    } catch (error) {
      if (error.data?.state) applyState(error.data.state);
      els.gameFeedback.textContent = error.message;
      selectedLineId = null;
    } finally {
      submitting = false;
      if (roomState?.game) {
        renderLines();
        renderAuthors();
      }
    }
  }

  async function finishDuel() {
    const self = selfPlayer();
    if (!session || self?.finished || roomState?.status !== "active") return;
    if (!window.confirm("结束后不能继续配对；若对手仍在作答，你可以留在这里等待结果。确定结束吗？")) return;
    els.finishButton.disabled = true;
    try {
      const data = await api(`/api/rooms/${session.code}/finish`, { method: "POST", body: sessionBody() });
      applyState(data.state);
      els.gameFeedback.textContent = roomState.status === "ended" ? "本局已经结束。" : "你已结束作答，正在等待对手。";
    } catch (error) {
      if (error.data?.state) applyState(error.data.state);
      els.gameFeedback.textContent = error.message;
    }
  }

  async function leaveWaitingRoom() {
    if (!session) return;
    try {
      await api(`/api/rooms/${session.code}/leave`, { method: "POST", body: sessionBody() });
    } catch (_) {
      // 即使房间已失效，也应允许用户回到大厅。
    }
    closeEvents();
    saveSession(null);
    roomState = null;
    showLobbyHome();
  }

  async function copyRoomCode() {
    if (!roomState?.code) return;
    try {
      await navigator.clipboard.writeText(roomState.code);
      els.copyNote.textContent = "房间码已复制";
    } catch (_) {
      els.copyNote.textContent = `请手动复制：${roomState.code}`;
    }
  }

  function closeResult() {
    if (els.gameDialog.open) els.gameDialog.close();
    closeEvents();
    saveSession(null);
    roomState = null;
    selectedLineId = null;
    els.result.hidden = true;
    showLobbyHome();
  }

  function updateLiveTime() {
    if (!roomState?.game) return;
    const serverNow = Date.now() + serverOffsetMs;
    const remaining = Math.max(0, roomState.game.deadlineAt - serverNow);
    els.clock.textContent = formatTime(remaining);
    roomState.players.forEach((player) => {
      const card = els.scoreboard.querySelector(`[data-player-id="${player.id}"] .duel-player-time`);
      if (!card) return;
      const elapsed = player.finished
        ? player.elapsedMs
        : Math.max(0, Math.min(serverNow, roomState.game.deadlineAt) - roomState.game.startedAt);
      card.textContent = formatTime(elapsed);
    });
  }

  async function openLobby() {
    els.nameInput.value = els.nameInput.value || restoredName();
    if (session) {
      const resumed = await resumeRoom();
      if (resumed) return;
    }
    showLobbyHome();
    openDialog(els.lobbyDialog);
    window.setTimeout(() => els.nameInput.focus({ preventScroll: true }), 80);
  }

  els.openButton.addEventListener("click", openLobby);
  els.createButton.addEventListener("click", createRoom);
  els.joinButton.addEventListener("click", joinRoom);
  els.roomCodeInput.addEventListener("input", () => {
    els.roomCodeInput.value = els.roomCodeInput.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  });
  els.roomCodeInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") joinRoom();
  });
  els.nameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !els.roomCodeInput.value) createRoom();
  });
  els.waitingRoomCode.addEventListener("click", copyRoomCode);
  els.leaveWaiting.addEventListener("click", leaveWaitingRoom);
  els.finishButton.addEventListener("click", finishDuel);
  els.closeResult.addEventListener("click", closeResult);
  els.gameDialog.addEventListener("cancel", (event) => event.preventDefault());

  els.nameInput.value = restoredName();
  saveSession(session);
  window.setInterval(updateLiveTime, 250);
})();
