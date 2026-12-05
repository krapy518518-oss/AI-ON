
(() => {
  // 기존 팝업 제거
  document.getElementById("ai-on-widget")?.remove();

  const isYoutube = location.hostname.includes("youtube.com");
  if (isYoutube && location.pathname !== "/watch") return;

  // 콘텐츠 추출
  function getContent() {
    if (isYoutube) {
      const title =
        document.querySelector("h1.ytd-watch-metadata")?.innerText?.trim() ||
        document.querySelector("meta[property='og:title']")?.content ||
        document.title;

      const description =
        document.querySelector("#description-inline-expander")?.innerText?.trim() ||
        document.querySelector("#description")?.innerText?.trim() ||
        document.querySelector("meta[name='description']")?.content?.trim() ||
        "";

      return {
        type: "유튜브 영상",
        title,
        body: description
      };
    }

    const title =
      document.querySelector("h2.media_end_head_headline")?.innerText?.trim() ||
      document.querySelector("#title_area")?.innerText?.trim() ||
      document.querySelector("h1")?.innerText?.trim() ||
      document.title;

    const selectors = [
      "#dic_area",
      "#newsct_article",
      ".newsct_article",
      "#articeBody",
      "#articleBodyContents"
    ];

    let body = "";

    for (const selector of selectors) {
      const element = document.querySelector(selector);

      if (element && element.innerText.trim().length > 50) {
        body = element.innerText.trim();
        break;
      }
    }

    return {
      type: "뉴스 기사",
      title,
      body
    };
  }

  let content = getContent();

  // 팝업 생성
  const widget = document.createElement("div");
  widget.id = "ai-on-widget";

  Object.assign(widget.style, {
    position: "fixed",
    bottom: "25px",
    right: "25px",
    width: "340px",
    maxHeight: "75vh",
    overflowY: "auto",
    padding: "22px",
    background: "#ffffff",
    borderRadius: "18px",
    boxShadow: "0 5px 30px rgba(0,0,0,0.18)",
    zIndex: "999999",
    fontFamily: "Arial, sans-serif",
    color: "#222222",
    boxSizing: "border-box"
  });

  // 제목
  const heading = document.createElement("div");
  heading.textContent = "✨ AI ON";

  heading.style.cssText = `
    font-size:22px;
    font-weight:bold;
    margin-bottom:12px;
  `;

  // 안내 문구
  const message = document.createElement("div");

  message.textContent = "이 콘텐츠를 AI와 함께 더 깊이 이해해 볼까요?";

  message.style.cssText = `
    font-size:15px;
    line-height:1.6;
    margin-bottom:16px;
  `;

  // 분석 결과 영역
  const resultArea = document.createElement("div");

  resultArea.style.cssText = `
    font-size:14px;
    line-height:1.6;
    margin-bottom:15px;
  `;

  resultArea.textContent = "AI가 콘텐츠를 분석하고 있어요...";

  // 닫기 버튼
  const closeButton = document.createElement("button");

  closeButton.textContent = "닫기";

  closeButton.style.cssText = `
    display:block;
    margin:12px auto 0;
    border:0;
    background:none;
    color:#777;
    font-size:14px;
    cursor:pointer;
  `;

  // 팝업에 요소 추가
  widget.append(
    heading,
    message,
    resultArea,
    closeButton
  );

  document.body.appendChild(widget);

  // 팝업 내부 대화
  const history = [];
  let asking = false;
  const chat = document.createElement("section");
  chat.style.cssText = "border-top:1px solid #e5e5ee;padding-top:14px;font-size:14px;";
  const chatTitle = document.createElement("div");
  chatTitle.textContent = "💬 AI와 대화하기";
  chatTitle.style.cssText = "font-weight:bold;margin-bottom:10px;";
  const transcript = document.createElement("div");
  transcript.setAttribute("aria-live", "polite");
  transcript.style.cssText = "max-height:260px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;";
  const form = document.createElement("form");
  form.style.cssText = "display:flex;gap:6px;margin-top:10px;";
  const input = document.createElement("input");
  input.placeholder = "궁금한 점을 입력하세요";
  input.setAttribute("aria-label", "AI에게 질문하기");
  input.maxLength = 2000;
  input.style.cssText = "flex:1;min-width:0;padding:10px;border:1px solid #d6d6dd;border-radius:9px;background:white;color:#222;font-size:13px;";
  const send = document.createElement("button");
  send.type = "submit";
  send.textContent = "전송";
  send.style.cssText = "background:#635BFF;color:white;border:0;border-radius:9px;padding:10px;cursor:pointer;font-size:13px;";
  form.append(input, send);
  chat.append(chatTitle, transcript, form);
  widget.insertBefore(chat, closeButton);

  function addBubble(text, user) {
    const bubble = document.createElement("div");
    bubble.textContent = text;
    bubble.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;padding:10px 12px;border-radius:12px;line-height:1.6;max-width:92%;box-sizing:border-box;" +
      (user ? "align-self:flex-end;background:#635BFF;color:white;" : "align-self:flex-start;background:#f3f3ff;color:#222;");
    transcript.appendChild(bubble);
    transcript.scrollTop = transcript.scrollHeight;
    return bubble;
  }

  async function askAI(question) {
    question = question.trim();
    if (!question || asking) return;
    asking = true;
    send.disabled = true;
    input.value = "";
    addBubble(question, true);
    const reply = addBubble("AI가 답변하고 있어요...", false);
    try {
      const current = getContent();
      if (current.body) content = current;
      const answer = await new Promise((resolve, reject) => {
        const port = chrome.runtime.connect({ name: "ai-on-chat" });
        let text = "", settled = false;
        const finish = error => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          port.disconnect();
          if (error) reject(error); else resolve(text);
        };
        const timer = setTimeout(() => finish(new Error("AI 응답 시간이 초과됐어요.")), 70000);
        port.onMessage.addListener(event => {
          if (event.delta) {
            text += event.delta;
            reply.textContent = text;
            transcript.scrollTop = transcript.scrollHeight;
          }
          if (event.error) finish(new Error(event.error));
          if (event.done) finish();
        });
        port.onDisconnect.addListener(() => {
          if (!settled) finish(new Error("AI 연결이 끊겼어요. 다시 질문해 주세요."));
        });
        port.postMessage({ content: { ...content, question, history: history.slice(-6) } });
      });
      reply.textContent = answer;
      history.push({ role: "user", text: question }, { role: "assistant", text: answer });
    } catch (error) {
      reply.textContent = "답변을 가져오지 못했어요. " + error.message;
      input.value = question;
    } finally {
      asking = false;
      send.disabled = false;
      transcript.scrollTop = transcript.scrollHeight;
    }
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    event.stopPropagation();
    askAI(input.value);
  });
  // Gemini 분석 요청
  async function analyzeContent() {
    // YouTube loads the video metadata asynchronously.
    if (isYoutube) {
      for (let attempt = 0; attempt < 6; attempt++) {
        if (!widget.isConnected) return;
        content = getContent();
        if (content.body && content.body.length >= 30) break;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      if (!content.body || content.body.length < 30) {
        if (content.title && location.pathname === "/watch") {
          content.body = "영상 제목: " + content.title + "\n영상 설명 또는 자막을 가져오지 못했습니다. 제목에만 근거해 질문을 제안하고 영상 내용을 단정하지 마세요.";
        }
      }
    }
    if (!content.body || content.body.length < 30) {
      resultArea.textContent =
        "콘텐츠 본문을 가져오지 못했어요. 페이지를 새로고침해 주세요.";
      return;
    }

    try {
      const response = await Promise.race([chrome.runtime.sendMessage({ action: "analyze", content }), new Promise((_, reject) => setTimeout(() => reject(new Error("AI 분석 시간이 초과됐어요.")), 55000))]);

      if (!response || !response.success) {
        throw new Error(response?.error || "AI 분석에 실패했어요.");
      }

      const data = response.data;

      resultArea.innerHTML = "";

      // Hook
      const hook = document.createElement("div");
      hook.textContent = data.hook;
      hook.style.cssText = `
        font-size:16px;
        font-weight:bold;
        margin-bottom:12px;
      `;

      // Insight
      const insight = document.createElement("div");
      insight.textContent = data.insight;
      insight.style.cssText = `
        background:#f3f3ff;
        padding:12px;
        border-radius:10px;
        margin-bottom:15px;
      `;

      const questionTitle = document.createElement("div");
      questionTitle.textContent = "💡 이런 것도 궁금하지 않으세요?";
      questionTitle.style.cssText = `
        font-weight:bold;
        margin-bottom:8px;
      `;

      resultArea.append(hook, insight, questionTitle);

      // 질문 버튼 3개
      data.questions.forEach((question, index) => {
        const button = document.createElement("button");

        button.textContent = question;

        button.style.cssText = `
          display:block;
          width:100%;
          padding:11px;
          margin-bottom:8px;
          background:#ffffff;
          border:1px solid #dddddd;
          border-radius:10px;
          text-align:left;
          font-size:13px;
          line-height:1.5;
          cursor:pointer;
          color:#222222;
        `;

        button.onclick = () => askAI(question);

        resultArea.appendChild(button);
      });

      // 직접 질문하기 버튼
      const askButton = document.createElement("button");

      askButton.textContent = "AI에게 직접 질문하기 ↓";

      askButton.style.cssText = `
        width:100%;
        padding:13px;
        background:#635BFF;
        color:white;
        border:0;
        border-radius:12px;
        font-size:14px;
        font-weight:bold;
        cursor:pointer;
        margin-top:5px;
      `;

      askButton.onclick = () => {
        input.focus(); chat.scrollIntoView({ block: "nearest", behavior: "smooth" });
      };

      resultArea.appendChild(askButton);

    } catch (error) {
      console.error("AI ON 분석 오류:", error);

      resultArea.textContent =
        "AI 분석 오류: (" +
        error.message +
        ")";
    }
  }

  // 닫기
  closeButton.onclick = () => {
    widget.remove();
  };

  // 실행
  analyzeContent();

})();




