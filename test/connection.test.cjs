"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");

test("长连接每次断开都启用轮询，恢复后取消定时器，关闭房间后不重连", async t => {
  const timers = new Map();
  let id = 0;
  const context = vm.createContext({
    location: { protocol: "https:", host: "localhost" },
    WebSocket: class { close() {} },
    setTimeout(fn, ms) { timers.set(++id, {fn, ms}); return id; },
    clearTimeout(key) { timers.delete(key); }
  });
  const Connection = vm.runInContext(fs.readFileSync(require.resolve("../duel-connection.js"), "utf8") + "\nDuelConnection", context);
  const conn = new Connection({}, () => {}, assert.fail, () => {});
  t.after(() => conn.close());
  let polls = 0;
  conn.post = async ({ type }) => {
    assert.equal(type, "state");
    polls++;
    return { state: {} };
  };
  const ready = () => conn.socket.onmessage({ data: JSON.stringify({ type: "state", state: {} }) });
  conn.start();
  ready();
  for (let i = 1; i <= 3; i++) {
    conn.socket.onclose({ code: 1006 });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(polls, i);
    assert.equal(timers.size, 2);
    const retry = timers.get(conn.retryTimer);
    timers.delete(conn.retryTimer);
    retry.fn();
    ready();
    assert.equal(timers.size, 0);
    assert.ok(conn.ready);
  }
  conn.close();
  assert.equal(timers.size, 0);
});
