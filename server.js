"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DUEL_SETS } = require("./duel-data");

const ROOT = __dirname;
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 4173);
const ROUND_DURATION_MS = 3 * 60 * 1000;
const WAITING_ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const ENDED_ROOM_TTL_MS = 30 * 60 * 1000;
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_BODY_BYTES = 16 * 1024;

const rooms = new Map();
const eventStreams = new Map();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8"
};

function json(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(payload));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      raw += chunk;
      if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("请求内容过大"), { status: 413 }));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(Object.assign(new Error("请求格式不正确"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function cleanName(value) {
  return String(value || "")
    .replace(/[<>\u0000-\u001f]/g, "")
    .trim()
    .slice(0, 12);
}

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = crypto.randomInt(index + 1);
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function sample(items) {
  return items[crypto.randomInt(items.length)];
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
    joinedAt: Date.now(),
    finishedAt: null,
    lastActionAt: null
  };
}

function createGame() {
  const set = sample(DUEL_SETS);
  const familiar = shuffle(set.lines.filter((line) => line.familiar)).slice(0, 2);
  const medium = shuffle(set.lines.filter((line) => !line.familiar)).slice(0, 8);
  const selectedLines = shuffle([...familiar, ...medium]);
  const authors = shuffle(set.authors).map((name, index) => ({ id: `author-${index + 1}`, name }));
  const startedAt = Date.now();
  return {
    setId: set.id,
    title: set.title,
    startedAt,
    deadlineAt: startedAt + ROUND_DURATION_MS,
    endedAt: null,
    lines: selectedLines.map((line) => ({ id: line.id, text: line.text, answer: line.author, claimedBy: null, claimedAt: null })),
    authors,
    result: null
  };
}

function authenticate(room, playerId, token) {
  if (!room) return null;
  const player = room.players.find((entry) => entry.id === playerId);
  if (!player) return null;
  const expected = Buffer.from(player.token);
  const supplied = Buffer.from(String(token || ""));
  return supplied.length === expected.length && crypto.timingSafeEqual(expected, supplied) ? player : null;
}

function streamCount(roomCode, playerId) {
  return eventStreams.get(roomCode)?.get(playerId)?.size || 0;
}

function publicState(room, selfPlayerId) {
  const now = Date.now();
  const game = room.game;
  return {
    code: room.code,
    status: room.status,
    serverNow: now,
    selfPlayerId,
    players: room.players.map((player) => ({
      id: player.id,
      name: player.name,
      score: player.score,
      finished: Boolean(player.finishedAt),
      finishedAt: player.finishedAt,
      elapsedMs: game ? Math.max(0, (player.finishedAt || Math.min(now, game.deadlineAt)) - game.startedAt) : 0,
      connected: streamCount(room.code, player.id) > 0
    })),
    game: game ? {
      title: game.title,
      startedAt: game.startedAt,
      deadlineAt: game.deadlineAt,
      endedAt: game.endedAt,
      lines: game.lines.map((line) => ({
        id: line.id,
        text: line.text,
        claimedBy: line.claimedBy,
        claimedByName: room.players.find((player) => player.id === line.claimedBy)?.name || null
      })),
      authors: game.authors,
      result: game.result
    } : null
  };
}

function sendEvent(res, event, payload) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function broadcast(room) {
  const roomStreams = eventStreams.get(room.code);
  if (!roomStreams) return;
  roomStreams.forEach((responses, playerId) => {
    responses.forEach((res) => sendEvent(res, "state", publicState(room, playerId)));
  });
}

function startRoom(room) {
  room.status = "active";
  room.game = createGame();
  room.updatedAt = Date.now();
  broadcast(room);
}

function endRoom(room, reason) {
  if (room.status === "ended" || !room.game) return;
  const now = Date.now();
  room.players.forEach((player) => {
    if (!player.finishedAt) player.finishedAt = now;
  });
  const ranked = [...room.players].sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    const leftTime = left.finishedAt - room.game.startedAt;
    const rightTime = right.finishedAt - room.game.startedAt;
    return leftTime - rightTime;
  });
  const sameScore = ranked[0].score === ranked[1].score;
  const sameTime = ranked[0].finishedAt - room.game.startedAt === ranked[1].finishedAt - room.game.startedAt;
  room.game.endedAt = now;
  room.game.result = {
    winnerPlayerId: sameScore && sameTime ? null : ranked[0].id,
    reason: !sameScore ? "score" : sameTime ? "draw" : "time",
    endedBy: reason
  };
  room.status = "ended";
  room.updatedAt = now;
  broadcast(room);
}

