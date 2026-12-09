(() => {
  const CATS = window.CATEGORIES;
  const TESTS = window.TESTS;
  const WATER = new Set(["ocean", "more", "zaliv", "pruliv"]);
  const GENERIC = new Set(["jezero", "ostrov", "ostrovy", "zaliv", "more", "ocean", "pruliv", "pruplav", "poloostrov",
    "pohori", "hory", "nizina", "vysocina", "reka", "mys", "souostrovi", "sije", "vodopady", "panev"]);
  const TOKEN_MAP = { sv: "svateho", svaty: "svateho" };

  const state = {
    test: "v1",
    mode: "learn",
    cats: new Set(Object.keys(CATS)),
    hideLabels: false,
    selected: null,
    quiz: null,
  };

  // ---------- helpers ----------
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()
    .split(" ").filter(Boolean).map((t) => TOKEN_MAP[t] || t).join(" ");
  const core = (n) => n.split(" ").filter((t) => !GENERIC.has(t)).join(" ");
  const hasGeneric = (n) => n.split(" ").some((t) => GENERIC.has(t));
  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  // returns "exact" | "typo" | false
  function checkTyped(input, item) {
    const a = norm(input);
    if (!a) return false;
    const full = [norm(item.name), ...(item.alt || []).map(norm)];
    const cores = full.map(core).filter(Boolean);
    const aHasGeneric = hasGeneric(a);
    const targets = aHasGeneric ? full : full.concat(cores);
    if (targets.includes(a)) return "exact";
    // with a generic word the generic part must match the correct one exactly
    const aCore = core(a);
    if (aHasGeneric) {
      const gen = (n) => n.split(" ").filter((t) => GENERIC.has(t)).sort().join(" ");
      if (!full.some((f) => gen(f) === gen(a))) return false;
    }
    const tol = (s) => (s.length >= 10 ? 2 : s.length >= 5 ? 1 : 0);
    for (const c of cores) if (aCore && lev(aCore, c) <= tol(c)) return "typo";
    return false;
  }
  function grade(p) { return p >= 0.9 ? 1 : p >= 0.75 ? 2 : p >= 0.5 ? 3 : p >= 0.3 ? 4 : 5; }

  const allItems = () => (state.test === "all" ? [...TESTS.v1.items, ...TESTS.v2.items] : TESTS[state.test].items);
  const activeItems = () => allItems().filter((i) => state.cats.has(i.cat));

  // ---------- UI: header ----------
  const testSel = document.getElementById("testSel");
  for (const [k, t] of Object.entries(TESTS)) testSel.add(new Option(`${t.label} (${t.items.length})`, k));
  testSel.add(new Option(`Vše dohromady (${TESTS.v1.items.length + TESTS.v2.items.length})`, "all"));
  testSel.onchange = () => { state.test = testSel.value; restart(); };

  document.querySelectorAll("#modes button").forEach((b) => (b.onclick = () => {
    document.querySelectorAll("#modes button").forEach((x) => x.classList.toggle("active", x === b));
    state.mode = b.dataset.mode;
    restart();
  }));

  function renderCats() {
    const box = document.getElementById("cats");
    box.innerHTML = "";
    for (const [k, c] of Object.entries(CATS)) {
      const n = allItems().filter((i) => i.cat === k).length;
      if (!n) continue;
      const l = document.createElement("label");
      l.innerHTML = `<input type="checkbox" ${state.cats.has(k) ? "checked" : ""}> <span class="sw" style="background:${c.color}"></span>${c.label} (${n})`;
      l.querySelector("input").onchange = (e) => { e.target.checked ? state.cats.add(k) : state.cats.delete(k); restart(false); };
      box.appendChild(l);
    }
  }

  // ---------- map ----------
  const svg = d3.select("#map");
  const root = svg.append("g");
  const gLand = root.append("g"), gLakes = root.append("g"), gRivers = root.append("g"), gHl = root.append("g"),
    gMarkers = root.append("g"), gLabels = root.append("g");
  const tooltip = document.getElementById("tooltip");
  let projection, path, k = 1, W = 800, H = 600;

  const zoom = d3.zoom().scaleExtent([1, 30]).on("zoom", (e) => {
    k = e.transform.k;
    root.attr("transform", e.transform);
    applyScale();
  });
  svg.call(zoom).on("dblclick.zoom", null);
  document.getElementById("zIn").onclick = () => svg.transition().call(zoom.scaleBy, 1.6);
  document.getElementById("zOut").onclick = () => svg.transition().call(zoom.scaleBy, 1 / 1.6);
  document.getElementById("zReset").onclick = () => svg.transition().call(zoom.transform, d3.zoomIdentity);

  function zoomTo(item, scale = 4) {
    const [x, y] = projection([item.lon, item.lat]);
    svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity.translate(W / 2, H / 2).scale(scale).translate(-x, -y));
  }

  function drawBase() {
    const el = document.getElementById("mapWrap");
    W = el.clientWidth; H = el.clientHeight;
    svg.attr("viewBox", `0 0 ${W} ${H}`);
    projection = d3.geoAzimuthalEqualArea().rotate([88, -12]);
    projection.fitExtent([[10, 10], [W - 10, H - 10]], { type: "MultiPoint", coordinates: [[-172, 66], [-25, 70], [-35, -5], [-68, -58], [-100, 80], [-130, 15], [-178, 52]] });
    path = d3.geoPath(projection);
    gLand.selectAll("path").data(GEO.land.features).join("path").attr("class", "land").attr("d", path).attr("vector-effect", "non-scaling-stroke");
    gLakes.selectAll("path").data(GEO.lakes.features).join("path").attr("class", "lake").attr("d", path).attr("vector-effect", "non-scaling-stroke");
    gRivers.selectAll("path").data(GEO.rivers.features).join("path").attr("class", "river").attr("d", path).attr("vector-effect", "non-scaling-stroke").attr("stroke-width", 0.8);
  }

  function geoFeatures(item) {
    if (!item.geo) return [];
    const src = item.geo.type === "lake" ? GEO.lakes.features : GEO.rivers.features;
    return src.filter((f) => item.geo.names.includes(f.properties.n) && (item.geo.maxCx == null || f.properties.cx < item.geo.maxCx));
  }
  function highlight(items, ok = false) {
    const feats = [];
    for (const it of items) for (const f of geoFeatures(it)) feats.push({ f, type: it.geo.type });
    gHl.selectAll("path").data(feats).join("path")
      .attr("class", (d) => (d.type === "lake" ? "hl-lake" : "hl-river") + (ok ? " ok" : ""))
      .attr("d", (d) => path(d.f)).attr("vector-effect", "non-scaling-stroke").attr("stroke-width", (d) => (d.type === "lake" ? 2 : 3.5));
  }

  // markers: list of {item, cls, label}
  let markerData = [];
  function drawMarkers(list, onClick) {
    markerData = list;
    const g = gMarkers.selectAll("g.mk").data(list, (d) => d.item.id).join((enter) => {
      const g = enter.append("g").attr("class", "mk");
      g.append("circle").attr("class", "pulse");
      g.append("circle").attr("class", "hit").attr("fill", "transparent");
      g.append("circle").attr("class", "marker");
      return g;
    });
    g.attr("transform", (d) => `translate(${projection([d.item.lon, d.item.lat])})`);
    g.select(".marker").attr("class", (d) => "marker " + (d.cls || "")).attr("fill", (d) => d.color || CATS[d.item.cat].color);
    g.select(".pulse").style("display", (d) => (d.pulse ? null : "none"));
    g.raise && g.filter((d) => d.pulse).raise();
    g.on("click", (e, d) => { e.stopPropagation(); onClick && onClick(d.item); })
      .on("mousemove", (e, d) => {
        if (!d.tip) return (tooltip.style.display = "none");
        const r = document.getElementById("mapWrap").getBoundingClientRect();
        tooltip.textContent = d.item.name; tooltip.style.display = "block";
        tooltip.style.left = e.clientX - r.left + 12 + "px"; tooltip.style.top = e.clientY - r.top + 12 + "px";
      })
      .on("mouseleave", () => (tooltip.style.display = "none"))
      .style("cursor", onClick ? "pointer" : "default");
    const labels = list.filter((d) => d.label);
    gLabels.selectAll("text").data(labels, (d) => d.item.id).join("text")
      .attr("class", (d) => "label" + (WATER.has(d.item.cat) ? " water" : ""))
      .attr("x", (d) => projection([d.item.lon, d.item.lat])[0])
      .attr("y", (d) => projection([d.item.lon, d.item.lat])[1])
      .text((d) => d.item.name);
    applyScale();
  }
  function applyScale() {
    gMarkers.selectAll(".marker").attr("r", (d) => (d.big ? 8 : 5.5) / k).attr("stroke-width", 1.5 / k);
    gMarkers.selectAll(".hit").attr("r", 12 / k);
    gMarkers.selectAll(".pulse").attr("r", 14 / k).attr("stroke-width", 3 / k);
    gLabels.selectAll("text")
      .attr("font-size", (d) => (d.item.cat === "ocean" ? 16 : 12.5) / k)
      .attr("stroke-width", 3 / k)
      .attr("dx", 8 / k).attr("dy", 4 / k);
  }

  // ---------- panel ----------
  const panel = document.getElementById("panel");
  const catTag = (it) => `<span class="cat-tag" style="background:${CATS[it.cat].color}">${CATS[it.cat].label}</span>`;

  // ---------- LEARN ----------
  function learn() {
    const items = activeItems();
    const sel = state.selected;
    drawMarkers(items.map((it) => ({ item: it, label: !state.hideLabels || (sel && sel.id === it.id), tip: !state.hideLabels, pulse: sel && sel.id === it.id, big: sel && sel.id === it.id })),
      (it) => { state.selected = it; learn(); });
    highlight(sel ? [sel] : state.hideLabels ? [] : items.filter((i) => i.geo));
    const groups = Object.keys(CATS).filter((c) => state.cats.has(c)).map((c) => {
      const its = items.filter((i) => i.cat === c);
      if (!its.length) return "";
      return `<h3 style="color:${CATS[c].color};margin:10px 0 4px">${CATS[c].label}</h3><ul class="list">${its.map((i) => `<li data-id="${i.id}">${esc(i.name)}</li>`).join("")}</ul>`;
    }).join("");
    panel.innerHTML = `<h2>📖 Učení</h2>
      <p class="hint">Prohlížej si mapu. Kolečkem myši nebo tlačítky přibližuj, tažením posouvej. Kliknutím na tečku nebo na název v seznamu se místo ukáže.</p>
      <label><input type="checkbox" id="hideL" ${state.hideLabels ? "checked" : ""}> Skrýt názvy (zkoušej se sám – klikni na tečku)</label>
      ${sel ? `<div class="feedback good" style="margin-top:10px">${catTag(sel)}<div class="question">${esc(sel.name)}</div></div>` : ""}
      <div style="margin-top:8px"><button class="panelBtn primary" id="startQ">▶ Spustit test</button></div>
      ${groups}`;
    panel.querySelector("#hideL").onchange = (e) => { state.hideLabels = e.target.checked; state.selected = null; learn(); };
    panel.querySelector("#startQ").onclick = () => document.querySelector('#modes button[data-mode="choose"]').click();
    panel.querySelectorAll(".list li").forEach((li) => (li.onclick = () => {
      state.selected = allItems().find((i) => i.id === li.dataset.id); learn(); zoomTo(state.selected, 3);
    }));
  }

  // ---------- QUIZ ----------
  function startQuiz(items) {
    state.quiz = { queue: shuffle(items), idx: 0, correct: 0, wrong: [], answered: false, last: null };
    question();
  }
  const cur = () => state.quiz.queue[state.quiz.idx];

  function progressHtml() {
    const q = state.quiz, n = q.queue.length;
    return `<div class="stats">Otázka ${Math.min(q.idx + 1, n)} / ${n} &nbsp;·&nbsp; ✅ ${q.correct} &nbsp; ❌ ${q.wrong.length}</div>
      <div class="progress"><div style="width:${(q.idx / n) * 100}%"></div></div>`;
  }

  function quizMarkers(extra = {}) {
    const it = cur(), q = state.quiz;
    const doneIds = new Set(q.queue.slice(0, q.idx).map((i) => i.id));
    return activeItems().map((i) => {
      const d = { item: i, cls: "dim" };
      if (state.mode === "find") { d.color = "#555"; d.cls = doneIds.has(i.id) ? "done" : ""; }
      if (state.mode !== "find" && i.id === it.id) Object.assign(d, { cls: "current", pulse: true, big: true });
      Object.assign(d, extra[i.id] || {});
      return d;
    });
  }

  function question() {
    const q = state.quiz;
    if (q.idx >= q.queue.length) return results();
    q.answered = false;
    const it = cur();
    gHl.selectAll("*").remove();
    if (state.mode === "find") {
      drawMarkers(quizMarkers(), onFindClick);
      panel.innerHTML = `<h2>🎯 Najdi na mapě</h2>${progressHtml()}
        <p>Klikni na tečku, kde leží:</p>${catTag(it)}<div class="question">${esc(it.name)}</div>
        <div id="fb"></div><div id="next"></div>`;
      return;
    }
    drawMarkers(quizMarkers());
    if (it.geo) highlight([it]);
    if (state.mode === "choose") {
      const pool = allItems().filter((i) => i.id !== it.id);
      const same = shuffle(pool.filter((i) => i.cat === it.cat));
      const other = shuffle(pool.filter((i) => i.cat !== it.cat));
      const opts = shuffle([it, ...same.concat(other).slice(0, 3)]);
      panel.innerHTML = `<h2>🔘 Co je označeno červeně?</h2>${progressHtml()}
        <div class="opts">${opts.map((o, n) => `<button class="opt" data-id="${o.id}">${n + 1}. ${esc(o.name)}</button>`).join("")}</div>
        <div id="fb"></div><div id="next"></div>
        <p class="hint">Tip: odpovídat můžeš i klávesami 1–4, Enter = další.</p>`;
      panel.querySelectorAll(".opt").forEach((b) => (b.onclick = () => answerChoose(b.dataset.id)));
    } else {
      panel.innerHTML = `<h2>✍️ Napiš, co je označeno červeně</h2>${progressHtml()}
        <form id="tf"><input type="text" id="ti" autocomplete="off" placeholder="např. Hudsonův záliv">
        <div style="margin-top:8px"><button class="panelBtn primary" type="submit">Odpovědět</button>
        <button class="panelBtn" type="button" id="dunno">Nevím</button></div></form>
        <div id="fb"></div><div id="next"></div>
        <p class="hint">Piš celý název (např. „Hořejší jezero“, „Beringův průliv“). Diakritika (háčky, čárky) se nekontroluje, drobné překlepy se uznají s upozorněním.</p>`;
      const ti = panel.querySelector("#ti");
      ti.focus();
      panel.querySelector("#tf").onsubmit = (e) => { e.preventDefault(); if (!q.answered) answerType(ti.value); else next(); };
      panel.querySelector("#dunno").onclick = () => answerType("");
    }
  }

  function feedback(ok, html) {
    const q = state.quiz;
    q.answered = true;
    if (ok) q.correct++; else q.wrong.push(cur());
    panel.querySelector("#fb").innerHTML = `<div class="feedback ${ok === "typo" ? "warn" : ok ? "good" : "bad"}">${html}</div>`;
    panel.querySelector("#next").innerHTML = `<button class="panelBtn primary" id="nb">Další ➜</button>`;
    panel.querySelector("#nb").onclick = next;
    panel.querySelector("#nb").focus();
  }
  function next() { state.quiz.idx++; question(); }

  function revealCurrent(ok) {
    const it = cur();
    drawMarkers(quizMarkers({ [it.id]: { cls: ok ? "good" : "bad", label: true, pulse: true, big: true } }));
    if (it.geo) highlight([it], ok);
  }

  function answerChoose(id) {
    if (state.quiz.answered) return;
    const it = cur(), ok = id === it.id;
    panel.querySelectorAll(".opt").forEach((b) => {
      if (b.dataset.id === it.id) b.classList.add("good");
      else if (b.dataset.id === id) b.classList.add("bad");
      b.disabled = true;
    });
    revealCurrent(ok);
    feedback(ok, ok ? "✅ Správně!" : `❌ Špatně. Správně je <b>${esc(it.name)}</b>.`);
  }

  function answerType(val) {
    if (state.quiz.answered) return;
    const it = cur(), res = checkTyped(val, it);
    panel.querySelector("#ti").disabled = true;
    revealCurrent(!!res);
    if (res === "exact") feedback(true, `✅ Správně! <b>${esc(it.name)}</b>`);
    else if (res === "typo") feedback("typo", `✅ Uznáno, ale pozor na pravopis: <b>${esc(it.name)}</b>`);
    else feedback(false, `❌ ${val.trim() ? `„${esc(val.trim())}“ není správně. ` : ""}Správně je <b>${esc(it.name)}</b>.`);
  }

  function onFindClick(clicked) {
    const q = state.quiz;
    if (q.answered) return;
    const it = cur(), ok = clicked.id === it.id;
    const extra = { [it.id]: { cls: "good", color: null, label: true, pulse: true, big: true } };
    if (!ok) extra[clicked.id] = { cls: "bad", label: true, color: null };
    drawMarkers(quizMarkers(extra), onFindClick);
    if (it.geo) highlight([it], true);
    feedback(ok, ok ? "✅ Správně!" : `❌ Tohle je <b>${esc(clicked.name)}</b>. Správné místo bliká zeleně.`);
  }

  function results() {
    const q = state.quiz, n = q.queue.length, p = n ? q.correct / n : 0, g = grade(p);
    drawMarkers(activeItems().map((i) => ({ item: i, cls: q.wrong.some((w) => w.id === i.id) ? "bad" : "good", color: null, label: q.wrong.some((w) => w.id === i.id), tip: true })));
    highlight(q.wrong.filter((w) => w.geo));
    panel.innerHTML = `<h2>🏁 Výsledek</h2>
      <div class="grade" style="color:${g <= 2 ? "#2e7d32" : g === 3 ? "#e0a800" : "#c62828"}">${g}</div>
      <p style="text-align:center;font-size:18px">${q.correct} z ${n} správně (${Math.round(p * 100)} %)</p>
      ${q.wrong.length ? `<p><b>Chyby</b> (na mapě červeně s názvem):</p><ul class="mist">${q.wrong.map((w) => `<li>${esc(w.name)}</li>`).join("")}</ul>
        <button class="panelBtn primary" id="rw">🔁 Procvičit jen chyby</button>` : `<p style="text-align:center;font-size:20px">🎉 Bez chyby! Výborně!</p>`}
      <button class="panelBtn" id="ra">↻ Celý test znovu</button>
      <p class="hint">Známka je orientační: 90 % = 1, 75 % = 2, 50 % = 3, 30 % = 4.</p>`;
    const rw = panel.querySelector("#rw");
    if (rw) rw.onclick = () => startQuiz(q.wrong);
    panel.querySelector("#ra").onclick = () => restart(false);
  }

  function fitItems(items) {
    if (!items.length) return;
    const pts = items.map((i) => projection([i.lon, i.lat]));
    const [x0, x1] = d3.extent(pts, (p) => p[0]), [y0, y1] = d3.extent(pts, (p) => p[1]);
    const s = Math.max(1, Math.min(8, 0.85 / Math.max((x1 - x0) / W, (y1 - y0) / H)));
    svg.transition().duration(600).call(zoom.transform,
      d3.zoomIdentity.translate(W / 2, H / 2).scale(s).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
  }

  function restart(resetCats = true) {
    if (resetCats) { state.cats = new Set(Object.keys(CATS)); }
    renderCats();
    state.selected = null;
    fitItems(activeItems());
    if (state.mode === "learn") return learn();
    const items = activeItems();
    if (!items.length) { drawMarkers([]); panel.innerHTML = "<p>Vyber aspoň jednu kategorii.</p>"; return; }
    startQuiz(items);
  }

  document.addEventListener("keydown", (e) => {
    const q = state.quiz;
    if (state.mode === "learn" || !q || e.target.tagName === "INPUT") return;
    if (state.mode === "choose" && !q.answered && /^[1-4]$/.test(e.key)) {
      const b = panel.querySelectorAll(".opt")[+e.key - 1]; if (b) b.click();
    } else if (e.key === "Enter" && q.answered && document.activeElement?.id !== "nb") { e.preventDefault(); next(); }
  });

  let rt;
  window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { drawBase(); svg.call(zoom.transform, d3.zoomIdentity); state.mode === "learn" ? learn() : state.quiz && (state.quiz.idx < state.quiz.queue.length ? redrawQuiz() : results()); }, 200); });
  function redrawQuiz() { const q = state.quiz; if (q.answered) { q.idx++; } question(); }

  drawBase();
  restart();
})();
