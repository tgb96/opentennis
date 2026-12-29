const reservationsDialogs = `
<dialog id="reservation">
    <form id="booking-form">
      <h2>Reservar cancha</h2>
      <p id="booking-slot"></p>
      <label>Tipo de reserva
        <select name="kind" id="booking-kind">
          <option value="official">Partido oficial</option>
          <option value="member">Amistoso con socio</option>
          <option value="guest">Amistoso con invitado</option>
        </select>
      </label>
      <label id="match-field">Partido <select name="matchId"></select></label>
      <label id="member-field" hidden>Socio <select name="otherId"></select></label>
      <label id="guest-field" hidden>Nombre del invitado (opcional) <input name="guestName" maxlength="60" autocomplete="off"></label>
      <p id="booking-error" role="alert" hidden></p>
      <div class="actions"><button type="button" class="secondary" id="cancel-booking">Volver</button><button>Solicitar reserva</button></div>
    </form>
  </dialog>
  <dialog id="rejection" aria-labelledby="rejection-title" aria-describedby="rejection-help">
    <form id="rejection-form">
      <h2 id="rejection-title">Solicitar cambio de horario</h2>
      <p id="rejection-match"></p>
      <p id="rejection-help" class="muted"></p>
      <label>Nuevo bloque <select name="alternateSlotId" required></select></label>
      <p id="rejection-error" role="alert" hidden></p>
      <div class="actions">
        <button type="button" class="secondary" id="cancel-rejection">Volver</button>
        <button type="button" class="secondary" id="release-only">Pedir cambio sin elegir bloque</button>
        <button type="submit" id="send-alternate">Enviar propuesta</button>
      </div>
    </form>
  </dialog>
`;

