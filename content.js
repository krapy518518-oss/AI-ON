// AI ON v1.6.1 - 콘텐츠 감지, 팝업, 카페 소개, 드래그 묻기, 의심 신호 검사, 팩트체크 모드, 글자 크기
(() => {
  // 페이지 안의 작은 창(iframe)에서는 실행하지 않음. 카페·블로그 본문은 바깥 페이지에서 읽어 옴.
  if (window.top !== window) return;

  // 기존 요소 제거 (확장 프로그램을 다시 불러온 경우)
  ["ai-on-host", "ai-on-sel", "ai-on-pill"].forEach(id => document.getElementById(id)?.remove());

  const host = location.hostname;
  const isYoutube = host.includes("youtube.com");
  const isCafe = host === "cafe.naver.com";
  const isNews = /(^|\.)news\.naver\.com$/.test(host);
  const isBlog = host === "blog.naver.com";

  // ---------- 켜지는 방식 (FR-16) ----------
  // auto : 네이버 뉴스 기사, 유튜브 영상, 네이버 카페 → 팝업이 저절로 뜸
  // none : 그 밖의 사이트 → 기본으로는 아무것도 띄우지 않음. 드래그 묻기만 되고,
  //        브라우저 위쪽 AI ON 아이콘을 누르면 그 페이지를 분석함
  // block: 은행·결제·메일·로그인 화면 → 아이콘, 드래그 묻기까지 모두 꺼짐
  const BLOCK_RE = /bank|banking|pay|mail|login|signin|signup|nid\.naver|accounts?\.|account|cert|auth|checkout|wallet/i;
  function isBlocked() {
    return BLOCK_RE.test(host + location.pathname) || !!document.querySelector('input[type="password"]');
  }
  function tierOf() {
    const path = location.pathname;
    if (isBlocked()) return "block";
    if (isYoutube) return path === "/watch" ? "auto" : "none";
    if (isNews) return host === "n.news.naver.com" || /\/article\//.test(path) ? "auto" : "none";
    if (isCafe) return "auto";
    return "none";
  }
  let tier = tierOf();
  if (tier === "block") return;
  // 페이지가 바뀔 때마다 1씩 늘어남. 이전 페이지에서 늦게 도착한 분석·답변을 버리는 데 씀.
  let gen = 0;

  // ---------- 광고·사기 의심 신호 규칙 (FR-15) ----------
  const RULES = [
    ["수익을 보장하는 표현", /원금\s?보장|고수익|확정\s?수익|수익\s?보장|무조건\s?수익|수익인증|월\s?\d+\s?만원/g],
    ["외부 메신저로 유도", /오픈채팅|open\.kakao\.com|텔레그램|카톡\s?ID|리딩방/g],
    ["개인 연락처", /01[016789]-?\d{3,4}-?\d{4}/g],
    ["외부 링크", /https?:\/\/[^\s)]+/g],
    ["돈을 보내라는 요청", /입금|송금|선입금|계좌|회비/g],
    ["서두르게 만드는 표현", /오늘만|마감\s?임박|선착순|한정\s?모집|지금\s?바로/g],
    ["광고·협찬 표시", /협찬|원고료|소정의|제품을\s?제공받/g]
  ];
  function scanRisk(text) {
    const hits = [];
    for (const [name, re] of RULES) {
      const found = [...new Set((text.match(re) || []).map(s => s.trim()))];
      if (found.length) hits.push([name, found.slice(0, 3)]);
    }
    return { level: hits.length === 0 ? 0 : hits.length < 3 ? 1 : 2, hits };
  }

  // ---------- 팩트체크가 필요한 표현 (FR-17) ----------
  // 제목에서 찾으면 2점, 본문·설명에서 찾으면 1점. 제목에 하나라도 있거나 합계 3점 이상이면 팩트체크 모드.
  // 정치 성향과 상관없이 모든 콘텐츠에 같은 규칙을 적용함.
  const FC_RULES = [
    ["충격·공포를 주는 말", /충격|경악|소름|끔찍|발칵|날벼락|초비상|대참사|공포/g],
    ["급하게 만드는 말", /긴급|지금\s?당장|빨리\s?보세요|곧\s?삭제|삭제\s?(전에|됩니다|예정)|마지막\s?경고/g],
    ["단정하거나 극단적인 말", /다\s?끝났다|끝장|100\s?%|무조건|확정된|완전히\s?무너|망했다|몰락|파멸/g],
    ["숨겨진 진실을 내세우는 말", /숨기는|숨겨진|아무도\s?말하지\s?않는|폭로|은폐|진실|실체|유출된/g],
    ["출처가 분명하지 않은 말", /카더라|소문|지라시|찌라시|익명\s?제보|내부\s?문서/g],
    ["조롱하거나 비하하는 말", /참교육|박살|개망신|폭망|탈탈\s?털/g],
    ["지나친 문장부호", /[!?]{2,}|ㄷㄷ+/g]
  ];
  function scanFactCheck(title, body) {
    const groups = [];
    let score = 0, titleScore = 0;
    for (const [name, re] of FC_RULES) {
      const inTitle = [...new Set((title.match(re) || []).map(x => x.trim()))];
      const inBody = [...new Set((body.match(re) || []).map(x => x.trim()))].filter(x => !inTitle.includes(x));
      titleScore += inTitle.length * 2;
      score += inTitle.length * 2 + inBody.length;
      if (inTitle.length || inBody.length) groups.push([name, [...inTitle, ...inBody].slice(0, 4)]);
    }
    // 제목에 하나라도 있으면 켜짐. 본문에만 있으면 3점 이상일 때만 켜짐 (정상 기사가 잘못 걸리는 것을 줄임)
    return { score, on: titleScore >= 2 || score >= 3, hits: groups };
  }
  const FC_ACTIONS = [
    ["basis", "이 주장의 근거 살펴보기"],
    ["check", "근거 팩트체크해보기"],
    ["compare", "다른 영상이나 기사와 비교해보기"]
  ];

  // ---------- 화면 스타일 (사이트 CSS와 섞이지 않도록 shadow DOM 사용) ----------
  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box}
    .w{position:fixed;bottom:25px;right:25px;width:370px;max-width:calc(100vw - 30px);max-height:78vh;overflow-y:auto;padding:20px;background:#fff;border-radius:18px;box-shadow:0 5px 30px rgba(0,0,0,.2);z-index:2147483646;font-family:"Malgun Gothic","Apple SD Gothic Neo",Arial,sans-serif;color:#222;font-size:15px;line-height:1.6}
    .head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
    .title{font-size:1.47em;font-weight:bold}
    button{font:inherit;cursor:pointer}
    .tools{display:flex;gap:6px;align-items:center}
    .fs{border:1px solid #d6d4f5;background:#fff;color:#2b26a8;border-radius:10px;padding:6px 10px;font-size:0.93em;font-weight:bold}
    .x{border:0;background:#f1f1f5;color:#444;border-radius:10px;padding:7px 12px;font-size:0.93em}
    .msg{margin-bottom:10px}
    .src{font-size:0.83em;color:#666;background:#f6f6f9;border-radius:10px;padding:7px 10px;margin-bottom:10px}
    .status{color:#4a46c7;margin-bottom:8px}
    .status.err{color:#b42318}
    .box{border-radius:12px;padding:11px 13px;margin-bottom:8px}
    .box b{display:block;font-size:0.83em;color:#555;margin-bottom:2px}
    .hook{background:#efeeff}.ins{background:#fff6e0}.fit{background:#e9f7ef}.chk{background:#fff6e0}
    .risk{border-radius:12px;padding:11px 13px;margin-bottom:10px;font-size:0.93em}
    .risk.l0{background:#e9f7ef;color:#0f5c33}.risk.l1{background:#fff4d6;color:#7a4b00}.risk.l2{background:#fdecea;color:#8a1c12}
    .risk strong{display:block;font-size:1em;margin-bottom:3px}
    .risk ul{margin:4px 0 0;padding-left:18px}
    .risk small{display:block;margin-top:5px;font-size:0.77em;opacity:.85}
    .fc{background:#fff1e6;border:2px solid #e8590c;color:#7a2e00;border-radius:12px;padding:11px 13px;margin-bottom:10px;font-size:0.93em}
    .fc strong{display:block;font-size:1.07em;margin-bottom:3px;color:#c2410c}
    .fc ul{margin:4px 0 0;padding-left:18px}
    .fc small{display:block;margin-top:5px;font-size:0.77em;color:#7a4b2a}
    .q.fcb{border-color:#f4b183;color:#9a3412;font-weight:bold}
    .links{align-self:flex-start;display:flex;flex-direction:column;gap:6px;max-width:92%}
    .links a{display:block;border:1px solid #d6d4f5;border-radius:10px;padding:8px 12px;color:#2b26a8;text-decoration:none;font-size:0.9em;background:#fff}
    .qt{font-weight:bold;margin:10px 0 6px}
    .tip{font-size:0.83em;color:#5c5c6b;background:#f6f6f9;border-radius:10px;padding:7px 10px;margin-top:6px;line-height:1.5}
    .detail{font-size:0.75em;color:#888;margin-top:4px}
    .q{display:block;width:100%;padding:10px 12px;margin-bottom:7px;background:#fff;border:1px solid #d6d4f5;border-radius:10px;text-align:left;font-size:0.93em;line-height:1.5;color:#2b26a8}
    .q:disabled{opacity:.5;cursor:not-allowed}
    .direct{width:100%;padding:12px;background:#635BFF;color:#fff;border:0;border-radius:12px;font-size:0.93em;font-weight:bold;margin-top:4px}
    .retry{border:1px solid #b42318;background:#fff;color:#b42318;border-radius:10px;padding:6px 12px;font-size:0.87em;margin-top:4px}
    .chat{border-top:1px solid #e5e5ee;padding-top:12px;margin-top:12px}
    .ct{font-weight:bold;margin-bottom:8px}
    .tr{max-height:280px;overflow-y:auto;display:flex;flex-direction:column;gap:8px}
    .bub{white-space:pre-wrap;overflow-wrap:anywhere;padding:10px 12px;border-radius:12px;max-width:92%}
    .bub.u{align-self:flex-end;background:#635BFF;color:#fff}
    .bub.a{align-self:flex-start;background:#f3f3ff;color:#222}
    .bub.e{align-self:flex-start;background:#fdecea;color:#8a1c12}
    .form{display:flex;gap:6px;margin-top:10px}
    input{flex:1;min-width:0;padding:10px;border:1px solid #d6d6dd;border-radius:9px;background:#fff;color:#222;font-size:1em;font-family:inherit}
    .send{background:#635BFF;color:#fff;border:0;border-radius:9px;padding:0 14px;font-size:1em}
    .send.busy{background:#a9a6e8}
    .hint{font-size:0.83em;color:#b42318;min-height:16px;margin-top:4px}
    .note{font-size:0.8em;color:#777;margin-top:10px;line-height:1.5}
  `;
  const SMALL_CSS = `
    :host{all:initial}
    .b,.p{font-family:"Malgun Gothic","Apple SD Gothic Neo",Arial,sans-serif;border:0;cursor:pointer;font-weight:bold;box-shadow:0 6px 18px rgba(0,0,0,.28)}
    .b{position:fixed;z-index:2147483647;display:none;background:#17171c;color:#fff;border-radius:999px;padding:9px 15px;font-size:14px}
    .wrap{position:fixed;right:22px;bottom:22px;z-index:2147483645;display:flex;align-items:center;gap:4px}
    .p{background:#635BFF;color:#fff;border-radius:999px;padding:11px 16px;font-size:14px}
    .x{border:0;background:#fff;color:#555;border-radius:50%;width:28px;height:28px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.2);font-size:16px;line-height:1}
  `;

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const meta = name => document.querySelector(`meta[property="${name}"],meta[name="${name}"]`)?.content?.trim() || "";
  const sameOriginFrame = id => {
    try { return document.getElementById(id)?.contentDocument || null; } catch (e) { return null; }
  };
  // 여러 개가 있을 때 화면에 실제로 보이는 것만 골라 글을 읽음
  function visibleText(selector) {
    for (const node of document.querySelectorAll(selector)) {
      if (node.getClientRects().length && node.closest("[hidden]") === null) {
        const text = (node.innerText || "").trim();
        if (text) return text;
      }
    }
    return "";
  }
  // AI ON 화면을 잠시 숨기고 페이지 글만 읽음
  function readText(node) {
    if (!node) return "";
    const mine = ["ai-on-host", "ai-on-sel", "ai-on-pill"].map(id => document.getElementById(id)).filter(Boolean);
    mine.forEach(h => (h.style.display = "none"));
    try { return (node.innerText || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim(); }
    finally { mine.forEach(h => (h.style.display = "")); }
  }

  // ---------- 콘텐츠 추출 (FR-02, FR-13) ----------
  function getContent() {
    if (isYoutube) {
      // 유튜브는 영상을 넘겨도 이전 영상의 화면 조각을 숨긴 채 남겨 둠.
      // 그래서 화면에 실제로 보이는 제목·설명만 읽고, 브라우저 탭 제목을 기준으로 삼음.
      const tabTitle = document.title.replace(/^\(\d+\)\s*/, "").replace(/\s*-\s*YouTube\s*$/, "").trim();
      const shown = visibleText("ytd-watch-metadata h1, h1.ytd-watch-metadata");
      const title = shown && tabTitle.includes(shown.slice(0, 15)) ? shown : tabTitle || shown;
      const description =
        visibleText("ytd-watch-metadata #description-inline-expander") ||
        visibleText("#description-inline-expander") ||
        visibleText("ytd-watch-metadata #description") || "";
      return { type: "유튜브 영상", title, body: description };
    }

    if (isCafe) {
      // 카페 본문은 cafe_main 이라는 작은 창 안에 있는 경우가 많음 (같은 주소라 읽을 수 있음)
      const inner = sameOriginFrame("cafe_main")?.body;
      const title = (meta("og:title") || document.title).replace(/\s*:\s*네이버\s*카페\s*$/, "").trim();
      const intro = meta("og:description") || meta("description");
      const info = readText(document.querySelector("#cafe-info-data, .cafe-info-data")).slice(0, 1200);
      const screen = readText(inner || document.querySelector("main, #app, #root") || document.body).slice(0, 3500);
      const body = [
        intro && "카페 소개: " + intro,
        info && "카페 정보: " + info,
        screen && "현재 화면 내용: " + screen
      ].filter(Boolean).join("\n");
      return { type: "네이버 카페", title, body };
    }

    if (isNews && tier === "auto") {
      const title =
        document.querySelector("h2.media_end_head_headline")?.innerText?.trim() ||
        document.querySelector("#title_area")?.innerText?.trim() ||
        document.querySelector("h1")?.innerText?.trim() ||
        document.title;
      let body = "";
      for (const selector of ["#dic_area", "#newsct_article", ".newsct_article", "#articeBody", "#articleBodyContents"]) {
        const element = document.querySelector(selector);
        if (element && element.innerText.trim().length > 50) { body = element.innerText.trim(); break; }
      }
      return { type: "뉴스 기사", title, body };
    }

    // 그 밖의 사이트: 사용자가 버튼을 눌렀을 때만 읽음
    const doc = (isBlog && sameOriginFrame("mainFrame")) || document;
    const main =
      doc.querySelector(".se-main-container") ||
      doc.querySelector("article") ||
      doc.querySelector("main, [role='main']") ||
      doc.body;
    const title =
      doc.querySelector(".se-title-text")?.innerText?.trim() ||
      meta("og:title") || main?.querySelector("h1")?.innerText?.trim() || document.title;
    return { type: "일반 웹페이지", title, body: readText(main).slice(0, 6000) };
  }

  // ---------- 글자 크기 (고령층용) ----------
  // 버튼을 누를 때마다 보통 → 크게 → 아주 크게 → 보통. 고른 크기는 기억해 두고 다음에도 씀.
  const FONT_LEVELS = [
    { label: "보통", size: 15, width: 370 },
    { label: "크게", size: 18, width: 430 },
    { label: "아주 크게", size: 21, width: 490 }
  ];
  let fontLevel = 0;
  try {
    chrome.storage?.local.get("aionFontLevel", data => {
      const saved = Number(data?.aionFontLevel);
      if (saved >= 0 && saved < FONT_LEVELS.length) { fontLevel = saved; applyFont(); }
    });
  } catch (e) { /* 저장소를 못 쓰면 보통 크기로 */ }
  function applyFont() {
    if (!ui) return;
    const level = FONT_LEVELS[fontLevel];
    ui.w.style.fontSize = level.size + "px";
    ui.w.style.width = level.width + "px";
    ui.fontBtn.textContent = "가+ 글자 " + level.label;
    ui.fontBtn.setAttribute("aria-label", `글자 크기 바꾸기 (지금: ${level.label})`);
  }

  // ---------- 팝업 ----------
  let ui = null, content = null, asking = false;
  let lastYoutube = { title: "", body: "" }; // 바로 전에 분석한 유튜브 영상
  const history = [];

  function buildWidget() {
    if (ui) return ui;
    const hostEl = document.createElement("div");
    hostEl.id = "ai-on-host";
    const root = hostEl.attachShadow({ mode: "open" });
    const style = el("style"); style.textContent = CSS;

    const w = el("div", "w");
    w.setAttribute("role", "dialog");
    w.setAttribute("aria-label", "AI ON");
    const head = el("div", "head");
    const close = el("button", "x", "닫기"); close.type = "button";
    const fontBtn = el("button", "fs"); fontBtn.type = "button";
    const tools = el("div", "tools");
    tools.append(fontBtn, close);
    head.append(el("div", "title", "✨ AI ON"), tools);
    const msg = el("div", "msg", "이 콘텐츠를 AI와 함께 더 깊이 이해해 볼까요?");
    const src = el("div", "src"); src.hidden = true;
    const fc = el("div");
    const risk = el("div");
    const status = el("div", "status"); status.setAttribute("aria-live", "polite");
    const result = el("div");

    const chat = el("section", "chat");
    const tr = el("div", "tr"); tr.setAttribute("aria-live", "polite");
    const form = el("form", "form");
    const input = el("input");
    input.placeholder = "예: 이 숫자는 어디서 나온 건가요?";
    input.setAttribute("aria-label", "AI에게 질문하기");
    input.maxLength = 2000;
    const send = el("button", "send", "전송"); send.type = "submit";
    form.append(input, send);
    const hint = el("div", "hint");
    chat.append(el("div", "ct", "💬 AI와 대화하기"), tr, form, hint,
      el("div", "tip", "💡 모르는 낱말은 마우스로 끌어서 칠하면 'AI ON에게 묻기' 버튼이 나와요."));
    const note = el("div", "note", "AI 답변은 이해를 돕는 참고용이에요. 사실 확인을 거친 결과가 아니니, 중요한 내용은 원문이나 공식 기관에서 꼭 확인하세요.");

    w.append(head, msg, src, fc, risk, status, result, chat, note);
    root.append(style, w);
    document.body.appendChild(hostEl);

    close.onclick = () => { hostEl.remove(); ui = null; };
    form.addEventListener("submit", event => { event.preventDefault(); event.stopPropagation(); askAI(input.value); });
    // 입력 중 유튜브 단축키 등이 동작하지 않도록 막음
    for (const type of ["keydown", "keyup", "keypress"]) input.addEventListener(type, e => e.stopPropagation());

    fontBtn.onclick = () => {
      fontLevel = (fontLevel + 1) % FONT_LEVELS.length;
      applyFont();
      try { chrome.storage?.local.set({ aionFontLevel: fontLevel }); } catch (e) { /* 무시 */ }
    };
    ui = { hostEl, w, fontBtn, src, fc, risk, status, result, chat, tr, input, send, hint };
    applyFont();
    return ui;
  }

  function setStatus(text, isError) {
    if (!ui) return;
    ui.status.textContent = text;
    ui.status.className = "status" + (isError ? " err" : "");
    if (text) ui.result.textContent = "";
  }
  function addRetry(label, fn) {
    const b = el("button", "retry", label); b.type = "button";
    b.onclick = fn;
    ui.result.appendChild(b);
  }
  function showSrc(text) { ui.src.hidden = false; ui.src.textContent = text; }
  function showRisk(r) {
    ui.risk.textContent = "";
    const box = el("div", "risk l" + r.level);
    box.append(el("strong", null, ["특별한 주의 신호를 찾지 못했어요", "주의해서 살펴볼 표현이 있어요", "가입·송금 전에 꼭 확인하세요"][r.level]));
    if (r.hits.length) {
      const ul = el("ul");
      r.hits.forEach(([name, found]) => ul.append(el("li", null, `${name}: ${found.map(f => `"${f}"`).join(", ")}`)));
      box.append(ul);
    }
    box.append(el("small", null, "정해진 규칙으로 찾은 결과예요. AI 판단이 아니고, 신호가 없어도 안전하다는 보장은 아니에요."));
    ui.risk.appendChild(box);
  }
  function showFactCheck(f) {
    ui.fc.textContent = "";
    const box = el("div", "fc");
    box.append(
      el("strong", null, "🔍 팩트체크가 필요해요"),
      el("div", null, "강한 표현이 많이 쓰였어요. 틀렸다는 뜻은 아니에요. 믿거나 다른 사람에게 전하기 전에 아래 버튼으로 함께 확인해 봐요.")
    );
    const ul = el("ul");
    f.hits.forEach(([name, found]) => ul.append(el("li", null, `${name}: ${found.map(x => `"${x}"`).join(", ")}`)));
    box.append(ul, el("small", null, "정해진 규칙으로 찾은 표현이에요. 이런 표현이 있다고 내용이 틀렸다는 뜻은 아니에요."));
    ui.fc.appendChild(box);
  }
  function addSearchLinks() {
    const keywords = (content && content.keywords) || [];
    if (!keywords.length || !ui) return;
    const box = el("div", "links");
    for (const keyword of keywords) {
      for (const [label, url] of [
        ["네이버 뉴스에서 찾기", "https://search.naver.com/search.naver?where=news&query="],
        ["유튜브에서 다른 영상 찾기", "https://www.youtube.com/results?search_query="]
      ]) {
        const a = el("a", null, `${label}: ${keyword}`);
        a.href = url + encodeURIComponent(keyword);
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        box.appendChild(a);
      }
    }
    ui.tr.appendChild(box);
    ui.tr.scrollTop = ui.tr.scrollHeight;
  }
  function addBubble(text, cls) {
    const bubble = el("div", "bub " + cls, text);
    ui.tr.appendChild(bubble);
    ui.tr.scrollTop = ui.tr.scrollHeight;
    return bubble;
  }
  function lock(on) {
    if (!ui) return;
    ui.send.textContent = on ? "답변 중" : "전송";
    ui.send.classList.toggle("busy", on);
    ui.result.querySelectorAll(".q").forEach(b => (b.disabled = on));
  }

  // ---------- 분석 (FR-03~05, FR-13, FR-15) ----------
  async function analyzeContent() {
    const myGen = gen;
    const stale = () => !ui || myGen !== gen;
    buildWidget();
    setStatus("페이지 내용을 읽고 있어요...");
    content = getContent();

    if (isYoutube) {
      // 새 영상의 설명이 화면에 뜰 때까지 기다림. 이전 영상 설명이 그대로 남아 있으면 쓰지 않음.
      const previous = lastYoutube;
      for (let attempt = 0; attempt < 10; attempt++) {
        if (stale()) return;
        content = getContent();
        const fresh = content.body && content.body.length >= 30 && content.body !== previous.body &&
          (!previous.title || content.title !== previous.title);
        if (fresh) break;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      if (stale()) return;
      if (content.title !== previous.title && content.body === previous.body) content.body = "";
      lastYoutube = { title: content.title, body: content.body };
      if ((!content.body || content.body.length < 30) && content.title && location.pathname === "/watch") {
        content.body = "영상 제목: " + content.title + "\n영상 설명 또는 자막을 가져오지 못했습니다. 제목에만 근거해 질문을 제안하고 영상 내용을 단정하지 마세요.";
      }
    } else {
      // 새 기사·카페 글이 화면에 다 뜰 때까지 잠시 기다림 (최대 3초)
      for (let attempt = 0; attempt < 6 && (!content.body || content.body.length < 30); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 500));
        if (stale()) return;
        content = getContent();
      }
    }
    if (stale()) return;
    if (!content.body || content.body.length < 30) {
      setStatus("이 페이지에서 분석할 글을 찾지 못했어요. 새로고침하거나, 궁금한 부분을 드래그해서 물어보세요.", true);
      addRetry("다시 읽어오기", analyzeContent);
      return;
    }

    showSrc(
      content.type === "유튜브 영상" ? `영상 제목과 설명(${content.body.length.toLocaleString()}자)만 읽었어요. 영상 속 말은 듣지 못해요.`
      : content.type === "뉴스 기사" ? `기사 제목과 본문(${content.body.length.toLocaleString()}자)을 읽었어요.`
      : content.type === "네이버 카페" ? `카페 소개와 지금 화면의 글(${content.body.length.toLocaleString()}자)을 읽었어요.`
      : `이 페이지의 글(${content.body.length.toLocaleString()}자)을 읽었어요.`
    );
    let risk = null;
    if (content.type === "네이버 카페" || content.type === "일반 웹페이지") {
      risk = scanRisk(content.title + "\n" + content.body);
      showRisk(risk);
    }
    let fc = null;
    if (content.type !== "네이버 카페") {
      fc = scanFactCheck(content.title, content.body);
      content.fc = fc;
      if (fc.on) showFactCheck(fc);
    }

    setStatus("AI가 콘텐츠를 분석하고 있어요...");
    try {
      const request = {
        ...content,
        mode: content.type === "네이버 카페" ? "cafe" : fc && fc.on ? "factcheck" : "content",
        risk: risk ? risk.hits.map(h => h[0]) : [],
        signals: fc && fc.on ? fc.hits.flatMap(h => h[1]) : []
      };
      delete request.fc;
      const response = await Promise.race([
        chrome.runtime.sendMessage({ action: "analyze", content: request }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("AI 분석 시간이 초과됐어요.")), 55000))
      ]);
      if (stale()) return;
      if (!response || !response.success) throw new Error(response?.error || "AI 분석에 실패했어요.");
      renderAnalysis(response.data);
    } catch (error) {
      if (stale()) return;
      console.error("AI ON 분석 오류:", error);
      setStatus("AI가 잠시 대답하지 못했어요. 아래 '다시 하기'를 눌러 주세요.", true);
      addRetry("다시 하기", analyzeContent);
      ui.result.appendChild(el("div", "detail", "자세한 이유: " + error.message));
    }
  }

  function renderAnalysis(data) {
    setStatus("");
    const r = ui.result;
    r.textContent = "";
    const fcOn = !!(content.fc && content.fc.on);
    if (fcOn) content.keywords = Array.isArray(data.keywords) ? data.keywords.slice(0, 2).map(String) : [];
    const boxes = content.type === "네이버 카페"
      ? [["hook", "어떤 카페인가요", data.hook], ["fit", "이런 분께 맞아요", data.fit], ["chk", "가입 전 확인할 점", data.check]]
      : fcOn
        ? [["hook", "이 콘텐츠의 주장", data.hook], ["ins", "확인이 필요한 부분", data.insight]]
        : [["hook", content.type === "유튜브 영상" ? "이 영상이 전하는 내용" : content.type === "뉴스 기사" ? "이 기사가 전하는 내용" : "이 글이 전하는 내용", data.hook], ["ins", "핵심 쟁점", data.insight]];
    for (const [cls, label, text] of boxes) {
      if (!text) continue;
      const box = el("div", "box " + cls);
      box.append(el("b", null, label), el("div", null, text));
      r.appendChild(box);
    }
    if (fcOn) {
      r.appendChild(el("div", "qt", "🔍 함께 따져 볼까요?"));
      FC_ACTIONS.forEach(([kind, label]) => {
        const b = el("button", "q fcb", label); b.type = "button";
        b.onclick = () => askAI(label, null, kind);
        r.appendChild(b);
      });
    } else {
      r.appendChild(el("div", "qt", "💡 이런 것도 궁금하지 않으세요?"));
      (data.questions || []).slice(0, 3).forEach(question => {
        const b = el("button", "q", question); b.type = "button";
        b.onclick = () => askAI(question);
        r.appendChild(b);
      });
    }
    const direct = el("button", "direct", "AI에게 직접 질문하기 ↓"); direct.type = "button";
    direct.onclick = () => { ui.input.focus(); ui.chat.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
    r.appendChild(direct);
  }

  // ---------- 질의응답 (FR-06~09, FR-14) ----------
  async function askAI(question, sel, fcKind) {
    if (!ui) return;
    const myGen = gen;
    ui.hint.textContent = "";
    question = String(question || "").trim();
    if (asking) { ui.hint.textContent = "앞의 질문에 답하는 중이에요. 답변이 끝나면 다시 보내 주세요."; return; }
    if (!question) { ui.hint.textContent = "질문을 입력해 주세요."; return; }
    if (!content && !sel) { ui.hint.textContent = "아직 페이지 내용을 읽지 못했어요. 궁금한 부분을 드래그해서 물어볼 수는 있어요."; return; }

    asking = true;
    lock(true);
    ui.input.value = "";
    addBubble(question, "u");
    const reply = addBubble("AI가 답변하고 있어요...", "a");
    try {
      let payload;
      if (sel) {
        payload = { type: "드래그한 글 설명", selected: sel.text, around: sel.around, question, history: history.slice(-6) };
      } else {
        const current = getContent();
        if (current.body) content = { ...content, ...current };
        payload = { ...content, question, history: history.slice(-6) };
        delete payload.fc;
        delete payload.keywords;
        if (content.fc && content.fc.on) {
          payload.factcheck = { kind: fcKind || "free", signals: content.fc.hits.flatMap(h => h[1]) };
        }
      }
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
            ui && (ui.tr.scrollTop = ui.tr.scrollHeight);
          }
          if (event.error) finish(new Error(event.error));
          if (event.done) finish();
        });
        port.onDisconnect.addListener(() => {
          if (!settled) finish(new Error("AI 연결이 끊겼어요. 다시 질문해 주세요."));
        });
        port.postMessage({ content: payload });
      });
      if (myGen !== gen) return;
      reply.textContent = answer;
      history.push({ role: "user", text: question }, { role: "assistant", text: answer });
      if (fcKind === "compare") addSearchLinks();
    } catch (error) {
      if (myGen !== gen) return;
      reply.className = "bub e";
      reply.textContent = "AI가 잠시 대답하지 못했어요. '다시 하기'를 눌러 주세요.";
      if (ui) {
        ui.tr.appendChild(el("div", "detail", "자세한 이유: " + error.message));
        const again = el("button", "retry", "다시 하기"); again.type = "button";
        again.onclick = () => { again.remove(); askAI(question, sel, fcKind); };
        ui.tr.appendChild(again);
      }
    } finally {
      if (myGen === gen) {
        asking = false;
        lock(false);
      }
    }
  }

  // ---------- 드래그해서 묻기 (FR-14) ----------
  let selHost = null, selBtn = null, selData = null, selTimer = null;
  function ensureSelButton() {
    if (selBtn) return;
    selHost = document.createElement("div");
    selHost.id = "ai-on-sel";
    const root = selHost.attachShadow({ mode: "open" });
    const style = el("style"); style.textContent = SMALL_CSS;
    selBtn = el("button", "b", "✨ AI ON에게 묻기"); selBtn.type = "button";
    root.append(style, selBtn);
    document.body.appendChild(selHost);
    selBtn.addEventListener("mousedown", e => e.preventDefault());
    selBtn.addEventListener("click", () => {
      if (!selData) return;
      const data = selData;
      hideSel();
      window.getSelection()?.removeAllRanges();
      buildWidget();
      if (!content) showSrc("드래그한 글과 그 주변 문장만 AI에 보내요.");
      const shown = data.text.length > 40 ? data.text.slice(0, 40) + "…" : data.text;
      askAI(`이 말이 무슨 뜻인지 쉽게 알려 주세요: "${shown}"`, data);
    });
  }
  function hideSel() { if (selBtn) selBtn.style.display = "none"; selData = null; }
  function checkSelection() {
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return hideSel();
    const text = s.toString().replace(/\s+/g, " ").trim();
    if (text.length < 2 || text.length > 300) return hideSel();
    if (isBlocked()) return hideSel();
    const range = s.getRangeAt(0);
    const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    if (!node || node.closest("input, textarea, [contenteditable='true'], #ai-on-host, #ai-on-sel, #ai-on-pill")) return hideSel();
    // 주변 문장: 드래그한 글이 들어 있는 문단에서 앞뒤로 잘라 최대 500자
    const block = node.closest("p, li, td, h1, h2, h3, blockquote, article, section, div") || node;
    const whole = (block.innerText || text).replace(/\s+/g, " ").trim();
    const at = Math.max(0, whole.indexOf(text));
    const from = Math.max(0, at - Math.floor((500 - text.length) / 2));
    selData = { text: text.slice(0, 300), around: whole.slice(from, from + 500) };
    ensureSelButton();
    const rect = range.getBoundingClientRect();
    selBtn.style.display = "block";
    selBtn.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 190)) + "px";
    selBtn.style.top = Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 52)) + "px";
  }
  document.addEventListener("selectionchange", () => { clearTimeout(selTimer); selTimer = setTimeout(checkSelection, 300); });
  window.addEventListener("scroll", hideSel, { passive: true });

  // ---------- 브라우저 아이콘으로 켜기 (FR-16) ----------
  // 자동 지원 사이트가 아닌 곳에서는 화면에 아무것도 띄우지 않음.
  // 사용자가 브라우저 위쪽 AI ON 아이콘을 누르면 그때만 그 페이지 글을 읽어 분석함.
  chrome.runtime.onMessage.addListener(message => {
    if (message?.action !== "open-ai-on" || isBlocked()) return;
    if (ui) { ui.hostEl.scrollIntoView?.(); return; }
    manualOnHost = location.hostname; // 이 사이트 안에서 옮겨 다니면 계속 분석
    analyzeContent();
  });

  // ---------- 페이지 이동 감지 (FR-19) ----------
  // 유튜브, 새 카페 화면 등은 페이지를 새로 열지 않고 주소만 바꿈.
  // 예전 카페와 블로그는 바깥 주소는 그대로 두고 안쪽 창(cafe_main, mainFrame)만 바꿈.
  // 둘 다 감지해서, 바뀌면 이전 분석을 지우고 새 페이지를 다시 분석함 (팝업을 닫아 둔 경우에도).
  let manualOnHost = null;
  const FRAME_ID = isCafe ? "cafe_main" : isBlog ? "mainFrame" : null;
  function frameUrl() {
    if (!FRAME_ID) return "";
    try {
      const href = document.getElementById(FRAME_ID)?.contentWindow?.location?.href || "";
      return href === "about:blank" ? "" : href;
    } catch (e) { return ""; }
  }
  // 같은 글인데 주소 뒤에 덧붙는 값(#..., 추적용 값)만 바뀐 경우는 페이지 이동으로 보지 않음
  function pageId() {
    if (isYoutube) return location.pathname + "?v=" + (new URLSearchParams(location.search).get("v") || "");
    if (isNews) return location.hostname + location.pathname;
    return location.origin + location.pathname + location.search;
  }
  const pageKey = () => pageId() + "|" + frameUrl();
  let lastKey = pageKey();
  let navTimer = null;

  function resetForNewPage() {
    gen++;
    ui?.hostEl.remove();
    ui = null;
    content = null;
    history.length = 0;
    asking = false;
    hideSel();
  }
  function startForPage() {
    tier = tierOf();
    if (tier === "block") return;
    if (tier === "auto" || manualOnHost === location.hostname) analyzeContent();
  }
  function onPageChange() {
    const key = pageKey();
    if (key === lastKey) return;
    const [oldTop, oldFrame] = lastKey.split("|");
    const [newTop] = key.split("|");
    lastKey = key;
    // 처음 열 때 안쪽 창이 늦게 로드된 것은 페이지 이동이 아님
    if (oldTop === newTop && !oldFrame) return;
    clearTimeout(navTimer);
    navTimer = setTimeout(() => {
      resetForNewPage();
      startForPage();
    }, 700);
  }
  setInterval(onPageChange, 1000);
  window.addEventListener("popstate", onPageChange);
  document.addEventListener("yt-navigate-finish", onPageChange);

  // ---------- 실행 ----------
  (async () => {
    // 카페·블로그는 안쪽 창이 로드될 때까지 최대 3초 기다린 뒤 시작 (본문을 빠뜨리지 않도록)
    for (let i = 0; FRAME_ID && !frameUrl() && i < 6; i++) await new Promise(r => setTimeout(r, 500));
    lastKey = pageKey();
    startForPage();
  })();
})();
