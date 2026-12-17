import {
  lessons,
  loadProgress,
  recordAttempt,
  recordRating,
  getFeedback,
  getPairKey,
  usePairKey,
} from "./core.js";
import { buildDailyPlan } from "./schedule.js";

import {conversation} from './conversation.js';

const paths = {
  devices:
    '<rect x="2" y="4" width="14" height="11" rx="2"/><path d="M6 19h6m-3-4v4"/><rect x="16" y="8" width="6" height="13" rx="1.5"/>',
  layers: '<path d="m3 7 9-5 9 5-9 5zm0 5 9 5 9-5M3 17l9 5 9-5"/>',
  cards:
    '<path d="m3 7 12-4 1 3"/><rect x="6" y="8" width="15" height="12" rx="2"/><path d="M10 13h6"/>',
  flag: '<path d="M5 21V4c5-4 10 5 15 0v10c-5 5-10-4-15 0"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  book: '<path d="M3 4c3-1 6-1 9 1 3-2 6-2 9-1v15c-3-1-6-1-9 1-3-2-6-2-9-1zM12 5v15"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  edit: '<path d="m4 17-1 4 4-1L20 7l-3-3zM14 7l3 3"/>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h1m3 0h1m3 0h1m3 0h.1M6 12h1m3 0h1m3 0h1m3 0h.1M8 16h8"/>',
  bulb: '<path d="M9 18h6m-5 3h4m-5-6c0-2-3-3-3-7a6 6 0 1 1 12 0c0 4-3 5-3 7v1H9z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m4 12 5 6L20 6"/>',
  badge:
    '<path d="M12 2l2.4 2.4 3.4.4 1.2 3.2 2 2.6-1.3 3.2-.3 3.4-3.2 1.3-2.6 2-3.2-1.3-3.4-.3-1.3-3.2-2-2.6L5.1 9l.4-3.3 3.2-1.2z"/><path d="m8 11 2.8 3 5.2-6"/>',
  listen:
    '<path d="M3 9h4l5-4v14l-5-4H3zm12 0a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  word: '<path d="m3 18 6-14 6 14m-10-4h8m4 2 4-5m0 0v7"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
};
const $ = (id) => document.getElementById(id);
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const svg = (name) =>
  '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">' +
  (paths[name] ?? "") +
  "</svg>";
const icon = (name, cls = "") =>
  '<i aria-hidden="true" data-icon="' +
  name +
  '" class="' +
  cls +
  '">' +
  svg(name) +
  "</i>";
const btn = (act, label, cls = "quiet", symbol = "") =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  act +
  '">' +
  (symbol ? icon(symbol) : "") +
  esc(label) +
  "</button>";
const safeMessage = (err, fallback) =>
  err instanceof Error && err.message ? err.message : fallback;
const byId = new Map(lessons.map((l) => [l.id, l]));
const kinds = { word: "核心词汇", sentence: "配对句子" };
const levels = ["", "基础", "进阶", "挑战"];
const reasons = {
  focus: "重点复习",
  due: "到期复习",
  pair: "配对迁移",
  new: "新学",
  review: "复习",
};
const reasonsForMode = {
  daily: "今日混合训练",
  quick: "词句快刷",
  library: "题库选练",
  focus: "重点复习",
};
const answer = $("answer-text");
const rootPages = ["home", "practice", "library", "focus"];
const drafts = new Map();
const emptyProgress = () => ({ cards: {}, memory: {}, today: 0, events: [] });
let progress = emptyProgress();
let plan = null;
let page = "home";
let active = null;
let flow = "daily";
let syncId = 0;
let generation = 0;
let writes = 0;
let loaded = false;
let waitingToStart = false;
let lastSyncAt = 0;
let errSync = "";
let expandedPlan = false;
let filterKind = "all";
let listLimit = 24;
let composing = false;
let compositionFinished = -Infinity;
let pairing = false;
let showKey = false;
let toastTimer = 0;
let queue = [];
let queueAt = 0;
let agendaSignature = "";
let focusSignature = "";
const exprType = (l) => (l.kind === "word" ? "word" : "sentence");
const levelOf = (l) =>
  [1, 2, 3].includes(Number(l.difficulty)) ? Number(l.difficulty) : 1;
const levelText = (n) => "L" + n + " " + (levels[n] || "");
const taskKey = (id, index) => id + ":" + index;
const canSpeak = () =>
  "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