function finishExpiredRooms() {
  const now = Date.now();
  rooms.forEach((room, code) => {
    if (room.status === "active" && room.game && now >= room.game.deadlineAt) endRoom(room, "timeout");
    const idle = now - room.updatedAt;
    if ((room.status === "waiting" && idle > WAITING_ROOM_TTL_MS) || (room.status === "ended" && idle > ENDED_ROOM_TTL_MS)) {
      const streams = eventStreams.get(code);
      streams?.forEach((responses) => responses.forEach((res) => res.end()));
      eventStreams.delete(code);
      rooms.delete(code);
    }
  });
}

function roomFromPath(pathname) {
  const match = pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})\/(join|state|events|answer|finish|leave)$/);
  return match ? { code: match[1], action: match[2] } : null;
}

function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "不支持此请求方式" });
  let decoded;
  try {
    decoded = decodeURIComponent(pathname === "/" ? "/index.html" : pathname);
  } catch (_) {
    return json(res, 400, { error: "路径格式不正确" });
  }
  const relative = path.normalize(decoded).replace(/^([/\\])+/, "");
  const filePath = path.resolve(ROOT, relative);
  const denied = new Set(["server.js", "duel-data.js", "render.yaml", "package-lock.json"]);
  if (!filePath.startsWith(`${ROOT}${path.sep}`) || denied.has(relative) || relative.startsWith(`work${path.sep}`) || relative.startsWith(`outputs${path.sep}`)) {
    return json(res, 404, { error: "页面不存在" });
  }
  fs.stat(filePath, (error, stat) => {
    if (error || !stat.isFile()) return json(res, 404, { error: "页面不存在" });
    const extension = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": mimeTypes[extension] || "application/octet-stream",
      "Cache-Control": extension === ".png" ? "public, max-age=86400" : "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin"
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/healthz") return json(res, 200, { ok: true, rooms: rooms.size });

  if (req.method === "POST" && url.pathname === "/api/rooms") {
    const body = await readJson(req);
    const name = cleanName(body.name);
    if (!name) return json(res, 400, { error: "请先填写你的称呼" });
    const code = makeRoomCode();
    const player = createPlayer(name);
    const room = { code, status: "waiting", players: [player], game: null, createdAt: Date.now(), updatedAt: Date.now() };
    rooms.set(code, room);
    return json(res, 201, { code, playerId: player.id, token: player.token, state: publicState(room, player.id) });
  }

  const route = roomFromPath(url.pathname);
  if (!route) return json(res, 404, { error: "接口不存在" });
  const room = rooms.get(route.code);
  if (!room) return json(res, 404, { error: "房间不存在或已经失效" });

  if (route.action === "join" && req.method === "POST") {
    if (room.status !== "waiting" || room.players.length >= 2) return json(res, 409, { error: "房间已经开始或人数已满" });
    const body = await readJson(req);
    let name = cleanName(body.name);
    if (!name) return json(res, 400, { error: "请先填写你的称呼" });
    if (room.players.some((player) => player.name === name)) name = `${name.slice(0, 10)}·二`;
    const player = createPlayer(name);
    room.players.push(player);
    room.updatedAt = Date.now();
    startRoom(room);
    return json(res, 200, { code: room.code, playerId: player.id, token: player.token, state: publicState(room, player.id) });
  }

  if (route.action === "events" && req.method === "GET") {
    const player = authenticate(room, url.searchParams.get("playerId"), url.searchParams.get("token"));
    if (!player) return json(res, 401, { error: "房间身份已经失效" });
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.write("retry: 1800\n\n");
    if (!eventStreams.has(room.code)) eventStreams.set(room.code, new Map());
    const roomStreams = eventStreams.get(room.code);
    if (!roomStreams.has(player.id)) roomStreams.set(player.id, new Set());
    roomStreams.get(player.id).add(res);
    sendEvent(res, "state", publicState(room, player.id));
    broadcast(room);
    req.on("close", () => {
      roomStreams.get(player.id)?.delete(res);
      if (!roomStreams.get(player.id)?.size) roomStreams.delete(player.id);
      if (!roomStreams.size) eventStreams.delete(room.code);
    });
    return;
  }

  if (route.action === "state" && req.method === "GET") {
    const player = authenticate(room, url.searchParams.get("playerId"), url.searchParams.get("token"));
    if (!player) return json(res, 401, { error: "房间身份已经失效" });
    return json(res, 200, { state: publicState(room, player.id) });
  }

  if (["answer", "finish", "leave"].includes(route.action) && req.method === "POST") {
    const body = await readJson(req);
    const player = authenticate(room, body.playerId, body.token);
    if (!player) return json(res, 401, { error: "房间身份已经失效" });

    if (route.action === "leave") {
      if (room.status === "waiting") {
        room.players = room.players.filter((entry) => entry.id !== player.id);
        room.updatedAt = Date.now();
        if (!room.players.length) {
          eventStreams.get(room.code)?.forEach((responses) => responses.forEach((stream) => stream.end()));
          eventStreams.delete(room.code);
          rooms.delete(room.code);
        } else broadcast(room);
      } else if (room.status === "active" && !player.finishedAt) {
        player.finishedAt = Date.now();
        room.updatedAt = Date.now();
        if (room.players.every((entry) => entry.finishedAt)) endRoom(room, "players-finished");
        else broadcast(room);
      }
      return json(res, 200, { ok: true });
    }

    if (room.status !== "active" || !room.game) return json(res, 409, { error: "本局已经结束", state: publicState(room, player.id) });
    if (Date.now() >= room.game.deadlineAt) {
      endRoom(room, "timeout");
      return json(res, 409, { error: "本局时间已到", state: publicState(room, player.id) });
    }
    if (player.finishedAt) return json(res, 409, { error: "你已经结束作答", state: publicState(room, player.id) });

    if (route.action === "finish") {
      player.finishedAt = Date.now();
      room.updatedAt = Date.now();
      if (room.players.every((entry) => entry.finishedAt)) endRoom(room, "players-finished");
      else broadcast(room);
      return json(res, 200, { state: publicState(room, player.id) });
    }

    const line = room.game.lines.find((entry) => entry.id === body.lineId);
    const author = room.game.authors.find((entry) => entry.id === body.authorId);
    if (!line || !author) return json(res, 400, { error: "请选择一句诗词和一位作者" });
    if (line.claimedBy) return json(res, 409, { error: "这句已经被对手抢先答出", state: publicState(room, player.id) });
    const correct = line.answer === author.name;
    const delta = correct ? 2 : -1;
    player.score += delta;
    player.lastActionAt = Date.now();
    if (correct) {
      line.claimedBy = player.id;
      line.claimedAt = Date.now();
    }
    room.updatedAt = Date.now();
    if (room.game.lines.every((entry) => entry.claimedBy)) endRoom(room, "all-claimed");
    else broadcast(room);
    return json(res, 200, { correct, delta, state: publicState(room, player.id) });
  }

  return json(res, 405, { error: "不支持此请求方式" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname.startsWith("/api/") || url.pathname === "/healthz") return await handleApi(req, res, url);
    return serveStatic(req, res, url.pathname);
  } catch (error) {
    if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : "服务器暂时遇到问题" });
    else res.end();
  }
});

const maintenanceTimer = setInterval(finishExpiredRooms, 1000);
maintenanceTimer.unref();
const heartbeatTimer = setInterval(() => {
  eventStreams.forEach((roomStreams) => roomStreams.forEach((responses) => responses.forEach((res) => res.write(": heartbeat\n\n"))));
}, 15000);
heartbeatTimer.unref();

server.listen(PORT, HOST, () => {
  console.log(`识君网站已启动：http://localhost:${PORT}`);
});

process.on("SIGTERM", () => {
  clearInterval(maintenanceTimer);
  clearInterval(heartbeatTimer);
  server.close(() => process.exit(0));
});
