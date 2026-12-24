"use strict";

// In dieser Datei steht kein Passwort. Supabase prüft die Anmeldung,
// und die Datenbank gibt Antworten nur an das Admin-Konto heraus (supabase/admin.sql).
(() => {
  const LOGIN_DOMAIN = "@kassel-umfrage.invalid"; // Supabase braucht eine E-Mail-Form, das Postfach gibt es nicht.
  const PAGE = 1000;
  const config = window.UMFRAGE_CONFIG;
  const $ = id => document.getElementById(id);

  // [Spalte, Frage, mögliche Antworten]
  const QUESTIONS = [
    ["alter_gruppe", "Alter", ["16 bis 17", "18 bis 21", "22 bis 27", "28 bis 35", "über 35"]],
    ["geschlecht", "Geschlecht", ["weiblich", "männlich", "divers", "keine Angabe"]],
    ["zuletzt_unterwegs", "Wo zuletzt mit Freunden unterwegs?"],
    ["ausgegeben", "Dort ausgegeben", ["unter 5 €", "5 bis 10 €", "10 bis 20 €", "über 20 €"]],
    ["fehlt", "Was fehlt in Kassel?"],
    ["levels_gamer", "Schon bei Levels oder Gamer gewesen?", ["ja, gerne wieder", "ja, nicht nochmal", "nein"]],
    ["levels_gamer_warum", "Levels oder Gamer: Warum?"],
    ["nutzen", "Was würdest du nutzen?", ["Billard", "PlayStation", "Brettspiele", "Café", "Turniere und Events", "Karaoke", "nichts davon"], "Mehrere Antworten möglich"],
    ["wann", "Wann am ehesten?", ["nachmittags", "18 bis 22 Uhr", "nach 22 Uhr", "nur am Wochenende"]],
    ["preis_ps_stunde", "Fairer Preis für 1 Stunde PlayStation"],
    ["raucherraum", "Getrennter Raucherraum", ["wichtig", "egal", "stört mich"], "Nur ab 18 gefragt"],
    ["ohne_alkohol", "Treffpunkt ganz ohne Alkohol", ["besser", "egal", "würde mich abhalten"]],
    ["abhalten", "Was würde dich abhalten?"]
  ];

  // Das Zugangstoken bleibt nur im Arbeitsspeicher. Nach dem Neuladen meldet man sich neu an.
  let token = null;
  let rows = [];

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  async function request(path, options = {}) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15000);
    try {
      const headers = { "Content-Type": "application/json", "apikey": config.key };
      if (token) headers.Authorization = "Bearer " + token;
      const response = await fetch(config.url + path, { ...options, headers, credentials: "omit", cache: "no-store", signal: abort.signal });
      const text = await response.text();
      return { ok: response.ok, status: response.status, data: text ? JSON.parse(text) : null };
    } catch {
      return { ok: false, status: 0, data: null };
    } finally {
      clearTimeout(timer);
    }
  }

  function showLogin(message) {
    token = null;
    rows = [];
    $("content").replaceChildren();
    $("results").hidden = true;
    $("login").hidden = false;
    $("password").value = "";
    $("error").textContent = message || "";
  }

  async function load() {
    const loaded = [];
    for (let offset = 0; ; offset += PAGE) {
      const result = await request(`/rest/v1/antworten?select=*&order=tag.desc,id&limit=${PAGE}&offset=${offset}`);
      if (result.status === 401) return "login";
      if (!result.ok) return "error";
      loaded.push(...result.data);
      if (result.data.length < PAGE) break;
    }
    rows = loaded;
    render();
    return "ok";
  }

  const euro = value => value.toLocaleString("de-DE", { style: "currency", currency: "EUR" });

  function bars(column, options, answered) {
    const counts = options.map(option => answered.filter(row =>
      Array.isArray(row[column]) ? row[column].includes(option) : row[column] === option).length);
    const body = el("tbody");
    options.forEach((option, i) => {
      const share = Math.round(counts[i] / answered.length * 100);
      const bar = el("progress", { max: answered.length, value: counts[i] });
      bar.setAttribute("aria-hidden", "true");
      body.append(el("tr", {}, el("th", { scope: "row" }, option), el("td", {}, bar),
        el("td", { className: "number" }, `${counts[i]} (${share} %)`)));
    });
    return el("table", { className: "bars" }, body);
  }

  function prices(answered) {
    const values = answered.map(row => Number(row.preis_ps_stunde)).sort((a, b) => a - b);
    const middle = values.length >> 1;
    const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
    return el("p", {}, el("strong", {}, `Mittlerer Wert: ${euro(median)}`),
      `, niedrigster ${euro(values[0])}, höchster ${euro(values.at(-1))}`);
  }

  function texts(column, title, answered) {
    const list = el("ul", { className: "texts", tabIndex: 0 });
    list.setAttribute("aria-label", title);
    for (const row of answered) list.append(el("li", {}, row[column], el("small", {}, `${row.alter_gruppe} Jahre`.replace("über 35 Jahre", "über 35"))));
    return list;
  }

  function render() {
    const total = el("p", { className: "total" }, el("strong", {}, rows.length.toLocaleString("de-DE")), rows.length === 1 ? "Antwort" : "Antworten");
    const sections = !rows.length ? [] : QUESTIONS.map(([column, title, options, note]) => {
      const answered = rows.filter(row => row[column] !== null);
      const info = `${answered.length} beantwortet` + (note ? ` · ${note}` : "");
      const section = el("section", { className: "question" }, el("h2", {}, title), el("p", { className: "muted" }, info));
      if (answered.length) section.append(options ? bars(column, options, answered)
        : column === "preis_ps_stunde" ? prices(answered) : texts(column, title, answered));
      return section;
    });
    $("content").replaceChildren(total, ...sections);
  }

  // Testantworten (Text enthält TEST oder TESTANTWORT in Großbuchstaben) zählen im Bericht nicht mit.
  const isTest = row => ["zuletzt_unterwegs", "fehlt", "levels_gamer_warum", "abhalten"].some(column => /\bTEST(ANTWORT)?\b/.test(row[column] || ""));
  const percent = (count, total) => (count / total * 100).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %";
  const day = iso => iso.split("-").reverse().join(".");

  function reportTable(options, count, total) {
    const body = el("tbody");
    for (const option of options) {
      const bar = el("progress", { max: total, value: count(option) });
      bar.setAttribute("aria-hidden", "true");
      body.append(el("tr", {}, el("th", { scope: "row" }, option), el("td", {}, bar),
        el("td", { className: "number" }, String(count(option))), el("td", { className: "number" }, percent(count(option), total))));
    }
    const head = el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Antwort"), el("td"),
      el("th", { scope: "col", className: "number" }, "Anzahl"), el("th", { scope: "col", className: "number" }, "Anteil")));
    return el("table", { className: "bars" }, head, body);
  }

  function renderReport() {
    const data = rows.filter(row => !isTest(row));
    const tests = rows.length - data.length;
    const nodes = [el("h1", { tabIndex: -1 }, "Umfrage „Was fehlt dir in Kassel?“"), el("p", { className: "lead" }, "Auswertung in Zahlen und Prozent")];
    if (tests) nodes.push(el("p", { className: "notice no-print" }, `${tests} Testantwort(en) sind nicht mitgezählt. Dieser Hinweis wird nicht gedruckt.`));
    if (!data.length) {
      nodes.push(el("p", {}, "Es gibt noch keine echten Antworten. Der Bericht füllt sich, sobald Leute mitmachen."));
      $("print").disabled = true;
    } else {
      $("print").disabled = false;
      const days = data.map(row => row.tag).sort();
      const period = days[0] === days.at(-1) ? `am ${day(days[0])}` : `vom ${day(days[0])} bis ${day(days.at(-1))}`;
      nodes.push(
        el("p", { className: "total" }, el("strong", {}, data.length.toLocaleString("de-DE")), `Teilnehmende ${period}`),
        el("section", { className: "notice" }, el("h2", {}, "So wurde gefragt"),
          el("p", {}, "Anonyme Online-Umfrage ab 16 Jahren. Die Teilnahme war freiwillig, und alle Fragen außer dem Alter konnten übersprungen werden. Die Prozentwerte beziehen sich auf alle, die die jeweilige Frage beantwortet haben (n)."),
          el("p", {}, "Die Umfrage ist nicht repräsentativ: Die Teilnehmenden wurden nicht zufällig ausgewählt. Die Ergebnisse zeigen ein Stimmungsbild, keine Aussage über alle jungen Menschen in Kassel."
            + (data.length < 30 ? " Bei weniger als 30 Teilnehmenden sind die Prozentwerte nur wenig aussagekräftig." : ""))));

      for (const [column, title, options, note] of QUESTIONS) {
        const answered = data.filter(row => row[column] !== null);
        const isPrice = column === "preis_ps_stunde";
        if ((!options && !isPrice) || !answered.length) continue;
        const section = el("section", {}, el("h2", {}, title), el("p", { className: "muted" },
          `n = ${answered.length}` + (note ? ` · ${note}` : "") + (column === "nutzen" ? ", die Summe kann über 100 % liegen" : "")));
        if (isPrice) {
          const bands = [["unter 2 €", 0, 2], ["2 bis unter 3 €", 2, 3], ["3 bis unter 4 €", 3, 4], ["4 bis unter 5 €", 4, 5], ["5 € und mehr", 5, Infinity]];
          const mean = answered.reduce((sum, row) => sum + Number(row[column]), 0) / answered.length;
          const line = prices(answered);
          line.append(`. Durchschnitt: ${euro(mean)}`);
          section.append(line, reportTable(bands.map(band => band[0]), label => {
            const [, from, to] = bands.find(band => band[0] === label);
            return answered.filter(row => Number(row[column]) >= from && Number(row[column]) < to).length;
          }, answered.length));
        } else {
          section.append(reportTable(options, option => answered.filter(row =>
            Array.isArray(row[column]) ? row[column].includes(option) : row[column] === option).length, answered.length));
        }
        nodes.push(section);
      }
      nodes.push(el("p", { className: "muted" }, `Stand: ${new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}. Freitext-Antworten sind nicht enthalten.`));
    }
    const article = $("report-content");
    article.className = "report";
    article.replaceChildren(...nodes);
  }

  function toggleReport(open) {
    if (open) renderReport(); else $("report-content").replaceChildren();
    document.body.classList.toggle("report-open", open);
    $("report").hidden = !open;
    $("results").hidden = open;
    window.scrollTo(0, 0);
    (open ? $("report-content").querySelector("h1") : $("title")).focus();
  }

  function saveCsv() {
    const columns = ["tag", ...QUESTIONS.map(question => question[0])];
    const cell = value => {
      let text = value === null ? "" : Array.isArray(value) ? value.join(", ") : typeof value === "number" ? String(value).replace(".", ",") : String(value);
      if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
      return `"${text.replace(/"/g, '""')}"`;
    };
    // BOM und Semikolon: So zeigt ein deutsches Excel Umlaute und Spalten richtig an.
    const lines = [columns.map(cell), ...rows.map(row => columns.map(column => cell(row[column])))].map(line => line.join(";"));
    const url = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    el("a", { href: url, download: "umfrage-antworten.csv" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  $("login").addEventListener("submit", async event => {
    event.preventDefault();
    const user = $("user").value.trim().toLowerCase();
    const password = $("password").value;
    if (!user || !password) { $("error").textContent = "Bitte gib Benutzername und Passwort ein."; return; }
    $("error").textContent = "";
    $("submit").disabled = true;
    const result = await request("/auth/v1/token?grant_type=password", {
      method: "POST", body: JSON.stringify({ email: user.includes("@") ? user : user + LOGIN_DOMAIN, password })
    });
    if (result.ok) {
      token = result.data.access_token;
      if (await load() === "ok") {
        $("password").value = "";
        $("login").hidden = true;
        $("results").hidden = false;
        $("title").focus();
      } else showLogin("Die Ergebnisse konnten nicht geladen werden. Bitte versuch es noch einmal.");
    } else {
      showLogin(result.status === 400 ? "Benutzername oder Passwort ist falsch."
        : result.status === 429 ? "Zu viele Versuche. Bitte warte ein paar Minuten."
        : "Die Anmeldung hat nicht geklappt. Bitte prüf deine Verbindung und versuch es noch einmal.");
    }
    $("submit").disabled = false;
  });

  $("refresh").addEventListener("click", async () => {
    $("results-error").textContent = "";
    $("refresh").disabled = true;
    const state = await load();
    $("refresh").disabled = false;
    if (state === "login") showLogin("Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.");
    if (state === "error") $("results-error").textContent = "Das Aktualisieren hat nicht geklappt. Bitte versuch es noch einmal.";
  });
  $("open-report").addEventListener("click", () => toggleReport(true));
  $("close-report").addEventListener("click", () => toggleReport(false));
  $("print").addEventListener("click", () => window.print());
  $("csv").addEventListener("click", saveCsv);
  $("logout").addEventListener("click", async () => {
    const done = request("/auth/v1/logout?scope=local", { method: "POST" });
    showLogin();
    $("user").focus();
    await done;
  });
})();
