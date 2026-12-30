const KEY = "attendancePlanner";
const $ = (id) => document.getElementById(id);
let state = { subjects: [], tasks: [], sessions: 0, theme: "light" };

// Load saved data; try/catch covers blocked storage
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved && Array.isArray(saved.subjects)) state = { ...state, ...saved };
} catch (e) {}

let toastTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2500);
}

// Every change goes through update(): save, then redraw
function update(message) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { message = "Storage blocked: data is lost on refresh"; }
  render();
  if (message) toast(message);
}

/* ---------- Percentage math ---------- */
const percent = (attended, total) => (total ? (attended / total) * 100 : 0);
const isLow = (s) => s.total > 0 && percent(s.attended, s.total) < s.target;
const status = (s) => (!s.total ? "No classes yet" : isLow(s) ? "Below Target" : "Safe");

function advice(s) {
  if (!s.total) return "Mark your first class";
  if (isLow(s)) {
    if (s.target === 100) return "100% can no longer be reached";
    // Solve (attended + n) / (total + n) >= target / 100 for n
    const n = Math.ceil((s.target * s.total - 100 * s.attended) / (100 - s.target));
    return `Attend the next ${n} class(es) to reach ${s.target}%`;
  }
  // Solve attended / (total + n) >= target / 100 for n
  const n = Math.floor((100 * s.attended) / s.target) - s.total;
  return `You can miss ${n} class(es)`;
}

// Creates an element with text (textContent keeps typed HTML harmless)
function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function button(text, onClick, className) {
  const b = el("button", text, className);
  b.addEventListener("click", onClick);
  return b;
}

function mark(s, present) {
  s.history = s.history || [];
  s.history.push(present);
  s.total++;
  if (present) s.attended++;
  update(`${s.name}: marked ${present ? "present" : "absent"}`);
}

function undo(s) {
  if (!s.history || !s.history.length) return toast("Nothing to undo");
  if (s.history.pop()) s.attended--;
  s.total--;
  update("Last mark undone");
}

/* ---------- Drawing the screen ---------- */
function render() {
  document.documentElement.dataset.theme = state.theme;
  $("themeBtn").textContent = state.theme === "dark" ? "Light theme" : "Dark theme";

  // Overall % = all attended classes / all classes
  const attended = state.subjects.reduce((sum, s) => sum + s.attended, 0);
  const total = state.subjects.reduce((sum, s) => sum + s.total, 0);
  const overall = percent(attended, total);
  const low = state.subjects.filter(isLow);
  $("overall").textContent = overall.toFixed(0) + "%";
  $("overallRing").style.setProperty("--p", overall);
  $("summary").textContent = total
    ? `You attended ${attended} of ${total} classes.`
    : "Add a subject or load sample data to begin.";

  $("stats").replaceChildren(...[
    ["Subjects", state.subjects.length],
    ["Below target", low.length],
    ["Tasks left", state.tasks.filter((t) => !t.done).length],
    ["Focus sessions", state.sessions]
  ].map(([label, value]) => {
    const card = el("div", label, "card stat");
    card.prepend(el("b", value));
    return card;
  }));

  $("alerts").replaceChildren(...low.map((s) => el("li", `${s.name}: ${advice(s)}`, "low")));
  if (!low.length) $("alerts").append(el("li", "Nothing to worry about right now."));

  $("subjectList").replaceChildren(...state.subjects.map((s, i) => {
    const card = el("div", "", "card");
    const ring = el("div", "", "ring " + (!s.total ? "" : isLow(s) ? "low" : "safe"));
    ring.style.setProperty("--p", percent(s.attended, s.total));
    ring.append(el("span", percent(s.attended, s.total).toFixed(1) + "%"));
    const actions = el("div", "", "row");
    actions.append(
      button("Present", () => mark(s, true), "primary"),
      button("Absent", () => mark(s, false)),
      button("Undo", () => undo(s)),
      button("Delete", () => { state.subjects.splice(i, 1); update("Subject deleted"); }, "danger")
    );
    card.append(
      el("h3", s.name), ring,
      el("p", status(s), isLow(s) ? "low" : "safe"),
      el("p", `${s.attended}/${s.total} classes, target ${s.target}%`),
      el("p", advice(s)), actions
    );
    return card;
  }));

  $("taskList").replaceChildren(...state.tasks.map((t, i) => {
    const li = el("li", "", t.done ? "done" : "");
    const box = el("input");
    box.type = "checkbox";
    box.checked = t.done;
    box.setAttribute("aria-label", "Done: " + t.text);
    box.addEventListener("change", () => { t.done = box.checked; update(); });
    li.append(box, el("span", t.date ? `${t.text} (due ${t.date})` : t.text),
      button("Delete", () => { state.tasks.splice(i, 1); update("Task deleted"); }, "danger"));
    return li;
  }));
}

