"use strict";

async function duelPost(path, body, timeout = 12000) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: abort.signal
    });
    const data = await response.json();
    if (!response.ok && !data.error) throw new Error();
    return { ...data, status: response.status };
  } catch {
    throw new Error(location.protocol === "file:" ? "请通过网站地址打开双人对抗" : "暂时无法连接，请稍后重试");
  } finally {
    clearTimeout(timer);
  }
}

// One authenticated socket per room. POST is also used while the handshake is in progress.
class DuelConnection {
  constructor(session, onState, onExpired, onStatus) {
    this.session = session;
    this.onState = onState;
    this.onExpired = onExpired;
    this.onStatus = onStatus;
    this.backoff = 800;
    this.closed = false;
  }

  start() {
    if (this.closed || this.socket) return;
    let ws;
    try {
      ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws");
    } catch {
      this.reconnect();
      return;
    }
    this.socket = ws;
    this.handshake = setTimeout(() => this.disconnect(), 5000);
    ws.onopen = () => {
      if (this.socket === ws) ws.send(JSON.stringify({ type: "auth", ...this.session }));
    };
    ws.onmessage = event => {
      if (this.socket !== ws) return;
      let data;
      try { data = JSON.parse(event.data); } catch { return this.disconnect(); }
      if (data.type === "state" && data.state) {
        clearTimeout(this.handshake);
        clearTimeout(this.pollTimer);
        this.pollTimer = null;
        this.ready = true;
        this.backoff = 800;
        this.onStatus("");
        this.onState(data.state);
      } else if (data.type === "result" && data.requestId === this.pending?.id) {
        const { done, timer } = this.pending;
        this.pending = null;
        clearTimeout(timer);
        done(data);
      }
    };
    ws.onclose = event => {
      if (this.socket !== ws) return;
      if ([4001, 4004].includes(event.code)) return this.onExpired("房间已失效，请重新创建或加入");
      if (event.code === 4003) return this.onExpired("房间已在其他窗口打开");
      this.disconnect();
    };
  }

  disconnect() {
    clearTimeout(this.handshake);
    this.ready = false;
    this.socket?.close();
    this.socket = null;
    const pending = this.pending;
    this.pending = null;
    if (pending) {
      clearTimeout(pending.timer);
      // The server may have already scored this answer. Keep the same request ID.
      pending.done(this.closed ? { error: "已暂离" } : this.post(pending.message));
    }
    if (!this.closed) this.reconnect();
  }

  reconnect() {
    if (this.closed) return;
    this.onStatus("正在重连");
    if (!this.pollTimer && !this.polling) this.poll();
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.start(), this.backoff);
    this.backoff = Math.min(this.backoff * 2, 12000);
  }

  async post(message) {
    const path = "/api/rooms/" + this.session.code + "/" + message.type;
    const data = await duelPost(path, { ...this.session, ...message });
    if (!this.closed && (data.status === 401 || data.status === 404)) this.onExpired(data.error);
    return data;
  }

  async poll() {
    this.pollTimer = null;
    if (this.closed || this.ready || this.polling) return;
    this.polling = true;
    try {
      const data = await this.post({ type: "state" });
      if (!this.closed && !this.ready && data.state) {
        this.onStatus("备用连接");
        this.onState(data.state);
      }
    } catch {
      if (!this.closed && !this.ready) this.onStatus("网络中断，正在重试");
    } finally {
      this.polling = false;
      if (!this.closed && !this.ready) this.pollTimer = setTimeout(() => this.poll(), 1300);
    }
  }

  submit(type, params) {
    const requestId = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    const message = { type, requestId, ...params };
    if (!this.ready || this.socket?.readyState !== WebSocket.OPEN) return this.post(message);
    return new Promise(done => {
      const timer = setTimeout(() => this.disconnect(), 2600);
      this.pending = { id: requestId, message, done, timer };
      try { this.socket.send(JSON.stringify(message)); } catch { this.disconnect(); }
    });
  }

  close() {
    this.closed = true;
    clearTimeout(this.retryTimer);
    clearTimeout(this.pollTimer);
    this.disconnect();
  }
}
