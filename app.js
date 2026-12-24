"use strict";

(() => {
  const U16 = "unter 16";
  const NONE = "nichts davon";
  const MAX_TEXT = 500;
  const MIN_SECONDS = 10;
  const NO_NAMES = "Bitte keine Namen, Telefonnummern oder E-Mail-Adressen eintragen.";

  // Optionen: [gespeicherter Wert, angezeigter Text]. Die Werte müssen zu supabase/setup.sql passen.
  const QUESTIONS = [
    { id: "alter_gruppe", type: "single", required: true, title: "Wie alt bist du?", options: [
      [U16, "Unter 16"], ["16 bis 17", "16–17"], ["18 bis 21", "18–21"],
      ["22 bis 27", "22–27"], ["28 bis 35", "28–35"], ["über 35", "Über 35"]] },
    { id: "geschlecht", type: "single", title: "Geschlecht?", options: [
      ["weiblich", "Weiblich"], ["männlich", "Männlich"], ["divers", "Divers"], ["keine Angabe", "Keine Angabe"]] },
    { id: "zuletzt_unterwegs", type: "text", title: "Wo warst du zuletzt mit Freunden unterwegs?", hint: "Der Ort reicht. " + NO_NAMES },
    { id: "ausgegeben", type: "single", title: "Wie viel hast du dort ungefähr ausgegeben?", options: [
      ["unter 5 €", "Unter 5 €"], ["5 bis 10 €", "5–10 €"], ["10 bis 20 €", "10–20 €"], ["über 20 €", "Über 20 €"]] },
    { id: "fehlt", type: "text", title: "Was fehlt dir in Kassel?", hint: NO_NAMES },
    { id: "levels_gamer", type: "single", title: "Warst du schon bei Levels oder Gamer?", options: [
      ["ja, gerne wieder", "Ja, gerne wieder"], ["ja, nicht nochmal", "Ja, aber nicht nochmal"], ["nein", "Nein"]],
      extra: { id: "levels_gamer_warum", label: "Warum? (optional)", hint: NO_NAMES } },
    { id: "nutzen", type: "multi", title: "Was würdest du an einem neuen Ort nutzen?", hint: "Du kannst mehrere auswählen.", options: [
      ["Billard", "Billard"], ["PlayStation", "PlayStation"], ["Brettspiele", "Brettspiele"], ["Café", "Café"],
      ["Turniere und Events", "Turniere und Events"], ["Karaoke", "Karaoke"], [NONE, "Nichts davon"]] },
    { id: "wann", type: "single", title: "Wann würdest du am ehesten kommen?", options: [
      ["nachmittags", "Nachmittags"], ["18 bis 22 Uhr", "18–22 Uhr"], ["nach 22 Uhr", "Nach 22 Uhr"], ["nur am Wochenende", "Nur am Wochenende"]] },
    { id: "preis_ps_stunde", type: "price", title: "Was wäre ein fairer Preis für 1 Stunde PlayStation pro Person?", hint: "Zum Beispiel 2,50" },
    { id: "raucherraum", type: "single", adultOnly: true, title: "Wie wichtig ist dir ein getrennter Raucherraum?", options: [
      ["wichtig", "Wichtig"], ["egal", "Egal"], ["stört mich", "Stört mich"]] },
    { id: "ohne_alkohol", type: "single", title: "Wie findest du einen Treffpunkt ganz ohne Alkohol?", options: [
      ["besser", "Besser"], ["egal", "Egal"], ["würde mich abhalten", "Würde mich abhalten"]] },
    { id: "abhalten", type: "text", title: "Was würde dich abhalten, dort hinzugehen?", hint: NO_NAMES }
  ];

  const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
  const PHONE = /(^|[^0-9])(\+|00?)[1-9][0-9\s\/()-]{6,}[0-9]/;

  const app = document.getElementById("app");
  let answers = {};
  let startedAt = 0;
  let submissionId = null;
  let trap = null;
  let ended = false;
  let sending = false;

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  }

  const isAdult = () => !!answers.alter_gruppe && ![U16, "16 bis 17"].includes(answers.alter_gruppe);
  const visible = () => QUESTIONS.filter(q => !q.adultOnly || !answers.alter_gruppe || isAdult());

  function show(...nodes) {
    app.replaceChildren(...nodes);
    window.scrollTo(0, 0);
    const heading = app.querySelector("h1, h2");
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }

  function showStart(focus) {
    const button = el("button", { type: "button", className: "primary" }, "Los geht’s");
    button.addEventListener("click", () => {
      if (!startedAt) startedAt = Date.now();
      go(QUESTIONS[0].id);
    });
    const nodes = [
      el("h1", {}, "Was fehlt dir in Kassel?"),
      el("p", { className: "lead" }, "Ich plane einen neuen Treffpunkt in Kassel und will wissen, was ihr wirklich wollt. Anonym, 2 Minuten, ich will nichts verkaufen."),
      el("p", { className: "muted" }, "Deine Antworten werden erst gespeichert, wenn du am Ende auf „Absenden“ tippst. Bitte schreib keine Namen in die Textfelder. Mehr dazu unter ",
        el("a", { href: "datenschutz.html" }, "Datenschutz"), "."),
      el("div", { className: "actions" }, button)
    ];
    if (focus) show(...nodes); else app.replaceChildren(...nodes);
  }

  function showEnd(title, text) {
    ended = true;
    answers = {};
    submissionId = null;
    history.replaceState({ step: "end" }, "");
    show(el("h1", {}, title), el("p", { className: "lead" }, text));
  }

  function go(id) {
    history.pushState({ step: id }, "");
    showQuestion(id);
  }

  function textField(id, describedBy) {
    const field = el("textarea", { id, name: id, maxLength: MAX_TEXT, rows: 4, value: answers[id] || "", autocomplete: "off" });
    field.setAttribute("aria-describedby", describedBy);
    field.addEventListener("input", () => { answers[id] = field.value; });
    return field;
  }

  function choices(q) {
    const multi = q.type === "multi";
    const boxes = q.options.map(([value, label]) => {
      const checked = multi ? (answers[q.id] || []).includes(value) : answers[q.id] === value;
      const input = el("input", { type: multi ? "checkbox" : "radio", name: q.id, value, checked });
      input.addEventListener("change", () => {
        if (!multi) { answers[q.id] = value; return; }
        // "Nichts davon" und die anderen Antworten schließen sich gegenseitig aus.
        if (input.checked) {
          for (const box of inputs) if (box !== input && (value === NONE || box.value === NONE)) box.checked = false;
        }
        answers[q.id] = inputs.filter(box => box.checked).map(box => box.value);
      });
      return el("label", { className: "option" }, input, el("span", {}, label));
    });
    const inputs = boxes.map(box => box.firstChild);
    return boxes;
  }

  function showQuestion(id) {
    const list = visible();
    const index = list.findIndex(q => q.id === id);
    if (index < 0 || (index > 0 && !answers.alter_gruppe)) { showStart(true); return; }
    const q = list[index];
    const last = index === list.length - 1;

    const count = `Frage ${index + 1} von ${list.length}`;
    const bar = el("progress", { max: list.length, value: index + 1 });
    bar.setAttribute("aria-label", "Fortschritt");

    const fieldset = el("fieldset", {}, el("legend", {}, el("h2", {}, q.title)));
    if (q.hint) fieldset.append(el("p", { className: "hint", id: "hint" }, q.hint));

    if (q.type === "single" || q.type === "multi") {
      fieldset.append(...choices(q));
      if (q.extra) {
        fieldset.append(
          el("label", { className: "label", htmlFor: q.extra.id }, q.extra.label),
          el("p", { className: "hint", id: "extra-hint" }, q.extra.hint),
          textField(q.extra.id, "extra-hint error"));
      }
    } else if (q.type === "text") {
      const field = textField(q.id, "hint error");
      field.setAttribute("aria-label", q.title);
      fieldset.append(field);
    } else {
      const field = el("input", { type: "text", inputMode: "decimal", name: q.id, value: answers[q.id] || "", autocomplete: "off", maxLength: 6 });
      field.setAttribute("aria-label", "Preis in Euro");
      field.setAttribute("aria-describedby", "hint error");
      field.addEventListener("input", () => { answers[q.id] = field.value; });
      fieldset.append(el("div", { className: "price" }, field, el("span", {}, "€")));
    }

    const error = el("p", { className: "error", id: "error" });
    error.setAttribute("role", "alert");

    const back = el("button", { type: "button" }, "Zurück");
    back.addEventListener("click", () => { if (!sending) history.back(); });
    const next = el("button", { type: "submit", className: "primary" }, last ? "Absenden" : "Weiter");
    const form = el("form", { noValidate: true, autocomplete: "off" }, fieldset, error, el("div", { className: "actions" }, back, next));

    const advance = () => {
      if (sending) return;
      error.textContent = "";
      const problem = check(q);
      if (problem) { error.textContent = problem; return; }
      if (answers.alter_gruppe === U16) {
        showEnd("Danke für dein Interesse!", "Diese Umfrage ist ab 16 Jahren. Es wurde nichts gespeichert.");
        return;
      }
      if (last) { submit(next, error); return; }
      const now = visible();
      go(now[now.findIndex(item => item.id === q.id) + 1].id);
    };
    form.addEventListener("submit", event => { event.preventDefault(); advance(); });

    if (!q.required) {
      const skip = el("button", { type: "button", className: "skip" }, last ? "Ohne Antwort absenden" : "Überspringen");
      skip.addEventListener("click", () => {
        if (sending) return;
        delete answers[q.id];
        if (q.extra) delete answers[q.extra.id];
        if (!last) { advance(); return; }
        showQuestion(q.id);
        app.querySelector("button.primary").click();
      });
      form.append(skip);
    }

    if (last) {
      const input = el("input", { type: "text", name: "website", tabIndex: -1, autocomplete: "off" });
      input.addEventListener("input", () => { trap = input.value; });
      const box = el("div", { className: "trap" }, el("label", {}, "Dieses Feld bitte leer lassen", input));
      box.setAttribute("aria-hidden", "true");
      form.append(box);
    }

    show(el("div", { className: "progress" }, count, bar), form);
  }

  function parsePrice(raw) {
    const text = String(raw || "").replace(/[€\s]/g, "").replace(",", ".");
    if (!text) return null;
    const price = /^\d{1,3}(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
    return price <= 100 ? price : NaN;
  }

  function check(q) {
    if (q.required && !answers[q.id]) return "Bitte wähle eine Antwort aus.";
    if (q.type === "price" && Number.isNaN(parsePrice(answers[q.id]))) return "Bitte gib eine Zahl zwischen 0 und 100 ein, zum Beispiel 2,50.";
    const text = q.type === "text" ? answers[q.id] : q.extra ? answers[q.extra.id] : "";
    if (text && (EMAIL.test(text) || PHONE.test(text))) return "Das sieht nach einer Telefonnummer oder E-Mail-Adresse aus. Bitte lösch sie, damit die Umfrage anonym bleibt.";
    return "";
  }

  function buildRow() {
    const row = {};
    for (const q of visible()) {
      const value = q.type === "price" ? parsePrice(answers[q.id])
        : q.type === "text" ? (answers[q.id] || "").trim() : answers[q.id];
      if (value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && !value.length)) row[q.id] = value;
      const extra = q.extra && (answers[q.extra.id] || "").trim();
      if (extra) row[q.extra.id] = extra;
    }
    return row;
  }

  async function submit(button, error) {
    const thanks = () => showEnd("Danke!", "Deine Antworten sind angekommen. Du kannst diese Seite jetzt schließen.");
    if (trap) { thanks(); return; }
    if (Date.now() - startedAt < MIN_SECONDS * 1000) {
      error.textContent = "Das ging sehr schnell. Bitte warte ein paar Sekunden und tippe noch einmal auf „Absenden“.";
      return;
    }
    const config = window.UMFRAGE_CONFIG || {};
    if (!config.url || !config.key) {
      showEnd("Testmodus", "Die Datenbank ist noch nicht verbunden. Es wurde nichts gespeichert.");
      return;
    }

    sending = true;
    button.disabled = true;
    button.textContent = "Wird gesendet …";
    // Gleiche ID bei erneutem Versuch: So wird nichts doppelt gespeichert.
    if (!submissionId && crypto.randomUUID) submissionId = crypto.randomUUID();
    const row = buildRow();
    if (submissionId) row.id = submissionId;

    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15000);
    let status = 0;
    try {
      const response = await fetch(config.url + "/rest/v1/antworten", {
        method: "POST",
        headers: { "Content-Type": "application/json", "apikey": config.key, "Prefer": "return=minimal" },
        body: JSON.stringify(row),
        credentials: "omit",
        cache: "no-store",
        signal: abort.signal
      });
      status = response.status;
    } catch { /* Netzwerkfehler: status bleibt 0 */ }
    clearTimeout(timer);
    sending = false;

    if ((status >= 200 && status < 300) || status === 409) { thanks(); return; }
    button.disabled = false;
    button.textContent = "Absenden";
    error.textContent = status === 429
      ? "Gerade machen sehr viele mit. Bitte versuch es in einer Minute noch einmal."
      : "Das hat leider nicht geklappt. Deine Antworten sind noch da. Bitte prüf deine Verbindung und versuch es noch einmal.";
  }

  window.addEventListener("popstate", event => {
    if (ended) return;
    const step = event.state && event.state.step;
    if (step && step !== "start" && step !== "end") showQuestion(step);
    else showStart(true);
  });

  history.replaceState({ step: "start" }, "");
  showStart(false);
})();
