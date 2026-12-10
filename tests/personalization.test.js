const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const personal = require("../assets/js/personalization.js");
const personalSource = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "personalization.js"), "utf8");

test("el Inicio mantiene el orden lógico de resumen, calendario, pendientes, Cara a Cara, reglamento y administrador", () => {
  const rendering = personalSource.slice(personalSource.indexOf("content.innerHTML = `", personalSource.indexOf("const headToHeadExplorer")));
  const summaryIndex = rendering.indexOf("${seasonHtml}");
  const nextIndex = rendering.indexOf('<article class="next-match-card">');
  const pendingIndex = rendering.indexOf("${pendingHtml}");
  const headToHeadIndex = rendering.indexOf("${headToHeadExplorer}");
  const rulesIndex = rendering.indexOf("${rulesShortcutHtml()}");
  const adminIndex = rendering.indexOf("${adminAccessHtml(player)}");

  assert.ok(summaryIndex >= 0 && summaryIndex < nextIndex);
  assert.ok(nextIndex < pendingIndex);
  assert.ok(pendingIndex < headToHeadIndex);
  assert.ok(headToHeadIndex < rulesIndex);
  assert.ok(rulesIndex < adminIndex);
  assert.doesNotMatch(rendering, /personal-stats|rankingHtml|category-card/);
});

