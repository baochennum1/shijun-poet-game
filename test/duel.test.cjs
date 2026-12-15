"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const { WebSocket } = require("ws");
const { server, rooms, finishExpiredRooms } = require("../server");
const { drawRound, DUEL_LINES } = require("../duel-data");
const levels = require("../duel-levels");

let url;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = "http://127.0.0.1:" + server.address().port;
});
after(() => server.close());

async function post(path, data) {
  const res = await fetch(url + "/api/rooms" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
  });
  return { status: res.status, ...await res.json() };
}
const act = (user, action, fields) => post("/" + user.code + "/" + action, {
  playerId: user.playerId, token: user.token, ...fields
});
async function pair(difficulty = 2) {
  const host = await post("", { name: "甲", difficulty });
  const guest = await post("/" + host.code + "/join", { name: "乙" });
  return { host, guest, game: guest.state.game };
}
const byText = new Map(DUEL_LINES.map(line => [line.text, line.author]));
function guess(game, index, right = true) {
  const { id, text } = game.lines[index];
  return { lineId: id, authorId: game.authors.find(a => (byText.get(text) === a.name) === right).id };
}
async function receive(socket) {
  const [raw] = await once(socket, "message", { signal: AbortSignal.timeout(3000) });
  return JSON.parse(raw.toString());
}
async function connect(t, user) {
  const socket = new WebSocket(url.replace("http", "ws") + "/ws", { origin: url });
  t.after(() => socket.terminate());
  await once(socket, "open");
  socket.send(JSON.stringify({ type: "auth", playerId: user.playerId, token: user.token, code: user.code }));
  return socket;
}

test("题库规模、唯一性与四档组卷约束", () => {
  assert.ok(DUEL_LINES.length >= 72 * 20);
  assert.equal(new Set(DUEL_LINES.map(line => line.text.replace(/[^一-龥]/g, ""))).size, DUEL_LINES.length);
  assert.ok(DUEL_LINES.every(l => l.work && l.author && !l.text.includes(l.author) && [1, 2, 3].includes(l.tier)));
  assert.deepEqual(levels.map(l => [l.count, l.authors]), [[8, 5], [10, 7], [12, 9], [14, 12]]);
  levels.forEach(({ authors, count, mix }, index) => {
    for (let n = 0; n < 200; n++) {
      const round = drawRound(index + 1);
      assert.equal(round.lines.length, count);
      assert.equal(new Set(round.authors).size, authors);
      assert.deepEqual(new Set(round.lines.map(l => l.author)), new Set(round.authors));
      assert.equal(new Set(round.lines.map(l => l.author + ":" + l.group)).size, count);
      assert.deepEqual([1, 2, 3].map(tier => round.lines.filter(l => l.tier === tier).length), mix);
    }
  });
});

test("静态服务只提供页面所需文件，答案和内部资料留在服务器", async () => {
  for (const file of ["duel-bank.json", "duel-data.js", "server.js", "package.json", "test/duel.test.cjs"]) {
    assert.equal((await fetch(url + "/" + file)).status, 404);
  }
  const page = await (await fetch(url)).text();
  for (const [, src] of page.matchAll(/<script src="([^"]+)"/g)) {
    assert.equal((await fetch(url + "/" + src, { method: "HEAD" })).status, 200);
  }
  assert.doesNotMatch(page, /以人试人|属性对照已更新|不读人物提示|每个属性标签独立判定|每个标签单独判定/);
  const interfaceText = page.replace(/《[^《》<>]+》/g, "");
  assert.doesNotMatch(interfaceText, /[·•‧・…⋅∙●○]|请君落笔|阅笺|见字如晤|循表识人/);
  const { guest, game } = await pair(4);
  assert.equal(game.lines.length, 14);
  assert.doesNotMatch(game.title, /[·•‧・…⋅∙●○]/);
  assert.doesNotMatch(JSON.stringify(guest.state), /"answer"|"work"|"tier"|"token"/);
  assert.deepEqual(Object.keys(game.lines[0]).sort(), ["claimedBy", "id", "text"]);
});

