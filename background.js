const BASE = "http://127.0.0.1:3000";
function friendly(error) {
  if (error.name === "TimeoutError" || error.name === "AbortError") return "AI 응답 시간이 초과됐어요. 다시 시도해 주세요.";
  if (error instanceof TypeError) return "AI ON 서버에 연결할 수 없어요. PowerShell에서 node server.js를 실행해 주세요.";
  return error.message || "연결에 실패했어요.";
}
async function checkServer() {
  const response = await fetch(BASE + "/health", { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("이전 서버가 실행 중이에요. 서버를 종료하고 새 server.js를 실행해 주세요.");
  const data = await response.json();
  if (data.version !== 5) throw new Error("서버 버전이 달라요. 새 server.js를 실행해 주세요.");
}
chrome.runtime.onMessage.addListener((message, _, sendResponse) => {
  if (message.action !== "analyze") return;
  (async () => {
    try {
      await checkServer();
      const response = await fetch(BASE + "/analyze", {
        method: "POST", signal: AbortSignal.timeout(50000),
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(message.content)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "서버 응답 오류: " + response.status);
      sendResponse({ success: true, data });
    } catch (error) { sendResponse({ success: false, error: friendly(error) }); }
  })();
  return true;
});
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "ai-on-chat") return;
  const controller = new AbortController();
  let disconnected = false;
  port.onDisconnect.addListener(() => { disconnected = true; controller.abort(); });
  const send = value => { if (!disconnected) port.postMessage(value); };
  port.onMessage.addListener(async ({ content }) => {
    try {
      await checkServer();
      const response = await fetch(BASE + "/ask", {
        method: "POST", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(65000)]),
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(content)
      });
      if (!response.ok) throw new Error("서버 응답 오류: " + response.status);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "", done = false;
      while (true) {
        const part = await reader.read();
        buffer += decoder.decode(part.value, { stream: !part.done });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.done || event.error) done = true;
          send(event);
        }
        if (part.done) break;
      }
      if (!done) throw new Error("AI 응답 연결이 중단됐어요.");
    } catch (error) { send({ error: friendly(error) }); }
  });
});

// 브라우저 위쪽 AI ON 아이콘을 누르면 지금 보고 있는 페이지를 분석함 (자동 지원 사이트가 아닐 때 사용)
chrome.action.onClicked.addListener(tab => {
  if (!tab?.id) return;
  chrome.tabs.sendMessage(tab.id, { action: "open-ai-on" }).catch(() => {
    // 브라우저 설정 화면처럼 확장 프로그램이 들어갈 수 없는 페이지에서는 아무 일도 하지 않음
  });
});