test("los pendientes públicos muestran solo semana y fecha", () => {
  assert.match(personalSource, /<small>Semana \$\{escapeHtml\(match\.week \|\| "—"\)\}\$\{match\.date \|\| match\.originalDate \? ` · \$\{escapeHtml\(match\.date \|\| match\.originalDate\)\}`/);
  assert.doesNotMatch(personalSource, /Programación vigente/);
});

test("el resumen personal reúne los cuatro datos pedidos y elimina redundancias", () => {
  const seasonTemplate = personalSource.slice(personalSource.indexOf("const seasonHtml"), personalSource.indexOf("const pendingHtml"));
  assert.match(seasonTemplate, />Categoría</);
  assert.match(seasonTemplate, />Posición</);
  assert.match(seasonTemplate, />Jugados \/ total</);
  assert.match(seasonTemplate, />Récord</);
  assert.doesNotMatch(seasonTemplate, />Faltan</);
  assert.doesNotMatch(seasonTemplate, />Puntos</);
  assert.doesNotMatch(seasonTemplate, />Por coordinar</);
});

test("el próximo partido abrevia solo al jugador seleccionado y conserva el horario", () => {
  assert.equal(personal.personalGivenName("Tomás Gómez"), "Tomás");
  assert.equal(personal.personalGivenName("María José Valladares"), "María José");
  assert.equal(personal.personalGivenName("Jose Astete"), "Jose");
  assert.equal(personal.turnTimeLabel("3 (15:30-17:00)"), "15:30-17:00");
  assert.match(personalSource, /Ver mis partidos<\/a>/);
  assert.doesNotMatch(personalSource, /Ver mis siguientes partidos/);
  assert.doesNotMatch(personalSource, /Necesitan acuerdo/);
});

test("lee rankings por categoría", () => {
  const rows = personal.parseRankings("CATEGORIA A,,,\nN°,Jugador,Puntos,Jugados\n1,Ana,9,3\n,,,\nCATEGORIA D,,,\n1,Bea,6,2");
  assert.deepEqual(rows, [
    { category: "A", position: 1, player: "Ana", points: 9, played: 3 },
    { category: "D", position: 1, player: "Bea", points: 6, played: 2 }
  ]);
});

test("resume próximo partido, pendientes y ranking de un jugador", () => {
  const matches = [
    { player1: "Ana", player2: "Bea", date: "28/8/2026", status: "programado", week: "2" },
    { player1: "Ana", player2: "Carla", date: "21/8/2026", status: "por_coordinar" },
    { player1: "Diana", player2: "Ana", status: "jugado", record: { date: "20/8/2026", winner: "Ana", loser: "Diana" } }
  ];
  const summary = personal.playerSummary("Ana", matches, [
    { player: "Bea", category: "B", position: 1, points: 9, played: 2 },
    { player: "Ana", category: "B", position: 2, points: 6, played: 1 }
  ], new Date(2026, 7, 27));
  assert.equal(summary.upcoming.player2, "Bea");
  assert.equal(summary.pending.length, 1);
  assert.equal(summary.recent.player1, "Diana");
  assert.equal(summary.ranking.position, 2);
  assert.equal(summary.categoryTotal, 2);
  assert.equal(summary.played, 1);
  assert.equal(summary.wins, 1);
  assert.equal(summary.losses, 0);
  assert.equal(summary.total, 3);
  assert.equal(summary.zone.text, "Ascenso directo");
});

test("no considera pendiente un partido antes de que pase su fecha original", () => {
  const matches = [
    { player1: "Ana", player2: "Bea", date: "29/8/2026", originalDate: "29/8/2026", status: "por_coordinar" },
    { player1: "Ana", player2: "Carla", date: "20/8/2026", originalDate: "20/8/2026", status: "por_coordinar" }
  ];
  const summary = personal.playerSummary("Ana", matches, [], new Date(2026, 7, 27));
  assert.deepEqual(summary.pending.map(match => match.player2), ["Carla"]);
});

test("calcula récord, últimos tres resultados y zona sin contar un W/O de ambos", () => {
  const matches = [
    { player1: "Ana", player2: "Bea", status: "jugado", record: { date: "20/8/2026", winner: "Ana", loser: "Bea", resultWeb: "Ganador Ana 6-2 6-3" } },
    { player1: "Carla", player2: "Ana", status: "jugado", record: { date: "21/8/2026", winner: "Carla", loser: "Ana", resultWeb: "Ganador Carla 6-4 6-4" } },
    { player1: "Ana", player2: "Diana", status: "jugado", record: { date: "22/8/2026", resultType: "W/O", resultWeb: "W/O ambos" } },
    { player1: "Eva", player2: "Ana", status: "jugado", record: { date: "23/8/2026", winner: "Ana", loser: "Eva", resultWeb: "Ganador Ana 7-5 6-4" } },
    { player1: "Ana", player2: "Fran", status: "programado", date: "30/8/2026" }
  ];
  const rankings = [
    { player: "Ana", category: "A", position: 7, points: 6, played: 3 },
    { player: "Otra", category: "A", position: 1, points: 9, played: 3 },
    { player: "Otra 2", category: "A", position: 2, points: 8, played: 3 },
    { player: "Otra 3", category: "A", position: 3, points: 7, played: 3 },
    { player: "Otra 4", category: "A", position: 4, points: 6, played: 3 },
    { player: "Otra 5", category: "A", position: 5, points: 5, played: 3 },
    { player: "Otra 6", category: "A", position: 6, points: 4, played: 3 },
    { player: "Otra 8", category: "A", position: 8, points: 2, played: 3 },
    { player: "Otra 9", category: "A", position: 9, points: 1, played: 3 }
  ];

  const summary = personal.playerSummary("Ana", matches, rankings, new Date(2026, 7, 24));
  assert.equal(summary.played, 3);
  assert.equal(summary.wins, 2);
  assert.equal(summary.losses, 1);
  assert.equal(summary.recentResults.length, 3);
  assert.equal(summary.recentResults[0].record.date, "23/8/2026");
  assert.equal(summary.zone.text, "Repechaje descenso");
});

test("define todas las zonas del torneo", () => {
  assert.equal(personal.playerZone("A", 1, 9).text, "Líder actual");
  assert.equal(personal.playerZone("A", 8, 9).text, "Descenso directo");
  assert.equal(personal.playerZone("B", 3, 10).text, "Repechaje a A");
  assert.equal(personal.playerZone("C", 2, 8).text, "Ascenso directo");
  assert.equal(personal.playerZone("D", 2, 5).text, "Zona media");
});

test("crea un enlace de marcador precargado", () => {
  const url = personal.markerUrl({ category: "D", player1: "María José", player2: "Sara", matchId: "partido-1" });
  assert.match(url, /categoria=D/);
  assert.match(url, /j1=Mar%C3%ADa\+Jos%C3%A9/);
  assert.match(url, /partido=partido-1/);
});

test("usa rutas limpias en la versión publicada de prueba", () => {
  assert.equal(personal.pageUrl("partidos.html", "/app"), "/partidos");
  assert.equal(personal.pageUrl("tablas.html", "/partidos"), "/tablas");
  assert.equal(personal.markerUrl(null, "/app"), "/marcador");
});

test("mantiene rutas html en la versión oficial y local", () => {
  assert.equal(personal.pageUrl("partidos.html", "/index.html"), "partidos.html");
  assert.equal(personal.pageUrl("tablas.html", "/"), "tablas.html");
});

test("no reutiliza el resultado de la ida en el partido de vuelta", () => {
  const fixture = personal.parseFixture([
    "Semana,Cancha,Turno,Categoría,Jugador 1,Jugador 2,Fecha,Estado,Observaciones,ID partido,Fecha oficial,Cancha oficial,Turno oficial,Tipo programación,Ronda",
    "3,2,1 (12:00-13:30),D,María José Valladares,Catalina Valladares,06/06/2026,,,ida-3,06/06/2026,2,1 (12:00-13:30),oficial,Ida",
    "10,2,1 (12:00-13:30),D,Catalina Valladares,María José Valladares,26/09/2026,,,vuelta-10,26/09/2026,2,1 (12:00-13:30),oficial,Vuelta"
  ].join("\n"));
  const records = personal.parseRecords([
    "Fecha,Jugador 1,Jugador 2,Pendiente,Observaciones,S1 J1,S1 J2,S2 J1,S2 J2,STB J1,STB J2,Sets J1,Sets J2,Ganador,Perdedor,Tipo resultado,Resultado web,PTS J1,PTS J2,PTS Ganador,PTS Perdedor,Clave interna,ID partido",
    "6/6/2026,María José Valladares,Catalina Valladares,,,,,,,,,,,Catalina Valladares,,,Ganador Catalina Valladares,,,,,,ida-3"
  ].join("\n"));
  const matches = personal.joinMatches(fixture, records);
  const summary = personal.playerSummary("Catalina Valladares", matches, [], new Date(2026, 7, 30));

  assert.equal(matches[0].status, "jugado");
  assert.equal(matches[1].status, "programado");
  assert.equal(summary.upcoming.week, "10");
});

test("no duplica un pendiente de la ida en la vuelta", () => {
  const fixture = personal.parseFixture([
    "Semana,Cancha,Turno,Categoría,Jugador 1,Jugador 2,Fecha,Estado,Observaciones,ID partido,Fecha oficial,Cancha oficial,Turno oficial,Tipo programación,Ronda",
    "6,2,2 (13:45-15:15),D,Catalina Valladares,Loreto Pezoa,27/06/2026,,,ida-6,27/06/2026,2,2 (13:45-15:15),oficial,Ida",
    "14,2,1 (12:00-13:30),D,Loreto Pezoa,Catalina Valladares,24/10/2026,,,vuelta-14,24/10/2026,2,1 (12:00-13:30),oficial,Vuelta"
  ].join("\n"));
  const records = personal.parseRecords([
    "Fecha,Jugador 1,Jugador 2,Pendiente,Observaciones,S1 J1,S1 J2,S2 J1,S2 J2,STB J1,STB J2,Sets J1,Sets J2,Ganador,Perdedor,Tipo resultado,Resultado web,PTS J1,PTS J2,PTS Ganador,PTS Perdedor,Clave interna,ID partido",
    "27/6/2026,Catalina Valladares,Loreto Pezoa,si,Postergado,,,,,,,,,,,,,,,,,,ida-6"
  ].join("\n"));
  const summary = personal.playerSummary("Catalina Valladares", personal.joinMatches(fixture, records), [], new Date(2026, 7, 30));

  assert.equal(summary.pending.length, 1);
  assert.equal(summary.pending[0].week, "6");
});

test("una nueva programación explícita reemplaza el pendiente anterior", () => {
  const fixture = personal.parseFixture([
    "Semana,Cancha,Turno,Categoría,Jugador 1,Jugador 2,Fecha,Estado,Observaciones,ID partido,Fecha oficial,Cancha oficial,Turno oficial,Tipo programación,Ronda",
    "9,1,1 (12:00-13:30),A,Ana,Bea,12/09/2026,Programado,,partido-9,01/08/2026,1,1 (12:00-13:30),reprogramado,Única"
  ].join("\n"));
  const records = personal.parseRecords([
    "Fecha,Jugador 1,Jugador 2,Pendiente,Observaciones,S1 J1,S1 J2,S2 J1,S2 J2,STB J1,STB J2,Sets J1,Sets J2,Ganador,Perdedor,Tipo resultado,Resultado web,PTS J1,PTS J2,PTS Ganador,PTS Perdedor,Clave interna,ID partido",
    "1/8/2026,Ana,Bea,si,Postergado,,,,,,,,,,,,,,,,,,partido-9"
  ].join("\n"));
  const summary = personal.playerSummary("Ana", personal.joinMatches(fixture, records), [], new Date(2026, 7, 30));

  assert.equal(summary.pending.length, 0);
  assert.equal(summary.upcoming.week, "9");
});

test("suma el historial 2025 frente al próximo rival", () => {
  const historical = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "resultados-2025.json"), "utf8"));
  const summary = personal.headToHeadSummary("Tomás Gómez", "Felipe Reyes", [], historical);

  assert.equal(summary.total, 1);
  assert.equal(summary.playerWins, 0);
  assert.equal(summary.rivalWins, 1);
  assert.deepEqual(summary.last, {
    season: "2025",
    date: "26/12/2025",
    winner: "Felipe Reyes",
    score: "6-3, 3-6, 10-8",
    retirement: false,
    competitionType: "ladder",
    competitionLabel: "Escalerilla 2025"
  });
});

