const chile = { timeZone: "America/Santiago" };
const eventTime = new Intl.DateTimeFormat("es-CL", { ...chile, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23" });
const blockDay = new Intl.DateTimeFormat("es-CL", { ...chile, dateStyle: "medium" });
const blockTime = new Intl.DateTimeFormat("es-CL", { ...chile, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const actions = {
  book: "Reservó un bloque", hold: "Apartó un bloque provisional", cancel_booking: "Canceló una reserva",
  request_change: "Solicitó un cambio", counteroffer: "Envió una contrapropuesta", accept_change: "Aceptó el cambio",
  reject_alternative: "Rechazó una alternativa", keep_original: "Se mantuvo el horario original",
  accepted: "Aceptó el horario", rejected: "Rechazó el horario", availability: "Guardó su disponibilidad",
  attempt_failed: "Solicitud no aplicada", deadline_closed: "Cerró el partido por falta de acuerdo",
  agenda_update: "Actualizó la programación desde Telegram", result_proposed: "Propuso un resultado",
  result_corrected: "Sugirió un marcador corregido", result_confirmed: "Confirmó el resultado oficial"
};
const attempted = { book: "Reserva", cancel: "Cancelación", respond: "Respuesta al horario",
  answerChange: "Respuesta al cambio", availability: "Disponibilidad" };
const outcomes = { proposed: "Por confirmar", confirmed: "Confirmada", held: "Provisional", released: "Bloque liberado",
  changed: "Nuevo bloque confirmado", original_confirmed: "Horario original confirmado", recovery_open: "Recuperación abierta" };

function blockLabel({ court, startsAt, endsAt }) {
  const start = new Date(startsAt);
  return `${blockDay.format(start)} · ${blockTime.format(start)}–${blockTime.format(new Date(endsAt))} · ${court}`;
}

function eventRow(event) {
  const row = document.createElement("li");
  const title = document.createElement("strong");
  title.textContent = `${event.player} · ${actions[event.action] || event.action}`;
  const time = document.createElement("time");
  const when = new Date(event.recorded_at);
  time.dateTime = when.toISOString();
  time.textContent = `${eventTime.format(when)} · Hora de Chile · Folio ${event.id}`;
  row.append(title, time);
  const details = event.details;
  const lines = [
    outcomes[details.status],
    details.score && `Marcador · ${details.score.map(pair => pair.join("–")).join(" · ")}`,
    event.action === "deadline_closed" && `${(details.players || []).join(" / ")} · 0 puntos para cada jugador`,
    details.reason && `${attempted[details.attemptedAction] || "Solicitud"} · ${details.reason}`,
    details.dates && (details.dates.length ? `Fechas indicadas: ${details.dates.map(day => day.split("-").reverse().join("/")).join(", ")}`
      : "Quitó sus fechas disponibles"),
    details.requestedBlock && `Bloque elegido · ${blockLabel(details.requestedBlock)}`,
    ...event.bookings.map(booking => {
      const people = [...(booking.players || []), booking.guest || (booking.kind === "guest" && "Invitado")].filter(Boolean);
      const type = booking.id === details.answeredBookingId ? "Propuesta respondida" : booking.id === details.counterBookingId
        ? "Contrapropuesta" : booking.id === details.alternateBookingId ? "Propuesta" : booking.competition || "Amistoso";
      return [type, blockLabel(booking), people.join(" / ")].filter(Boolean).join(" · ");
    })
  ];
  for (const text of lines.filter(Boolean)) {
    const detail = document.createElement("p");
    detail.textContent = text;
    row.append(detail);
  }
  return row;
}

export function mountReservationsAudit(request) {
  const panel = document.getElementById("pilotAudit");
  const filter = document.getElementById("pilotAuditPlayer");
  const list = document.getElementById("pilotAuditEvents");
  const status = document.getElementById("pilotAuditStatus");
  const button = document.getElementById("pilotAuditMore");
  const refresh = document.getElementById("pilotAuditRefresh");
  let version = 0;
  let next = null;
  let loaded = false;

  async function load(before) {
    const current = ++version;
    const player = filter.value;
    button.hidden = true;
    status.hidden = false;
    status.textContent = "Cargando historial…";
    if (!before) {
      next = null;
      list.replaceChildren();
    }
    try {
      const data = await request({ player: player || null, before });
      if (current !== version || panel.hidden) return;
      filter.replaceChildren(new Option("Todos los jugadores", ""),
        ...data.players.map(member => new Option(member.name, member.id)));
      filter.value = player;
      list.append(...data.events.map(eventRow));
      next = data.next;
      loaded = true;
      status.textContent = list.childElementCount ? "" : "Aún no hay movimientos para mostrar.";
    } catch (error) {
      if (current !== version || panel.hidden) return;
      status.textContent = error.message;
    }
    status.hidden = !status.textContent;
    button.hidden = !next;
  }

  panel.addEventListener("toggle", () => {
    if (panel.open && !panel.hidden) load(null);
  });
  filter.addEventListener("change", () => load(null));
  refresh.addEventListener("click", () => load(null));
  button.addEventListener("click", () => load(next));
  return allowed => {
    if (allowed) {
      panel.hidden = false;
      return;
    }
    if (!panel.hidden || loaded) {
      version++;
      panel.open = false;
      list.replaceChildren();
      filter.replaceChildren(new Option("Todos los jugadores", ""));
      status.hidden = button.hidden = true;
      next = null;
      loaded = false;
    }
    panel.hidden = true;
  };
}
