const sections = [
  ["inicio", "🏠", "Inicio"], ["canchas", "🎾", "Canchas"], ["competencias", "🏆", "Competencias"],
  ["mi-perfil", "◉", "Mi perfil"], ["marcador", "▦", "Marcador"]
];

const archives = [
  ["escalerilla-2025", "Escalerilla 2025", "Tabla de posiciones", "resultados-2025.html"],
  ["singles-2026", "Torneo Singles Abril–Mayo 2026", "Cuadro y resultados", "torneo.html?id=torneo-singles-abril-mayo-2026"],
  ["interclub-2026", "Interclub vs Facu Tenis", "7–7 · Ver cruces", "torneo.html?id=interclub-facutenis-2026-11-07"],
  ["escalerilla-2026", "Escalerilla 2026", "Tabla de posiciones", "tablas.html"]
];

const dateFormat = new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Santiago" });
const timeFormat = new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });
const dateTime = value => {
  const date = new Date(value);
  return `${dateFormat.format(date)} · ${timeFormat.format(date)}`;
};
const names = match => `${match.side_a} vs ${match.side_b}`;
const scoreLabel = score => score.map(pair => pair.join("–")).join(" · ");

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function link(label, route, className) {
  const element = node("a", label, className);
  element.href = `#${route}`;
  return element;
}

function button(label, click, secondary = false) {
  const element = node("button", label, secondary ? "ot27-button secondary" : "ot27-button");
  element.type = "button";
  element.addEventListener("click", click);
  return element;
}