export function mountReservations({ managedRequest, showProfile } = {}) {
  const $ = selector => document.querySelector(selector);
  if (!$("#reservation")) document.body.insertAdjacentHTML("beforeend", reservationsDialogs);
  const zone = "America/Santiago";
  const dayFormat = new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: zone });
  const timeFormat = new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone });
  const labels = { proposed: "Por confirmar", confirmed: "Confirmado", accepted: "Aceptó", pending: "Sin responder", released: "Liberado" };
  const dialog = $("#reservation");
  const bookingForm = $("#booking-form");
  const rejection = $("#rejection");
  const rejectionForm = $("#rejection-form");
  let actor = "alex";
  let board;
  let selectedSlot;
  let rejectedSlot;
  let requestVersion = 0;
  let readSequence = 0;
  let calendarTimer;

  function element(tag, text, css) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (css) node.className = css;
    return node;
  }

  function dateLabel(date) {
    const label = dayFormat.format(new Date(date.length === 10 ? `${date}T12:00:00Z` : date));
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  function timeLabel(slot) {
    return [slot.starts_at, slot.ends_at].map(time => timeFormat.format(new Date(time))).join(" – ");
  }

  function scheduleLabel(slot) {
    return `${dateLabel(slot.starts_at)} · ${timeLabel(slot)} · ${slot.court}`;
  }

  function deadlineLabel(deadline) {
    const lastMinute = new Date(Number(new Date(deadline)) - 60000).toISOString();
    return `Hasta el ${dateLabel(lastMinute).toLowerCase()} a las 23:59`;
  }

  async function call(path, payload) {
    if (managedRequest) return managedRequest(path, payload);
    const url = new URL(path, location.origin);
    url.searchParams.set("as", actor);
    if (!payload) url.searchParams.set("fresh", `${Date.now()}-${++readSequence}`);
    const result = await fetch(url, { cache: "no-store", ...(payload && {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    }) });
    const response = await result.json();
    if (!result.ok) throw Object.assign(new Error(response.error || "No se pudo conectar con el piloto."),
      { status: result.status, code: response.code });
    return response;
  }

  function message(text, error = false) {
    const node = $("#notice");
    node.textContent = text || "";
    node.dataset.error = String(error);
    node.hidden = !text;
  }

  function action(text, onClick, secondary = false) {
    const button = element("button", text, secondary ? "secondary" : "");
    button.type = "button";
    button.addEventListener("click", async () => {
      button.disabled = true;
      try { await onClick(); }
      catch (error) { message(error.message, true); }
      finally { button.disabled = false; }
    });
    return button;
  }

  function labelFor(slot) {
    if (slot.match_id) {
      return [1, 2].map(side => slot.players.filter(player => player.side === side).map(player => player.name).join(" / ")).join(" vs ");
    }
    const names = slot.players.map(player => player.name);
    if (slot.kind === "guest") names.push(slot.guest_name ? `${slot.guest_name} (invitado)` : "Invitado");
    return names.join(" vs ");
  }

  function isTournament(slot) {
    return slot.competition_kind === "singles" || slot.competition_kind === "doubles";
  }

  function describeChange(change, proposer) {
    const mine = change.rejected_by_id === actor;
    const rejectionText = mine ? "Rechazaste el horario anterior" : `${change.rejected_by} rechazó el horario anterior`;
    if (!proposer) return `${rejectionText}.`;
    if (proposer.id === change.rejected_by_id) {
      return `${rejectionText} y ${mine ? "propusiste" : "propuso"} este cambio.`;
    }
    const proposalText = proposer.id === actor ? "Propusiste este cambio" : `${proposer.name} propuso este cambio`;
    return `${rejectionText}. ${proposalText}.`;
  }

  async function sendResponse(slot, decision, alternateSlotId) {
    let result;
    try {
      result = await call("/api/respond", { id: slot.booking_id, decision, alternateSlotId });
    } catch (error) {
      if (error.code !== "deadline_closed") throw error;
      if (rejection.open) rejection.close();
      await refreshAfterAction(error.message);
      return;
    }
    if (rejection.open) rejection.close();
    if (result.status === "change_pending") {
      await refreshAfterAction("Solicitud enviada. El partido conserva su horario original hasta que responda tu rival.");
    } else if (result.status === "counter_pending") {
      await refreshAfterAction("Contrapropuesta enviada. Ambos pueden responder a la propuesta del otro.");
    } else if (result.status === "changed") {
      await refreshAfterAction("Los dos eligieron el mismo bloque. El nuevo horario quedó confirmado.");
    } else if (result.alternateBookingId) {
      await refreshAfterAction("Bloque anterior liberado. Tu rival ya puede responder al nuevo horario.");
    } else if (result.status === "released") {
      await refreshAfterAction(slot.match_id ? "Bloque liberado. Puedes indicar tus fechas en Mis recuperaciones." : "Bloque liberado para otra reserva.");
    } else {
      await refreshAfterAction(result.status === "confirmed" ? "Horario confirmado por ambos." : "Aceptaste el horario. Falta la respuesta del otro socio.");
    }
  }

  async function answerChange(request, decision) {
    let result;
    try {
      result = await call("/api/reschedule-response", { id: request.id, decision });
    } catch (error) {
      if (!["change_resolved", "deadline_closed"].includes(error.code)) throw error;
      await refreshAfterAction(error.message);
      return;
    }
    const messages = {
      original_confirmed: "Cambio rechazado. El partido quedó confirmado en su horario original.",
      changed: "Cambio aceptado. El nuevo horario quedó confirmado y la cancha anterior se liberó.",
      recovery_open: "Cambio aceptado. La cancha anterior se liberó y ya pueden indicar fechas en Mis recuperaciones.",
      alternative_rejected: "Rechazaste esa propuesta. La otra sigue disponible para responder."
    };
    await refreshAfterAction(messages[result.status]);
  }

  async function showRejection(slot, counter = false) {
    const days = await call(`/api/rejection-options?id=${encodeURIComponent(slot.booking_id)}`);
    rejectedSlot = slot;
    $("#rejection-match").textContent = `${labelFor(slot)} · ${scheduleLabel(slot)}`;
    $("#rejection-help").textContent = counter
      ? "Tu rival podrá aceptar tu nuevo horario. Mientras tanto, puedes responder al horario que propuso."
      : slot.recovery
      ? "El otro jugador podrá responder al nuevo bloque que propongas."
      : "El horario original sigue reservado hasta que tu rival acepte el cambio. Si lo rechaza, ese será el horario confirmado.";
    $("#release-only").textContent = slot.recovery ? "Rechazar sin proponer" : "Pedir cambio sin elegir bloque";
    $("#release-only").hidden = counter;
    $("#rejection-error").hidden = true;
    populateRejectionOptions(days);
    rejection.showModal();
  }

  function populateRejectionOptions(days) {
    const select = rejectionForm.elements.alternateSlotId;
    select.replaceChildren(new Option("Elige fecha, hora y cancha", ""));
    for (const { day, slots } of days) {
      const group = element("optgroup");
      group.label = dateLabel(day);
      if (!slots.length) {
        const empty = new Option("Sin bloques disponibles", "");
        empty.disabled = true;
        group.append(empty);
      }
      group.append(...slots.map(block => new Option(`${timeLabel(block)} · ${block.court}`, block.id)));
      select.append(group);
    }
    const available = days.some(day => day.slots.length);
    $("#send-alternate").disabled = !available;
    return available;
  }

  function renderChangeRequest(article, slot) {
    const request = slot.request;
    const mine = request.requester_id === actor;
    const summary = element("div", null, "schedule-change");
    if (request.status === "rejected") {
      summary.append(element("p", "Cambio rechazado · Horario original confirmado"),
        element("small", scheduleLabel(slot), "new-time"),
        element("small", request.counter ? "Si hay una inasistencia, la organización revisará lo ocurrido." : mine
          ? "Si no te presentas y tu rival sí, pierdes por W/O."
          : `Si ${request.requester} no se presenta y tú sí, ganas por W/O.`));
      article.append(summary);
      return;
    }
    if (request.counter) {
      summary.append(element("h3", "Hay dos propuestas de horario"),
        element("small", `Horario original · ${scheduleLabel(slot)}`),
        element("p", "El horario original se mantiene hasta que acepten un cambio. Si ambos rechazan, queda confirmado."));
      for (const proposal of [
        { ...request, owner: request.requester_id, rejected: request.alternate_rejected },
        { ...request.counter, owner: request.counter.requester_id, rejected: request.counter_rejected }
      ]) {
        const ownProposal = proposal.owner === actor;
        const heading = ownProposal ? "Tu propuesta" : "Propuesta de tu rival";
        const controls = element("div", null, "actions");
        if (proposal.rejected) controls.append(element("small", "Rechazada"));
        else if (ownProposal) controls.append(element("small", "Esperando respuesta"));
        else controls.append(action("Aceptar", () => answerChange(request, "accepted")),
          action("Rechazar", () => answerChange(request, "rejected"), true));
        summary.append(changeChoice(heading, proposal.starts_at ? proposal : null, controls, ownProposal ? "original" : "alternative"));
      }
      article.append(summary);
      return;
    }
    const hasProposedTime = Boolean(request.starts_at);
    if (mine) {
      summary.append(element("p", "Solicitaste un cambio de horario"),
        element("small", `Horario original · ${scheduleLabel(slot)}`),
        element("small", hasProposedTime ? `Horario propuesto · ${scheduleLabel(request)}` : "Nuevo bloque por acordar", "new-time"));
      article.append(summary);
      article.append(element("small", "El horario original sigue reservado mientras responde tu rival."));
      return;
    }

    summary.classList.add("change-alert");
    const explanation = element("p", null, "change-intro");
    explanation.append(element("strong", request.requester), document.createTextNode(hasProposedTime
      ? " no puede en el horario original y te propone jugar en otro bloque."
      : " no puede en el horario original y quiere acordar otro día."));
    const accept = action("Aceptar", () => answerChange(request, "accepted"));
    accept.setAttribute("aria-label", "Aceptar el cambio de horario");
    const reject = action("Rechazar", () => answerChange(request, "rejected"), true);
    reject.setAttribute("aria-label", "Rechazar el cambio y mantener el horario original");

    const alternative = changeChoice("Horario propuesto", hasProposedTime ? request : null, accept, "alternative");
    const original = changeChoice("Mantener el original", slot, reject, "original");
    const walkover = element("p", null, "change-walkover");
    walkover.append(document.createTextNode(`Si tú llegas y ${request.requester} no, `), element("strong", "ganas por walkover (W/O)."));
    original.append(walkover);
    summary.append(element("h3", "¿Cambiamos el horario?"), explanation, alternative,
      action("Proponer otro horario", () => showRejection(slot, true), true), original);
    article.append(summary);
  }

  function changeChoice(title, block, button, style) {
    const card = element("div", null, `change-choice ${style}`);
    const details = element("div", null, "change-choice-details");
    details.append(element("h4", title));
    if (block) {
      details.append(element("small", dateLabel(block.starts_at)),
        element("p", `${timeLabel(block)} · ${block.court}`, "change-time"));
    } else {
      details.append(element("small", "Eligen un nuevo bloque después de aceptar."));
    }
    card.append(details, button);
    return card;
  }

  function renderConfirmedChange(article, slot) {
    const timeline = element("ol", null, "reservation-timeline");
    timeline.setAttribute("aria-label", "Cambio de horario");
    for (const [block, title, state] of [
      [slot.change, "Horario anterior", "previous"],
      [slot, "Horario confirmado", "current"]
    ]) {
      const row = element("li", null, `reservation-timeline-row ${state}`);
      const marker = element("span", state === "current" ? "✓" : null, "reservation-timeline-marker");
      marker.setAttribute("aria-hidden", "true");
      const details = element("div");
      details.append(element("p", title, "reservation-timeline-label"),
        element("p", dateLabel(block.starts_at).replace(",", ""), "reservation-timeline-day"),
        element("p", `${timeLabel(block)} · ${block.court}`, "reservation-timeline-time"));
      row.append(marker, details);
      timeline.append(row);
    }
    article.append(timeline);
    const proposer = slot.players.find(player => player.id === slot.created_by);
    if (proposer) {
      article.append(element("p", `Cambio propuesto por ${proposer.id === actor ? "ti" : proposer.name}`, "reservation-timeline-author"));
    }
  }

  function renderProposals() {
    const root = $("#proposals");
    root.replaceChildren();
    const mine = board.slots.filter(slot => slot.status !== "held" && slot.players.some(player => player.id === actor));
    if (!mine.length && !board.closed?.length) root.append(element("p", "No tienes reservas en esta agenda.", "muted"));
    for (const slot of mine) {
      const article = element("article", null, "proposal");
      const pending = slot.status === "proposed";
      const needsMyAnswer = pending && slot.players.find(player => player.id === actor).decision === "pending";
      const confirmedChange = managedRequest && slot.change && !slot.request && slot.status === "confirmed" && !isTournament(slot);
      if (confirmedChange) {
        article.classList.add("reservation-confirmed-change");
        article.append(element("p", slot.competition || "Amistoso", "reservation-competition"), element("h3", labelFor(slot)));
      } else {
        article.append(element("h3", slot.competition || "Amistoso"), element("p", labelFor(slot)));
      }
      if (pending && slot.response_due_at && board.now) {
        article.append(element("small", deadlineLabel(slot.response_due_at)));
      }
      if (slot.request) {
        renderChangeRequest(article, slot);
        root.append(article);
        continue;
      }
      if (confirmedChange) {
        renderConfirmedChange(article, slot);
      } else if (slot.change) {
        const proposer = slot.players.find(player => player.id === slot.created_by);
        const summary = element("div", null, "schedule-change");
        summary.append(element("p", describeChange(slot.change, proposer)),
          element("small", `Horario anterior · ${scheduleLabel(slot.change)}`),
          element("small", `Nuevo horario · ${scheduleLabel(slot)}`, "new-time"));
        article.append(summary);
      } else {
        article.append(element("small", scheduleLabel(slot)));
      }
      const statusLabel = isTournament(slot) ? "Horario fijo" : slot.change && pending ? "Cambio por confirmar" : labels[slot.status];
      if (!confirmedChange) article.append(element("span", statusLabel, `tag ${slot.status}`));
      if (isTournament(slot)) article.append(element("small", "W/O en caso de inasistencia."));
      if (pending && slot.change) {
        if (needsMyAnswer && slot.change.viewer_accepted) {
          article.append(element("small", "Habías aceptado el horario anterior. Confirma si te acomoda el nuevo."));
        } else if (!needsMyAnswer) {
          const waitingFor = slot.players.filter(player => player.decision === "pending").map(player => player.name).join(", ");
          article.append(element("small", `Esperando respuesta de ${waitingFor}.`));
        }
      } else if (pending) {
        article.append(element("small", slot.players.map(player => `${player.name}: ${labels[player.decision]}`).join(" · ")));
      }
      if (!isTournament(slot) && needsMyAnswer) {
        const actions = element("div", null, "actions");
        actions.append(action(slot.change ? "Aceptar nuevo horario" : "Aceptar horario", () => sendResponse(slot, "accepted")), slot.competition_kind === "ladder"
          ? action(slot.recovery ? "Rechazar nuevo horario" : "Solicitar cambio", () => showRejection(slot), true)
          : action("Rechazar invitación", () => sendResponse(slot, "rejected"), true));
        article.append(actions);
      } else if (pending && !slot.recovery && slot.competition_kind === "ladder") {
        article.append(action("Solicitar cambio", () => showRejection(slot), true));
      }
      if (slot.kind !== "official" && slot.created_by === actor) {
        const actions = element("div", null, "actions");
        actions.append(action("Cancelar reserva", async () => {
          if (!window.confirm("¿Cancelar la reserva y liberar la cancha?")) return;
          await call("/api/cancel-booking", { id: slot.booking_id });
          await refreshAfterAction("Reserva cancelada.");
        }, true));
        article.append(actions);
      }
      root.append(article);
    }
    for (const fixture of board.closed || []) {
      const article = element("article", null, "proposal");
      article.append(element("h3", fixture.label), element("small", fixture.competition),
        element("span", "Cerrado por plazo · 0 puntos para ambos", "tag released"));
      root.append(article);
    }
  }

  function renderRecoveries() {
    const root = $("#recoveries");
    root.replaceChildren();
    root.closest("section").hidden = !board.recoveries.length;
    for (const recovery of board.recoveries) {
      const article = element("article", null, "recovery");
      article.append(element("h3", recovery.label), element("p", recovery.competition, "muted"));
      if (recovery.response_due_at && board.now) article.append(element("small", deadlineLabel(recovery.response_due_at)));
      if (recovery.change) {
        const summary = element("div", null, "schedule-change");
        summary.append(element("p", describeChange(recovery.change)), element("small", `Horario anterior · ${scheduleLabel(recovery.change)}`));
        article.append(summary);
      }
      const boxes = [];
      for (const date of recovery.dates) {
        const item = element("label");
        const box = element("input");
        box.type = "checkbox";
        box.value = date.day;
        box.checked = date.mine;
        boxes.push(box);
        item.append(box, document.createTextNode(dateLabel(date.day)));
        if (date.common) item.append(element("span", " Disponible para todos", "tag confirmed"));
        article.append(item);
      }
      const actions = element("div", null, "actions");
      actions.append(action("Guardar disponibilidad", async () => {
        await call("/api/availability", { id: recovery.id, dates: boxes.filter(box => box.checked).map(box => box.value) });
        await refresh("Disponibilidad guardada.");
      }));
      article.append(actions);
      root.append(article);
    }
  }

  function renderSlot(slot, { byCourt = false, hasDailyReservation = false } = {}) {
    const article = element("article", null, "slot");
    const time = element("div");
    time.append(element("time", timeLabel(slot)));
    if (!byCourt) time.append(element("small", slot.court));
    const details = element("div");
    if (slot.status === "held") {
      details.append(element("h3", byCourt ? "Reserva provisional" : "Bloque reservado provisionalmente"));
    } else if (slot.booking_id) {
      const competition = byCourt && slot.competition_kind === "ladder" ? "Escalerilla" : slot.competition || "Amistoso";
      details.append(element("h3", labelFor(slot)), element("small", [competition, slot.round_label].filter(Boolean).join(" · ")),
        element("span", isTournament(slot) ? "Horario fijo" : labels[slot.status], `tag ${slot.status}`));
    } else if (slot.agenda_kind) {
      details.append(element("h3", slot.agenda_label),
        element("small", slot.agenda_kind === "ladder_linked" ? "Escalerilla · Agenda del club"
          : slot.agenda_kind === "ladder_unlinked" ? "Escalerilla · Por vincular" : "Uso del club"));
    } else {
      const label = slot.availableNow === false ? "Bloque cerrado" : slot.priorityMatch ? "Prioridad de recuperación" : "Bloque libre";
      details.append(element("h3", label));
      if (slot.priorityMatch && !byCourt) details.append(element("small", "Hay un partido con disponibilidad en común para este horario."));
    }
    article.append(time, details);
    if (slot.availableNow !== false && !hasDailyReservation && !slot.booking_id && !slot.agenda_kind &&
        (!slot.priorityMatch || board.matches.some(match => match.id === slot.priorityMatch))) {
      const label = slot.priorityMatch ? "Recuperar aquí" : "Reservar";
      const reserve = action(label, () => showBooking(slot));
      if (byCourt) reserve.setAttribute("aria-label", `${label}, ${slot.court}, ${timeLabel(slot)}`);
      article.append(reserve);
    }
    return article;
  }

  function renderCourtDay(container, slots, previousCourt, hasDailyReservation) {
    const courts = [...new Set(slots.map(slot => slot.court))];
    const rows = element("div", null, "pilot-court-slots");
    const renderRow = slot => renderSlot(slot, { byCourt: true, hasDailyReservation });
    if (courts.length === 1) {
      container.append(element("p", courts[0], "pilot-single-court"), rows);
      rows.append(...slots.map(renderRow));
      return;
    }

    const controls = element("div", null, "pilot-court-picker");
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Cancha");
    function showCourt(court) {
      for (const button of controls.children) button.setAttribute("aria-pressed", String(button.textContent === court));
      rows.replaceChildren(...slots.filter(slot => slot.court === court).map(renderRow));
    }
    for (const court of courts) {
      const button = element("button", court);
      button.type = "button";
      button.addEventListener("click", () => showCourt(court));
      controls.append(button);
    }
    container.append(controls, rows);
    showCourt(courts.includes(previousCourt) ? previousCourt : courts[0]);
  }

  function renderSlots() {
    const root = $("#slots");
    const previousDays = new Map([...root.querySelectorAll("details[data-day]")].map(section => [section.dataset.day, {
      open: section.open, court: section.querySelector(".pilot-court-picker [aria-pressed='true']")?.textContent
    }]));
    const days = new Map();
    for (const slot of board.slots) {
      if (slot.recovery_only) continue;
      const day = slot.club_day || dateLabel(slot.starts_at);
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(slot);
    }
    root.replaceChildren();
    if (managedRequest && !days.size) root.append(element("p", "Aún no hay programación.", "pilot-no-slots"));
    for (const [day, slots] of days) {
      const label = dateLabel(slots[0].starts_at);
      const opening = slots[0].opens_at;
      const beforeOpening = opening && board.now && new Date(opening) > new Date(board.now);
      const hasDailyReservation = slots.some(slot => slot.booking_id && slot.players.some(player => player.id === board.member.id));
      const note = hasDailyReservation
        ? element("p", "Ya tienes una reserva activa para este día.", "pilot-day-notice") : null;
      const renderRow = slot => renderSlot(slot, { hasDailyReservation });
      if (!board.phoneProfile && !managedRequest) {
        root.append(element("h3", label, "day-title"));
        if (note) root.append(note);
        if (beforeOpening) root.append(element("p", `Abre el ${dateLabel(opening).toLowerCase()} a las 08:00.`));
        else root.append(...slots.map(renderRow));
        continue;
      }
      const container = element("details", null, "phone-day");
      const previous = previousDays.get(day);
      container.dataset.day = day;
      container.open = previous?.open || Boolean(managedRequest && !previousDays.size && !root.childElementCount);
      const title = element("summary");
      const free = slots.filter(slot => slot.availableNow !== false && !slot.booking_id && !slot.agenda_kind && !slot.priorityMatch).length;
      title.append(element("strong", label),
        element("small", beforeOpening ? "Aún por abrir" : free === 1 ? "1 bloque libre" : `${free} bloques libres`));
      container.append(title);
      if (note) container.append(note);
      if (beforeOpening) container.append(element("p", `Abre el ${dateLabel(opening).toLowerCase()} a las 08:00.`, "pilot-day-notice"));
      else if (managedRequest) renderCourtDay(container, slots, previous?.court, hasDailyReservation);
      else container.append(...slots.map(renderRow));
      root.append(container);
    }
  }

  function populateSelect(select, options, value) {
    select.replaceChildren(...options.map(item => new Option(item.label, item.id)));
    if (value) select.value = value;
  }

  function bookingFields() {
    const fields = { official: ["match-field", "matchId"], member: ["member-field", "otherId"], guest: ["guest-field", "guestName"] };
    for (const [kind, [label, name]] of Object.entries(fields)) {
      const visible = bookingForm.elements.kind.value === kind;
      $(`#${label}`).hidden = !visible;
      bookingForm.elements[name].disabled = !visible;
      bookingForm.elements[name].required = visible && kind !== "guest";
    }
  }

  function showBooking(slot) {
    selectedSlot = slot;
    $("#booking-slot").textContent = scheduleLabel(slot);
    $("#booking-error").hidden = true;
    $("#cancel-booking").textContent = "Volver";
    bookingForm.querySelector('button:not([type="button"])').disabled = false;
    bookingForm.reset();
    const matches = board.matches.filter(match => !slot.priorityMatch || slot.priorityMatch === match.id);
    populateSelect(bookingForm.elements.matchId, matches.map(match => ({
      id: match.id, label: `${match.competition} · ${match.label}`
    })));
    populateSelect(bookingForm.elements.otherId, board.accounts.filter(person => person.id !== actor)
      .map(person => ({ id: person.id, label: person.name })));
    for (const option of bookingForm.elements.kind.options) {
      option.disabled = slot.priorityMatch ? option.value !== "official" : option.value === "official" && !matches.length;
    }
    bookingForm.elements.kind.value = matches.length ? "official" : "member";
    bookingFields();
    dialog.showModal();
  }

  async function refresh(text) {
    const version = ++requestVersion;
    const next = await call("/api/v4/week");
    if (version !== requestVersion) return;
    if (managedRequest) {
      actor = next.member.id;
      if (!showProfile(next.member, next)) return clear();
    }
    board = next;
    if (next.phoneProfile && !managedRequest) {
      if (!document.body.classList.contains("phone-pilot")) {
        document.body.classList.add("phone-pilot");
        $(".account").hidden = true;
        $("#demo-note").textContent = `${next.phoneProfile} · Perfil de prueba`;
        $(".schedule h2").textContent = "Programación semanal";
        $(".personal h2").textContent = "Mis reservas";
        $("#board").prepend($(".schedule"));
      }
    } else if (!managedRequest) {
      populateSelect($("#account"), next.accounts.map(person => ({ id: person.id, label: person.name })), actor);
    }
    renderProposals();
    renderRecoveries();
    renderSlots();
    clearTimeout(calendarTimer);
    if (next.now) {
      const now = Number(new Date(next.now));
      const boundaries = [...next.slots.flatMap(slot => [slot.opens_at, slot.response_due_at, slot.starts_at]),
        ...next.recoveries.map(recovery => recovery.response_due_at)]
        .map(value => Number(new Date(value))).filter(value => value > now);
      if (boundaries.length) {
        calendarTimer = setTimeout(() => refresh().catch(() => {}), Math.min(Math.min(...boundaries) - now + 250, 43200000));
      }
    }
    $("#loading").hidden = true;
    $("#board").hidden = false;
    message(text);
  }

  async function refreshAfterAction(text) {
    try { await refresh(text); }
    catch { message(`${text} Actualiza la agenda para ver los horarios vigentes.`, true); }
  }

  function clear() {
    requestVersion++;
    clearTimeout(calendarTimer);
    board = null;
    selectedSlot = rejectedSlot = null;
    if (dialog.open) dialog.close();
    if (rejection.open) rejection.close();
    for (const selector of ["#slots", "#proposals", "#recoveries"]) $(selector).replaceChildren();
    $("#board").hidden = true;
    $("#loading").hidden = true;
    message();
  }

  $("#account")?.addEventListener("change", async event => {
    actor = event.target.value;
    $("#board").hidden = true;
    $("#loading").hidden = false;
    try { await refresh(); }
    catch (error) { message(error.message, true); }
  });
  $("#booking-kind").addEventListener("change", bookingFields);
  $("#cancel-booking").addEventListener("click", () => dialog.close());
  $("#cancel-rejection").addEventListener("click", () => rejection.close());
  async function submitRejection(alternateSlotId) {
    const submit = $("#send-alternate");
    const release = $("#release-only");
    let keepDisabled = submit.disabled;
    const slot = rejectedSlot;
    submit.disabled = release.disabled = true;
    $("#rejection-error").hidden = true;
    try {
      await sendResponse(slot, "rejected", alternateSlotId);
    } catch (error) {
      const target = $("#rejection-error");
      target.textContent = error.message;
      target.hidden = false;
      if (error.status === 409 && alternateSlotId) {
        rejectionForm.elements.alternateSlotId.value = "";
        try {
          const days = await call(`/api/rejection-options?id=${encodeURIComponent(slot.booking_id)}`);
          if (rejection.open && rejectedSlot === slot) keepDisabled = !populateRejectionOptions(days);
        } catch {
          // Keep the original explanation if the list cannot be refreshed.
        }
      }
    } finally {
      release.disabled = false;
      submit.disabled = keepDisabled;
    }
  }
  rejectionForm.addEventListener("submit", event => {
    event.preventDefault();
    submitRejection(rejectionForm.elements.alternateSlotId.value);
  });
  $("#release-only").addEventListener("click", () => submitRejection());
  bookingForm.addEventListener("submit", async event => {
    event.preventDefault();
    const submit = bookingForm.querySelector('button:not([type="button"])');
    const back = $("#cancel-booking");
    let keepDisabled = false;
    submit.disabled = true;
    back.disabled = true;
    $("#booking-error").hidden = true;
    try {
      const form = Object.fromEntries(new FormData(bookingForm));
      const result = await call("/api/book", { ...form, slotId: selectedSlot.id });
      dialog.close();
      await refreshAfterAction(result.status === "confirmed" ? "Reserva confirmada." : "Reserva propuesta. Falta la confirmación de los demás.");
    } catch (error) {
      const target = $("#booking-error");
      target.textContent = error.message;
      target.hidden = false;
      if (["slot_taken", "slot_priority", "match_booked"].includes(error.code)) {
        keepDisabled = true;
        back.textContent = "Volver a la agenda";
        await refresh().catch(() => {});
      }
    } finally {
      submit.disabled = keepDisabled;
      back.disabled = false;
      if (keepDisabled && dialog.open) back.focus();
    }
  });

  if (!managedRequest) refresh().catch(error => {
    $("#loading").hidden = true;
    message(error.message, true);
  });
  return { refresh, clear };
}

if (typeof document !== "undefined" && document.getElementById("account")) mountReservations();