function voices(text) {
  if (!canSpeak() || !text) return;
  window.speechSynthesis.cancel();
  const saying = new SpeechSynthesisUtterance(text);
  saying.lang = "en-US";
  saying.rate = 0.92;
  const v = window.speechSynthesis
    .getVoices()
    .find((v) => /^en[-_]/i.test(v.lang));
  if (v) saying.voice = v;
  window.speechSynthesis.speak(saying);
}
function motion(node, cls) {
  if (!node) return;
  node.classList.remove(cls);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  void node.offsetWidth;
  node.classList.add(cls);
}
function toast(text) {
  clearTimeout(toastTimer);
  const e = $("toast");
  e.textContent = text;
  e.hidden = false;
  motion(e, "pop");
  toastTimer = setTimeout(() => {
    e.hidden = true;
  }, 3200);
}
function showErr(text = "") {
  const n = $("practice-error");
  n.textContent = text;
  n.hidden = !text;
}
function showGlobal(text = "") {
  const n = $("notice");
  n.hidden = !text;
  if (text)
    n.innerHTML =
      esc(text) + " " + btn("sync-refresh", "重新同步", "plain-btn");
}
function reasonName(reason) {
  return reasons[reason] || "训练";
}
function lessonPrompt(l, i) {
  return l?.items?.[i]?.zh || "";
}
function dueTime(c) {
  const t = Date.parse(c.due);
  return Number.isFinite(t) ? t : Infinity;
}
function focusCards() {
  return Object.values(progress.memory || {})
    .filter((c) => c.focus && byId.get(c.id)?.items[c.index])
    .sort(
      (a, b) =>
        dueTime(a) - dueTime(b) ||
        a.id.localeCompare(b.id) ||
        a.index - b.index,
    );
}
function practiceRow(task, action, i, tail) {
  const l = byId.get(task.id);
  if (!l?.items[task.index]) return "";
  const kind = exprType(l);
  const meta = [kinds[kind], levelText(levelOf(l)), l.topic]
    .filter(Boolean)
    .join(" · ");
  return (
    '<button type="button" class="plan-row ' +
    (task.done ? "done" : "") +
    '" data-' +
    action +
    '="' +
    esc(l.id) +
    '" data-index="' +
    task.index +
    '">' +
    '<span class="row-index">' +
    String(i + 1).padStart(2, "0") +
    "</span>" +
    icon(
      task.done ? "check" : kind === "word" ? "word" : "book",
      "row-icon " + kind,
    ) +
    '<span class="row-text"><strong>' +
    esc(lessonPrompt(l, task.index)) +
    "</strong><small>" +
    esc(meta) +
    '</small></span><span class="row-status">' +
    esc(tail) +
    "</span>" +
    icon("arrow", "trail") +
    "</button>"
  );
}
const trio=conversation($("trio"),{
  lessons,esc,ready:()=>loaded&&!pairing&&!errSync,
  async save(payload){
    if(writes||pairing)throw Error("已有保存任务");
    writes++;++syncId;
    try{
      const result=await recordRating(payload);
      ++syncId;progress=result;loaded=true;lastSyncAt=Date.now();errSync="";
      showGlobal();updateStats();
    }finally{writes--}
  }
});
function updateStats() {
  trio.update(progress);
  plan = buildDailyPlan(lessons, progress);
  const completed = Number(plan?.completed) || 0;
  const goal = Number(plan?.goal) || 0;
  const tasks = plan?.items || [];
  const level = Number(plan?.level) || 1;
  const done = goal > 0 && !plan.next;
  const countWords = tasks.filter(
    (t) => exprType(byId.get(t.id) || {}) === "word",
  ).length;
  $("home-date").textContent = new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
    timeZone: "Asia/Shanghai",
  }).format(new Date());
  $("home-level").textContent = "当前难度 · " + levelText(level);
  $("plan-heading").textContent = done
    ? "今日计划已完成"
    : "练 " + goal + " 项表达";
  $("plan-detail").textContent =
    countWords +
    " 项词汇 · " +
    (tasks.length - countWords) +
    " 项句子 · " +
    levelText(level);
  const start = $("start-plan");
  start.innerHTML =
    (done ? "继续自由练习" : completed ? "继续今日训练" : "一键开始训练") +
    " " +
    icon("arrow");
  start.disabled = !lessons.length;
  document.querySelector(".hero").classList.toggle("complete-hero", done);
  const number = $("goal-done");
  if (number.textContent !== String(completed)) {
    number.textContent = String(completed);
    motion(number, "bump");
  }
  $("goal-total").textContent = "/ " + goal + " 项";
  $("meter-fill").style.transform =
    "scaleX(" + Math.max(0, Math.min(1, goal ? completed / goal : 0)) + ")";
  $("goal-note").textContent = errSync
    ? "进度同步待重试"
    : !loaded
      ? "正在同步进度"
      : done
        ? "今天的任务已全部练完"
        : "还剩 " + Math.max(0, goal - completed) + " 项，换设备可接着练。";
  $("side-goal").textContent = completed + " / " + goal;
  const count = focusCards().length;
  $("focus-summary").textContent = count
    ? "已收录 " + count + " 项，优先巩固"
    : "收集不熟的词和句";
  $("bank-summary").textContent = lessons.reduce((n, l) => n + l.items.length, 0) + " 道词句题 · 3 个难度";
  $("focus-count").textContent = count + " 项重点";
  $("focus-start").disabled = !count;
  renderAgenda();
  if (page === "focus") renderFocus();
}
function renderAgenda() {
  const tasks = plan?.items || [];
  const sign = JSON.stringify([
    plan?.day,
    expandedPlan,
    tasks.map((t) => [t.id, t.index, t.done, t.reason]),
  ]);
  if (sign === agendaSignature) return;
  agendaSignature = sign;
  $("agenda-count").textContent = tasks.length + " 项";
  const visible = expandedPlan ? tasks : tasks.slice(0, 4);
  $("agenda-list").innerHTML =
    visible
      .map((t, i) =>
        practiceRow(t, "agenda", i, t.done ? "已完成" : reasonName(t.reason)),
      )
      .join("") +
    (tasks.length > 4
      ? btn(
          "expand-plan",
          expandedPlan ? "收起任务" : "展开全部 " + tasks.length + " 项",
          "plain-btn agenda-expand",
        )
      : "");
}
function renderFocus() {
  const cards = focusCards();
  const sig = JSON.stringify(cards.map((c) => [c.id, c.index, c.due]));
  if (sig === focusSignature) return;
  focusSignature = sig;
  $("focus-list").innerHTML = cards.length
    ? cards
        .map((c, i) =>
          practiceRow(
            c,
            "focus-item",
            i,
            dueTime(c) <= Date.now() ? "已到期" : "再练一次",
          ),
        )
        .join("")
    : '<div class="empty"><h3>重点库还是空的</h3><p>在词句快刷中，遇到想不起来的表达就选「表达不熟」。</p>' +
      btn("quick", "去词句快刷") +
      "</div>";
}
async function sync() {
  if (pairing || writes) return;
  const seq = ++syncId,
    gen = generation;
  try {
    const result = await loadProgress();
    if (seq !== syncId || gen !== generation || writes) return;
    progress = result;
    loaded = true;
    lastSyncAt = Date.now();
    errSync = "";
    showGlobal();
    updateStats();
    if (waitingToStart) {
      waitingToStart = false;
      beginDaily();
    }
  } catch (e) {
    if (seq !== syncId || gen !== generation) return;
    waitingToStart = false;
    errSync = safeMessage(e, "请检查网络后重试。");
    showGlobal("学习进度暂未同步。" + errSync);
    updateStats();
  }
}
function setPage(next, changeURL = true) {
  if(next!=="home")trio.stop();
  if (!rootPages.includes(next)) next = "home";
  if (next === "practice" && !active) {
    beginDaily();
    return;
  }
  if (page === "practice" && next !== "practice")
    window.speechSynthesis?.cancel();
  const previous = page;
  page = next;
  if (next !== "practice") waitingToStart = false;
  for (const p of rootPages) $("page-" + p).hidden = p !== next;
  document.querySelectorAll("nav [data-page]").forEach((n) => {
    if (n.dataset.page === next) n.setAttribute("aria-current", "page");
    else n.removeAttribute("aria-current");
  });
  if (next === "library") renderCatalogue();
  if (next === "focus") renderFocus();
  if (previous !== next) {
    motion($("page-" + next), "enter");
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  if (changeURL && location.hash !== "#" + next)
    history.pushState(null, "", "#" + next);
  if (next === "home" || next === "focus") void sync();
}
function normalizedRoute() {
  const name = location.hash.slice(1);
  return name === "review" ? "focus" : rootPages.includes(name) ? name : "home";
}
function startItem(id, index, mode = "write", source = "library") {
  const l = byId.get(id);
  if (!l?.items?.[index]) return;
  if (active?.busy) {
    toast("请等当前反馈或保存完成。");
    return;
  }
  window.speechSynthesis?.cancel();
  const key = taskKey(id, index);
  let s = drafts.get(key);
  if (!s || s.finished) {
    s = {
      id,
      index,
      mode,
      text: "",
      hint: 0,
      assisted: false,
      shown: false,
      busy: false,
      result: null,
      rating: null,
      finished: false,
      pending: null,
      error: "",
    };
    drafts.set(key, s);
  } else if (!s.pending && !s.result && !s.rating) s.mode = mode;
  flow = source;
  active = s;
  composing = false;
  compositionFinished = -Infinity;
  if (answer.value !== s.text) answer.value = s.text;
  setPage("practice");
  renderItem();
}
function beginDaily() {
  if (!loaded || Date.now() - lastSyncAt > 15000) {
    waitingToStart = true;
    toast("正在读取今天的学习进度…");
    void sync();
    return;
  }
  if (!plan) updateStats();
  const next = plan?.next;
  if (next) {
    if (
      flow === "daily" &&
      active &&
      !active.finished &&
      active.id === next.id &&
      active.index === next.index
    ) {
      setPage("practice");
      return;
    }
    startItem(next.id, next.index, "write", "daily");
  } else beginQuick();
}
function manualQueue(source, list, first, mode) {
  if (active?.busy) {
    toast("请等当前反馈或保存完成。");
    return;
  }
  const filtered = list.filter((t) => byId.get(t.id)?.items[t.index]);
  if (!filtered.length) {
    toast("这里暂时没有可练的题目。");
    return;
  }
  const i = first
    ? filtered.findIndex((t) => t.id === first.id && t.index === first.index)
    : 0;
  queue = filtered;
  queueAt = Math.max(0, i);
  const t = queue[queueAt];
  startItem(t.id, t.index, mode, source);
}
function groupItems(groups) {
  return groups.flatMap((l) => l.items.map((_, index) => ({ id: l.id, index })));
}
function beginQuick() {
  const priority = plan?.items?.filter((t) => !t.done) || [];
  const list = [...priority];
  const seen = new Set(list.map((t) => taskKey(t.id, t.index)));
  const words = groupItems(lessons.filter((l) => exprType(l) === "word"));
  const sentences = groupItems(lessons.filter((l) => exprType(l) === "sentence"));
  for (let i = 0; i < Math.max(words.length, sentences.length); i++) {
    for (const task of [sentences[i], words[i]]) {
      if (task && !seen.has(taskKey(task.id, task.index))) list.push(task);
    }
  }
  manualQueue("quick", list, null, "recall");
}
function nextItem() {
  if (!active || active.busy || !active.finished) return;
  if (flow === "daily") {
    if (plan?.next) {
      beginDaily();
      return;
    }
    setPage("home");
    toast("今日计划完成。隔天换个句子，再检验这些表达。");
    motion(document.querySelector(".hero"), "reveal");
    return;
  }
  if (flow === "focus") {
    const left = queue
      .slice(queueAt + 1)
      .filter((t) => progress.memory?.[taskKey(t.id, t.index)]?.focus);
    if (!left.length) {
      setPage("focus");
      toast("这轮重点复习已完成。");
      return;
    }
    manualQueue("focus", left, null, "recall");
    return;
  }
  if (queueAt + 1 < queue.length) {
    queueAt++;
    const t = queue[queueAt];
    startItem(t.id, t.index, active.mode, flow);
  } else {
    setPage(flow === "quick" ? "home" : "library");
    toast("这一轮练习已完成。");
  }
}
function renderHint() {
  const s = active;
  if (!s) return;
  const l = byId.get(s.id),
    n = $("hint");
  n.hidden = !s.hint;
  if (!s.hint) {
    n.textContent = "";
    return;
  }
  const h =
    s.hint === 1 ? l.hint : s.hint === 2 ? l.target : l.items[s.index].en;
  n.innerHTML =
    '<div class="hint reveal"><strong>' +
    ["", "第一步 · 想词线索", "第二步 · 目标表达", "参考说法"][s.hint] +
    "</strong><span>" +
    esc(h) +
    "</span> " +
    (s.hint >= 2 && canSpeak()
      ? btn("say-hint", "听发音", "plain-btn", "listen")
      : "") +
    "</div>";
}
function renderItem() {
  const s = active;
  if (!s) return;
  const l = byId.get(s.id),
    item = l.items[s.index],
    type = exprType(l),
    mode = s.mode;
  const sequence =
    type === "word"
      ? "词义回想"
      : ["日常开口", "四六级迁移", "新句复习"][s.index] || "句子练习";
  $("practice-context").textContent = reasonsForMode[flow] || "中译英";
  $("type-tag").textContent = kinds[type];
  $("difficulty-tag").textContent = levelText(levelOf(l));
  $("scene-tag").textContent = sequence;
  $("side-topic").textContent = l.topic;
  $("side-type").textContent = kinds[type];
  $("side-level").textContent = levelText(levelOf(l));
  $("question-label").textContent =
    mode === "write" ? "试着用英语表达" : "先想一想，英语怎么说";
  $("prompt").textContent = item.zh;
  for (const m of ["write", "recall"]) {
    const tab = $("mode-" + m);
    tab.setAttribute("aria-pressed", String(mode === m));
    tab.disabled = s.busy || !!s.pending || !!s.result || !!s.rating;
  }
  $("write-pane").hidden = mode !== "write";
  $("recall-pane").hidden = mode !== "recall";
  answer.readOnly = s.busy || !!s.result || !!s.pending;
  $("write-actions").hidden = !!s.result || !!s.pending;
  $("assess").disabled = s.busy || composing;
  $("assess").innerHTML =
    (s.busy ? "正在检查…" : "查看表达反馈") + " " + icon("arrow");
  const hb = $("hint-button");
  hb.disabled = s.busy || s.hint >= 3;
  hb.innerHTML =
    icon("bulb") + ["给我提示", "看目标表达", "看参考句", "已显示参考"][s.hint];
  $("mode-tip").textContent =
    mode === "write"
      ? "反馈针对你提交的英文文字，检查原意、遗漏和自然度。"
      : "三档由你自评。觉得不熟的表达会加入重点库，并优先安排复习。";
  renderHint();
  renderRecall();
  renderResult();
  showErr(s.error);
}
function renderRecall() {
  const s = active;
  const l = byId.get(s.id);
  $("recall-cover").hidden = s.shown;
  const box = $("recall-answer");
  box.hidden = !s.shown;
  if (!s.shown) {
    box.textContent = "";
    return;
  }
  const ratings = { again: "表达不熟", hard: "一般般", good: "表达不错" };
  box.innerHTML =
    '<div class="solution reveal"><strong>参考表达</strong><p lang="en">' +
    esc(l.items[s.index].en) +
    "</p>" +
    (canSpeak() ? btn("say-ref", "听参考", "plain-btn", "listen") : "") +
    "</div>" +
    (!s.rating
      ? '<p class="input-tip">刚才回想得怎么样？</p><div class="rating-row">' +
        Object.entries(ratings)
          .map(
            ([v, t]) =>
              '<button type="button" data-rating="' +
              v +
              '">' +
              t +
              "</button>",
          )
          .join("") +
        "</div>"
      : "");
}
function renderResult() {
  const s = active,
    n = $("result");
  if (!s.result && !s.rating) {
    n.textContent = "";
    return;
  }
  const f = s.result,
    quality = !!(f?.qualityOK && f?.complete);
  let out = "";
  if (f) {
    const title = quality
      ? "表达达标，意思讲清楚了"
      : f.complete
        ? "意思讲清了，再看看表达"
        : "再补一点意思";
    const missing = Array.isArray(f.missing)
      ? f.missing.filter(Boolean).join("；")
      : "";
    const recallDetail = f.usedTarget
      ? (s.assisted ? "借助提示用出了 " : "自己用出了 ") + byId.get(s.id).target
      : (f.complete ? "用其他说法讲清了原意，可继续巩固 " : "可以再练 ") + byId.get(s.id).target;
    const celebrate = quality && s.finished && !s.celebrated;
    if (celebrate) s.celebrated = true;
    out =
      '<section class="feedback ' +
      (quality ? (celebrate ? "quality celebrate" : "quality") : "") +
      '"><div class="feedback-head">' +
      (quality ? icon("badge", "stamp") : icon("edit")) +
      "<h3>" +
      title +
      "</h3></div>" +
      "<dl><dt>原意</dt><dd>" +
      esc(f.meaning) +
      "</dd>" +
      (missing ? "<dt>遗漏</dt><dd>" + esc(missing) + "</dd>" : "") +
      "<dt>找词</dt><dd>" + esc(recallDetail) + "。</dd>" +
      "<dt>自然度</dt><dd>" +
      esc(f.naturalness) +
      '</dd><dt>参考说法</dt><dd class="example" lang="en">' +
      esc(f.example) +
      "</dd></dl>" +
      (canSpeak()
        ? btn("say-feedback", "听参考表达", "plain-btn", "listen")
        : "") +
      "</section>";
  } else {
    const title = {
      again: "自评：表达不熟",
      hard: "自评：一般般",
      good: "自评：表达不错",
    }[s.rating];
    const card = progress.memory?.[taskKey(s.id, s.index)];
    const due = card?.due ? new Date(card.due) : null;
    const dueText =
      due && Number.isFinite(due.getTime())
        ? new Intl.DateTimeFormat("zh-CN", {
            month: "long",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Shanghai",
          }).format(due)
        : "";
    out =
      '<div class="rated"><h3>' +
      title +
      "</h3>" +
      (s.finished
        ? "<p>" +
          (s.rating === "again" ? "已收录到重点学习库。" : "已更新复习安排。") +
          (dueText ? "下次复习：" + esc(dueText) + "。" : "") +
          "</p>"
        : "") +
      "</div>";
  }
  out += '<div class="action-row">';
  if (s.busy) out += '<span class="muted" role="status">正在保存进度…</span>';
  else if (s.pending) out += btn("retry-save", "重试保存", "primary");
  else if (s.finished)
    out +=
      btn(
        "next",
        flow === "daily" && !plan?.next ? "查看完成进度" : "继续练习",
        "primary",
        "arrow",
      ) + btn("redo", "再练一次", "quiet");
  out += "</div>";
  n.innerHTML = out;
}
async function persist(s) {
  if (!s.pending || s.busy) return;
  const payload = s.pending,
    gen = generation;
  const wasFocus = !!progress.memory?.[taskKey(s.id, s.index)]?.focus;
  s.busy = true;
  s.error = "";
  writes++;
  ++syncId;
  if (active === s) renderItem();
  try {
    const result = s.rating
      ? await recordRating(payload)
      : await recordAttempt(payload);
    if (gen !== generation) return;
    ++syncId;
    progress = result;
    loaded = true;
    lastSyncAt = Date.now();
    errSync = "";
    showGlobal();
    s.pending = null;
    s.finished = true;
    updateStats();
    if (!wasFocus && progress.memory?.[taskKey(s.id, s.index)]?.focus)
      toast("已加入重点学习库，将优先复习。");
    else if (
      s.result?.qualityOK &&
      s.result.complete &&
      active === s &&
      page === "practice"
    ) {
      const praise = !s.result.usedTarget
        ? "换种说法，你也把意思讲清楚了。"
        : s.assisted
          ? "这个表达用对了。下次再试着自己想起来。"
          : exprType(byId.get(s.id)) === "word"
            ? "词义对上了，这个表达你自己想起来了。"
            : "你独立用上了目标表达，也讲清了整句意思。";
      toast(praise);
    }
  } catch (e) {
    s.error = safeMessage(e, "进度未能保存。请重试。");
  } finally {
    s.busy = false;
    writes--;
    if (active === s) {
      renderItem();
      if (page === "practice" && document.activeElement === document.body)
        $("result")
          .querySelector('[data-act="next"], [data-act="retry-save"]')
          ?.focus({ preventScroll: true });
    }
  }
}
function setRating(value) {
  const s = active;
  if (
    !s ||
    s.mode !== "recall" ||
    !s.shown ||
    s.busy ||
    s.pending ||
    s.finished ||
    !["again", "hard", "good"].includes(value)
  )
    return;
  s.rating = value;
  s.pending = {
    id: s.id,
    index: s.index,
    rating: value,
    eventId: crypto.randomUUID(),
  };
  void persist(s);
}
function imePending(event) {
  return (
    composing ||
    event?.isComposing ||
    event?.keyCode === 229 ||
    performance.now() - compositionFinished < 130
  );
}
async function assess() {
  const s = active;
  if (
    !s ||
    s.mode !== "write" ||
    s.busy ||
    s.pending ||
    s.result ||
    imePending()
  )
    return;
  const text = answer.value.trim();
  if (!text) {
    s.error = "先输入你想到的英文，再查看反馈。";
    showErr(s.error);
    answer.focus();
    return;
  }
  const gen = generation;
  s.busy = true;
  s.text = answer.value;
  s.error = "";
  writes++;
  renderItem();
  try {
    const f = await getFeedback({ id: s.id, index: s.index, text });
    if (gen !== generation) return;
    if (!f || typeof f.meaning !== "string" || typeof f.complete !== "boolean")
      throw new Error("没有收到完整反馈，请再试一次。");
    s.result = f;
    s.pending = {
      id: s.id,
      index: s.index,
      complete: f.complete,
      usedTarget: !!f.usedTarget,
      assisted: s.assisted,
      qualityOK: !!f.qualityOK,
      eventId: crypto.randomUUID(),
    };
  } catch (e) {
    s.error = safeMessage(e, "暂时无法获取反馈，请稍后重试。");
  } finally {
    s.busy = false;
    writes--;
  }
  if (s.pending) {
    await persist(s);
    if (active === s) motion($("result").firstElementChild, "reveal");
  } else if (active === s) renderItem();
}
function resetExercise() {
  if (!active?.finished || active.busy) return;
  const s = active;
  drafts.delete(taskKey(s.id, s.index));
  startItem(s.id, s.index, s.mode, flow);
  active.assisted = true;
  showErr();
}

const groupList = [...new Set(lessons.map((l) => l.category || l.topic))];
function selectedLessons() {
  const term = $("query").value.trim().toLowerCase(),
    tier = $("level").value,
    topic = $("topic").value;
  return lessons.filter(
    (l) =>
      (filterKind === "all" || exprType(l) === filterKind) &&
      (!tier || levelOf(l) === Number(tier)) &&
      (!topic || (l.category || l.topic) === topic) &&
      (!term ||
        [l.topic, l.category, l.target, ...l.items.flatMap((t) => [t.zh, t.en])]
          .join(" ")
          .toLowerCase()
          .includes(term)),
  );
}
function renderCatalogue() {
  const records = selectedLessons();
  const total = records.length;
  $("lib-count").textContent = total + " 组";
  for (const tab of document.querySelectorAll("[data-kind]"))
    tab.setAttribute("aria-pressed", String(filterKind === tab.dataset.kind));
  $("catalogue").innerHTML =
    records
      .slice(0, listLimit)
      .map((l) => {
        const t = exprType(l);
        return (
          '<article class="lesson-card"><div class="badges"><span class="tag">' +
          kinds[t] +
          '</span><span class="plain-tag">' +
          levelText(levelOf(l)) +
          "</span></div>" +
          "<h3>" +
          esc(lessonPrompt(l, 0)) +
          "</h3><small>" +
          esc(l.topic) +
          (t === "sentence" ? " · " + l.items.length + " 个场景" : "") +
          '</small><div class="action-row">' +
          '<button class="quiet" type="button" data-library="' +
          esc(l.id) +
          '" data-start-mode="write">表达练习</button>' +
          '<button class="plain-btn" type="button" data-library="' +
          esc(l.id) +
          '" data-start-mode="recall">默想自评</button></div></article>'
        );
      })
      .join("") ||
    '<div class="empty"><h3>没有匹配的题目</h3><p>可以换个词搜索，或调整筛选条件。</p>' +
      btn("reset-filter", "清除筛选") +
      "</div>";
  $("more-items").hidden = total <= listLimit;
}
function showPairKey() {
  const n = $("own-key");
  if (!showKey) {
    n.innerHTML = btn("show-key", "显示关联码");
    return;
  }
  try {
    const key = getPairKey();
    n.innerHTML =
      "<code>" +
      esc(key.match(/.{1,4}/g)?.join(" ") || key) +
      "</code>" +
      btn("copy-key", "复制关联码", "plain-btn", "copy") +
      btn("hide-key", "隐藏", "plain-btn");
  } catch (e) {
    n.textContent = "";
    $("pair-msg").textContent = safeMessage(e, "关联码暂不可用。");
  }
}
function pairDialog() {
  if (writes || composing) {
    toast("请先完成当前输入或保存。");
    return;
  }
  showKey = false;
  $("pair-input").value = "";
  $("pair-msg").textContent = "";
  showPairKey();
  $("sync").showModal();
}
async function onPair(event) {
  event.preventDefault();
  if (writes || pairing) return;
  const key = $("pair-input").value.trim();
  if (!key) return;
  pairing = true;
  ++syncId;
  $("pair-submit").disabled = true;
  $("pair-msg").textContent = "正在读取进度…";
  try {
    const p = await usePairKey(key);
    generation++;
    ++syncId;
    trio.reset();
    progress = p;
    loaded = true;
    lastSyncAt = Date.now();
    errSync = "";
    showGlobal();
    drafts.clear();
    active = null;
    queue = [];
    flow = "daily";
    answer.value = "";
    agendaSignature = "";
    focusSignature = "";
    updateStats();
    $("sync").close();
    setPage("home");
    toast("设备已关联，进度已接上。");
  } catch (e) {
    $("pair-msg").textContent = safeMessage(e, "关联失败，请检查关联码。");
  } finally {
    pairing = false;
    $("pair-submit").disabled = false;
  }
}
function act(name) {
  const s = active;
  switch (name) {
    case "daily":
      beginDaily();
      break;
    case "quick":
      beginQuick();
      break;
    case "focus-train":
      manualQueue("focus", focusCards(), null, "recall");
      break;
    case "expand-plan":
      expandedPlan = !expandedPlan;
      renderAgenda();
      break;
    case "sync-refresh":
      void sync();
      break;
    case "hint":
      if (
        s?.mode === "write" &&
        !s.busy &&
        !s.pending &&
        !s.result &&
        s.hint < 3
      ) {
        s.hint++;
        s.assisted = true;
        renderItem();
      }
      break;
    case "reveal":
      if (s?.mode === "recall" && !s.shown) {
        s.shown = true;
        s.assisted = true;
        renderRecall();
        $("recall-answer")
          .querySelector("[data-rating]")
          ?.focus({ preventScroll: true });
      }
      break;
    case "assess":
      void assess();
      break;
    case "retry-save":
      if (s) void persist(s);
      break;
    case "next":
      nextItem();
      break;
    case "redo":
      resetExercise();
      break;
    case "say-ref":
      if (s) voices(byId.get(s.id).items[s.index].en);
      break;
    case "say-feedback":
      if (s?.result) voices(s.result.example);
      break;
    case "say-hint":
      if (s && s.hint >= 2) {
        const l = byId.get(s.id);
        voices(s.hint === 3 ? l.items[s.index].en : l.target);
      }
      break;
    case "more":
      listLimit += 24;
      renderCatalogue();
      break;
    case "reset-filter":
      filterKind = "all";
      $("query").value = "";
      $("level").value = "";
      $("topic").value = "";
      listLimit = 24;
      renderCatalogue();
      break;
    case "pair":
      pairDialog();
      break;
    case "close":
      if (!pairing) $("sync").close();
      break;
    case "show-key":
      showKey = true;
      showPairKey();
      break;
    case "hide-key":
      showKey = false;
      showPairKey();
      break;
    case "copy-key":
      navigator.clipboard
        ?.writeText(getPairKey())
        .then(() => {
          $("pair-msg").textContent = "关联码已复制。";
        })
        .catch(() => {
          $("pair-msg").textContent = "请选中并复制上方关联码。";
        });
      if (!navigator.clipboard)
        $("pair-msg").textContent = "请选中并复制上方关联码。";
      break;
  }
}
function chooseMode(mode) {
  const s = active;
  if (
    !s ||
    s.busy ||
    s.result ||
    s.rating ||
    s.pending ||
    composing ||
    s.mode === mode
  )
    return;
  s.mode = mode;
  s.error = "";
  renderItem();
  motion($(mode + "-pane"), "reveal");
}
document.addEventListener("click", (event) => {
  const t = event.target.closest("button,a.brand");
  if (!t || t.disabled) return;
  if (t.matches("a.brand")) {
    event.preventDefault();
    setPage("home");
    return;
  }
  if (t.dataset.page) {
    setPage(t.dataset.page);
    return;
  }
  if (t.dataset.act) {
    act(t.dataset.act);
    return;
  }
  if (t.dataset.mode) {
    chooseMode(t.dataset.mode);
    return;
  }
  if (t.dataset.rating) {
    setRating(t.dataset.rating);
    return;
  }
  if (t.dataset.kind) {
    filterKind = t.dataset.kind;
    listLimit = 24;
    renderCatalogue();
    return;
  }
  if (t.dataset.library) {
    const list = groupItems(selectedLessons());
    manualQueue(
      "library",
      list,
      { id: t.dataset.library, index: 0 },
      t.dataset.startMode,
    );
    return;
  }
  if (t.dataset.agenda) {
    startItem(t.dataset.agenda, Number(t.dataset.index), "write", "daily");
    return;
  }
  if (t.dataset.focusItem) {
    manualQueue(
      "focus",
      focusCards(),
      { id: t.dataset.focusItem, index: Number(t.dataset.index) },
      "recall",
    );
  }
});
answer.addEventListener("compositionstart", () => {
  composing = true;
  $("assess").disabled = true;
});
answer.addEventListener("compositionend", () => {
  composing = false;
  compositionFinished = performance.now();
  if (active) {
    active.text = answer.value;
    $("assess").disabled = active.busy;
  }
});
answer.addEventListener("input", () => {
  if (active) active.text = answer.value;
});
answer.addEventListener("keydown", (event) => {
  if (
    event.key === "Enter" &&
    (event.ctrlKey || event.metaKey) &&
    !imePending(event)
  ) {
    event.preventDefault();
    void assess();
  }
});
for (const name of ["query", "level", "topic"]) {
  $(name).addEventListener(name === "query" ? "input" : "change", () => {
    listLimit = 24;
    renderCatalogue();
  });
}
$("pair-form").addEventListener("submit", onPair);
$("sync").addEventListener("cancel", (e) => {
  if (pairing) e.preventDefault();
});
$("sync").addEventListener("close", () => {
  showKey = false;
  $("own-key").textContent = "";
  $("pair-input").value = "";
});
window.addEventListener("popstate", () => setPage(normalizedRoute(), false));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void sync(); else trio.stop();
});
window.addEventListener("online", () => void sync());
window.addEventListener("pagehide", () => window.speechSynthesis?.cancel());
document.querySelectorAll("i[data-icon]").forEach((n) => {
  n.innerHTML = svg(n.dataset.icon);
});
$("topic").innerHTML =
  '<option value="">所有主题</option>' +
  groupList
    .map((t) => '<option value="' + esc(t) + '">' + esc(t) + "</option>")
    .join("");
updateStats();
setPage(normalizedRoute(), false);
if (page !== "home" && page !== "focus") void sync();