test("muestra la fecha recuperada en 2025 y conserva el año cuando no existe fecha", () => {
  const historical = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "resultados-2025.json"), "utf8"));
  const matches = [
    {
      status: "jugado",
      player1: "Felipe Reyes",
      player2: "Tomás Gómez",
      record: { date: "08/08/2026", winner: "Tomás Gómez", resultWeb: "Tomás Gómez ganó 6-4 6-2" }
    },
    {
      status: "jugado",
      player1: "Tomás Gómez",
      player2: "Felipe Reyes",
      record: { date: "16/05/2026", winner: "Felipe Reyes", resultWeb: "Felipe Reyes ganó 7-5 6-3" }
    }
  ];
  const summary = personal.headToHeadSummary("Tomás Gómez", "Felipe Reyes", matches, historical);
  const html = personal.headToHeadHtml("Tomás Gómez", "Felipe Reyes", summary);

  assert.equal(summary.total, 3);
  assert.deepEqual(summary.encounters.map(encounter => encounter.date || encounter.season), ["26/12/2025", "16/05/2026", "08/08/2026"]);
  assert.match(html, /Historial frente a Felipe Reyes/);
  assert.match(html, /Ganó Felipe/);
  assert.doesNotMatch(html, /Ganó Felipe Reyes/);
  assert.doesNotMatch(html, /ganó ·/);
  assert.doesNotMatch(html, /2025–2026|Último cruce/);
  assert.ok(html.indexOf("08\/08\/2026") < html.indexOf("16\/05\/2026"));
  assert.ok(html.indexOf("16\/05\/2026") < html.indexOf("26\/12\/2025"));
});