test("无效输入、同步加入、退出等待房间和身份校验", async t => {
  for (const invalid of [null, [], {}, { name: "甲", difficulty: 5 }, { name: "甲", difficulty: "1" }]) {
    assert.equal((await post("", invalid)).status, 400);
  }
  const host = await post("", { name: "甲" });
  const joined = await Promise.all([1, 2, 3].map(() => post("/" + host.code + "/join", { name: "甲" })));
  assert.deepEqual(joined.map(r => r.status).sort(), [200, 409, 409]);
  const guest = joined.find(r => r.status === 200);
  assert.equal(guest.state.players.length, 2);
  assert.notEqual(guest.state.players[0].name, guest.state.players[1].name);
  assert.doesNotMatch(guest.state.players[1].name, /[·•‧・…⋅∙●○]/);
  assert.equal(guest.state.difficulty, 2);
  assert.equal((await act(host, "state", { token: "invalid" })).status, 401);
  assert.equal((await act(host, "answer", { lineId: "absent" })).status, 400);
  const invalid = await connect(t, { ...host, token: "wrong" });
  assert.equal((await once(invalid, "close"))[0], 4001);
  const waiting = await post("", { name: "丙" });
  assert.equal((await act(waiting, "leave")).status, 200);
  assert.equal((await act(waiting, "state")).status, 404);
});

test("同一 WebSocket 接收开局、判分和交卷，丢回执后 POST 补发不重复计分", async t => {
  const host = await post("", { name: "甲", difficulty: 3 });
  const ws = await connect(t, host);
  assert.equal((await receive(ws)).state.status, "waiting");
  const opening = receive(ws);
  const guest = await post("/" + host.code + "/join", { name: "乙" });
  const { game } = guest.state;
  assert.deepEqual((await opening).state.game, game);
  const peer = await connect(t, guest);
  await receive(peer);
  const wrong = { requestId: "wrong", type: "answer", ...guess(game, 0, false) };
  const broadcast = receive(peer);
  ws.send(JSON.stringify(wrong));
  const result = await receive(ws);
  assert.equal(result.delta, -1);
  assert.equal(result.requestId, wrong.requestId);
  assert.equal((await broadcast).state.players[0].score, -1);
  const retry = await act(host, "answer", wrong);
  assert.equal(retry.state.players[0].score, -1);
  assert.equal(retry.state.revision, result.state.revision);
  assert.equal((await act(host, "answer", { ...wrong, ...guess(game, 0) })).status, 409);
  ws.send(JSON.stringify({ type: "answer", requestId: "right", ...guess(game, 0) }));
  const right = await receive(ws);
  assert.equal(right.delta, 2);
  assert.equal(right.state.players[0].score, 1);
  assert.equal((await act(host, "answer", wrong)).state.players[0].score, 1);
  ws.send(JSON.stringify({ type: "finish", requestId: "finish" }));
  assert.ok((await receive(ws)).state.players[0].finished);
  assert.equal((await act(host, "answer", guess(game, 1))).status, 409);
  const final = receive(ws);
  await act(guest, "finish");
  assert.equal((await final).state.game.result.winnerPlayerId, host.playerId);
});

test("同时抢答只有一方得分，答完最后一句立即结算，重发不会改结果", async () => {
  const { host, guest, game } = await pair(1);
  const first = await Promise.all([host, guest].map(u => act(u, "answer", guess(game, 0))));
  assert.deepEqual(first.map(r => r.status).sort(), [200, 409]);
  assert.equal(first[1].state.players.reduce((sum, p) => sum + p.score, 0), 2);
  let result;
  for (let i = 1; i < game.lines.length; i++) {
    result = await act(host, "answer", { requestId: "n" + i, ...guess(game, i) });
  }
  assert.equal(result.state.game.result.endedBy, "all-claimed");
  assert.equal(result.state.game.result.reason, "score");
  const last = game.lines.length - 1;
  const retried = await act(host, "answer", { requestId: "n" + last, ...guess(game, last) });
  assert.equal(retried.delta, 2);
  assert.equal(retried.state.revision, result.state.revision);
});

test("同分先交卷者获胜，超时严格按截止时刻，平局和清理均生效", async () => {
  const { host, guest } = await pair();
  await act(host, "finish");
  await delay(10);
  const final = await act(guest, "finish");
  assert.equal(final.state.game.result.reason, "time");
  assert.equal(final.state.game.result.winnerPlayerId, host.playerId);
  const timed = await pair();
  const room = rooms.get(timed.host.code);
  room.game.startedAt = Date.now() - 181000;
  room.game.deadlineAt = room.game.startedAt + 180000;
  const late = await act(timed.host, "answer", guess(timed.game, 0));
  assert.equal(late.status, 409);
  assert.equal(late.state.game.result.reason, "draw");
  assert.equal(late.state.game.result.winnerPlayerId, null);
  assert.ok(late.state.players.every(player => player.elapsedMs === 180000 && player.score === 0));
  room.updatedAt -= 1900000;
  finishExpiredRooms();
  assert.equal(rooms.has(room.code), false);
});