/* ---------- Navigation and forms ---------- */
const tabs = document.querySelectorAll("[data-view]");
function showView(id) {
  document.querySelectorAll("section").forEach((s) => s.classList.toggle("active", s.id === id));
  tabs.forEach((b) => b.classList.toggle("active", b.dataset.view === id));
}
tabs.forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));

$("subjectForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("nameInput").value.trim();
  if (!name) return;
  state.subjects.push({ name, target: Number($("targetInput").value), attended: 0, total: 0 });
  e.target.reset();
  update("Subject added");
});

$("taskForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("taskInput").value.trim();
  if (!text) return;
  state.tasks.push({ text, date: $("dateInput").value, done: false });
  e.target.reset();
  update("Task added");
});

$("themeBtn").addEventListener("click", () => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  update();
});

/* ---------- Focus timer ---------- */
let preset = 1500, left = 1500, endTime = 0, timer = null;

function showTime() {
  const m = String(Math.floor(left / 60)).padStart(2, "0");
  const s = String(left % 60).padStart(2, "0");
  $("time").textContent = `${m}:${s}`;
  $("timerRing").style.setProperty("--p", ((preset - left) / preset) * 100);
  document.title = timer ? `${m}:${s} | StudyTrack` : "StudyTrack";
}
function stopTimer() {
  clearInterval(timer);
  timer = null;
  $("startBtn").textContent = "Start";
  showTime();
}
function tick() {
  left = Math.max(0, Math.round((endTime - Date.now()) / 1000));
  showTime();
  if (left === 0) {
    stopTimer();
    state.sessions++;
    update("Session complete. Take a break.");
  }
}
function setTimer(seconds) {
  preset = left = seconds;
  stopTimer();
}
$("startBtn").addEventListener("click", () => {
  if (timer) {
    tick();
    stopTimer(); // pause
    return;
  }
  if (left === 0) left = preset;
  endTime = Date.now() + left * 1000; // clock-based, so it stays accurate
  timer = setInterval(tick, 250);
  $("startBtn").textContent = "Pause";
});
$("resetTimerBtn").addEventListener("click", () => setTimer(preset));
$("preset25").addEventListener("click", () => setTimer(1500));
$("preset15").addEventListener("click", () => setTimer(900));

/* ---------- Data tools ---------- */
$("sampleBtn").addEventListener("click", () => {
  state.subjects = [
    { name: "Mathematics", target: 75, attended: 18, total: 20 },
    { name: "Physics", target: 75, attended: 12, total: 18 },
    { name: "Computer Science", target: 80, attended: 17, total: 20 }
  ];
  state.tasks = [
    { text: "Revise integration", date: "", done: false },
    { text: "Physics lab record", date: "", done: true }
  ];
  update("Sample data loaded");
});

$("exportBtn").addEventListener("click", () => {
  const report = {
    generated: new Date().toISOString(),
    ...state,
    subjects: state.subjects.map((s) => ({
      ...s, percentage: Number(percent(s.attended, s.total).toFixed(1)), status: status(s)
    }))
  };
  const link = el("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  link.download = "attendance-report.json";
  link.click();
  URL.revokeObjectURL(link.href);
  toast("Report exported");
});

$("resetAllBtn").addEventListener("click", () => { $("confirmBox").hidden = false; });
$("noBtn").addEventListener("click", () => { $("confirmBox").hidden = true; });
$("yesBtn").addEventListener("click", () => {
  state = { subjects: [], tasks: [], sessions: 0, theme: state.theme };
  $("confirmBox").hidden = true;
  setTimer(1500);
  update("All data deleted");
});

const hour = new Date().getHours();
$("greeting").textContent = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
render();
showView("dashboard");
showTime();