test("registra el retiro de Eduardo frente a Mauricio sin inventar el segundo set", () => {
  const historical = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "resultados-2025.json"), "utf8"));
  const summary = personal.headToHeadSummary("Mauricio Galaz", "Eduardo Jiménez", [], historical);
  const html = personal.headToHeadExplorerHtml("Mauricio Galaz", "Eduardo Jiménez", summary);

  assert.deepEqual(summary.encounters[0], {
    season: "2025",
    date: "12/01/2026",
    winner: "Mauricio Galaz",
    score: "7-6",
    retirement: true,
    competitionType: "ladder",
    competitionLabel: "Escalerilla 2025"
  });
  assert.match(html, /12\/01\/2026/);
  assert.match(html, /Ganó Mauricio 7-6 \(retiro\)/);
  assert.doesNotMatch(html, /7-3|6-0/);
});

test("reconoce a María José Valladares aunque en 2025 figure abreviada", () => {
  const historical = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "resultados-2025.json"), "utf8"));
  const summary = personal.headToHeadSummary("Catalina Valladares", "María José Valladares", [], historical);

  assert.equal(summary.total, 1);
  assert.equal(summary.playerWins + summary.rivalWins, 1);
  assert.equal(personal.playerNameKey("M. José Valladares"), personal.playerNameKey("María José Valladares"));
  assert.equal(personal.shortPlayerName("María José Valladares"), "María José");
});

