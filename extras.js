const $ = id => document.getElementById(id);
const LEVELS = ["None", "Beginner", "Intermediate", "Advanced"];
let careers = {}, proofs = {};

function add(parent, tag, text = "", cls = "") {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  parent.appendChild(e);
  return e;
}

async function api(url, data) {
  const res = await fetch(url, data ? {method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify(data)} : {});
  if (res.status === 401) { location = "/login"; throw new Error("Please log in again"); }
  const out = await res.json().catch(() => ({error: "Server error. Check the VS Code terminal."}));
  if (!res.ok) throw new Error(out.error);
  return out;
}

// runs a button's work, blocking double clicks and showing errors
function onClick(b, work) {
  b.onclick = async () => {
    const label = b.textContent;
    b.disabled = true;
    b.textContent = "Please wait...";
    try { await work(); }
    catch (e) { alert(e.message || "Cannot reach the server. Is app.py running?"); }
    b.disabled = false;
    b.textContent = label;
  };
}
function button(parent, text, work) {
  const b = add(parent, "button", text, "noprint");
  onClick(b, work);
  return b;
}

async function refresh() {
  const m = await api("/me");
  proofs = m.proofs;
  $("who").textContent = "\u{1F464} " + m.name;
  $("xp").textContent = `⭐ ${m.xp} XP`;
  $("streak").textContent = `\u{1F525} ${m.streak} day streak`;
}

function svgEl(tag, attrs, on) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  on.appendChild(e);
  return e;
}

function radar(box, levels) {
  box.textContent = "";
  add(box, "h3", "Skill gap radar");
  const names = Object.keys(levels);
  const point = (i, r) => {
    const a = 2 * Math.PI * i / names.length - Math.PI / 2;
    return [230 + r * Math.cos(a), 170 + r * Math.sin(a)];
  };
  const chart = svgEl("svg", {viewBox: "0 0 460 340"}, box);
  const shape = (radius, fill, stroke) => svgEl("polygon",
    {points: names.map((n, i) => point(i, radius(n)).join(",")).join(" "), fill, stroke, "stroke-width": 2}, chart);
  [1, 2, 3].forEach(k => shape(() => k * 36, "none", k === 3 ? "#a21caf" : "#dcdef0"));
  shape(n => levels[n] * 36, "rgba(79,70,229,.35)", "#4f46e5");
  names.forEach((n, i) => {
    const [px, py] = point(i, levels[n] * 36);
    svgEl("circle", {cx: px, cy: py, r: 5, fill: "#4f46e5"}, chart);
    const [x, y] = point(i, 130);
    const anchor = Math.abs(x - 230) < 5 ? "middle" : x > 230 ? "start" : "end";
    svgEl("text", {x, y: y + 4, "text-anchor": anchor}, chart).textContent = n;
  });
  add(box, "div", "Blue: you. Purple line: target.", "muted");
}

function dna(box, levels) {
  box.textContent = "";
  add(box, "h3", "Your Skill DNA");
  const names = Object.keys(levels), h = names.length * 40 + 20;
  const svg = svgEl("svg", {viewBox: `0 0 460 ${h}`}, box);
  const x = (y, side) => 90 + side * 65 * Math.cos((y - 30) * Math.PI / 120);
  for (const [side, colour] of [[1, "#4f46e5"], [-1, "#a21caf"]]) {
    let d = "";
    for (let y = 10; y <= h - 10; y += 4) d += `${d ? "L" : "M"}${x(y, side)} ${y}`;
    svgEl("path", {d, fill: "none", stroke: colour, "stroke-width": 4, "stroke-linecap": "round"}, svg);
  }
  names.forEach((n, i) => {
    const y = 30 + i * 40, v = levels[n] / 3;
    const a = Math.min(x(y, -1), x(y, 1)), b = Math.max(x(y, -1), x(y, 1));
    svgEl("line", {x1: a, y1: y, x2: b, y2: y, stroke: "#dcdef0", "stroke-width": 8}, svg);
    if (v) svgEl("line", {x1: a, y1: y, x2: a + (b - a) * v, y2: y, stroke: "#0f9d6a", "stroke-width": 8}, svg);
    svgEl("text", {x: 175, y: y + 4}, svg).textContent = `${n}: ${LEVELS[levels[n]]}`;
  });
}

