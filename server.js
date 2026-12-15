"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocket, WebSocketServer } = require("ws");
const { drawRound } = require("./duel-data");
const levels = require("./duel-levels");

const ROOT = __dirname;
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 4173);
const ROUND_DURATION_MS = 3 * 60 * 1000;
const WAITING_ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const ENDED_ROOM_TTL_MS = 30 * 60 * 1000;
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_BODY_BYTES = 16 * 1024;

const rooms = new Map();

const publicFiles = new Set([
  "index.html", "styles.css", "app.js", "data.js", "metadata.js", "duel.js", "duel-levels.js", "duel-connection.js",
  "assets/ink-mountains.png", "assets/bluegreen-landscape.png",
  ...fs.readdirSync(ROOT).filter(file => /^data-poets-[a-z0-9-]+\.js$/.test(file))
]);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png"
};

function json(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(payload));
}

function parseObject(raw) {
  const data = JSON.parse(raw);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid object");
  return data;
}

async function readJson(req) {
  let raw = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
      throw Object.assign(new Error("请求内容过大"), { status: 413 });
    }
  }
  try {
    return parseObject(raw || "{}");
  } catch {
    throw Object.assign(new Error("请求格式不正确"), { status: 400 });
  }
}

function cleanName(value) {
  if (typeof value !== "string") return "";
  return Array.from(value.replace(/[<>·•‧・…⋅∙●○\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, "").trim()).slice(0, 12).join("");
}

function makeRoomCode() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    let code = "";
    for (let index = 0; index < 6; index += 1) code += ROOM_CODE_ALPHABET[crypto.randomInt(ROOM_CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
  throw new Error("暂时无法生成房间码，请稍后再试");
}

function createPlayer(name) {
  return {
    id: crypto.randomUUID(),
    token: crypto.randomBytes(24).toString("base64url"),
    name,
    score: 0,
    finishedAt: null,
    receipts: new Map(),
    sockets: new Set()
  };
}

function createGame(difficulty) {
  const { lines, authors } = drawRound(difficulty);
  const startedAt = Date.now();
  return {
    title: levels[difficulty - 1].label + "（共 " + lines.length + " 句）",
    startedAt,
    deadlineAt: startedAt + ROUND_DURATION_MS,
    endedAt: null,
    lines: lines.map(({ text, author }) => ({ id: crypto.randomUUID(), text, answer: author, claimedBy: null })),
    authors: authors.map(name => ({ id: crypto.randomUUID(), name })),
    result: null
  };
}

function authenticate(room, playerId, token) {
  if (!room) return null;
  const player = room.players.find((entry) => entry.id === playerId);
  if (!player || typeof token !== "string") return null;
  const expected = Buffer.from(player.token);
  const supplied = Buffer.from(String(token || ""));
  return supplied.length === expected.length && crypto.timingSafeEqual(expected, supplied) ? player : null;
}

function publicState(room, selfPlayerId) {
  const now = Date.now();
  const game = room.game;
  return {
    code: room.code,
    status: room.status,
    difficulty: room.difficulty,
    revision: room.revision,
    serverNow: now,
    selfPlayerId,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      score: player.score,
      finished: Boolean(player.finishedAt),
      finishedAt: player.finishedAt,
      elapsedMs: game ? Math.max(0, (player.finishedAt || Math.min(now, game.deadlineAt)) - game.startedAt) : 0
    })),
    game: game ? {
      title: game.title,
      startedAt: game.startedAt,
      deadlineAt: game.deadlineAt,
      endedAt: game.endedAt,
      lines: game.lines.map((line) => ({
        id: line.id,
        text: line.text,
        claimedBy: line.claimedBy
      })),
      authors: game.authors,
      result: game.result
    } : null
  };
}

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function publish(room, except) {
  room.revision++;
  room.updatedAt = Date.now();
  for (const player of room.players) {
    for (const ws of player.sockets) {
      if (ws !== except) send(ws, { type: "state", state: publicState(room, player.id) });
    }
  }
}

function endRoom(room, reason, at) {
  for (const player of room.players) player.finishedAt ??= at;
  const [first, second] = [...room.players].sort((a, b) => b.score - a.score || a.finishedAt - b.finishedAt);
  const sameScore = first.score === second.score;
  const draw = sameScore && first.finishedAt === second.finishedAt;
  room.game.endedAt = at;
  room.game.result = {
    winnerPlayerId: draw ? null : first.id,
    reason: draw ? "draw" : sameScore ? "time" : "score",
    endedBy: reason
  };
  room.status = "ended";
}