test("el comparador cara a cara reúne socios sin duplicar alias históricos", () => {
  const historical = {
    temporada: 2025,
    categorias: {
      D: [
        { jugador1: "M. José Valladares", jugador2: "Catalina Valladares", s1: [6, 3], s2: [6, 4] }
      ]
    }
  };
  const players = personal.allKnownPlayers(["María José Valladares", "Catalina Valladares", "Felipe Reyes"], historical);

  assert.equal(players.filter(player => personal.playerNameKey(player) === personal.playerNameKey("María José Valladares")).length, 1);
  assert.deepEqual(players, ["Catalina Valladares", "Felipe Reyes", "María José Valladares"]);
});

test("el comparador cara a cara muestra marcador y todos los encuentros", () => {
  const summary = {
    total: 2,
    playerWins: 1,
    rivalWins: 1,
    encounters: [
      { season: "2025", winner: "Felipe Reyes", score: "6-3, 6-4" },
      { season: "2026", date: "08/08/2026", winner: "Tomás Gómez", score: "6-4, 6-2" }
    ]
  };
  const html = personal.headToHeadExplorerHtml("Tomás Gómez", "Felipe Reyes", summary);

  assert.match(html, /Tomás/);
  assert.match(html, /Felipe/);
  assert.match(html, /08\/08\/2026/);
  assert.match(html, />2025</);
  assert.ok(html.indexOf("08/08/2026") < html.indexOf(">2025<"));
});

test("agrupa el Cara a Cara por escalerilla y torneo con el estilo elegido", () => {
  const clubEvents = {
    events: [{
      type: "tournament",
      countsForH2H: true,
      h2hLabel: "Torneo Singles · Abril–Mayo 2026",
      rounds: [{ matches: [
        { player1: "Nicolás Collao", player2: "José Astete", winner: "José Astete", score: "7-5, 7-6", date: "09/05/2026" },
        { player1: "Nicolás Collao", player2: "Juan Muñoz", winner: "Nicolás Collao" }
      ] }]
    }]
  };
  const ladderMatches = [{
    status: "jugado",
    player1: "José Astete",
    player2: "Nicolás Collao",
    record: { date: "14/11/2026", winner: "José Astete", resultWeb: "Ganador José Astete 6-4 6-2" }
  }];
  const summary = personal.headToHeadSummary("José Astete", "Nicolás Collao", ladderMatches, null, null, clubEvents);
  const html = personal.headToHeadExplorerHtml("José Astete", "Nicolás Collao", summary);

  assert.equal(summary.total, 2);
  assert.equal(summary.playerWins, 2);
  assert.match(html, /Escalerilla 2026/);
  assert.match(html, /Torneo Singles · Abril–Mayo 2026/);
  assert.match(html, /is-ladder/);
  assert.match(html, /is-tournament/);
  assert.match(html, /09\/05\/2026/);
  assert.doesNotMatch(html, /Juan Muñoz/);
});

test("muestra cada marcador histórico desde la perspectiva del ganador", () => {
  const historical = {
    temporada: 2025,
    categorias: {
      B: [
        { jugador1: "Tomás Gómez", jugador2: "Angelo Basualto", s1: [4, 6], s2: [1, 6] }
      ]
    }
  };
  const summary = personal.headToHeadSummary("Tomás Gómez", "Angelo Basualto", [], historical);
  const html = personal.headToHeadExplorerHtml("Tomás Gómez", "Angelo Basualto", summary);

  assert.equal(summary.encounters[0].winner, "Angelo Basualto");
  assert.equal(summary.encounters[0].score, "6-4, 6-1");
  assert.match(html, /Ganó Angelo 6-4, 6-1/);
  assert.doesNotMatch(html, /4-6, 1-6|ganó ·/);
});

test("reconoce la corrección histórica Christian/Cristhian Linares", () => {
  assert.equal(personal.playerNameKey("Christian Linares"), personal.playerNameKey("Cristhian Linares"));
});

