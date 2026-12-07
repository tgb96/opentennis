(function initSeasonEvents(root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.OPEN_TENNIS_EVENTS = api;
})(typeof window !== "undefined" ? window : null, function createSeasonEvents() {
  "use strict";

  const WITHDRAWALS = Object.freeze([
    Object.freeze({
      player: "Felipe Reyes",
      category: "A",
      date: "29/10/2026",
      label: "Renunció al club",
      reason: "renuncia al club",
      publicMessage: "Felipe renunció al club el 29/10/2026.",
      matchIds: Object.freeze([
        "2026-s1-a-felipe-reyes-jose-astete",
        "2026-s2-a-claudio-aedo-felipe-reyes",
        "2026-s5-a-angelo-basualto-felipe-reyes",
        "2026-s8-a-felipe-reyes-luis-flores",
        "2026-s9-a-felipe-reyes-tomas-gomez",
        "2026-s11-a-felipe-reyes-marcelo-lopez",
        "2026-s12-a-diego-fossa-felipe-reyes",
        "2026-s15-a-felipe-reyes-nicolas-collao"
      ]),
      pendingMatchIds: Object.freeze([
        "2026-s1-a-felipe-reyes-jose-astete",
        "2026-s2-a-claudio-aedo-felipe-reyes",
        "2026-s5-a-angelo-basualto-felipe-reyes",
        "2026-s12-a-diego-fossa-felipe-reyes",
        "2026-s15-a-felipe-reyes-nicolas-collao"
      ]),
      playedOpponents: Object.freeze(["Luis Flores", "Tomás Gómez", "Marcelo López"]),
      pointAdjustments: Object.freeze({
        "José Astete": 3, "Claudio Aedo": 3, "Angelo Basualto": 3, "Luis Flores": 3,
        "Tomás Gómez": 3, "Marcelo López": 3, "Diego Fossa": 3, "Nicolás Collao": 3
      }),
      archived: Object.freeze([
        { matchId: "2026-s8-a-felipe-reyes-luis-flores", date: "11/07/2026", player1: "Felipe Reyes", player2: "Luis Flores", winner: "Felipe Reyes", score: "6-1, 6-1" },
        { matchId: "2026-s9-a-felipe-reyes-tomas-gomez", date: "17/10/2026", player1: "Felipe Reyes", player2: "Tomás Gómez", winner: "Felipe Reyes", score: "6-0, 6-2" },
        { matchId: "2026-s11-a-felipe-reyes-marcelo-lopez", date: "24/10/2026", player1: "Felipe Reyes", player2: "Marcelo López", winner: "Felipe Reyes", score: "6-1, 6-1" }
      ])
    }),
    Object.freeze({
      player: "Diego Cervantes",
      category: "B",
      date: "07/12/2026",
      label: "Retirado de la escalerilla",
      reason: "retiro de la escalerilla",
      publicMessage: "Diego se retiró de la escalerilla el 07/12/2026.",
      matchIds: Object.freeze([
        "2026-s2-b-diego-cervantes-oscar-morales",
        "2026-s5-b-cristhian-linares-diego-cervantes",
        "2026-s8-b-daniel-vega-diego-cervantes",
        "2026-s9-b-diego-cervantes-jaime-valdebenito",
        "2026-s10-b-diego-cervantes-hernan-bravo",
        "2026-s11-b-diego-cervantes-genaro-espinoza",
        "2026-s13-b-diego-cervantes-gonzalo-barros",
        "2026-s14-b-diego-cervantes-matias-arellano",
        "2026-s16-b-diego-cervantes-javier-gonzalez"
      ]),
      pendingMatchIds: Object.freeze([
        "2026-s10-b-diego-cervantes-hernan-bravo",
        "2026-s11-b-diego-cervantes-genaro-espinoza",
        "2026-s13-b-diego-cervantes-gonzalo-barros",
        "2026-s14-b-diego-cervantes-matias-arellano"
      ]),
      playedOpponents: Object.freeze(["Oscar Morales", "Cristhian Linares", "Daniel Vega", "Jaime Valdebenito", "Javier González"]),
      pointAdjustments: Object.freeze({
        "Oscar Morales": 3, "Cristhian Linares": 1, "Daniel Vega": 2, "Jaime Valdebenito": 1,
        "Javier González": 0, "Hernán Bravo": 3, "Genaro Espinoza": 3, "Gonzalo Barros": 3, "Matías Arellano": 3
      }),
      archived: Object.freeze([
        { matchId: "2026-s2-b-diego-cervantes-oscar-morales", date: "30/05/2026", player1: "Oscar Morales", player2: "Diego Cervantes", winner: "Diego Cervantes", score: "6-3, 6-2" },
        { matchId: "2026-s5-b-cristhian-linares-diego-cervantes", date: "20/06/2026", player1: "Cristhian Linares", player2: "Diego Cervantes", winner: "Cristhian Linares", score: "6-7, 6-3, 10-0", detail: "Retiro durante el segundo set" },
        { matchId: "2026-s8-b-daniel-vega-diego-cervantes", date: "11/07/2026", player1: "Diego Cervantes", player2: "Daniel Vega", winner: "Diego Cervantes", score: "6-3, 4-6, 10-3" },
        { matchId: "2026-s9-b-diego-cervantes-jaime-valdebenito", date: "07/11/2026", player1: "Jaime Valdebenito", player2: "Diego Cervantes", winner: "Jaime Valdebenito", score: "7-6, 4-6, 10-7" }
      ])
    })
  ]);

  const WITHDRAWAL = WITHDRAWALS[0];
  const RANKING_A = Object.freeze([
    ["José Astete", 15, 5], ["Nicolás Collao", 11, 5], ["Diego Fossa", 9, 3],
    ["Angelo Basualto", 9, 4], ["Tomás Gómez", 7, 3], ["Marcelo López", 6, 6],
    ["Luis Flores", 5, 5], ["Claudio Aedo", 4, 5], ["Felipe Reyes", 0, 8]
  ]);

  function key(value) {
    return String(value || "").toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  }

  function categoryCode(row) {
    const value = String(row && (row.category || row.categoria) || "").toUpperCase().trim();
    const match = value.match(/(?:CATEGORIA\s+)?([A-D])$/);
    return match ? match[1] : value;
  }

  function matchIdOf(match) {
    return String(match && (match.matchId || match.id) || "").trim().toLowerCase();
  }

  function withdrawalForMatch(matchOrId) {
    const id = typeof matchOrId === "string" ? matchOrId.toLowerCase() : matchIdOf(matchOrId);
    return WITHDRAWALS.find(item => item.matchIds.includes(id)) || null;
  }

  function resolutionForMatch(matchOrId) {
    const withdrawal = withdrawalForMatch(matchOrId);
    if (!withdrawal) return null;
    const match = typeof matchOrId === "object" ? matchOrId : null;
    if (!match) return { date: withdrawal.date, player: withdrawal.player, withdrawal };
    const player1 = match.player1 || match.jugador1;
    const player2 = match.player2 || match.jugador2;
    const winner = key(player1) === key(withdrawal.player) ? player2 : player1;
    return { date: withdrawal.date, player: withdrawal.player, winner, loser: withdrawal.player, withdrawal };
  }

  function archivedForMatch(matchOrId) {
    const id = typeof matchOrId === "string" ? matchOrId.toLowerCase() : matchIdOf(matchOrId);
    for (const withdrawal of WITHDRAWALS) {
      const archived = withdrawal.archived.find(item => item.matchId === id);
      if (archived) return Object.assign({}, archived, { resolutionDate: withdrawal.date, resolutionLabel: withdrawal.label });
    }
    return null;
  }

  function isReleasedSlot(matchOrId) {
    const id = typeof matchOrId === "string" ? matchOrId.toLowerCase() : matchIdOf(matchOrId);
    return WITHDRAWALS.some(item => item.pendingMatchIds.includes(id));
  }

  function releaseReasonForMatch(matchOrId) {
    const withdrawal = withdrawalForMatch(matchOrId);
    return withdrawal ? `Horario liberado por ${withdrawal.reason}` : "Horario liberado";
  }

  function classificationRecordForMatch(match) {
    const resolution = resolutionForMatch(match);
    if (!resolution || !match) return null;
    const withdrawal = resolution.withdrawal;
    const player1 = match.player1 || match.jugador1;
    const player2 = match.player2 || match.jugador2;
    const player1Wins = key(player1) !== key(withdrawal.player);
    return {
      date: withdrawal.date, player1, player2, pending: "",
      notes: `Resolución directiva · ${withdrawal.reason}`,
      winner: resolution.winner, loser: withdrawal.player, resultType: "W/O",
      resultWeb: `Ganador ${resolution.winner} por W/O 6-0 6-0`,
      pointsPlayer1: player1Wins ? 3 : 0, pointsPlayer2: player1Wins ? 0 : 3,
      matchId: matchIdOf(match),
      set1: player1Wins ? ["6", "0"] : ["0", "6"],
      set2: player1Wins ? ["6", "0"] : ["0", "6"],
      setsWon: player1Wins ? [2, 0] : [0, 2]
    };
  }

  function archivedForPlayers(player, rival) {
    const wanted = [key(player), key(rival)].sort().join("|");
    return WITHDRAWALS.flatMap(withdrawal => withdrawal.archived
      .filter(item => [key(item.player1), key(item.player2)].sort().join("|") === wanted)
      .map(item => Object.assign({}, item, { resolutionDate: withdrawal.date, resolutionLabel: withdrawal.label })));
  }

  function applyToPersonalMatches(matches) {
    return (matches || []).map(match => {
      const classificationRecord = classificationRecordForMatch(match);
      if (!classificationRecord) return match;
      return Object.assign({}, match, { status: "jugado", record: Object.assign({}, match.record || {}, classificationRecord) });
    });
  }

  function applyOneWithdrawalToRankings(source, withdrawal) {
    const categoryRows = source.filter(row => categoryCode(row) === withdrawal.category);
    const withdrawn = categoryRows.find(row => key(row.player || row.jugador) === key(withdrawal.player));
    if (!withdrawn) return source;
    const alreadyResolved = Number(withdrawn.played || withdrawn.jugados) >= withdrawal.matchIds.length && Number(withdrawn.points || withdrawn.puntos) === 0;
    if (alreadyResolved) return source;

    const playedOpponents = new Set(withdrawal.playedOpponents.map(key));
    const adjustments = new Map(Object.entries(withdrawal.pointAdjustments).map(([player, points]) => [key(player), Number(points)]));
    const adjusted = categoryRows.map(row => {
      const playerKey = key(row.player || row.jugador);
      const oldPosition = Number(row.position || row.posicion || 999);
      const oldPoints = Number(row.points || row.puntos || 0);
      const oldPlayed = Number(row.played || row.jugados || 0);
      const isWithdrawn = playerKey === key(withdrawal.player);
      const isOpponent = adjustments.has(playerKey);
      const points = isWithdrawn ? 0 : oldPoints + (isOpponent ? adjustments.get(playerKey) : 0);
      const played = isWithdrawn ? withdrawal.matchIds.length : oldPlayed + (isOpponent && !playedOpponents.has(playerKey) ? 1 : 0);
      return Object.assign({}, row, { points, played, _previousPosition: oldPosition });
    }).sort((a, b) => {
      const aWithdrawn = key(a.player || a.jugador) === key(withdrawal.player);
      const bWithdrawn = key(b.player || b.jugador) === key(withdrawal.player);
      if (aWithdrawn !== bWithdrawn) return aWithdrawn ? 1 : -1;
      return Number(b.points) - Number(a.points) || a._previousPosition - b._previousPosition;
    }).map((row, index) => {
      const position = index + 1;
      const clean = Object.assign({}, row, { position, posicion: String(position), puntos: String(row.points), jugados: String(row.played) });
      delete clean._previousPosition;
      return clean;
    });

    let categoryIndex = 0;
    return source.map(row => categoryCode(row) === withdrawal.category ? adjusted[categoryIndex++] : row);
  }

  function applyToRankings(rankings) {
    return WITHDRAWALS.reduce(applyOneWithdrawalToRankings, (rankings || []).slice());
  }

  function applyToTableRecords(records, fixture) {
    const source = (records || []).slice();
    const existingIds = new Set(source.map(record => matchIdOf(record)).filter(Boolean));
    (fixture || []).forEach(match => {
      const resolution = resolutionForMatch(match);
      const matchId = matchIdOf(match);
      if (!resolution || existingIds.has(matchId)) return;
      const player1 = match.jugador1 || match.player1;
      const player2 = match.jugador2 || match.player2;
      source.push({ matchId, jugador1: player1, jugador2: player2, _j1: key(player1), _j2: key(player2) });
      existingIds.add(matchId);
    });

    return source.map(record => {
      const classificationRecord = classificationRecordForMatch(record);
      if (!classificationRecord) return record;
      return Object.assign({}, record, {
        fecha: classificationRecord.date, pendiente: "", _pendiente: "", observaciones: classificationRecord.notes,
        s1j1: classificationRecord.set1[0], s1j2: classificationRecord.set1[1],
        s2j1: classificationRecord.set2[0], s2j2: classificationRecord.set2[1],
        stbj1: "", stbj2: "", setsJ1: classificationRecord.setsWon[0], setsJ2: classificationRecord.setsWon[1],
        ganador: classificationRecord.winner, perdedor: classificationRecord.loser, tipo: classificationRecord.resultType,
        resultadoWeb: classificationRecord.resultWeb, ptsJ1: classificationRecord.pointsPlayer1, ptsJ2: classificationRecord.pointsPlayer2,
        _ganador: key(classificationRecord.winner)
      });
    });
  }

  function withdrawalForPlayer(player) {
    return WITHDRAWALS.find(item => key(player) === key(item.player)) || null;
  }

  return {
    WITHDRAWAL, WITHDRAWALS, RANKING_A, key, withdrawalForMatch, resolutionForMatch,
    classificationRecordForMatch, archivedForMatch, archivedForPlayers, isReleasedSlot,
    releaseReasonForMatch, applyToPersonalMatches, applyToRankings, applyToTableRecords, withdrawalForPlayer
  };
});