function expireGame(room, now) {
  if (room.status === "active" && now >= room.game.deadlineAt) {
    endRoom(room, "timeout", room.game.deadlineAt);
    publish(room);
  }
}

function dropRoom(room) {
  rooms.delete(room.code);
  for (const player of room.players) {
    for (const ws of player.sockets) ws.close(4004, "Room expired");
  }
}

function finishExpiredRooms() {
  const now = Date.now();
  for (const room of rooms.values()) {
    expireGame(room, now);
    const idle = now - room.updatedAt;
    if ((room.status === "waiting" && idle > WAITING_ROOM_TTL_MS) ||
        (room.status === "ended" && idle > ENDED_ROOM_TTL_MS)) dropRoom(room);
  }
}

// Both transports run the same synchronous check and commit without an intervening await.
// Cache just the verdict, never the old score snapshot, when a lost ACK is retried over HTTP.
function perform(room, player, action, body, ws) {
  const now = Date.now();
  expireGame(room, now);
  const reply = (status, data) => ({ status, ...data, state: publicState(room, player.id) });
  if (action === "state") return reply(200);
  if (action === "leave" && room.status === "waiting") {
    dropRoom(room);
    return { status: 200, ok: true };
  }
  const { requestId, lineId, authorId } = body;
  if (requestId !== undefined && (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(requestId))) {
    return reply(400, { error: "请求编号无效" });
  }
  const prior = player.receipts.get(requestId);
  if (prior) {
    if (prior.action !== action || prior.lineId !== lineId || prior.authorId !== authorId) {
      return reply(409, { error: "请求编号已使用" });
    }
    return reply(200, prior.verdict);
  }
  if (room.status !== "active") return reply(409, { error: room.game ? "本局已经结束" : "对手还未加入" });
  if (player.finishedAt) return reply(409, { error: "你已经结束作答" });
  let verdict = { ok: true };
  if (action === "answer") {
    const line = room.game.lines.find(entry => entry.id === lineId);
    const author = room.game.authors.find(entry => entry.id === authorId);
    if (!line || !author) return reply(400, { error: "请选择诗句和作者" });
    if (line.claimedBy) return reply(409, { error: "这句已被抢答" });
    const correct = line.answer === author.name;
    verdict = { correct, delta: correct ? 2 : -1 };
    player.score += verdict.delta;
    if (correct) line.claimedBy = player.id;
    if (room.game.lines.every(entry => entry.claimedBy)) endRoom(room, "all-claimed", now);
  } else if (action === "finish" || action === "leave") {
    player.finishedAt = now;
    if (room.players.every(entry => entry.finishedAt)) endRoom(room, "players-finished", now);
  } else {
    return reply(400, { error: "操作无效" });
  }
  if (requestId) {
    const receipts = player.receipts;
    if (receipts.size >= 1024) receipts.delete(receipts.keys().next().value);
    receipts.set(requestId, { action, lineId, authorId, verdict });
  }
  publish(room, ws);
  return reply(200, verdict);
}

function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "不支持此请求方式" });
  const file = pathname === "/" ? "index.html" : pathname.slice(1);
  if (!publicFiles.has(file)) return json(res, 404, { error: "页面不存在" });
  const extension = path.extname(file);
  const filePath = path.join(ROOT, file);
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) json(res, 404, { error: "页面不存在" });
    else res.destroy();
  });
  stream.on("open", () => {
    res.writeHead(200, {
      "Content-Type": mimeTypes[extension],
      "Cache-Control": extension === ".png" ? "public, max-age=86400" : "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin"
    });
    if (req.method === "HEAD") {
      stream.destroy();
      res.end();
    } else {
      res.on("close", () => stream.destroy());
      stream.pipe(res);
    }
  });
}

function seat(room, player) {
  return { code: room.code, playerId: player.id, token: player.token, state: publicState(room, player.id) };
}