test("muestra acceso al administrador solo al seleccionar Tomás y no concede permisos", () => {
  const html = personal.adminAccessHtml("Tomás Gómez");
  assert.match(html, />Administrador<\/a>/);
  assert.match(html, /script\.google\.com\/macros\/s\//);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /tgbruguera|token|password/);
  assert.equal(personal.adminAccessHtml("Felipe Reyes"), "");
  assert.equal(personal.adminAccessHtml(""), "");
});

test("Felipe deja de estar disponible como perfil personal tras renunciar", () => {
  assert.equal(personal.isPersonalPlayerSelectable("Felipe Reyes"), false);
  assert.equal(personal.isPersonalPlayerSelectable("Tomás Gómez"), true);
});

test("Resultados de la fecha aparece desde el primer resultado del sábado y se oculta el miércoles", () => {
  const matches = [{
    category: "A",
    status: "jugado",
    record: {
      date: "21/11/2026",
      winner: "Tomás Gómez",
      loser: "Luis Flores",
      resultWeb: "Ganador Tomás Gómez 4-6 6-2 10-7",
      sourceIndex: 4
    }
  }];

  assert.equal(personal.roundResultsCardHtml(matches, new Date(2026, 10, 20, 23, 59)), "");
  assert.match(personal.roundResultsCardHtml(matches, new Date(2026, 10, 21, 13)), /Resultados de la fecha/i);
  assert.match(personal.roundResultsCardHtml(matches, new Date(2026, 10, 24, 23, 59)), /Tomás Gómez/);
  assert.equal(personal.roundResultsCardHtml(matches, new Date(2026, 10, 25, 0, 0)), "");
});

test("la tarjeta usa el relato, marcador y categoría del formato aprobado", () => {
  const html = personal.roundResultsCardHtml([{
    category: "A",
    record: {
      date: "21/11/2026",
      winner: "Tomás Gómez",
      loser: "Luis Flores",
      resultWeb: "Ganador Tomás Gómez 4-6 6-2 10-7"
    }
  }], new Date(2026, 10, 22, 12));

  assert.match(html, /round-results-card/);
  assert.match(html, /round-result-category[^>]*>A</);
  assert.match(html, /<strong>Tomás Gómez<\/strong> venció a Luis Flores/);
  assert.match(html, /4-6 · 6-2 · 10-7/);
  assert.doesNotMatch(html, /sábado|domingo|lunes|21\/11\/2026/i);
});

test("la programación reúne lunes y sábado sin repetir la fecha numérica", () => {
  const html = personal.weeklyScheduleCardHtml({
    active: true,
    week: "17",
    cards: [{
      title: "Programación próxima fecha",
      days: [
        { label: "Sábado 5 de diciembre", date: "5/12/2026", slots: [
          { start: "12:00", court: "1", label: "Claudio Aedo vs Ángelo Basualto", category: "A", type: "escalerilla" },
          { start: "12:00", court: "2", label: "Genaro Espinoza vs Hernán Bravo", category: "B", type: "escalerilla" }
        ] },
        { label: "Lunes 7 de diciembre", date: "7/12/2026", slots: [{ start: "20:00", court: "2", label: "Tomás Gómez vs Diego Fossa", category: "A", type: "escalerilla" }] }
      ]
    }]
  });
  assert.equal((html.match(/weekly-schedule-card/g) || []).length, 1);
  assert.equal((html.match(/weekly-schedule-time-group/g) || []).length, 2);
  assert.equal((html.match(/>12:00<\/time>/g) || []).length, 1);
  assert.equal((html.match(/weekly-schedule-court-row/g) || []).length, 3);
  assert.match(html, />Programación<\/h2>/);
  assert.match(html, /Cancha 1/);
  assert.match(html, /Cancha 2/);
  assert.match(html, />C1<\/span>/);
  assert.match(html, />C2<\/span>/);
  assert.match(html, /Sábado 5 de diciembre/);
  assert.match(html, /Lunes 7 de diciembre/);
  assert.doesNotMatch(html, />5\/12\/2026</);
  assert.doesNotMatch(html, />7\/12\/2026</);
  assert.match(html, /Tomás Gómez vs Diego Fossa/);
});
