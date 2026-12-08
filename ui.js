import {
  lessons,
  loadProgress,
  chooseLesson,
  recordAttempt,
  transcribe,
  getFeedback,
  getPairKey,
  usePairKey,
} from "./core.js";

const icons = {
  devices:
    '<rect x="2" y="4" width="14" height="11" rx="2"/><path d="M6 19h6m-3-4v4"/><rect x="16" y="8" width="6" height="13" rx="1.5"/>',
  wave: '<path d="M3 10v4m4-8v12m5-15v18m5-16v14m4-9v4"/>',
  arrowRight: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-3 0h6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  bulb: '<path d="M9 18h6m-5 3h4m-5-6c0-2-3-3-3-7a6 6 0 1 1 12 0c0 4-3 5-3 7v1H9z"/>',
  listen:
    '<path d="M3 9h4l5-4v14l-5-4H3zm12 0a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  book: '<path d="M3 4c3-1 6-1 9 1 3-2 6-2 9-1v15c-3-1-6-1-9 1-3-2-6-2-9-1zM12 5v15"/>',
  train:
    '<rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 10h14m-7-7v7M7 22l2-4m8 4-2-4"/><path d="M8 14h1m6 0h1"/>',
  leaf: '<path d="M5 19C0 7 12 9 20 3c1 12-4 19-13 14m-4 5C8 15 12 12 16 9"/>',
  cup: '<path d="M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 9h1a3 3 0 1 1 0 6h-1M5 4h8"/>',
  building:
    '<path d="M3 20h18M5 20V8h6v12m0-15h8v15M7.5 11v1m0 3v1m6-7h2m-2 4h2m-2 4h2"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
};
const el = (id) => document.getElementById(id);
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
function svg(name) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    (icons[name] || "") +
    "</svg>"
  );
}
function icon(name) {
  return '<span data-icon="' + name + '">' + svg(name) + "</span>";
}
function button(action, label, type = "secondary", symbol = "") {
  return (
    '<button type="button" data-action="' +
    action +
    '" class="' +
    type +
    '">' +
    (symbol ? icon(symbol) : "") +
    escape(label) +
    "</button>"
  );
}
function fillStaticIcons() {
  document.querySelectorAll("[data-icon]").forEach((item) => {
    item.innerHTML = svg(item.dataset.icon);
  });
}
const artHeights = [
  5, 9, 15, 21, 13, 29, 44, 36, 23, 51, 63, 48, 39, 71, 86, 62, 49, 80, 98, 78,
  55, 82, 72, 51, 35, 62, 47, 33, 24, 42, 57, 43, 32, 21,
];
document.querySelector(".audio-art").innerHTML = artHeights
  .map((n) => '<i style="--bar:' + n + '%"></i>')
  .join("");
fillStaticIcons();
el("today-date").textContent = new Intl.DateTimeFormat("zh-CN", {
  month: "long",
  day: "numeric",
  weekday: "long",
}).format(new Date());

const groups = new Map();
for (const lesson of lessons) {
  if (!groups.has(lesson.category)) groups.set(lesson.category, []);
  groups.get(lesson.category).push(lesson);
}
const titles = {
  practice: "今日训练",
  library: "表达题库",
  review: "复习计划",
};
const kinds = ["日常开口", "四六级迁移", "新句复习"];
const emptyProgress = () => ({ cards: {}, today: 0 });
let currentView = "practice";
let progress = null;
let refreshId = 0;
let pairEpoch = 0;
let activity = null;
let recommendedActivity = null;
let capture = null;
let saving = false;
let pairBusy = false;
let lastProgressError = "";
let ownKeyShown = false;