async function mission(box, skill) {
  const m = await api("/mission", {skill});
  box.textContent = "";
  add(box, "p", `${skill} quiz (${m.source} questions)`, "muted");
  const groups = m.questions.map((q, i) => {
    const set = add(box, "fieldset");
    add(set, "legend", q.q);
    return q.options.map((o, j) => {
      const label = add(set, "label");
      const r = document.createElement("input");
      r.type = "radio"; r.name = `q${i}`; r.value = j;
      label.append(r, o);
      return r;
    });
  });
  const result = add(box, "p");
  const send = button(box, "Submit answers", async () => {
    const answers = groups.map(g => Number(g.find(r => r.checked)?.value ?? -1));
    const d = await api("/mission/submit", {answers});
    result.textContent = `Score ${d.score}/${d.total}. Correct: ` +
      d.correct.map((c, i) => `Q${i + 1}: ${m.questions[i].options[c]}`).join("; ");
    send.remove();
    await refresh();
  });
}

function render(d, career, saved) {
  const out = $("result");
  out.textContent = "";
  const levels = {...d.levels}, finished = new Set();
  const save = () => api("/progress", {career, hours: saved.hours, result: d, done: [...finished]})
    .catch(e => alert("Progress not saved: " + e.message));

  const top = add(out, "div", "", "card score");
  const ring = add(top, "div", "", "ring");
  const percent = add(ring, "b");
  const info = add(top, "div");
  add(info, "h3", `${career} match`);
  add(info, "div", d.roadmap.length ? `${d.roadmap.length} skills to improve, about ${d.weeks} weeks.` : "You are advanced in every skill!", "muted");
  const progress = add(info, "div", "", "muted");

  const bar = add(out, "div", "", "tabs noprint");
  const panels = ["Overview", "Roadmap", "Mission", "Proof of Skill", "Reality Check", "Interview", "Resume"].map(name => {
    const tab = add(bar, "button", name);
    const panel = add(out, "div", "", "panel");
    tab.onclick = () => {
      for (const e of bar.children) e.classList.toggle("on", e === tab);
      for (const p of out.querySelectorAll(".panel")) p.classList.toggle("on", p === panel);
    };
    return panel;
  });
  bar.firstChild.click();
  const [overview, road, game, proofTab, reality, interview, resume] = panels;
  resumeTab(resume, career, levels);

  const charts = add(overview, "div", "", "grid");
  const radarBox = add(charts, "div", "", "card"), dnaBox = add(charts, "div", "", "card");
  const gap = add(overview, "div", "", "card");
  const update = () => {
    const have = Object.keys(levels).filter(n => levels[n] > 0), missing = Object.keys(levels).filter(n => !levels[n]);
    gap.textContent = "";
    add(gap, "h3", `Your skills vs ${career}`);
    add(gap, "div", `✅ Matched (${have.length}): ${have.map(n => `${n} (${LEVELS[levels[n]]})`).join(", ") || "none yet"}`);
    add(gap, "div", `❌ Missing (${missing.length}): ${missing.join(", ") || "none"}`);
    const names = Object.keys(levels);
    const match = Math.round(100 * names.reduce((s, n) => s + levels[n], 0) / (3 * names.length));
    ring.style.setProperty("--p", match);
    percent.textContent = match + "%";
    progress.textContent = d.roadmap.length ? `Completed: ${finished.size} of ${d.roadmap.length}` : "";
    radar(radarBox, levels);
    dna(dnaBox, levels);
  };
  update();
  if (d.tips) {
    const card = add(overview, "div", "", "card");
    add(card, "h3", d.source === "AI" ? "AI mentor advice" : "Quick advice (basic, not AI)");
    add(card, "div", d.tips).id = "tips";
  }

  if (!d.roadmap.length) add(road, "div", "Nothing left to learn in this list. Great work!", "card");
  for (const step of d.roadmap) {
    const card = add(road, "div", "", "card step");
    add(card, "span", step.when, "when");
    add(card, "h3", step.skill);
    add(card, "div", d.levels[step.skill] ? "Improve a skill you have" : "New skill to learn", "muted");
    add(card, "div", `${step.goal}. ${step.why}.`);
    add(card, "div", `Mini project: ${step.project}`, "muted");
    const a = add(card, "a", "Free resource →");
    a.href = step.link; a.target = "_blank"; a.rel = "noopener";
    const label = add(card, "label", "", "check");
    const box = document.createElement("input");
    box.type = "checkbox";
    label.append(box, "Mark as done");
    box.onchange = () => {
      levels[step.skill] = box.checked ? 3 : d.levels[step.skill];
      box.checked ? finished.add(step.skill) : finished.delete(step.skill);
      card.classList.toggle("done", box.checked);
      update();
      save();
    };
    if (saved.done.includes(step.skill)) {
      box.checked = true;
      levels[step.skill] = 3;
      finished.add(step.skill);
      card.classList.add("done");
      update();
    }
  }

  const gcard = add(game, "div", "", "card");
  add(gcard, "h3", "Mission Mode");
  if (d.roadmap.length) {
    const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
    const today = d.roadmap[day % d.roadmap.length].skill;
    add(gcard, "p", `Today's mission: ${today}. 10 XP per correct answer, once a day.`);
    const box = add(gcard, "div");
    button(gcard, "Start today's mission", () => mission(box, today));
  } else add(gcard, "p", "No mission needed. You reached the target.");

  const card = add(proofTab, "div", "", "card");
  add(card, "h3", "Proof of Skill");
  add(card, "p", "Build a mini project, then add its link. Links are self-submitted, not verified.", "muted");
  const pick = add(card, "select");
  for (const n of Object.keys(d.levels)) add(pick, "option", n);
  const project = add(card, "p");
  const link = add(card, "input"); link.placeholder = "https://github.com/you/project";
  const note = add(card, "textarea"); note.placeholder = "What did you build?";
  const feedback = add(card, "p", "", "pre");
  pick.onchange = () => {
    const step = d.roadmap.find(s => s.skill === pick.value);
    project.textContent = step ? `Mini project: ${step.project}` : "Add any project that shows this skill.";
    link.value = proofs[pick.value] || "";
    note.value = feedback.textContent = "";
  };
  pick.onchange();
  button(card, "Submit proof", async () => {
    const r = await api("/proof", {skill: pick.value, link: link.value, note: note.value});
    feedback.textContent = "✅ Proof saved. " + r.feedback;
    await refresh();
  });

  const rcard = add(reality, "div", "", "card");
  add(rcard, "h3", "Career Reality Check");
  add(rcard, "p", "What is this job really like?", "muted");
  const text = add(rcard, "p", "", "pre");
  button(rcard, "Show me the reality", async () => {
    const r = await api("/reality", {career});
    text.textContent = r.source === "AI" ? r.text : `${r.text} (basic answer, not AI)`;
  });

  if (d.roadmap.length) button(road, "Add to calendar", async () => calendar(d.roadmap, career));

  const icard = add(interview, "div", "", "card");
  add(icard, "h3", "Mock interview");
  add(icard, "p", "Pick a skill, answer the question and get feedback.", "muted");
  const topic = add(icard, "select");
  for (const n of Object.keys(d.levels)) add(topic, "option", n);
  let asked = "";
  const question = add(icard, "p", "", "pre");
  const reply = add(icard, "textarea"); reply.placeholder = "Type your answer";
  const review = add(icard, "p", "", "pre");
  topic.onchange = () => { asked = question.textContent = reply.value = review.textContent = ""; };
  button(icard, "Ask me a question", async () => {
    const skill = topic.value;
    const r = await api("/interview/question", {career, skill});
    if (skill !== topic.value) return;
    asked = question.textContent = r.question;
    reply.value = review.textContent = "";
  });
  button(icard, "Get feedback", async () => {
    const r = await api("/interview/answer", {career, skill: topic.value, question: asked, answer: reply.value});
    review.textContent = r.feedback;
  });

  button(out, "Save as PDF", async () => print());
  out.scrollIntoView({behavior: "smooth"});
}

