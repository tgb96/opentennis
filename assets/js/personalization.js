(function initOpenTennisPersonalization(root, factory) {
  const model = typeof module !== "undefined" && module.exports
    ? require("./data-model.js")
    : root && root.OPEN_TENNIS_DATA;
  const events = typeof module !== "undefined" && module.exports
    ? require("./season-events.js")
    : root && root.OPEN_TENNIS_EVENTS;
  const clubEvents = typeof module !== "undefined" && module.exports
    ? require("./club-events.js")
    : root && root.OPEN_TENNIS_CLUB_EVENTS;
  const identities = typeof module !== "undefined" && module.exports
    ? require("./player-identities.js")
    : root && root.OPEN_TENNIS_IDENTITIES;
  const api = factory(model, events, clubEvents, identities);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.OPEN_TENNIS_PERSONAL = api;
})(typeof window !== "undefined" ? window : null, function createPersonalization(dataModel, seasonEvents, clubEvents, identities) {
  "use strict";

  const STORAGE_KEY = "openTennisPlayerV1";

  function pageUrl(fileName, pathname) {
    const currentPath = pathname !== undefined
      ? String(pathname || "")
      : (typeof location !== "undefined" ? location.pathname : "");
    const usesCleanRoutes = /^\/(?:app|partidos|tablas|resultados-2025|reglas|marcador)\/?$/.test(currentPath);
    return usesCleanRoutes ? "/" + String(fileName).replace(/\.html$/, "") : fileName;
  }

  function parseCsvLine(line) {
    const values = [];
    let value = "";
    let quoted = false;
    for (let index = 0; index < line.length; index++) {
      const character = line[index];
      if (character === '"' && line[index + 1] === '"') {
        value += '"';
        index++;
      } else if (character === '"') {
        quoted = !quoted;
      } else if (character === "," && !quoted) {
        values.push(value);
        value = "";
      } else {
        value += character;
      }
    }
    values.push(value);
    return values;
  }

  function parseCsv(csv) {
    return String(csv || "").trim().split(/\r?\n/).filter(Boolean).map(parseCsvLine);
  }

  function normalize(value) {
    return String(value || "").toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  }

  const PLAYER_NAME_ALIASES = Object.freeze({
    "m. jose valladares": "maria jose valladares",
    "m jose valladares": "maria jose valladares",
    "christian linares": "cristhian linares"
  });

  function playerNameKey(value) {
    if (identities && typeof identities.idForName === "function") return identities.idForName(value);
    const key = normalize(value);
    return PLAYER_NAME_ALIASES[key] || key;
  }

  function isPersonalPlayerSelectable(player) {
    return !(seasonEvents && typeof seasonEvents.withdrawalForPlayer === "function" && seasonEvents.withdrawalForPlayer(player));
  }

  function shortPlayerName(value) {
    const parts = String(value || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "";
    const first = normalize(parts[0]);
    return ["maria", "jose"].includes(first) && parts.length > 1
      ? `${parts[0]} ${parts[1]}`
      : parts[0];
  }

  function personalGivenName(value) {
    const parts = String(value || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "";
    return normalize(parts[0]) === "maria" && normalize(parts[1]) === "jose"
      ? `${parts[0]} ${parts[1]}`
      : parts[0];
  }

  function turnTimeLabel(value) {
    const text = String(value || "").trim();
    const parenthesized = text.match(/\(([^)]+)\)/);
    if (parenthesized) return parenthesized[1].trim();
    return /\d{1,2}:\d{2}/.test(text) ? text.replace(/^\d+\s*/, "").trim() : "";
  }

  function parseDate(value) {
    const match = String(value || "").match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    return match ? new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]), 12) : null;
  }

  function exactPairKey(player1, player2) {
    return normalize(player1) + "|" + normalize(player2);
  }

  function parseFixture(csv) {
    const rows = parseCsv(csv).slice(1);
    return rows.map(row => ({
      week: String(row[0] || "").trim(), court: String(row[1] || "").trim(),
      turn: String(row[2] || "").trim(), category: String(row[3] || "").trim(),
      player1: String(row[4] || "").trim(), player2: String(row[5] || "").trim(),
      date: String(row[6] || "").trim(), fixtureStatus: String(row[7] || "").trim(),
      notes: String(row[8] || "").trim(), matchId: String(row[9] || "").trim(),
      originalDate: String(row[10] || row[6] || "").trim(),
      scheduleType: String(row[13] || "oficial").trim(), round: String(row[14] || "").trim()
    })).filter(match => match.player1 && match.player2 && match.player1 !== "-" && match.player2 !== "-");
  }

  function parseRecords(csv) {
    return parseCsv(csv).slice(1).map((row, sourceIndex) => ({
      date: String(row[0] || "").trim(), player1: String(row[1] || "").trim(),
      player2: String(row[2] || "").trim(), pending: String(row[3] || "").trim(),
      notes: String(row[4] || "").trim(), winner: String(row[13] || "").trim(),
      loser: String(row[14] || "").trim(), resultType: String(row[15] || "").trim(),
      resultWeb: String(row[16] || "").trim(), pointsPlayer1: Number(row[17] || 0),
      pointsPlayer2: Number(row[18] || 0), matchId: String(row[22] || "").trim(), sourceIndex
    })).filter(record => record.player1 && record.player2);
  }

  function recordStatus(record) {
    if (!record) return "programado";
    if (record.resultWeb || record.winner) return "jugado";
    if (normalize(record.notes).includes("suspend")) return "suspendido";
    if (record.pending) return "por_coordinar";
    return "programado";
  }

  function fixtureStatus(match) {
    return dataModel ? dataModel.normalizeStatus(match.fixtureStatus || match.notes) : "programado";
  }

  function isExplicitReschedule(match) {
    return Boolean(
      match &&
      match.date &&
      normalize(match.scheduleType || "oficial") !== "oficial" &&
      fixtureStatus(match) === "programado"
    );
  }

  function resolvedStatus(match, record) {
    if (record && (record.resultWeb || record.winner)) return "jugado";
    if (isExplicitReschedule(match)) return "programado";
    if (record) return recordStatus(record);
    return fixtureStatus(match);
  }

  function joinMatches(fixture, records) {
    const byId = new Map();
    const byExactPair = new Map();
    const fixtureExactPairCount = new Map();

    fixture.forEach(match => {
      const key = exactPairKey(match.player1, match.player2);
      fixtureExactPairCount.set(key, (fixtureExactPairCount.get(key) || 0) + 1);
    });

    records.forEach(record => {
      if (record.matchId) byId.set(normalize(record.matchId), record);
      const key = exactPairKey(record.player1, record.player2);
      if (!byExactPair.has(key)) byExactPair.set(key, []);
      byExactPair.get(key).push(record);
    });

    return fixture.map(match => {
      const exactKey = exactPairKey(match.player1, match.player2);
      const candidates = byExactPair.get(exactKey) || [];
      const recordById = match.matchId ? byId.get(normalize(match.matchId)) : null;
      const legacyRecord = fixtureExactPairCount.get(exactKey) === 1 && candidates.length === 1
        ? candidates[0]
        : null;
      const record = recordById || legacyRecord;
      return Object.assign({}, match, { record, status: resolvedStatus(match, record) });
    });
  }

  function parseRankings(csv) {
    const rankings = [];
    let category = "";
    parseCsv(csv).forEach(row => {
      const first = String(row[0] || "").trim();
      const categoryMatch = first.match(/^CATEGORIA\s+([A-D])$/i);
      if (categoryMatch) { category = categoryMatch[1].toUpperCase(); return; }
      if (!/^\d+$/.test(first) || !row[1]) return;
      rankings.push({ category, position: Number(first), player: String(row[1]).trim(), points: Number(row[2] || 0), played: Number(row[3] || 0) });
    });
    return rankings;
  }

  function parseHistoricalResults(value) {
    if (!value) return null;
    if (typeof value === "object") return value;
    try { return JSON.parse(String(value)); } catch (error) { return null; }
  }

  function samePlayers(match, player, rival) {
    const pair = [
      playerNameKey(match && (match.player1 || match.jugador1)),
      playerNameKey(match && (match.player2 || match.jugador2))
    ].sort();
    const expected = [playerNameKey(player), playerNameKey(rival)].sort();
    return pair[0] === expected[0] && pair[1] === expected[1];
  }

  function scoreFromWebResult(result) {
    const match = String(result || "").match(/\d+\s*-\s*\d+(?:\s+\d+\s*-\s*\d+)*/);
    return match ? match[0].replace(/\s*-\s*/g, "-").replace(/\s+/g, ", ") : "Resultado registrado";
  }

  function calendarDate(value) {
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate(), 12);
  }

  function roundResultsWindow(now) {
    const today = calendarDate(now instanceof Date ? now : new Date(now));
    if (!today) return null;
    const day = today.getDay();
    const daysFromSaturday = day === 6 ? 0 : day === 0 ? 1 : day === 1 ? 2 : day === 2 ? 3 : null;
    if (daysFromSaturday === null) return null;
    const start = new Date(today);
    start.setDate(start.getDate() - daysFromSaturday);
    const resultsEnd = new Date(start);
    resultsEnd.setDate(resultsEnd.getDate() + 2);
    const expires = new Date(start);
    expires.setDate(expires.getDate() + 3);
    return { start, resultsEnd, expires };
  }

  function roundResults(matches, now) {
    const windowRange = roundResultsWindow(now);
    if (!windowRange) return [];
    return (matches || []).filter(match => {
      const record = match && match.record;
      const playedDate = parseDate(record && record.date);
      return Boolean(
        record && record.winner && record.loser && playedDate &&
        playedDate >= windowRange.start && playedDate <= windowRange.resultsEnd
      );
    }).sort((first, second) => {
      const dateDifference = parseDate(first.record.date) - parseDate(second.record.date);
      return dateDifference || Number(first.record.sourceIndex || 0) - Number(second.record.sourceIndex || 0);
    });
  }

  function roundResultScore(record) {
    const description = `${record && record.resultType || ""} ${record && record.resultWeb || ""}`;
    if (/w\s*\/\s*o/i.test(description)) return "W/O";
    return scoreFromWebResult(record && record.resultWeb).replace(/,\s*/g, " · ");
  }

  function roundResultsCardHtml(matches, now) {
    const results = roundResults(matches, now);
    if (!results.length) return "";
    return `<section class="round-results-card" aria-labelledby="roundResultsTitle">
      <h2 id="roundResultsTitle">Resultados de la fecha</h2>
      <ul class="round-results-list">
        ${results.map(match => `<li class="round-result-row">
          <span class="round-result-category" aria-label="Categoría ${escapeHtml(match.category || "")}">${escapeHtml(match.category || "—")}</span>
          <span class="round-result-copy"><strong>${escapeHtml(match.record.winner)}</strong> venció a ${escapeHtml(match.record.loser)}</span>
          <strong class="round-result-score">${escapeHtml(roundResultScore(match.record))}</strong>
        </li>`).join("")}
      </ul>
    </section>`;
  }

  function weeklyScheduleGroups(slots) {
    const groups = [];
    (slots || []).forEach(slot => {
      const start = slot.start || "—";
      const end = slot.end || "";
      const key = `${start}|${end}`;
      let group = groups.find(item => item.key === key);
      if (!group) {
        group = { key, start, end, slots: [] };
        groups.push(group);
      }
      group.slots.push(slot);
    });
    groups.forEach(group => group.slots.sort((first, second) =>
      Number(first.court || 99) - Number(second.court || 99)
    ));
    return groups;
  }

  function weeklyScheduleCardHtml(payload) {
    if (!payload || payload.active !== true || !Array.isArray(payload.cards) || !payload.cards.length) return "";
    return payload.cards.map((card, cardIndex) => `<section class="weekly-schedule-card" aria-labelledby="weeklyScheduleTitle${cardIndex}">
      <div class="weekly-schedule-heading">
        <div>
          <span>Semana ${escapeHtml(payload.week || "—")}</span>
          <h2 id="weeklyScheduleTitle${cardIndex}">Programación</h2>
        </div>
      </div>
      ${(card.days || [{ label: "", date: card.date || "", slots: card.slots || [] }]).map(day => `<div class="weekly-schedule-day">
        <h3><span>${escapeHtml(day.label || "Programación")}</span></h3>
        <ul class="weekly-schedule-list">
          ${weeklyScheduleGroups(day.slots).map(group => `<li class="weekly-schedule-time-group">
            <time class="weekly-schedule-time">${escapeHtml(group.start)}</time>
            <div class="weekly-schedule-group-matches">
              ${group.slots.map(slot => `<div class="weekly-schedule-court-row weekly-schedule-court-${escapeHtml(slot.court || "unknown")} weekly-schedule-${escapeHtml(slot.type || "amistoso")}">
                <span class="weekly-schedule-court-badge" aria-label="Cancha ${escapeHtml(slot.court || "—")}">C${escapeHtml(slot.court || "—")}</span>
                <span class="weekly-schedule-match">${escapeHtml(slot.label || "Sin asignar")}</span>
                ${slot.category ? `<span class="weekly-schedule-category">${escapeHtml(slot.category)}</span>` : ""}
              </div>`).join("")}
            </div>
          </li>`).join("")}
        </ul>
      </div>`).join("")}
    </section>`).join("");
  }

  function historicalWinner(match) {
    const sets = [match && match.s1, match && match.s2, match && match.stb].filter(set => Array.isArray(set) && set.length >= 2);
    let player1Sets = 0;
    let player2Sets = 0;
    sets.forEach(set => {
      if (Number(set[0]) > Number(set[1])) player1Sets++;
      else if (Number(set[1]) > Number(set[0])) player2Sets++;
    });
    return player1Sets > player2Sets
      ? (match.player1 || match.jugador1)
      : (match.player2 || match.jugador2);
  }

  function historicalScore(match, winner) {
    const winnerIsPlayer1 = playerNameKey(winner) === playerNameKey(match && (match.player1 || match.jugador1));
    return [match && match.s1, match && match.s2, match && match.stb]
      .filter(set => Array.isArray(set) && set.length >= 2)
      .map(set => winnerIsPlayer1 ? `${set[0]}-${set[1]}` : `${set[1]}-${set[0]}`)
      .join(", ");
  }

  function tournamentEncountersForPlayers(clubEventData, player, rival) {
    const events = clubEventData && Array.isArray(clubEventData.events) ? clubEventData.events : [];
    return events.flatMap(event => {
      if (event.type !== "tournament" || event.countsForH2H !== true || !Array.isArray(event.rounds)) return [];
      return event.rounds.flatMap(round => (round.matches || [])
        .filter(match => samePlayers(match, player, rival) && match.winner && match.score)
        .map(match => ({
          season: String((match.date || event.eventDate || "").match(/\d{4}/)?.[0] || "2026"),
          date: match.date || "",
          winner: match.winner,
          score: match.score,
          competitionType: "tournament",
          competitionLabel: event.h2hLabel || event.shortTitle || event.title || "Torneo"
        })));
    });
  }

  function headToHeadSummary(player, rival, matches, historicalData, eventSource, clubEventData) {
    if (!player || !rival) return { total: 0, playerWins: 0, rivalWins: 0, encounters: [], last: null };

    const encounters = [];
    const historical = parseHistoricalResults(historicalData);
    if (historical && historical.categorias) {
      Object.values(historical.categorias).flat().forEach(match => {
        if (!samePlayers(match, player, rival)) return;
        const winner = historicalWinner(match);
        encounters.push({
          season: String(historical.temporada || "2025"),
          date: match.fecha || match.date || "",
          winner,
          score: historicalScore(match, winner),
          retirement: String(match.estado || "").toLowerCase() === "retiro",
          competitionType: "ladder",
          competitionLabel: `Escalerilla ${String(historical.temporada || "2025")}`
        });
      });
    }

    (matches || []).forEach(match => {
      if (match.status !== "jugado" || !match.record || !samePlayers(match, player, rival)) return;
      encounters.push({
        season: String(match.season || "2026"),
        date: match.record.date || "",
        winner: match.record.winner,
        score: scoreFromWebResult(match.record.resultWeb),
        competitionType: "ladder",
        competitionLabel: `Escalerilla ${String(match.season || "2026")}`
      });
    });

    tournamentEncountersForPlayers(clubEventData, player, rival).forEach(encounter => encounters.push(encounter));

    if (eventSource) {
      eventSource.archivedForPlayers(player, rival).forEach(match => {
        encounters.push({
          season: "2026",
          date: match.date,
          winner: match.winner,
          score: match.score,
          classification: false,
          note: "Resultado jugado, sin efecto clasificatorio",
          competitionType: "ladder",
          competitionLabel: "Escalerilla 2026"
        });
      });
    }

    encounters.sort((first, second) => {
      const firstDate = parseDate(first.date);
      const secondDate = parseDate(second.date);
      const firstOrder = firstDate ? firstDate.getTime() : Number(first.season || 0);
      const secondOrder = secondDate ? secondDate.getTime() : Number(second.season || 0);
      return firstOrder - secondOrder;
    });

    const playerKey = playerNameKey(player);
    const rivalKey = playerNameKey(rival);
    const playerWins = encounters.filter(encounter => encounter.classification !== false && playerNameKey(encounter.winner) === playerKey).length;
    const rivalWins = encounters.filter(encounter => encounter.classification !== false && playerNameKey(encounter.winner) === rivalKey).length;
    return {
      total: encounters.length,
      playerWins,
      rivalWins,
      encounters,
      last: encounters.length ? encounters[encounters.length - 1] : null
    };
  }

  function allKnownPlayers(currentPlayers, historicalData, clubEventData) {
    const playersByKey = new Map();
    (currentPlayers || []).forEach(player => {
      if (playerNameKey(player)) playersByKey.set(playerNameKey(player), String(player).trim());
    });

    const historical = parseHistoricalResults(historicalData);
    if (historical && historical.categorias) {
      Object.values(historical.categorias).flat().forEach(match => {
        [match && (match.player1 || match.jugador1), match && (match.player2 || match.jugador2)].forEach(player => {
          const key = playerNameKey(player);
          if (key && !playersByKey.has(key)) playersByKey.set(key, String(player).trim());
        });
      });
    }

    const clubEventList = clubEventData && Array.isArray(clubEventData.events) ? clubEventData.events : [];
    clubEventList.forEach(event => {
      if (event.type !== "tournament" || event.countsForH2H !== true) return;
      (event.rounds || []).flatMap(round => round.matches || []).forEach(match => {
        [match.player1, match.player2].forEach(player => {
          const key = playerNameKey(player);
          if (key && !playersByKey.has(key)) playersByKey.set(key, String(player).trim());
        });
      });
    });

    return Array.from(playersByKey.values()).sort((first, second) => first.localeCompare(second, "es"));
  }

  function playerSummary(player, matches, rankings, now) {
    const key = normalize(player);
    const mine = matches.filter(match => normalize(match.player1) === key || normalize(match.player2) === key);
    const today = new Date(now || new Date());
    today.setHours(0, 0, 0, 0);
    const upcoming = mine.filter(match => match.status === "programado" && parseDate(match.date) && parseDate(match.date) >= today)
      .sort((a, b) => parseDate(a.date) - parseDate(b.date))[0] || null;
    const pending = mine.filter(match => {
      if (!["por_coordinar", "suspendido"].includes(match.status)) return false;
      const scheduledDate = parseDate(match.date || match.originalDate);
      return Boolean(scheduledDate && scheduledDate < today);
    });
    const recentResults = mine.filter(match => match.status === "jugado" && match.record && parseDate(match.record.date))
      .sort((a, b) => parseDate(b.record.date) - parseDate(a.record.date));
    const recent = recentResults[0] || null;
    const ranking = rankings.find(row => normalize(row.player) === key) || null;
    const category = ranking ? ranking.category : (mine.find(match => match.category) || {}).category || "";
    const categoryRanking = rankings
      .filter(row => row.category === category)
      .sort((a, b) => a.position - b.position);
    const decidedResults = recentResults.filter(match => match.record && match.record.winner);
    const wins = decidedResults.filter(match => normalize(match.record.winner) === key).length;
    const losses = decidedResults.filter(match => normalize(match.record.loser) === key || normalize(match.record.winner) !== key).length;
    const played = ranking ? ranking.played : decidedResults.length;
    const zone = playerZone(category, ranking && ranking.position, categoryRanking.length);
    return {
      upcoming, pending, recent, recentResults: recentResults.slice(0, 3), ranking,
      category, categoryRanking, categoryTotal: categoryRanking.length, total: mine.length, played, wins, losses, zone
    };
  }

  function playerZone(category, position, total) {
    const cat = String(category || "").toUpperCase();
    const place = Number(position);
    const players = Number(total);
    if (!place || !players) return { text: "Sin zona definida", className: "zone-neutral", icon: "•" };

    if (cat === "A") {
      if (place === 1) return { text: "Líder actual", className: "zone-leader", icon: "👑" };
      if (place === players - 2) return { text: "Repechaje descenso", className: "zone-playoff", icon: "↔" };
      if (place >= players - 1) return { text: "Descenso directo", className: "zone-relegation", icon: "↓" };
    }
    if (cat === "B") {
      if (place <= 2) return { text: "Ascenso directo", className: "zone-promotion", icon: "↑" };
      if (place === 3) return { text: "Repechaje a A", className: "zone-playoff", icon: "↔" };
      if (place === players - 2) return { text: "Repechaje descenso", className: "zone-playoff", icon: "↔" };
      if (place >= players - 1) return { text: "Descenso directo", className: "zone-relegation", icon: "↓" };
    }
    if (cat === "C") {
      if (place <= 2) return { text: "Ascenso directo", className: "zone-promotion", icon: "↑" };
      if (place === 3) return { text: "Repechaje a B", className: "zone-playoff", icon: "↔" };
    }
    if (cat === "D" && place === 1) return { text: "Líder actual", className: "zone-leader", icon: "👑" };
    return { text: "Zona media", className: "zone-neutral", icon: "•" };
  }

  function opponent(match, player) {
    return normalize(match.player1) === normalize(player) ? match.player2 : match.player1;
  }

  function markerUrl(match, pathname) {
    const markerPage = pageUrl("marcador.html", pathname);
    if (!match) return markerPage;
    const params = new URLSearchParams({ categoria: match.category, j1: match.player1, j2: match.player2, partido: match.matchId || "" });
    return markerPage + "?" + params.toString();
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function headToHeadHtml(player, rival, summary) {
    if (!summary) {
      return `<div class="next-h2h is-loading"><span>Historial entre ustedes</span><p>Cargando historial…</p></div>`;
    }
    if (!summary.total) {
      return `<div class="next-h2h"><span>Historial frente a ${escapeHtml(rival)}</span><p>Será el primer enfrentamiento registrado entre ustedes.</p></div>`;
    }
    const encounters = (summary.encounters || (summary.last ? [summary.last] : [])).slice().reverse();
    return `<div class="next-h2h">
      <span>Historial frente a ${escapeHtml(rival)}</span>
      <div class="next-h2h-score">
        <strong>${escapeHtml(player)} <b>${summary.playerWins}</b></strong>
        <i>—</i>
        <strong><b>${summary.rivalWins}</b> ${escapeHtml(rival)}</strong>
      </div>
      ${headToHeadCompetitionGroupsHtml(player, rival, encounters, "next")}
    </div>`;
  }

  function encounterResultHtml(player, rival, encounter) {
    const dateLabel = encounter.date || encounter.season;
    const winner = playerNameKey(encounter.winner) === playerNameKey(player)
      ? shortPlayerName(player)
      : (playerNameKey(encounter.winner) === playerNameKey(rival) ? shortPlayerName(rival) : shortPlayerName(encounter.winner));
    const retirementLabel = encounter.retirement ? " (retiro)" : "";
    const note = encounter.note ? `<small>${escapeHtml(encounter.note)}</small>` : "";
    return `<li><time>${escapeHtml(dateLabel)}</time><span>Ganó ${escapeHtml(winner)} ${escapeHtml(encounter.score)}${retirementLabel}${note}</span></li>`;
  }

  function headToHeadCompetitionGroupsHtml(player, rival, encounters, variant) {
    const groups = [];
    encounters.forEach(encounter => {
      const label = encounter.competitionLabel || `Escalerilla ${encounter.season || ""}`.trim();
      const key = `${encounter.competitionType || "ladder"}|${label}`;
      let group = groups.find(item => item.key === key);
      if (!group) {
        group = { key, label, type: encounter.competitionType || "ladder", encounters: [] };
        groups.push(group);
      }
      group.encounters.push(encounter);
    });
    const prefix = variant === "next" ? "next-h2h" : "h2h-explorer";
    return `<div class="${prefix}-competitions">${groups.map(group => `
      <section class="h2h-competition-group is-${escapeHtml(group.type)}">
        <h4>${group.type === "tournament" ? '<span aria-hidden="true">🏆</span>' : ""}${escapeHtml(group.label)}</h4>
        <ol class="${prefix}-matches" aria-label="${escapeHtml(group.label)}">
          ${group.encounters.map(encounter => encounterResultHtml(player, rival, encounter)).join("")}
        </ol>
      </section>`).join("")}</div>`;
  }

  function headToHeadExplorerHtml(player, rival, summary) {
    if (!rival) {
      return '<p class="h2h-explorer-empty">No hay otro socio disponible para comparar.</p>';
    }
    if (!summary) {
      return '<p class="h2h-explorer-empty">Cargando encuentros anteriores…</p>';
    }
    if (!summary.total) {
      return `<div class="h2h-explorer-score">
        <strong>${escapeHtml(shortPlayerName(player))} <b>0</b></strong><i>—</i><strong><b>0</b> ${escapeHtml(shortPlayerName(rival))}</strong>
      </div><p class="h2h-explorer-empty">No hay enfrentamientos registrados entre ambos.</p>`;
    }

    const encounters = summary.encounters.slice().reverse();
    return `<div class="h2h-explorer-score">
      <strong>${escapeHtml(shortPlayerName(player))} <b>${summary.playerWins}</b></strong>
      <i>—</i>
      <strong><b>${summary.rivalWins}</b> ${escapeHtml(shortPlayerName(rival))}</strong>
    </div>
    ${headToHeadCompetitionGroupsHtml(player, rival, encounters, "explorer")}`;
  }

  function recentResultHtml(match, player) {
    const rival = opponent(match, player);
    const winner = normalize(match.record && match.record.winner);
    const playerKey = normalize(player);
    const isNeutral = !winner;
    const won = winner === playerKey;
    const outcome = isNeutral ? "—" : (won ? "G" : "P");
    const outcomeText = isNeutral ? "Sin ganador" : (won ? "Ganó" : "Perdió");
    const score = normalize(match.record && match.record.resultType).includes("w/o")
      ? (match.record.resultWeb || "W/O")
      : scoreFromWebResult(match.record && match.record.resultWeb);
    return `<li class="recent-result ${isNeutral ? "is-neutral" : (won ? "is-win" : "is-loss")}">
      <strong aria-label="${outcomeText}">${outcome}</strong>
      <div><span>vs ${escapeHtml(rival)}</span><small>${escapeHtml(match.record.date)} · ${escapeHtml(score)}</small></div>
    </li>`;
  }

  function adminAccessHtml(player) {
    if (playerNameKey(player) !== playerNameKey("Tomás Gómez")) return "";
    return `<section class="home-info-card home-admin-card" aria-labelledby="adminHomeTitle">
      <div class="home-card-heading"><div>
        <span class="home-card-kicker">Acceso privado</span>
        <h3 id="adminHomeTitle">Gestión del club</h3>
      </div></div>
      <p>Ingresa con tu cuenta de Google autorizada para administrar el torneo.</p>
      <div class="personal-actions">
        <a href="https://script.google.com/macros/s/AKfycbwl36ghljLigbxZ8u4wc8V4AA03uVCirF5nXUd-6XgJWvwEe5Jxe3TDak7RMq1ecwwo5Q/exec" target="_blank" rel="noopener noreferrer">Administrador</a>
      </div>
    </section>`;
  }

  function rulesShortcutHtml() {
    return `<a class="home-rules-shortcut home-rules-in-profile" href="${pageUrl("reglas.html")}" aria-label="Abrir Reglamento de la Escalerilla 2026">
      <span class="home-rules-icon" aria-hidden="true">📘</span>
      <span><small>Documento oficial</small><strong>Reglamento de la Escalerilla 2026</strong></span>
      <span class="home-rules-arrow" aria-hidden="true">›</span>
    </a>`;
  }

  async function boot() {
    if (typeof document === "undefined" || !document.getElementById("myOpenTennis")) return;
    const config = window.OPEN_TENNIS_CONFIG;
    const section = document.getElementById("myOpenTennis");
    const select = document.getElementById("myPlayerSelect");
    const content = document.getElementById("myOpenTennisContent");
    const roundResultsContainer = document.getElementById("roundResultsCard");
    try {
      let historicalData = null;
      let historicalReady = false;
      let clubEventData = null;
      let clubEventReady = false;
      const historicalPromise = (window.OPEN_TENNIS_CACHE
        ? window.OPEN_TENNIS_CACHE.getText("data/resultados-2025.json")
        : fetch("data/resultados-2025.json").then(response => response.ok ? response.text() : ""))
        .then(text => text ? JSON.parse(text) : null)
        .catch(() => null);
      const clubEventPromise = (window.OPEN_TENNIS_CACHE
        ? window.OPEN_TENNIS_CACHE.getText("data/actividades-2026.json?v=7")
        : fetch("data/actividades-2026.json?v=7").then(response => response.ok ? response.text() : ""))
        .then(text => text ? JSON.parse(text) : { events: [] })
        .catch(() => ({ events: [] }));
      let weeklySchedule = null;
      let weeklyRequest;
      function loadWeeklySchedule() {
        if (!config.WEEKLY_SCHEDULE_URL) return Promise.resolve(null);
        if (weeklyRequest) return weeklyRequest;
        const separator = config.WEEKLY_SCHEDULE_URL.includes("?") ? "&" : "?";
        weeklyRequest = fetch(`${config.WEEKLY_SCHEDULE_URL}${separator}t=${Date.now()}`, { cache: "no-store" })
          .then(response => response.ok ? response.json() : null)
          .catch(() => null)
          .finally(() => { weeklyRequest = null; });
        return weeklyRequest;
      }
      const firstWeeklySchedule = loadWeeklySchedule();
      const dataUrls = [config.FIXTURE_URL, config.REGISTRO_URL, config.RANKINGS_URL];
      const cachedData = window.OPEN_TENNIS_CACHE ? await window.OPEN_TENNIS_CACHE.loadMany(dataUrls) : null;
      const texts = cachedData?.texts ?? await Promise.all(dataUrls.map(async url => {
          const response = await fetch(url);
          if (!response.ok) throw new Error("No se pudieron cargar los datos");
          return response.text();
        }));
      let matches;
      let rankings;
      function readSeason([fixture, records, standings]) {
        const joinedMatches = joinMatches(parseFixture(fixture), parseRecords(records));
        const parsedRankings = parseRankings(standings);
        matches = seasonEvents ? seasonEvents.applyToPersonalMatches(joinedMatches) : joinedMatches;
        rankings = seasonEvents ? seasonEvents.applyToRankings(parsedRankings) : parsedRankings;
      }
      readSeason(texts);
      const renderLiveCards = () => {
        if (roundResultsContainer) {
          roundResultsContainer.innerHTML = weeklyScheduleCardHtml(weeklySchedule) + roundResultsCardHtml(matches, new Date());
        }
      };
      function showWeeklySchedule(payload) {
        weeklySchedule = payload;
        renderLiveCards();
      }
      renderLiveCards();
      firstWeeklySchedule.then(showWeeklySchedule);
      window.setInterval(() => loadWeeklySchedule().then(showWeeklySchedule), 60000);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) loadWeeklySchedule().then(showWeeklySchedule);
      });
      let players = [];
      function renderPlayerOptions(saved) {
        players = Array.from(new Set(matches.flatMap(match => [match.player1, match.player2])))
          .filter(isPersonalPlayerSelectable)
          .sort((a, b) => a.localeCompare(b, "es"));
        if (select.options.length !== players.length + 1 || select.options[0].disabled ||
            players.some((player, index) => select.options[index + 1].value !== player)) {
          select.replaceChildren(new Option("Elige tu nombre", ""), ...players.map(player => new Option(player, player)));
        }
        select.value = players.includes(saved) ? saved : "";
      }
      let selectedHeadToHeadRival = "";

      function clubEventView(player) {
        return clubEvents && clubEventReady
          ? clubEvents.renderHome(clubEventData, player, new Date())
          : { featuredHtml: "", dialogHtml: "" };
      }

      function render(player) {
        const eventView = clubEventView(player);
        if (!player) {
          content.innerHTML = `${eventView.featuredHtml}<p class="personal-empty">Elige tu nombre una sola vez para ver tu próximo rival, posición y pendientes.</p>${rulesShortcutHtml()}${eventView.dialogHtml}`;
          return;
        }
        localStorage.setItem(STORAGE_KEY, player);
        const summary = playerSummary(player, matches, rankings, new Date());
        const next = summary.upcoming;
        const nextRival = next ? opponent(next, player) : "";
        const headToHead = next ? (historicalReady && clubEventReady ? headToHeadSummary(player, nextRival, matches, historicalData, seasonEvents, clubEventData) : null) : null;
        const playerParam = encodeURIComponent(player);
        const matchesPage = pageUrl("partidos.html");
        const withdrawal = seasonEvents ? seasonEvents.withdrawalForPlayer(player) : null;
        const withdrawalHtml = withdrawal ? `
          <section class="home-info-card home-withdrawal-card" aria-label="Situación de la temporada">
            <span class="home-card-kicker">Situación de la temporada</span>
            <h3>${escapeHtml(withdrawal.label)}</h3>
            <p>${escapeHtml(withdrawal.publicMessage)} Por resolución de la directiva, todos sus partidos se computan como W/O para sus rivales; los resultados jugados siguen visibles solo como antecedente.</p>
          </section>` : "";
        const seasonHtml = `
          <section class="home-info-card season-card" aria-labelledby="seasonHomeTitle">
            <div class="home-card-heading season-heading">
              <div>
                <span class="home-card-kicker">Tu temporada 2026</span>
                <h3 id="seasonHomeTitle">Resumen personal</h3>
              </div>
              <span class="player-zone ${escapeHtml(summary.zone.className)}">${escapeHtml(summary.zone.icon)} ${escapeHtml(summary.zone.text)}</span>
            </div>
            <div class="season-metrics season-metrics-expanded">
              <div><span>Categoría</span><strong>${summary.category ? escapeHtml(summary.category) : "—"}</strong></div>
              <div><span>Posición</span><strong>${summary.ranking ? summary.ranking.position + " de " + summary.categoryTotal : "—"}</strong></div>
              <div><span>Jugados / total</span><strong>${summary.played} / ${summary.total}</strong></div>
              <div><span>Récord</span><strong>${summary.wins}-${summary.losses}</strong></div>
            </div>
            <div class="recent-results-block">
              <span class="recent-results-title">Últimos tres resultados</span>
              ${summary.recentResults.length
                ? `<ul class="recent-results-list">${summary.recentResults.map(match => recentResultHtml(match, player)).join("")}</ul>`
                : `<p class="recent-results-empty">Aún no tienes resultados registrados esta temporada.</p>`}
            </div>
          </section>`;
        const pendingHtml = summary.pending.length ? `
          <section class="home-info-card pending-card" aria-labelledby="pendingHomeTitle">
            <div class="home-card-heading pending-card-heading">
              <h3 id="pendingHomeTitle">Partidos pendientes</h3>
              <strong class="home-count">${summary.pending.length}</strong>
            </div>
            <ul class="pending-match-list">
              ${summary.pending.map(match => `
                <li>
                  <div><span>vs</span> <strong>${escapeHtml(opponent(match, player))}</strong></div>
                  <small>Semana ${escapeHtml(match.week || "—")}${match.date || match.originalDate ? ` · ${escapeHtml(match.date || match.originalDate)}` : ""}</small>
                </li>`).join("")}
            </ul>
            <a class="home-card-link" href="${matchesPage}?jugador=${playerParam}&vista=pending">Ver partidos pendientes</a>
          </section>` : `
          <section class="home-info-card pending-card pending-clear">
            <span class="home-card-kicker">Coordinación al día</span>
            <h3>No tienes partidos pendientes</h3>
          </section>`;
        const rivals = allKnownPlayers(players, historicalData, clubEventData)
          .filter(rival => playerNameKey(rival) !== playerNameKey(player));
        if (!rivals.some(rival => playerNameKey(rival) === playerNameKey(selectedHeadToHeadRival))) {
          selectedHeadToHeadRival = rivals.find(rival => playerNameKey(rival) === playerNameKey(nextRival)) || rivals[0] || "";
        }
        const explorerSummary = selectedHeadToHeadRival && historicalReady && clubEventReady
          ? headToHeadSummary(player, selectedHeadToHeadRival, matches, historicalData, seasonEvents, clubEventData)
          : null;
        const headToHeadExplorer = `
          <section class="home-info-card head-to-head-card" aria-labelledby="headToHeadHomeTitle">
            <div class="home-card-heading head-to-head-heading">
              <div>
                <span class="home-card-kicker">Historial 2025–2026</span>
                <h3 id="headToHeadHomeTitle">Cara a Cara</h3>
              </div>
              <label class="h2h-rival-label">Comparar con
                <select id="headToHeadRivalSelect">
                  ${rivals.map(rival => `<option value="${escapeHtml(rival)}"${playerNameKey(rival) === playerNameKey(selectedHeadToHeadRival) ? " selected" : ""}>${escapeHtml(rival)}</option>`).join("")}
                </select>
              </label>
            </div>
            <div id="headToHeadExplorerResult" class="h2h-explorer-result" aria-live="polite">
              ${headToHeadExplorerHtml(player, selectedHeadToHeadRival, explorerSummary)}
            </div>
          </section>`;
        content.innerHTML = `
          ${seasonHtml}
          ${eventView.featuredHtml}
          <div class="home-desktop-secondary">
            <article class="next-match-card">
              <span class="personal-kicker">${next ? "Tu próximo partido" : "Tu calendario"}</span>
              <h2>${next ? escapeHtml(personalGivenName(player)) + " vs " + escapeHtml(nextRival) : "No hay una próxima fecha confirmada"}</h2>
              <p>${next ? `Semana ${escapeHtml(next.week)} · ${escapeHtml(next.date)} · Cancha ${escapeHtml(next.court)}${turnTimeLabel(next.turn) ? ` · ${escapeHtml(turnTimeLabel(next.turn))}` : ""}` : "Puedes revisar tus partidos pendientes."}</p>
              ${next ? headToHeadHtml(player, nextRival, headToHead) : ""}
              <div class="personal-actions">
                <a href="${matchesPage}?jugador=${playerParam}&vista=mine">Ver mis partidos</a>
              </div>
            </article>
            ${pendingHtml}
            ${withdrawalHtml}
            ${headToHeadExplorer}
          </div>
          <div class="home-personal-grid home-personal-flow">
            ${rulesShortcutHtml()}
            ${adminAccessHtml(player)}
          </div>
          ${eventView.dialogHtml}`;

        const rivalSelect = document.getElementById("headToHeadRivalSelect");
        const explorerResult = document.getElementById("headToHeadExplorerResult");
        if (rivalSelect && explorerResult) {
          rivalSelect.addEventListener("change", () => {
            selectedHeadToHeadRival = rivalSelect.value;
            const selectedSummary = historicalReady && clubEventReady
              ? headToHeadSummary(player, selectedHeadToHeadRival, matches, historicalData, seasonEvents, clubEventData)
              : null;
            explorerResult.innerHTML = headToHeadExplorerHtml(player, selectedHeadToHeadRival, selectedSummary);
          });
        }
      }

      content.addEventListener("click", event => {
        const openButton = event.target.closest("[data-club-event-open]");
        if (openButton) {
          const eventId = openButton.getAttribute("data-club-event-open");
          const dialog = Array.from(content.querySelectorAll("[data-club-event-dialog]"))
            .find(item => item.getAttribute("data-club-event-dialog") === eventId);
          if (dialog && typeof dialog.showModal === "function") dialog.showModal();
          return;
        }

        const closeButton = event.target.closest("[data-club-event-close]");
        if (closeButton) {
          const dialog = closeButton.closest("dialog");
          if (dialog) dialog.close();
          return;
        }

        const calendarButton = event.target.closest("[data-club-event-calendar]");
        if (calendarButton && clubEvents && clubEventData) {
          const eventId = calendarButton.getAttribute("data-club-event-calendar");
          const clubEvent = (clubEventData.events || []).find(item => item.id === eventId);
          if (!clubEvent) return;
          const blob = new Blob([clubEvents.calendarText(clubEvent)], { type: "text/calendar;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `${eventId}.ics`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          return;
        }

        if (event.target.matches("dialog.club-event-dialog")) event.target.close();
      });

      select.addEventListener("change", () => render(select.value));
      const saved = localStorage.getItem(STORAGE_KEY) || "";
      if (saved && !isPersonalPlayerSelectable(saved)) localStorage.removeItem(STORAGE_KEY);
      renderPlayerOptions(saved);
      render(select.value);
      section.classList.remove("loading");
      cachedData?.refresh.then(fresh => {
        if (!fresh?.changed) return;
        readSeason(fresh.texts);
        renderPlayerOptions(select.value);
        render(select.value);
        renderLiveCards();
      }).catch(() => {});

      historicalPromise.then(data => {
        historicalData = data;
        historicalReady = true;
        if (select.value) render(select.value);
      });
      clubEventPromise.then(data => {
        clubEventData = data;
        clubEventReady = true;
        render(select.value);
      });
    } catch (error) {
      content.innerHTML = '<p class="personal-empty">No pudimos cargar tus datos. Intenta nuevamente en unos minutos.</p>';
    }
  }

  if (typeof window !== "undefined") window.addEventListener("DOMContentLoaded", boot);
  return { parseCsv, parseFixture, parseRecords, parseRankings, parseHistoricalResults, joinMatches, playerSummary, playerZone, headToHeadSummary, headToHeadHtml, headToHeadExplorerHtml, allKnownPlayers, shortPlayerName, personalGivenName, turnTimeLabel, playerNameKey, isPersonalPlayerSelectable, adminAccessHtml, markerUrl, pageUrl, roundResultsWindow, roundResults, roundResultsCardHtml, weeklyScheduleCardHtml, STORAGE_KEY };
});
