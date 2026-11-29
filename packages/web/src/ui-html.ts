// Self-contained zero-dependency Web Console HTML/JS asset for interactive chat, streaming, steer, and approvals.

export function renderWebConsoleHtml(options?: { readonly title?: string; readonly apiBaseUrl?: string }): string {
	const title = escapeHtml(options?.title ?? "Agent Runtime Console");
	const apiBase = JSON.stringify(options?.apiBaseUrl ?? "");

	return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    :root {
      --bg: #0b0d12;
      --panel: #131722;
      --border: #252b3b;
      --text: #e6ebf5;
      --muted: #8b95a9;
      --accent: #4f8ff7;
      --danger: #e25555;
      --ok: #36b37e;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--text); height: 100vh; display: grid; grid-template-columns: 280px 1fr; }
    aside { background: var(--panel); border-right: 1px solid var(--border); padding: 16px; display: flex; flex-direction: column; gap: 12px; overflow: auto; }
    main { display: grid; grid-template-rows: auto 1fr auto; height: 100vh; }
    header { padding: 12px 18px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; background: var(--panel); }
    .feed { padding: 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
    .msg { padding: 10px 14px; border-radius: 8px; border: 1px solid var(--border); background: #161b28; white-space: pre-wrap; line-height: 1.5; font-size: 14px; }
    .msg.user { border-color: #2f4b7c; background: #162136; align-self: flex-end; max-width: 80%; }
    .msg.assistant { max-width: 88%; }
    .msg.tool { font-family: ui-monospace, monospace; font-size: 12px; color: var(--muted); }
    .composer { padding: 14px 18px; border-top: 1px solid var(--border); background: var(--panel); display: flex; gap: 8px; }
    input, textarea, button { font: inherit; color: var(--text); background: #0f131d; border: 1px solid var(--border); border-radius: 6px; padding: 8px 10px; }
    button { background: var(--accent); border-color: var(--accent); color: #fff; cursor: pointer; font-weight: 500; }
    button.secondary { background: transparent; border-color: var(--border); color: var(--text); }
    button.danger { background: var(--danger); border-color: var(--danger); }
    .sess-item { padding: 8px 10px; border: 1px solid var(--border); border-radius: 6px; cursor: pointer; font-size: 13px; }
    .sess-item.active { border-color: var(--accent); background: #192236; }
    label { font-size: 12px; color: var(--muted); display: block; margin-bottom: 4px; }
  </style>
</head>
<body>
  <aside>
    <strong>${title}</strong>
    <div>
      <label>Tenant ID</label>
      <input id="tenantId" value="tenant_demo" style="width:100%" />
    </div>
    <div>
      <label>User ID</label>
      <input id="userId" value="user_alice" style="width:100%" />
    </div>
    <button id="createBtn">+ 新建会话 (New Session)</button>
    <button id="refreshBtn" class="secondary">刷新列表 / 待审批</button>
    <div style="font-size:12px;color:var(--muted);margin-top:6px">会话列表</div>
    <div id="sessionList" style="display:flex;flex-direction:column;gap:6px"></div>
    <div style="font-size:12px;color:var(--muted);margin-top:8px">待人工审批</div>
    <div id="approvalList" style="display:flex;flex-direction:column;gap:6px"></div>
  </aside>
  <main>
    <header>
      <span id="activeTitle">未选择会话</span>
      <div style="display:flex;gap:8px">
        <button id="steerBtn" class="secondary">插队引导 (Steer)</button>
        <button id="cancelBtn" class="danger">取消当前运行</button>
      </div>
    </header>
    <div id="feed" class="feed"></div>
    <div class="composer">
      <textarea id="promptInput" rows="2" placeholder="输入消息... (Enter 发送 prompt)" style="flex:1;resize:none"></textarea>
      <button id="sendBtn">发送</button>
    </div>
  </main>
  <script>
    const API_BASE = ${apiBase};
    let activeSessionId = null;
    let lastCommandId = null;
    let streamAbort = null;

    function headers() {
      return {
        "Content-Type": "application/json",
        "x-tenant-id": document.getElementById("tenantId").value.trim(),
        "x-user-id": document.getElementById("userId").value.trim()
      };
    }

    async function api(path, opts = {}) {
      const res = await fetch(API_BASE + path, { ...opts, headers: { ...headers(), ...(opts.headers || {}) } });
      return res.json();
    }

    function appendMsg(cls, text) {
      const div = document.createElement("div");
      div.className = "msg " + cls;
      div.textContent = text;
      const feed = document.getElementById("feed");
      feed.appendChild(div);
      feed.scrollTop = feed.scrollHeight;
      return div;
    }

    async function refresh() {
      const data = await api("/v1/sessions");
      const list = document.getElementById("sessionList");
      list.innerHTML = "";
      for (const s of (data.sessions || [])) {
        const el = document.createElement("div");
        el.className = "sess-item" + (s.sessionId === activeSessionId ? " active" : "");
        el.textContent = s.sessionId + " [" + s.status + "]";
        el.onclick = () => selectSession(s.sessionId);
        list.appendChild(el);
      }
      const apr = await api("/v1/approvals").catch(() => ({ approvals: [] }));
      const aprList = document.getElementById("approvalList");
      aprList.innerHTML = "";
      for (const a of (apr.approvals || [])) {
        const box = document.createElement("div");
        box.className = "sess-item";
        box.innerHTML = "<div><b>" + a.toolName + "</b></div>";
        const ok = document.createElement("button");
        ok.textContent = "批准";
        ok.style.marginRight = "6px";
        ok.onclick = async () => { await api("/v1/approvals/" + encodeURIComponent(a.approvalId) + "/decide", { method: "POST", body: JSON.stringify({ decision: "approved" }) }); refresh(); };
        const no = document.createElement("button");
        no.textContent = "拒绝";
        no.className = "danger";
        no.onclick = async () => { await api("/v1/approvals/" + encodeURIComponent(a.approvalId) + "/decide", { method: "POST", body: JSON.stringify({ decision: "rejected" }) }); refresh(); };
        box.appendChild(ok);
        box.appendChild(no);
        aprList.appendChild(box);
      }
    }

    async function selectSession(sessionId) {
      activeSessionId = sessionId;
      document.getElementById("activeTitle").textContent = "会话: " + sessionId;
      document.getElementById("feed").innerHTML = "";
      const evData = await api("/v1/sessions/" + encodeURIComponent(sessionId) + "/events");
      for (const e of (evData.events || [])) {
        if (e.eventType === "messages_added") {
          for (const m of (e.payload.messages || [])) appendMsg("user", typeof m.content === "string" ? m.content : JSON.stringify(m.content));
        } else if (e.eventType === "model_completed") {
          const text = (e.payload.message?.content || []).filter(p => p.type === "text").map(p => p.text).join("");
          if (text) appendMsg("assistant", text);
        }
      }
      connectStream(sessionId);
      refresh();
    }

    async function connectStream(sessionId) {
      if (streamAbort) streamAbort.abort();
      streamAbort = new AbortController();
      const res = await fetch(API_BASE + "/v1/sessions/" + encodeURIComponent(sessionId) + "/stream", {
        headers: headers(),
        signal: streamAbort.signal
      }).catch(() => null);
      if (!res || !res.body) return;
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let streamBubble = null;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\\n\\n");
        buf = parts.pop() || "";
        for (const frame of parts) {
          const dataLine = frame.split("\\n").find(l => l.startsWith("data: "));
          if (!dataLine) continue;
          const live = JSON.parse(dataLine.slice(6));
          const ev = live.event;
          if (ev.type === "message_start") streamBubble = appendMsg("assistant", "");
          else if (ev.type === "message_update" && ev.assistantMessageEvent?.type === "text_delta" && streamBubble) {
            streamBubble.textContent += ev.assistantMessageEvent.delta || "";
          } else if (ev.type === "tool_execution_start") {
            appendMsg("tool", "[tool start] " + ev.toolName + "(" + JSON.stringify(ev.args) + ")");
          } else if (ev.type === "tool_execution_end") {
            appendMsg("tool", "[tool end] " + ev.toolName + " isError=" + String(ev.isError));
          } else if (ev.type === "agent_end") {
            streamBubble = null;
            refresh();
          }
        }
      }
    }

    async function sendCommand(kind) {
      if (!activeSessionId) return;
      const input = document.getElementById("promptInput");
      const content = input.value.trim();
      if (!content) return;
      input.value = "";
      appendMsg("user", "[" + kind + "] " + content);
      const out = await api("/v1/sessions/" + encodeURIComponent(activeSessionId) + "/commands", {
        method: "POST",
        body: JSON.stringify({ kind, content })
      });
      if (out.command?.commandId) lastCommandId = out.command.commandId;
    }

    document.getElementById("createBtn").onclick = async () => {
      const res = await api("/v1/sessions", { method: "POST", body: JSON.stringify({}) });
      if (res.session?.sessionId) await selectSession(res.session.sessionId);
    };
    document.getElementById("refreshBtn").onclick = refresh;
    document.getElementById("sendBtn").onclick = () => sendCommand("prompt");
    document.getElementById("steerBtn").onclick = () => sendCommand("steer");
    document.getElementById("cancelBtn").onclick = async () => {
      if (lastCommandId) await api("/v1/commands/" + encodeURIComponent(lastCommandId) + "/cancel", { method: "POST", body: "{}" });
    };
    refresh();
  </script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}