// one all-day event per roadmap step, counting weeks from next Monday
function calendar(roadmap, career) {
  const clean = t => String(t).replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
  const monday = new Date();
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() + ((8 - monday.getDay()) % 7 || 7));
  const day = n => {
    const x = new Date(monday);
    x.setDate(x.getDate() + n);
    return x.toISOString().slice(0, 10).replace(/-/g, "");
  };
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SkillBridge//EN"];
  roadmap.forEach((s, i) => {
    const [first, last = first] = s.when.match(/\d+/g).map(Number);
    lines.push("BEGIN:VEVENT", `UID:${Date.now()}-${i}@skillbridge`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day((first - 1) * 7)}`, `DTEND;VALUE=DATE:${day(last * 7)}`,
      `SUMMARY:${clean(`Learn ${s.skill} (${career})`)}`,
      `DESCRIPTION:${clean(`Mini project: ${s.project}`)}`, "END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\r\n")], {type: "text/calendar"}));
  a.download = "skillbridge-plan.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function resumeTab(panel, career, levels) {
  const card = add(panel, "div", "", "card noprint");
  add(card, "h3", "Build my resume");
  add(card, "p", "Includes skills you rated or marked done, and projects from Proof of Skill. Mark a step done only if you can explain it in an interview.", "muted");
  const field = (tag, hint) => { const e = add(card, tag); e.placeholder = hint; return e; };
  const name = field("input", "Full name"), contact = field("input", "Email, phone, LinkedIn");
  const study = field("textarea", "Education"), work = field("textarea", "Experience or certificates (optional)");
  const sheet = add(panel, "div", "", "card pre");
  sheet.id = "sheet";
  sheet.hidden = true;
  const make = button(card, "Create resume", async () => {
    const d = await api("/resume/build", {career, skills: Object.keys(levels).filter(n => levels[n] > 0)});
    sheet.textContent = "";
    sheet.hidden = false;
    sheet.contentEditable = "true";
    add(sheet, "h2", name.value || "Your name");
    add(sheet, "div", contact.value);
    const section = (title, text) => { if (text) { add(sheet, "h3", title); add(sheet, "div", text); } };
    section("Summary", d.summary);
    section("Skills", d.skills.join(", "));
    section("Projects", d.projects.map(p => `${p.skill}: ${p.note}\n${p.link}`).join("\n\n"));
    section("Education", study.value);
    section("Experience and certificates", work.value);
  });
  add(card, "p", "You can edit the resume text before downloading.", "muted");
  button(card, "Download resume PDF", async () => {
    if (sheet.hidden) return alert("Create the resume first");
    document.body.classList.add("printresume");
    window.onafterprint = () => document.body.classList.remove("printresume");
    print();
  });
}

onClick($("upload"), async () => {
  const file = $("file").files[0];
  if (!file || file.size > 2000000) throw new Error("Choose a resume file under 2 MB");
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/resume/upload", {method: "POST", body: form});
  const d = await res.json().catch(() => ({error: "Server error. Check the terminal."}));
  if (!res.ok) throw new Error(d.error);
  const box = $("roles");
  box.textContent = "";
  add(box, "p", d.roles.length ? `Skills found (${d.source}): ${d.skills.join(", ")}` : "No matching role found. Try Add with AI.", "muted");
  resumeText = d.text;
  button(box, "Compare with selected career", () => compare($("career").value));
  for (const r of d.roles) {
    add(box, "p", r.why, "muted");
    button(box, `Compare with ${r.role}`, async () => {
      if (!careers[r.role]) {
        const made = await api("/custom-career", {name: r.role});
        if (!careers[made.name]) add($("career"), "option", made.name);
        careers[made.name] = made.skills;
        r.role = made.name;
      }
      await compare(r.role);
    });
  }
  await compare($("career").value);
});

let resumeText = "";

async function compare(career) {
  $("career").value = career;
  showSkills();
  const found = await api("/detect", {career, text: resumeText});
  for (const pick of document.querySelectorAll("#skills select")) pick.value = found.levels[pick.dataset.skill];
  const hours = $("hours").value;
  const d = await api("/analyze", {career, skills: found.levels, hours});
  const state = {career, hours, result: d, done: []};
  render(d, career, state);
  $("note").textContent = `Compared using ${found.source}. Check the levels, and click Find my skill gap if you change any.`;
  await api("/progress", state);
}

function showSkills() {
  $("skills").textContent = "";
  $("result").textContent = "";
  $("note").textContent = "";
  for (const skill of careers[$("career").value]) {
    const label = add($("skills"), "label", skill);
    const pick = add(label, "select");
    pick.dataset.skill = skill;
    LEVELS.forEach((t, i) => add(pick, "option", t).value = i);
  }
}

onClick($("logout"), async () => { await api("/logout", {}); location = "/login"; });

onClick($("addCareer"), async () => {
  const d = await api("/custom-career", {name: $("custom").value});
  if (!careers[d.name]) add($("career"), "option", d.name);
  careers[d.name] = d.skills;
  $("career").value = d.name;
  showSkills();
});

onClick($("detect"), async () => {
  const d = await api("/detect", {career: $("career").value, text: $("about").value});
  for (const pick of document.querySelectorAll("#skills select")) pick.value = d.levels[pick.dataset.skill];
  $("note").textContent = `Filled by ${d.source}. Please check the levels below.`;
});

onClick($("go"), async () => {
  const career = $("career").value;
  const skills = Object.fromEntries([...document.querySelectorAll("#skills select")].map(s => [s.dataset.skill, Number(s.value)]));
  const d = await api("/analyze", {career, skills, hours: $("hours").value});
  const state = {career, hours: $("hours").value, result: d, done: []};
  render(d, career, state);
  await api("/progress", state);
});

refresh();
api("/careers").then(data => {
  careers = data;
  for (const name in data) add($("career"), "option", name);
  $("career").onchange = showSkills;
  showSkills();
  return api("/progress");
}).then(state => {
  if (!state.result || !careers[state.career]) return;
  $("career").value = state.career;
  showSkills();
  $("hours").value = state.hours;
  for (const pick of document.querySelectorAll("#skills select")) pick.value = state.result.levels[pick.dataset.skill] ?? 0;
  render(state.result, state.career, state);
});