async function handleApi(req, res, pathname) {
  if (req.method === "GET" && pathname === "/healthz") return json(res, 200, { ok: true, rooms: rooms.size });
  if (req.method !== "POST") return json(res, 405, { error: "不支持此请求方式" });
  const route = pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})\/(join|state|answer|finish|leave)$/);
  if (!route && pathname !== "/api/rooms") return json(res, 404, { error: "接口不存在" });
  const body = await readJson(req);
  if (!route) {
    const name = cleanName(body.name);
    const difficulty = body.difficulty === undefined ? 2 : body.difficulty;
    if (!name) return json(res, 400, { error: "请先输入昵称" });
    if (!Number.isInteger(difficulty) || !levels[difficulty - 1]) return json(res, 400, { error: "请选择难度" });
    const code = makeRoomCode();
    const player = createPlayer(name);
    const room = { code, difficulty, status: "waiting", revision: 0, players: [player], game: null, updatedAt: Date.now() };
    rooms.set(code, room);
    return json(res, 201, seat(room, player));
  }
  // Recheck capacity after reading the body so simultaneous joins can't add a third player.
  const [, code, action] = route;
  const room = rooms.get(code);
  if (!room) return json(res, 404, { error: "房间不存在或已失效" });
  if (action === "join") {
    if (room.status !== "waiting" || room.players.length !== 1) return json(res, 409, { error: "房间人数已满" });
    let name = cleanName(body.name);
    if (!name) return json(res, 400, { error: "请先输入昵称" });
    if (name === room.players[0].name) name = Array.from(name).slice(0, 9).join("") + "（2）";
    const player = createPlayer(name);
    room.game = createGame(room.difficulty);
    room.players.push(player);
    room.status = "active";
    publish(room);
    return json(res, 200, seat(room, player));
  }
  const player = authenticate(room, body.playerId, body.token);
  if (!player) return json(res, 401, { error: "房间身份已失效" });
  const result = perform(room, player, action, body);
  return json(res, result.status, result);
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://localhost");
    if (pathname.startsWith("/api/") || pathname === "/healthz") await handleApi(req, res, pathname);
    else serveStatic(req, res, pathname);
  } catch (error) {
    if (res.headersSent) return res.end();
    const status = error.status || (error.code === "ERR_INVALID_URL" ? 400 : 500);
    json(res, status, { error: error.status ? error.message : "无法完成请求" });
  }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY_BYTES, perMessageDeflate: false });
server.on("upgrade", (req, socket, head) => {
  const { origin, host } = req.headers;
  if (req.url !== "/ws" || (origin && origin !== "https://" + host && origin !== "http://" + host)) {
    return socket.destroy();
  }
  socket.setNoDelay(true);
  wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws));
});

wss.on("connection", ws => {
  let room;
  let player;
  ws.alive = true;
  const authTimer = setTimeout(() => ws.terminate(), 10000);
  ws.on("pong", () => { ws.alive = true; });
  ws.on("error", () => ws.terminate());
  ws.on("close", () => {
    clearTimeout(authTimer);
    player?.sockets.delete(ws);
  });
  ws.on("message", (raw, binary) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    let msg;
    try {
      if (binary) throw new Error();
      msg = parseObject(raw.toString());
    } catch {
      return ws.close(1007, "Invalid message");
    }
    if (!player) {
      // Authenticate once, in the first frame. Keep room credentials out of request URLs.
      room = rooms.get(msg.code);
      player = msg.type === "auth" && authenticate(room, msg.playerId, msg.token);
      if (!player) {
        player = null;
        return ws.close(4001, "Invalid session");
      }
      clearTimeout(authTimer);
      expireGame(room, Date.now());
      if (player.sockets.size >= 3) player.sockets.values().next().value.close(4003, "Session moved");
      player.sockets.add(ws);
      return send(ws, { type: "state", state: publicState(room, player.id) });
    }
    if ((msg.type !== "answer" && msg.type !== "finish") || !msg.requestId) return ws.close(1008, "Invalid action");
    const result = perform(room, player, msg.type, msg, ws);
    send(ws, { type: "result", requestId: msg.requestId, ...result });
  });
});

const maintenance = setInterval(finishExpiredRooms, 1000);
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
}, 15000);
maintenance.unref();
heartbeat.unref();
server.on("close", () => {
  clearInterval(maintenance);
  clearInterval(heartbeat);
});

if (require.main === module) {
  server.listen(PORT, HOST, () => console.log("识君网站已启动 http://localhost:" + server.address().port));
  process.on("SIGTERM", () => {
    for (const ws of wss.clients) ws.close(1001, "Restarting");
    server.close(() => process.exit(0));
  });
}

module.exports = { server, rooms, finishExpiredRooms };