function setGlobal(text = "", retry = false) {
  el("global-message").innerHTML = text
    ? escape(text) + (retry ? button("refresh", "重新读取", "text-button") : "")
    : "";
}
function messageOf(error, fallback) {
  return error instanceof Error && error.message ? error.message : fallback;
}
function dueAt(card) {
  return Date.parse(card?.due);
}
function knownCards() {
  return Object.entries(progress?.cards || {}).filter(([id]) =>
    lessons.some((lesson) => lesson.id === id),
  );
}
function updateProgressUI() {
  const cards = knownCards();
  const due = cards.filter(([, card]) => dueAt(card) <= Date.now());
  const total = lessons.length;
  el("today-count").textContent = progress ? progress.today : "—";
  el("seen-count").textContent =
    (progress ? cards.length : "—") + " / " + total;
  el("seen-bar").style.width =
    Math.min(100, (cards.length / (total || 1)) * 100) + "%";
  el("due-text").textContent = !progress
    ? lastProgressError
      ? "进度暂未读取"
      : "正在读取进度"
    : due.length
      ? "有 " + due.length + " 个表达可以复习"
      : cards.length
        ? "现在没有到期的表达"
        : "练完一组后，回来巩固表达";
  if (currentView === "review") renderReview();
}
async function refreshProgress({ selectFirst = false } = {}) {
  const token = ++refreshId;
  const epoch = pairEpoch;
  try {
    const result = await loadProgress();
    if (epoch !== pairEpoch || token !== refreshId) return;
    progress = result;
    lastProgressError = "";
    setGlobal();
  } catch (err) {
    if (epoch !== pairEpoch || token !== refreshId) return;
    lastProgressError = messageOf(err, "暂时无法读取学习进度。");
    setGlobal("同步未完成。" + lastProgressError, true);
  }
  updateProgressUI();
  if (
    selectFirst &&
    !saving &&
    (!activity ||
      (activity === recommendedActivity &&
        activity.stage === "ready" &&
        !activity.hint &&
        !activity.assisted))
  ) {
    const next = pickRecommended();
    if (
      next &&
      (!activity ||
        next.lesson.id !== activity.lesson.id ||
        next.index !== activity.index)
    )
      startRecommended();
  }
}
function pickRecommended() {
  if (!lessons.length) return null;
  const recommended = chooseLesson(progress || emptyProgress());
  return recommended?.lesson && recommended.lesson.items[recommended.index]
    ? recommended
    : { lesson: lessons[0], index: 0 };
}
function startRecommended() {
  const next = pickRecommended();
  if (next) {
    startLesson(next.lesson, next.index);
    recommendedActivity = activity;
  } else {
    el("prompt").textContent = "题库暂未载入";
    el("practice-controls").innerHTML = "";
  }
}
function startLesson(lesson, index) {
  recommendedActivity = null;
  stopCapture(true);
  window.speechSynthesis?.cancel();
  activity = {
    lesson,
    index,
    stage: "ready",
    assisted: false,
    hint: 0,
    text: "",
    error: "",
    audio: null,
    feedback: null,
    eventId: "",
    pendingPayload: null,
    typed: false,
  };
  renderExercise();
}
function renderHint(a) {
  if (!a.hint) {
    el("hint-panel").innerHTML = "";
    return;
  }
  const stageOne = "<strong>线索</strong>　" + escape(a.lesson.hint);
  const stageTwo =
    '<strong>目标表达</strong>　<span lang="en">' +
    escape(a.lesson.target) +
    "</span>";
  const stageThree =
    '<strong>参考说法</strong>　<span lang="en">' +
    escape(a.lesson.items[a.index].en) +
    "</span>";
  const parts = [stageOne, stageTwo, stageThree].slice(0, a.hint);
  const voiceText = a.hint === 3 ? "听参考句" : "听表达";
  const voice =
    a.hint >= 2 && "speechSynthesis" in window
      ? button("listen-hint", voiceText, "text-button", "listen")
      : "";
  const more =
    a.hint < 3 && (a.stage === "ready" || a.stage === "micError")
      ? button(
          "hint",
          a.hint === 1 ? "看目标表达" : "看完整参考",
          "text-button",
        )
      : "";
  el("hint-panel").innerHTML =
    '<div class="hint-box">' +
    parts.map((part) => "<div>" + part + "</div>").join("") +
    more +
    voice +
    "</div>";
}
function renderExercise() {
  const a = activity;
  if (!a) return;
  const item = a.lesson.items[a.index];
  el("exercise-kind").textContent = kinds[a.index] || "配对练习";
  el("question-label").textContent =
    a.index === 2 ? "换个句子，试着独立说" : "试着用英语说";
  el("prompt").textContent = item.zh;
  const steps = document.querySelector(".scene-steps");
  steps.hidden = a.index === 2;
  steps
    .querySelectorAll("span")
    .forEach((span, i) => span.classList.toggle("active", i === a.index));
  steps.setAttribute("aria-label", "配对练习第 " + (a.index + 1) + " 句");
  el("heading-aside").textContent =
    currentView === "practice" ? a.lesson.topic : "";
  renderHint(a);
  const controls = el("practice-controls");
  const error = a.error
    ? '<div class="inline-error" role="alert">' + escape(a.error) + "</div>"
    : "";
  let body = "";
  if (a.stage === "ready" || a.stage === "micError") {
    const help = !a.hint ? button("hint", "给我提示", "secondary", "bulb") : "";
    const typed =
      a.stage === "micError"
        ? button("type", "先输入英文回答", "text-button")
        : "";
    body =
      '<div class="status-row"><div class="actions">' +
      button("record", "开始录音", "primary mic-start", "mic") +
      typed +
      "</div>" +
      help +
      '</div><p class="control-note">每次最多录 35 秒，结束后在线转写，可修改听错的词。</p>';
  } else if (a.stage === "recording") {
    body =
      '<div class="status-row">' +
      button("stop", "结束录音", "primary recording", "stop") +
      '<span class="record-time" id="record-time">00:00 / 00:35</span></div><p class="control-note">正在收音。说完即可结束，满 35 秒会自动结束。</p>';
  } else if (
    ["requesting", "transcribing", "evaluating", "saving"].includes(a.stage)
  ) {
    const labels = {
      requesting: "正在连接麦克风…",
      transcribing: "正在转写这段录音…",
      evaluating: "正在核对表达…",
      saving: "正在保存本次练习…",
    };
    body = '<div class="busy" role="status">' + labels[a.stage] + "</div>";
    if (a.stage === "requesting")
      body += button("cancel-mic", "取消", "text-button");
  } else if (a.stage === "audioError") {
    body =
      '<div class="actions">' +
      (a.audio ? button("retry-transcribe", "重试转写", "primary") : "") +
      button("record", "重新录音", "secondary", "mic") +
      button("type", "输入英文回答", "text-button") +
      "</div>";
  } else if (a.stage === "editing") {
    body =
      '<label for="answer-text" class="edit-label">' +
      (a.typed ? "你的英文回答" : "工具听到的原话") +
      "</label>" +
      '<textarea class="answer-text" id="answer-text" lang="en" maxlength="1000" spellcheck="false"></textarea>' +
      '<p class="transcript-help">' +
      (a.typed
        ? "输入这句话的英文，再查看反馈。"
        : "有听错的词可以先改正，再查看反馈。") +
      '</p><div class="actions">' +
      button("evaluate", "查看反馈", "primary", "arrowRight") +
      button("record", "重新录音", "secondary", "mic") +
      "</div>";
  } else if (a.stage === "feedback" || a.stage === "saveError") {
    const f = a.feedback;
    const missing = (f.missing || []).filter(Boolean).join("；");
    const recall = f.usedTarget
      ? a.assisted ? "借助提示用出了" : "自己用出了"
      : f.complete ? "你用其他说法讲清了原意。这次可以再练" : "这次可以再练";
    body =
      '<p class="answer-quote">你的回答　<span lang="en">' +
      escape(a.text) +
      "</span></p>" +
      '<div class="feedback-panel"><h3>' +
      (f.complete ? "意思讲清楚了" : "再补一点意思") +
      "</h3><dl>" +
      "<dt>原意</dt><dd>" +
      escape(f.meaning) +
      "</dd>" +
      (missing ? "<dt>遗漏</dt><dd>" + escape(missing) + "</dd>" : "") +
      "<dt>找词</dt><dd>" + recall + ' <span lang="en">' + escape(a.lesson.target) + "</span>。</dd>" +
      "<dt>自然度</dt><dd>" +
      escape(f.naturalness) +
      '</dd><dt>参考说法</dt><dd lang="en">' +
      escape(f.example) +
      "</dd>" +
      "</dl>" +
      ("speechSynthesis" in window
        ? button("listen-feedback", "听参考句", "text-button", "listen")
        : "") +
      "</div>" +
      '<div class="actions">' +
      button(
        "save",
        a.stage === "saveError" ? "重试保存" : "完成并继续",
        "primary",
        "arrowRight",
      ) +
      (a.stage === "saveError"
        ? ""
        : button("again", "再说一次", "secondary", "mic")) +
      "</div>";
  }
  controls.innerHTML = '<div class="controls-bar">' + error + body + "</div>";
  if (a.stage === "editing") el("answer-text").value = a.text;
}
function showHint() {
  if (!activity || activity.stage === "recording" || activity.hint >= 3) return;
  activity.assisted = true;
  activity.hint += 1;
  renderHint(activity);
  if (activity.hint === 1) renderExercise();
}
function say(text) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = "en-US";
  speech.rate = 0.92;
  const voice = speechSynthesis
    .getVoices()
    .find((entry) => /^en(-|_)/i.test(entry.lang));
  if (voice) speech.voice = voice;
  speechSynthesis.speak(speech);
}
function stopTracks(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}
function clearCaptureTimers(rec) {
  clearInterval(rec.ticker);
  clearTimeout(rec.limit);
}
function stopCapture(cancelled = false) {
  const rec = capture;
  if (!rec) return;
  if (cancelled) {
    rec.cancelled = true;
    capture = null;
  }
  clearCaptureTimers(rec);
  if (rec.device?.state === "recording") {
    try {
      rec.device.stop();
    } catch {
      stopTracks(rec.stream);
    }
  } else stopTracks(rec.stream);
}
function recordingError(err) {
  if (err?.name === "NotAllowedError")
    return "没有获得麦克风权限。请在浏览器的网站权限中允许使用麦克风，再试一次。";
  if (err?.name === "NotFoundError")
    return "没有找到麦克风。请检查设备后重新录音。";
  if (err?.name === "NotReadableError")
    return "麦克风暂时无法使用。请检查它是否正被其他应用占用。";
  return "未能开始录音。请检查麦克风，或先输入英文回答。";
}
async function beginCapture() {
  const a = activity;
  if (
    !a ||
    capture ||
    saving ||
    ["saving", "evaluating", "transcribing"].includes(a.stage)
  )
    return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    a.stage = "micError";
    a.error =
      "当前浏览器无法录音。请用支持麦克风的浏览器，通过 HTTPS 打开此页。";
    renderExercise();
    return;
  }
  window.speechSynthesis?.cancel();
  a.error = "";
  const rec = {
    owner: a,
    cancelled: false,
    device: null,
    stream: null,
    ticker: 0,
    limit: 0,
  };
  capture = rec;
  a.stage = "requesting";
  renderExercise();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (capture !== rec || rec.cancelled || activity !== a) {
      stopTracks(stream);
      return;
    }
    rec.stream = stream;
    const mime = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
    ].find((type) => MediaRecorder.isTypeSupported?.(type));
    const device = mime
      ? new MediaRecorder(stream, { mimeType: mime })
      : new MediaRecorder(stream);
    rec.device = device;
    const chunks = [];
    device.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    device.onerror = () => {
      rec.cancelled = true;
      clearCaptureTimers(rec);
      stopTracks(stream);
      if (capture === rec) capture = null;
      if (activity === a) {
        a.stage = "micError";
        a.error = "录音中断，请重新录音。";
        renderExercise();
      }
    };
    device.onstop = () => {
      clearCaptureTimers(rec);
      stopTracks(stream);
      if (capture === rec) capture = null;
      if (rec.cancelled || activity !== a) return;
      const blob = new Blob(chunks, {
        type: device.mimeType || mime || chunks[0]?.type || "audio/webm",
      });
      if (!blob.size) {
        a.audio = null;
        a.stage = "audioError";
        a.error = "这次没有录到声音，请重试。";
        renderExercise();
        return;
      }
      a.audio = blob;
      void requestTranscript(a);
    };
    device.start();
    const started = Date.now();
    a.stage = "recording";
    renderExercise();
    rec.ticker = setInterval(() => {
      const span = el("record-time");
      if (span)
        span.textContent =
          "00:" +
          String(
            Math.min(35, Math.floor((Date.now() - started) / 1000)),
          ).padStart(2, "0") +
          " / 00:35";
    }, 200);
    rec.limit = setTimeout(() => {
      if (capture === rec) stopCapture();
    }, 35000);
  } catch (err) {
    clearCaptureTimers(rec);
    stopTracks(rec.stream);
    if (capture === rec) capture = null;
    if (rec.cancelled || activity !== a) return;
    a.stage = "micError";
    a.error = recordingError(err);
    renderExercise();
  }
}
async function requestTranscript(a) {
  if (!a.audio || a.stage === "transcribing") return;
  a.stage = "transcribing";
  a.error = "";
  renderExercise();
  try {
    const text = await transcribe(a.audio);
    if (activity !== a) return;
    if (!text?.trim()) throw new Error("没有识别出英文，请重新录音。");
    a.text = text.trim();
    a.typed = false;
    a.stage = "editing";
    a.audio = null;
  } catch (err) {
    if (activity !== a) return;
    a.stage = "audioError";
    a.error = messageOf(err, "转写暂时失败，录音仍可重试。");
  }
  renderExercise();
}
async function evaluateAnswer() {
  const a = activity;
  if (a?.stage !== "editing") return;
  const text = el("answer-text").value.trim();
  if (!text) {
    a.error = "先说出或输入一句英文，再查看反馈。";
    renderExercise();
    el("answer-text").focus();
    return;
  }
  a.text = text;
  a.stage = "evaluating";
  a.error = "";
  renderExercise();
  try {
    const feedback = await getFeedback({
      id: a.lesson.id,
      index: a.index,
      text,
    });
    if (activity !== a) return;
    a.feedback = feedback;
    a.stage = "feedback";
    a.eventId = crypto.randomUUID();
    a.pendingPayload = null;
  } catch (err) {
    if (activity !== a) return;
    a.stage = "editing";
    a.error = messageOf(err, "反馈暂时不可用，请再试一次。");
  }
  renderExercise();
}
async function saveAttempt() {
  const a = activity;
  if (!a?.feedback || saving || !["feedback", "saveError"].includes(a.stage))
    return;
  saving = true;
  ++refreshId;
  a.stage = "saving";
  a.error = "";
  a.pendingPayload ??= {
    id: a.lesson.id,
    index: a.index,
    assisted: a.assisted,
    complete: a.feedback.complete,
    usedTarget: a.feedback.usedTarget,
    eventId: a.eventId,
  };
  renderExercise();
  try {
    const updated = await recordAttempt(a.pendingPayload);
    ++refreshId;
    progress = updated;
    lastProgressError = "";
    setGlobal();
    updateProgressUI();
    if (activity === a) {
      if (a.index === 0) startLesson(a.lesson, 1);
      else startRecommended();
      if (currentView === "practice")
        el("exercise").scrollIntoView({ block: "nearest" });
    }
  } catch (err) {
    if (activity === a) {
      a.stage = "saveError";
      a.error = messageOf(err, "保存未确认。请点击重试，保留这次反馈。");
      renderExercise();
    }
  } finally {
    saving = false;
  }
}
function topicIcon(topic, index) {
  if (/交通|出行|旅/.test(topic)) return "train";
  if (/环境|生态|绿|自然/.test(topic)) return "leaf";
  if (/校园|学习|教育/.test(topic)) return "book";
  if (/城市|建筑|社区/.test(topic)) return "building";
  if (/饮食|生活|健康/.test(topic)) return "cup";
  return ["book", "globe", "leaf"][index % 3];
}
function renderShelves() {
  const topics = Array.from(groups);
  el("topic-filter").innerHTML =
    '<option value="">所有主题</option>' +
    topics
      .map(
        ([topic]) =>
          '<option value="' +
          escape(topic) +
          '">' +
          escape(topic) +
          "</option>",
      )
      .join("");
  el("topic-preview").innerHTML = topics
    .slice(0, 3)
    .map(
      ([topic, items], i) =>
        '<button type="button" class="topic-tile" data-topic="' +
        escape(topic) +
        '"><span class="tile-icon" data-palette="' +
        i +
        '">' +
        icon(topicIcon(topic, i)) +
        "</span><span><strong>" +
        escape(topic) +
        "</strong><small>" +
        items.length +
        ' 组配对表达</small></span><span class="tile-chevron">' +
        icon("chevron") +
        "</span></button>",
    )
    .join("");
}
function lessonButton(lesson) {
  return (
    '<button class="lesson-button" type="button" data-lesson="' +
    escape(lesson.id) +
    '"><span class="list-tag">' +
    escape(lesson.topic) +
    "</span><strong>" +
    escape(lesson.items[0].zh) +
    '</strong><span class="meta-text">配对题　' +
    escape(lesson.items[1].zh) +
    '</span><span class="text-button">练这一组 ' +
    icon("arrowRight") +
    "</span></button>"
  );
}
function renderLibrary() {
  const search = el("library-search").value.trim().toLowerCase();
  const topic = el("topic-filter").value;
  const filtered = lessons.filter(
    (lesson) =>
      (!topic || lesson.category === topic) &&
      (!search ||
        [lesson.category, lesson.topic, lesson.target, ...lesson.items.map((item) => item.zh)]
          .join(" ")
          .toLowerCase()
          .includes(search)),
  );
  el("library-count").textContent = "共 " + filtered.length + " 组表达";
  el("library-list").innerHTML = filtered.length
    ? filtered.map(lessonButton).join("")
    : '<div class="empty"><h2>没有找到匹配的练习</h2><p>换一个关键词，或选择其他主题。</p></div>';
}
function reviewList(rows, due) {
  return rows
    .map(([id, card]) => {
      const lesson = lessons.find((entry) => entry.id === id);
      const date = new Date(card.due);
      const when = Number.isFinite(date.getTime())
        ? date.toLocaleDateString("zh-CN", { month: "long", day: "numeric" })
        : "";
      return (
        '<div class="review-item"><div><strong>' +
        escape(lesson.items[card.nextIndex === 1 ? 1 : 2].zh) +
        "</strong><small>" +
        escape(lesson.topic) +
        " · " +
        (card.nextIndex === 1
          ? "待练配对句"
          : due
            ? "已到复习时间"
            : when + " 复习") +
        '</small></div><button class="secondary" data-review="' +
        escape(id) +
        '" type="button">' +
        (card.nextIndex === 1 ? "继续配对" : due ? "开始复习" : "提前练") +
        "</button></div>"
      );
    })
    .join("");
}
function renderReview() {
  const list = el("review-list");
  if (!progress) {
    list.innerHTML =
      '<div class="empty"><h2>' +
      (lastProgressError ? "暂时无法读取进度" : "正在读取进度…") +
      "</h2></div>";
    return;
  }
  const cards = knownCards()
    .filter(([, card]) => Number.isFinite(dueAt(card)))
    .sort((a, b) => dueAt(a[1]) - dueAt(b[1]));
  const due = cards.filter(([, card]) => dueAt(card) <= Date.now());
  const future = cards.filter(([, card]) => dueAt(card) > Date.now());
  list.innerHTML =
    (due.length
      ? '<h2 class="review-title">到期复习 · ' +
        due.length +
        "</h2>" +
        reviewList(due, true)
      : '<div class="empty"><h2>' +
        (future.length ? "今天的到期复习已完成" : "还没有到期的表达") +
        "</h2><p>" +
        (future.length
          ? "下方可以查看接下来的安排。"
          : "完成训练后，这里会出现换个句子再说的练习。") +
        '</p><button class="secondary" data-view="practice" type="button">去今日训练</button></div>') +
    (future.length
      ? '<h2 class="review-title">接下来 · ' +
        future.length +
        "</h2>" +
        reviewList(future, false)
      : "");
}
function setView(view, updateURL = true) {
  if (!Object.hasOwn(titles, view)) return;
  if (currentView === "practice" && view !== "practice" && capture) {
    stopCapture(true);
    if (activity) {
      activity.stage = "ready";
      activity.error = "";
      renderExercise();
    }
  }
  window.speechSynthesis?.cancel();
  currentView = view;
  for (const name of Object.keys(titles))
    el(name + "-view").hidden = name !== view;
  document.querySelectorAll(".main-nav [data-view]").forEach((entry) => {
    if (entry.dataset.view === view) entry.setAttribute("aria-current", "page");
    else entry.removeAttribute("aria-current");
  });
  el("view-title").textContent = titles[view];
  el("heading-aside").textContent =
    view === "practice" ? activity?.lesson.topic || "" : "";
  if (view === "library") renderLibrary();
  if (view === "review") renderReview();
  if (view === "practice" || view === "review")
    void refreshProgress({ selectFirst: view === "practice" });
  if (updateURL && location.hash !== "#" + view)
    history.pushState(null, "", "#" + view);
  window.scrollTo(0, 0);
}
function enterLesson(id, index) {
  const lesson = lessons.find((entry) => entry.id === id);
  if (!lesson || saving) return;
  startLesson(lesson, index);
  setView("practice");
}
function renderKey() {
  const own = el("pair-own");
  if (!ownKeyShown) {
    own.innerHTML =
      '<div class="actions">' +
      button("show-key", "显示关联码", "secondary") +
      "</div>";
    return;
  }
  try {
    const key = getPairKey();
    own.innerHTML =
      "<code>" +
      escape(key.match(/.{1,4}/g)?.join(" ") || key) +
      '</code><div class="actions">' +
      button("copy-key", "复制关联码", "text-button", "copy") +
      button("hide-key", "隐藏", "text-button") +
      "</div>";
  } catch (err) {
    own.innerHTML = "";
    el("pair-status").textContent = messageOf(err, "关联码暂不可用。");
  }
}
function openPair() {
  if (saving || capture) {
    setGlobal("请先结束当前录音或保存，再关联设备。");
    return;
  }
  ownKeyShown = false;
  el("pair-status").textContent = "";
  el("pair-input").value = "";
  renderKey();
  el("pair-dialog").showModal();
}
async function pairDevice(event) {
  event.preventDefault();
  if (saving || pairBusy) return;
  const value = el("pair-input").value.trim();
  if (!value) return;
  pairBusy = true;
  el("pair-submit").disabled = true;
  el("pair-status").textContent = "正在读取这份进度…";
  try {
    const next = await usePairKey(value);
    ++pairEpoch;
    ++refreshId;
    progress = next;
    lastProgressError = "";
    setGlobal();
    ownKeyShown = false;
    renderKey();
    updateProgressUI();
    startRecommended();
    el("pair-input").value = "";
    el("pair-dialog").close();
    setView("practice");
    setGlobal("设备已关联，已接上这份学习进度。");
  } catch (err) {
    el("pair-status").textContent = messageOf(
      err,
      "无法关联，请检查关联码后重试。",
    );
  } finally {
    pairBusy = false;
    el("pair-submit").disabled = false;
  }
}
function handleAction(action) {
  const a = activity;
  switch (action) {
    case "refresh":
      void refreshProgress({ selectFirst: currentView === "practice" });
      break;
    case "record":
      void beginCapture();
      break;
    case "stop":
      stopCapture();
      break;
    case "cancel-mic":
      stopCapture(true);
      if (a) {
        a.stage = "ready";
        renderExercise();
      }
      break;
    case "type":
      a.stage = "editing";
      a.typed = true;
      a.error = "";
      a.audio = null;
      renderExercise();
      el("answer-text").focus();
      break;
    case "retry-transcribe":
      void requestTranscript(a);
      break;
    case "hint":
      showHint();
      break;
    case "listen-hint":
      say(a.hint === 3 ? a.lesson.items[a.index].en : a.lesson.target);
      break;
    case "listen-feedback":
      say(a.feedback.example);
      break;
    case "evaluate":
      void evaluateAnswer();
      break;
    case "save":
      void saveAttempt();
      break;
    case "again":
      a.assisted = true;
      a.hint = 0;
      a.text = "";
      a.feedback = null;
      a.eventId = "";
      a.stage = "ready";
      a.error = "";
      renderExercise();
      break;
    case "sync":
      openPair();
      break;
    case "close-sync":
      if (!pairBusy) el("pair-dialog").close();
      break;
    case "show-key":
      ownKeyShown = true;
      renderKey();
      break;
    case "hide-key":
      ownKeyShown = false;
      renderKey();
      break;
    case "copy-key":
      void copyKey();
      break;
  }
}
async function copyKey() {
  try {
    await navigator.clipboard.writeText(getPairKey());
    el("pair-status").textContent = "关联码已复制。";
  } catch {
    el("pair-status").textContent = "请选中并复制上方的关联码。";
  }
}
document.addEventListener("click", (event) => {
  const target = event.target.closest("button, a.brand");
  if (!target || target.disabled) return;
  if (target.matches("a.brand")) {
    event.preventDefault();
    setView("practice");
    return;
  }
  if (target.dataset.action) {
    handleAction(target.dataset.action);
    return;
  }
  if (target.dataset.view) {
    setView(target.dataset.view);
    return;
  }
  if (target.dataset.topic) {
    el("topic-filter").value = target.dataset.topic;
    el("library-search").value = "";
    setView("library");
    return;
  }
  if (target.dataset.lesson) {
    enterLesson(target.dataset.lesson, 0);
    return;
  }
  if (target.dataset.review)
    enterLesson(
      target.dataset.review,
      progress?.cards[target.dataset.review]?.nextIndex === 1 ? 1 : 2,
    );
});
document.addEventListener("input", (event) => {
  if (event.target.id === "library-search") renderLibrary();
  if (event.target.id === "answer-text" && activity)
    activity.text = event.target.value;
});
el("topic-filter").addEventListener("change", renderLibrary);
el("pair-form").addEventListener("submit", pairDevice);
el("pair-dialog").addEventListener("cancel", (event) => {
  if (pairBusy) event.preventDefault();
});
el("pair-dialog").addEventListener("close", () => {
  ownKeyShown = false;
  el("pair-own").textContent = "";
  el("pair-input").value = "";
});
window.addEventListener("popstate", () =>
  setView(
    Object.hasOwn(titles, location.hash.slice(1))
      ? location.hash.slice(1)
      : "practice",
    false,
  ),
);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && capture) {
    if (capture.device?.state === "recording") stopCapture();
    else {
      stopCapture(true);
      if (activity?.stage === "requesting") {
        activity.stage = "ready";
        renderExercise();
      }
    }
  }
  if (!document.hidden && !saving && !pairBusy)
    void refreshProgress({
      selectFirst: currentView === "practice",
    });
});
window.addEventListener("pagehide", () => {
  stopCapture(true);
  window.speechSynthesis?.cancel();
});
renderShelves();
startRecommended();
setView(
  Object.hasOwn(titles, location.hash.slice(1))
    ? location.hash.slice(1)
    : "practice",
  false,
);