export function mountPilot2027({ nodes, request }) {
  const root = node("div");
  root.id = "ot2027";
  root.hidden = true;
  root.innerHTML = `
    <header class="ot27-brand">
      <a href="#inicio"><img src="assets/icons/icon-512.png" alt=""><span>Open Tennis<br><small>Huechuraba · 2027</small></span></a>
    </header>
    <nav class="ot27-nav" aria-label="Navegación 2027"></nav>
    <main class="ot27-main">
      <header class="ot27-heading"><h1 tabindex="-1"></h1></header>
      <div class="ot27-content"></div>
    </main>
    <div class="ot27-parking" hidden></div>
    <dialog class="ot27-dialog" aria-labelledby="ot27-dialog-title">
      <form>
        <h2 id="ot27-dialog-title">Registrar resultado</h2>
        <p class="ot27-dialog-match"></p>
        <p>El otro lado deberá confirmar el marcador.</p>
        <div class="ot27-score-grid"></div>
        <p class="ot27-form-status" role="alert" hidden></p>
        <div class="ot27-actions"></div>
      </form>
    </dialog>`;
  document.body.append(root);
  const find = selector => root.querySelector(selector);
  const content = find(".ot27-content");
  const parking = find(".ot27-parking");
  const heading = find("h1");
  const dialog = find("dialog");
  const form = find("form");
  const formStatus = find(".ot27-form-status");
  const nav = find("nav");
  const savedPositions = new Map(Object.values(nodes).map(element => {
    const anchor = document.createComment("ubicación original");
    element.before(anchor);
    return [element, anchor];
  }));
  const navigation = new Map(sections.map(([route, icon, title]) => {
    const item = link("", route);
    const iconNode = node("span", icon, "ot27-nav-icon");
    iconNode.setAttribute("aria-hidden", "true");
    item.append(iconNode, node("span", title));
    nav.append(item);
    return [route, item];
  }));
  const feedback = node("p", "", "ot27-feedback");
  feedback.setAttribute("role", "status");
  feedback.hidden = true;
  find(".ot27-heading").after(feedback);
  let profile;
  let agenda;
  let desk;
  let deskError;
  let deskRequest;
  let route = "";
  let editMatch;
  let draftSide = [];
  let frameObserver;
  let lastLoad = 0;
  let scoreFrame;
  const markerDrafts = new Map();
  let sessionVersion = 0;

  function setFeedback(text = "", error = false) {
    feedback.hidden = !text;
    feedback.textContent = text;
    feedback.dataset.error = String(error);
  }

  function refreshDesk() {
    if (deskRequest) return deskRequest;
    const version = sessionVersion;
    deskRequest = request("/api/results").then(data => {
      if (sessionVersion !== version) return;
      desk = data;
      deskError = null;
    }).catch(error => {
      if (sessionVersion === version) deskError = error.message;
    }).finally(() => {
      if (sessionVersion !== version) return;
      deskRequest = null;
      lastLoad = Date.now();
      updatePanels();
    });
    return deskRequest;
  }

  function myMatches() {
    return (desk?.matches || []).filter(match => match.my_side);
  }

  function card(title) {
    const element = node("section", null, "ot27-card");
    element.append(node("h2", title));
    return element;
  }

  function updatePanels() {
    const reportPanel = find("[data-ot27-reports]");
    if (reportPanel) renderReports(reportPanel);
    const summary = find("[data-ot27-summary]");
    if (summary) renderHomeSummary(summary);
    const archive = find("[data-ot27-competitions]");
    if (archive) renderCompetitions(archive);
    const markerPicker = find("[data-ot27-marker-picker]");
    if (markerPicker && !scoreFrame) renderMarkerPicker(markerPicker);
  }

  function districtMatch(match) {
    const entry = node("article", null, "ot27-match");
    const competition = desk?.competitions.find(item => item.id === match.competition_id);
    entry.append(node("p", [competition?.name, match.round_label].filter(Boolean).join(" · "), "ot27-kicker"),
      node("h3", names(match)), node("p", `${dateTime(match.starts_at)} · ${match.court}`, "ot27-meta"));
    return entry;
  }

  async function submit(path, match, body, message) {
    const version = sessionVersion;
    try {
      await request(`${path}?id=${encodeURIComponent(match.id)}`, { revision: match.revision ?? 0, ...body });
      if (sessionVersion !== version) return false;
      setFeedback(message);
      if (deskRequest) await deskRequest;
      if (sessionVersion !== version) return false;
      await refreshDesk();
      return true;
    } catch (error) {
      if (sessionVersion !== version) return false;
      setFeedback(error.message, true);
      if (error.status === 409) {
        if (deskRequest) await deskRequest;
        if (sessionVersion === version) await refreshDesk();
      }
      return false;
    }
  }

  function renderReports(container) {
    container.replaceChildren(node("h2", "Mis resultados"));
    if (!desk || deskError) {
      container.append(node("p", deskError || "Cargando tus partidos…", "ot27-meta"));
      if (deskError) container.append(button("Reintentar", refreshDesk, true));
      return;
    }
    const matches = myMatches();
    if (!matches.length) container.append(node("p", "Aquí aparecerán tus partidos con horario confirmado.", "ot27-meta"));
    for (const match of matches) {
      const entry = districtMatch(match);
      const controls = node("div", null, "ot27-actions");
      if (match.confirmed_at) {
        entry.append(node("p", `Oficial · ${scoreLabel(match.score)}`, "ot27-confirmed"));
      } else if (match.score) {
        const mine = match.proposed_side === match.my_side;
        entry.append(node("p", scoreLabel(match.score), "ot27-score"),
          node("p", mine ? "Esperando confirmación del otro lado" : `Propuesta de ${match.proposed_by}`, "ot27-meta"));
        if (!mine) controls.append(button("Confirmar resultado", async event => {
          const control = event.currentTarget;
          control.disabled = true;
          try { await submit("/api/confirm-result", match, {}, "Resultado oficial confirmado."); }
          finally { control.disabled = false; }
        }));
        controls.append(button(mine ? "Editar propuesta" : "Sugerir corrección", () => openScoreForm(match), true));
      } else if (match.started) {
        controls.append(button("Registrar resultado", () => openScoreForm(match)));
      } else {
        entry.append(node("p", "Podrás registrar el resultado desde la hora de inicio.", "ot27-meta"));
      }
      if (match.status === "pending") controls.append(link("Abrir marcador", `marcador/${encodeURIComponent(match.id)}`, "ot27-button secondary"));
      if (controls.childElementCount) entry.append(controls);
      container.append(entry);
    }
  }

  function openScoreForm(match) {
    editMatch = match;
    find("#ot27-dialog-title").textContent = match.score ? "Proponer una corrección" : "Registrar resultado";
    find(".ot27-dialog-match").textContent = names(match);
    const grid = find(".ot27-score-grid");
    const empty = node("span");
    grid.replaceChildren(empty, node("strong", match.side_a), node("strong", match.side_b));
    draftSide = ["Set 1", "Set 2", "Super tie-break"].map((label, index) => {
      grid.append(node("span", label));
      return [match.side_a, match.side_b].map((sideName, side) => {
        const input = node("input");
        input.type = "number";
        input.inputMode = "numeric";
        input.min = "0";
        input.max = index === 2 ? "99" : "7";
        input.required = index < 2;
        input.setAttribute("aria-label", `${label} de ${sideName}`);
        input.value = match.score?.[index]?.[side] ?? "";
        grid.append(input);
        return input;
      });
    });
    formStatus.hidden = true;
    dialog.showModal();
  }

  const submitButton = node("button", "Enviar para confirmar", "ot27-button");
  submitButton.type = "submit";
  find(".ot27-dialog .ot27-actions").append(button("Volver", () => dialog.close(), true), submitButton);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const values = draftSide.slice(0, draftSide[2].some(input => input.value !== "") ? 3 : 2);
    if (values.some(row => row.some(input => input.value === ""))) {
      formStatus.textContent = "Completa ambos valores del super tie-break.";
      formStatus.hidden = false;
      return;
    }
    const match = editMatch;
    submitButton.disabled = true;
    try {
      const saved = await submit("/api/propose-result", match,
        { score: values.map(row => row.map(input => input.valueAsNumber)), source: "manual" }, "Resultado enviado para que lo confirme el otro lado.");
      if (editMatch !== match) return;
      if (saved) dialog.close();
      else {
        formStatus.textContent = feedback.textContent;
        formStatus.hidden = false;
      }
    } finally {
      submitButton.disabled = false;
    }
  });

  function renderHomeSummary(summary) {
    summary.replaceChildren(node("h2", `Hola, ${profile.name.split(" ")[0]}`));
    const next = (agenda?.slots || []).find(slot => slot.match_id && slot.status === "confirmed" &&
      new Date(slot.starts_at) > new Date(agenda.now || Date.now()) && slot.players.some(player => player.id === profile.id));
    const actions = node("div", null, "ot27-actions");
    if (next) {
      summary.append(node("p", "Tu próximo partido", "ot27-kicker"), node("h3", next.players.map(player => player.name).join(" vs ")),
        node("p", `${dateTime(next.starts_at)} · ${next.court}`, "ot27-meta"));
    }
    const pending = myMatches().filter(match => !match.confirmed_at && match.score && match.proposed_side !== match.my_side).length;
    if (pending) summary.append(node("p", pending === 1 ? "Tienes un resultado por confirmar." : `Tienes ${pending} resultados por confirmar.`, "ot27-kicker"));
    actions.append(link("Ver mis reservas", "canchas", "ot27-button"), link("Mis resultados", "mi-perfil", "ot27-button secondary"));
    summary.append(actions);
  }

  function renderCompetitions(container) {
    container.replaceChildren();
    if (desk?.competitions.length) {
      const active = card("Temporada 2027 · Piloto");
      for (const competition of desk.competitions) {
        const item = link(competition.name, `competencias/2027/${encodeURIComponent(competition.id)}`, "ot27-archive-link");
        active.append(item);
      }
      container.append(active);
    }
    const archive = card("Archivo del club");
    for (const [id, name, summary] of archives) {
      const item = link("", `competencias/${id}`, "ot27-archive-link");
      item.append(node("strong", name), node("span", summary));
      archive.append(item);
    }
    container.append(archive);
  }

  function showCompetition(id) {
    const article = card("Resultados oficiales");
    const paint = () => {
      const competition = desk?.competitions.find(item => item.id === id);
      heading.textContent = competition?.name || "Competencias";
      article.replaceChildren(node("h2", "Resultados oficiales"));
      const results = desk?.matches.filter(match => match.competition_id === id && match.confirmed_at);
      if (results?.length) {
        for (const match of results) {
          const entry = districtMatch(match);
          entry.append(node("p", scoreLabel(match.score), "ot27-confirmed"));
          article.append(entry);
        }
      } else article.append(node("p", deskError || (desk ? "Todavía no hay resultados confirmados." : "Cargando la competencia…"), "ot27-meta"));
    };
    content.append(link("Volver a competencias", "competencias", "ot27-back"), article);
    paint();
    refreshDesk().then(() => { if (article.isConnected) paint(); });
  }

  function showFrame(file, title, configure) {
    const frame = node("iframe", null, "ot27-frame");
    frame.title = title;
    frame.hidden = true;
    frame.setAttribute("allow", "screen-wake-lock");
    const loading = node("p", "Cargando…", "ot27-meta");
    content.append(loading, frame);
    configure?.(frame);
    frame.addEventListener("load", () => {
      if (!frame.isConnected) return;
      const inside = frame.contentDocument;
      if (!inside) return;
      const chrome = "#appBottomNav,#appGlobalRefresh,#appDesktopSidebar,.desktop-page-header,.app-topbar,.season-selector,.player-lab,.app-connectivity-notice,.event-detail-back,body:has(#rankingsContenedor) .page-title";
      for (const element of inside.querySelectorAll(chrome)) element.style.setProperty("display", "none", "important");
      const styles = inside.createElement("style");
      styles.textContent = `
        html,body { margin:0!important;padding:0!important;min-height:0!important;background:transparent!important; }
        .app-shell,.app-main,.marcador-app { margin:0!important;max-width:none!important;width:100%!important; }
        body .app-main,body .app.marcador-app { padding:0!important; }
      `;
      inside.head.append(styles);
      loading.remove();
      frame.hidden = false;
      const resize = () => {
        const height = inside.body?.offsetHeight || 0;
        const measured = inside.querySelector(".app-main,.marcador-app")?.getBoundingClientRect().bottom || height;
        frame.style.height = `${Math.ceil(Math.max(measured + 16, 240))}px`;
      };
      frameObserver?.disconnect();
      frameObserver = new ResizeObserver(resize);
      frameObserver.observe(inside.body);
      const page = inside.querySelector(".app-main,.marcador-app");
      if (page) frameObserver.observe(page);
      resize();
    });
    frame.src = file;
    return frame;
  }

  function startMarker(match) {
    if (scoreFrame) return;
    const note = node("div", null, "ot27-card ot27-marker-note");
    if (match) {
      note.append(node("h2", names(match)),
        node("p", "Al terminar, puedes enviar el marcador para que lo confirme el otro lado.", "ot27-meta"));
    }
    const goBack = button(match ? "Elegir otro partido" : "Volver a elegir marcador", () => navigate("marcador", true), true);
    const panel = find("[data-ot27-marker-picker]");
    panel.replaceChildren(goBack);
    if (match) panel.append(note);
    const version = sessionVersion;
    scoreFrame = showFrame("marcador.html", "Marcador Open Tennis", frame => {
      if (!match) return;
      frame.openTennisOfficialMatch = { id: match.id, a: match.side_a, b: match.side_b };
      frame.openTennisMarkerDrafts = markerDrafts;
      frame.openTennisSubmitScore = async (id, score) => {
        if (sessionVersion !== version || !frame.isConnected || id !== match.id) throw new Error("Vuelve a abrir tu partido.");
        const current = myMatches().find(item => item.id === id);
        if (!current || current.revision !== match.revision || current.confirmed_at) {
          throw new Error("El resultado cambió. Revisa la última propuesta en Mi perfil.");
        }
        const saved = await submit("/api/propose-result", current, { score, source: "scoreboard" },
          "Marcador enviado para que lo confirme el otro lado.");
        if (!saved) throw new Error(feedback.textContent || "No se pudo enviar el marcador.");
        navigate("mi-perfil", false, true);
      };
    });
  }

  function renderMarkerPicker(container) {
    container.replaceChildren(node("h2", "Elige el partido"));
    const id = route.split("/")[1];
    if (id && desk) {
      const match = myMatches().find(item => item.id === decodeRoutePart(id) && item.status === "pending");
      if (match) {
        startMarker(match);
        return;
      }
    }
    const matches = myMatches().filter(match => match.status === "pending");
    for (const match of matches) {
      const item = link("", `marcador/${encodeURIComponent(match.id)}`, "ot27-archive-link");
      item.append(node("strong", names(match)), node("span", `${dateTime(match.starts_at)} · ${match.court}`));
      container.append(item);
    }
    if (!matches.length) container.append(node("p", deskError || (desk ? "Aún no tienes partidos oficiales con horario firme." : "Cargando tus partidos…"), "ot27-meta"));
    container.append(button("Usar marcador libre", () => startMarker(), true));
  }

  function decodeRoutePart(value) {
    try { return decodeURIComponent(value); } catch { return ""; }
  }

  function buildView() {
    frameObserver?.disconnect();
    frameObserver = null;
    scoreFrame = null;
    const [section, detail, id] = route.split("/");
    for (const [key, item] of navigation) {
      if (key === section) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    }
    heading.textContent = sections.find(([key]) => key === section)[2];
    parking.append(...Object.values(nodes));
    content.replaceChildren();
    if (section === "inicio") {
      const summary = card("");
      summary.dataset.ot27Summary = "";
      const top = node("div", null, "ot27-home-grid");
      top.append(summary, nodes.weekly);
      content.append(top, nodes.results);
    } else if (section === "canchas") {
      content.append(nodes.status, nodes.weekly, nodes.board);
    } else if (section === "mi-perfil") {
      const reports = card("Mis resultados");
      reports.dataset.ot27Reports = "";
      const account = card("Mi cuenta");
      account.append(nodes.profile, nodes.status);
      content.append(account, reports, nodes.personal, nodes.audit);
    } else if (section === "competencias") {
      const archive = archives.find(([key]) => key === detail);
      if (archive) {
        heading.textContent = archive[1];
        content.append(link("Volver a competencias", "competencias", "ot27-back"));
        showFrame(archive[3], archive[1]);
      } else if (detail === "2027" && id) {
        showCompetition(decodeRoutePart(id));
      } else {
        const list = node("div", null, "ot27-comp-grid");
        list.dataset.ot27Competitions = "";
        content.append(list);
      }
    } else {
      const picker = card("Elige el partido");
      picker.dataset.ot27MarkerPicker = "";
      content.append(picker);
    }
    updatePanels();
  }

  function navigate(value, rebuild = false, keepFeedback = false) {
    const next = sections.some(([key]) => key === value.split("/")[0]) ? value : "inicio";
    if (route === next && !rebuild) return;
    route = next;
    if (!keepFeedback) setFeedback();
    if (location.hash !== `#${next}`) history.pushState(null, "", `#${next}`);
    buildView();
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    if (!desk || Date.now() - lastLoad > 15000) refreshDesk();
  }

  window.addEventListener("hashchange", () => { if (!root.hidden) navigate(location.hash.slice(1)); });
  document.addEventListener("visibilitychange", () => {
    if (!root.hidden && !document.hidden && Date.now() - lastLoad > 15000) refreshDesk();
  });
  window.setInterval(() => {
    if (!root.hidden && !document.hidden && !dialog.open) refreshDesk();
  }, 30000);

  return {
    get open() { return !root.hidden; },
    show(member, board) {
      profile = member;
      agenda = board;
      if (!root.hidden) {
        updatePanels();
        return;
      }
      root.hidden = false;
      document.body.classList.add("ot27-active");
      navigate(location.hash.slice(1), true);
    },
    close() {
      if (root.hidden) return;
      sessionVersion++;
      if (dialog.open) dialog.close();
      editMatch = null;
      desk = deskError = deskRequest = null;
      route = "";
      frameObserver?.disconnect();
      scoreFrame = null;
      markerDrafts.clear();
      for (const [element, anchor] of savedPositions) anchor.after(element);
      content.replaceChildren();
      root.hidden = true;
      document.body.classList.remove("ot27-active");
      if (sections.some(([key]) => location.hash.slice(1).split("/")[0] === key)) {
        history.replaceState(null, "", location.pathname + location.search);
      }
    }
  };
}
