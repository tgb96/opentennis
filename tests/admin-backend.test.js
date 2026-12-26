const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class MockRange {
  constructor(sheet, row, column, rowCount = 1, columnCount = 1) {
    Object.assign(this, { sheet, row, column, rowCount, columnCount });
  }

  getDisplayValue() {
    const value = (this.sheet.rows[this.row - 1] || [])[this.column - 1];
    return value == null ? "" : String(value);
  }

  getDisplayValues() {
    return Array.from({ length: this.rowCount }, (_, rowOffset) =>
      Array.from({ length: this.columnCount }, (_, columnOffset) =>
        ((value) => value == null ? "" : String(value))(
          (this.sheet.rows[this.row - 1 + rowOffset] || [])[this.column - 1 + columnOffset]
        )
      )
    );
  }

  getValues() {
    return Array.from({ length: this.rowCount }, (_, rowOffset) =>
      Array.from({ length: this.columnCount }, (_, columnOffset) =>
        (this.sheet.rows[this.row - 1 + rowOffset] || [])[this.column - 1 + columnOffset] || ""
      )
    );
  }

  setValue(value) {
    return this.setValues([[value]]);
  }

  setValues(values) {
    values.forEach((sourceRow, rowOffset) => {
      const targetIndex = this.row - 1 + rowOffset;
      if (!this.sheet.rows[targetIndex]) this.sheet.rows[targetIndex] = [];
      sourceRow.forEach((value, columnOffset) => {
        this.sheet.rows[targetIndex][this.column - 1 + columnOffset] = value;
      });
    });
    return this;
  }
}

class MockSheet {
  constructor(id, name, rows) {
    this.id = id;
    this.name = name;
    this.rows = rows.map(row => row.slice());
  }

  getSheetId() { return this.id; }
  getName() { return this.name; }
  getLastRow() { return this.rows.length; }
  getDataRange() {
    const columns = Math.max(...this.rows.map(row => row.length), 1);
    return new MockRange(this, 1, 1, this.rows.length, columns);
  }
  getRange(row, column, rowCount, columnCount) {
    return new MockRange(this, row, column, rowCount, columnCount);
  }
  appendRow(row) { this.rows.push(row.slice()); return this; }
  setFrozenRows() { return this; }
}

class MockSpreadsheet {
  constructor(sheets) { this.sheets = sheets; }
  getSheets() { return this.sheets; }
  getName() { return "Open Tennis 2026"; }
  getSheetByName(name) { return this.sheets.find(sheet => sheet.getName() === name) || null; }
  insertSheet(name) {
    const sheet = new MockSheet(Date.now(), name, []);
    this.sheets.push(sheet);
    return sheet;
  }
}

function parseCsv(filePath) {
  const content = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "").trim();
  return content.split(/\r?\n/).map(line => {
    const columns = [];
    let current = "";
    let quoted = false;
    for (let index = 0; index < line.length; index++) {
      const character = line[index];
      if (character === '"' && line[index + 1] === '"') {
        current += '"';
        index++;
      } else if (character === '"') {
        quoted = !quoted;
      } else if (character === "," && !quoted) {
        columns.push(current);
        current = "";
      } else {
        current += character;
      }
    }
    columns.push(current);
    return columns;
  });
}

function createContext() {
  const context = vm.createContext({
    Date, Object, String, Number, Math, RegExp, Error,
    SpreadsheetApp: { flush() {} }
  });
  const directory = path.join(__dirname, "..", "admin", "apps-script");
  for (const fileName of ["Config.gs", "ResultEngine.gs", "Code.gs"]) {
    vm.runInContext(fs.readFileSync(path.join(directory, fileName), "utf8"), context, { filename: fileName });
  }
  return context;
}

function baseSheets() {
  const fixture = new MockSheet(0, "Fixture", [
    ["Semana", "Cancha", "Turno", "Categoría", "Jugador 1", "Jugador 2", "Fecha"],
    ["1", "1", "Turno 1", "A", "Ana", "Bea", "1/1/2026"],
    ["1", "2", "Turno 2", "B", "Carla", "Diana", "1/1/2026"],
    ["2", "2", "Turno 2", "B", "Carla", "Diana", "8/1/2026"]
  ]);
  const registroHeader = Array.from({ length: 22 }, (_, index) => `Columna ${index + 1}`);
  const uniqueRecord = Array(22).fill("");
  uniqueRecord[1] = "Ana";
  uniqueRecord[2] = "Bea";
  const ambiguousRecord = Array(22).fill("");
  ambiguousRecord[0] = "1/1/2026";
  ambiguousRecord[1] = "Carla";
  ambiguousRecord[2] = "Diana";
  const registro = new MockSheet(1046180821, "Registro", [registroHeader, uniqueRecord, ambiguousRecord]);
  const rankings = new MockSheet(1249404240, "Rankings", [["CATEGORIA A"], ["N°", "Jugador", "Puntos", "Jugados"]]);
  return { fixture, registro, rankings, spreadsheet: new MockSpreadsheet([fixture, registro, rankings]) };
}

test("el panel comprueba autorización pero no espera a leer Sheets para mostrar la pantalla", () => {
  const context = createContext();
  let authorized = false;
  const template = {};
  const output = {
    setTitle() { return this; }, setFaviconUrl() { return this; }, addMetaTag() { return this; }
  };
  context.adminAssertAuthorized_ = () => { authorized = true; };
  context.adminGetDashboard_ = () => { throw new Error("No debe leer Sheets al abrir"); };
  context.HtmlService = { createTemplateFromFile() { assert.equal(authorized, true); return template; } };
  template.evaluate = () => output;
  assert.equal(context.doGet(), output);
  assert.equal(template.initialData.loading, true);
  assert.equal(template.initialData.matches.length, 0);
  context.adminAssertAuthorized_ = () => { throw new Error("Sin acceso"); };
  assert.throws(() => context.doGet(), /Sin acceso/);
});

test("setup crea encabezados y migra solo IDs inequívocos", () => {
  const context = createContext();
  const { fixture, registro, spreadsheet } = baseSheets();

  context.adminEnsureAdminSchema_(spreadsheet);
  const result = context.adminPopulateMatchIds_(spreadsheet);

  assert.equal(fixture.rows[0][9], "ID partido");
  assert.equal(registro.rows[0][22], "ID partido");
  assert.equal(result.fixtureIdsCreated, 3);
  assert.equal(result.registroIdsCreated, 2);
  assert.equal(fixture.rows[1][9], "2026-s1-a-ana-bea");
  assert.equal(registro.rows[1][22], "2026-s1-a-ana-bea");
  assert.equal(registro.rows[2][22], "2026-s1-b-carla-diana");
});

test("inicializa programación oficial y distingue ida y vuelta", () => {
  const context = createContext();
  const { fixture, spreadsheet } = baseSheets();
  fixture.rows[2][3] = "D";
  fixture.rows[3][3] = "D";
  context.adminEnsureAdminSchema_(spreadsheet);
  const result = context.adminPopulateSchedulingMetadata_(spreadsheet);

  assert.equal(result.rowsInitialized, 3);
  assert.deepEqual(fixture.rows[0].slice(10, 15), ["Fecha oficial", "Cancha oficial", "Turno oficial", "Tipo programación", "Ronda"]);
  assert.deepEqual(fixture.rows[1].slice(10, 15), ["1/1/2026", "1", "Turno 1", "oficial", "Única"]);
  assert.equal(fixture.rows[2][14], "Ida");
  assert.equal(fixture.rows[3][14], "Vuelta");
});

test("la migración se detiene antes de escribir IDs duplicados", () => {
  const context = createContext();
  const { fixture, spreadsheet } = baseSheets();
  fixture.rows.push(["1", "3", "Turno 3", "A", "Bea", "Ana", "1/1/2026"]);
  context.adminEnsureAdminSchema_(spreadsheet);

  assert.throws(
    () => context.adminPopulateMatchIds_(spreadsheet),
    /IDs de partido duplicados en el fixture/
  );
  assert.equal(fixture.rows[1][9] || "", "");
});

test("una pareja repetida sin fecha permanece sin ID", () => {
  const context = createContext();
  const { registro, spreadsheet } = baseSheets();
  registro.rows[2][0] = "";
  context.adminEnsureAdminSchema_(spreadsheet);

  const result = context.adminPopulateMatchIds_(spreadsheet);

  assert.equal(result.registroIdsCreated, 1);
  assert.equal(registro.rows[2][22] || "", "");
});

test("una segunda programación de la misma pareja no sobreescribe el primer partido", () => {
  const context = createContext();
  const { registro } = baseSheets();
  const pairKey = context.adminOrderedPairKey_("Carla", "Diana");
  const firstMatch = {
    matchId: "2026-s1-b-carla-diana",
    pairKey,
    pairDateKey: context.adminPairDateKey_("Carla", "Diana", "1/1/2026")
  };
  const secondMatch = {
    matchId: "2026-s2-b-carla-diana",
    pairKey,
    pairDateKey: ""
  };

  const firstTarget = context.adminFindRegistroTarget_(registro, firstMatch, [firstMatch, secondMatch]);
  const secondTarget = context.adminFindRegistroTarget_(registro, secondMatch, [firstMatch, secondMatch]);

  assert.equal(firstTarget.row, 3);
  assert.equal(firstTarget.existing, true);
  assert.equal(secondTarget.row, 4);
  assert.equal(secondTarget.existing, false);
});

test("guardar la vuelta pendiente en la fecha de la ida conserva el resultado y sus puntos", () => {
  const context = createContext();
  const { fixture, registro, spreadsheet } = baseSheets();
  context.adminGetSpreadsheet_ = () => spreadsheet;
  context.adminToday_ = () => "10/1/2026";
  context.adminWriteAudit_ = () => {};
  context.Utilities = { formatDate: () => "10/1/2026 12:00:00" };
  fixture.rows[2][7] = "Jugado";
  fixture.rows[3][6] = "1/1/2026";
  const [, first, second] = context.adminGetFixtureMatches_(fixture);
  registro.rows[2] = context.adminBuildRegistroRow_(first, {
    status: "jugado", date: "1/1/2026",
    set1Player1: 6, set1Player2: 2, set2Player1: 6, set2Player2: 2
  });
  const firstResult = registro.rows[2].slice();
  context.adminSaveMatch_({ matchId: second.matchId, status: "por_coordinar", date: "1/1/2026" });
  assert.deepEqual(registro.rows[2], firstResult);
  assert.equal(registro.rows[3][22], second.matchId);
  context.adminSaveMatch_({
    matchId: second.matchId, status: "jugado", date: "8/1/2026",
    set1Player1: 2, set1Player2: 6, set2Player1: 1, set2Player2: 6
  });
  assert.deepEqual(Array.from(registro.rows.slice(2), row => [row[22], row[13], row[19]]), [
    [first.matchId, "Carla", 3], [second.matchId, "Diana", 3]
  ]);

  const prior = JSON.stringify({ registro: firstResult });
  const next = JSON.stringify({ registro: registro.rows[3] });
  const audit = context.adminAuditHomeAndAway_(
    context.adminGetFixtureMatches_(fixture),
    context.adminGetRegistroRecords_(registro).filter(record => record.matchId !== first.matchId),
    [["10/1/2026", "", "ACTUALIZAR", second.matchId, "3", prior, next]]
  );
  assert.deepEqual(Array.from(audit.playedWithoutResult), [first.matchId]);
  assert.equal(audit.overwrites.length, 1);
  assert.equal(audit.overwrites[0].from, first.matchId);
  assert.equal(audit.overwrites[0].to, second.matchId);
});

test("la escritura se rechaza antes de tocar el fixture si el destino tiene otro ID", () => {
  const context = createContext();
  const { fixture, registro, spreadsheet } = baseSheets();
  context.adminGetSpreadsheet_ = () => spreadsheet;
  context.adminToday_ = () => "10/1/2026";
  const [, first, second] = context.adminGetFixtureMatches_(fixture);
  registro.rows[2][22] = first.matchId;
  const originalFixture = fixture.rows[3].slice();
  const originalRegistro = registro.rows[2].slice();
  context.adminFindRegistroTarget_ = () => ({ row: 3, existing: true });
  assert.throws(
    () => context.adminSaveMatch_({ matchId: second.matchId, status: "por_coordinar", date: "1/1/2026" }),
    /La fila pertenece a otro partido/
  );
  assert.deepEqual(fixture.rows[3], originalFixture);
  assert.deepEqual(registro.rows[2], originalRegistro);
});

test("los 56 registros reales se relacionan sin ambigüedad con el fixture", () => {
  const context = createContext();
  const backup = path.join(__dirname, "..", "data", "backups", "2026-08-26");
  const fixture = new MockSheet(0, "Fixture", parseCsv(path.join(backup, "fixture.csv")));
  const registro = new MockSheet(1046180821, "Registro", parseCsv(path.join(backup, "registro.csv")));
  const rankings = new MockSheet(1249404240, "Rankings", parseCsv(path.join(backup, "rankings.csv")));
  const spreadsheet = new MockSpreadsheet([fixture, registro, rankings]);

  context.adminEnsureAdminSchema_(spreadsheet);
  const migration = context.adminPopulateMatchIds_(spreadsheet);
  const scheduling = context.adminPopulateSchedulingMetadata_(spreadsheet);
  context.PropertiesService = {
    getScriptProperties() {
      return { getProperty(name) { return name === "ADMIN_EMAILS" ? "admin@example.com" : "spreadsheet-test"; } };
    }
  };
  context.SpreadsheetApp.openById = () => spreadsheet;
  context.Session = { getActiveUser() { return { getEmail() { return "admin@example.com"; } }; } };
  context.Utilities = {
    formatDate(date, timeZone, pattern) {
      return pattern === "d/M/yyyy" ? "26/8/2026" : "26/8/2026 18:00";
    }
  };
  const scoringMigration = context.migrateScoringRules2026();

  const dashboard = context.adminGetDashboard_();

  assert.equal(migration.fixtureIdsCreated, 129);
  assert.equal(migration.registroIdsCreated, 56);
  assert.equal(scheduling.rowsInitialized, 129);
  assert.equal(scoringMigration.updatedRows, 12);
  assert.equal(dashboard.matches.length, 129);
  assert.deepEqual(
    {
      total: dashboard.summary.total,
      played: dashboard.summary.played,
      pending: dashboard.summary.pending,
      upcoming: dashboard.summary.upcoming
    },
    { total: 129, played: 43, pending: 13, upcoming: 73 }
  );
  assert.equal(dashboard.integrity.ok, true);
  assert.equal(dashboard.integrity.issueCount, 0);
});

test("la auditoría detecta un ranking desactualizado y un ID duplicado", () => {
  const context = createContext();
  const backup = path.join(__dirname, "..", "data", "backups", "2026-08-26");
  const fixture = new MockSheet(0, "Fixture", parseCsv(path.join(backup, "fixture.csv")));
  const registro = new MockSheet(1046180821, "Registro", parseCsv(path.join(backup, "registro.csv")));
  const rankings = new MockSheet(1249404240, "Rankings", parseCsv(path.join(backup, "rankings.csv")));
  const spreadsheet = new MockSpreadsheet([fixture, registro, rankings]);
  context.adminEnsureAdminSchema_(spreadsheet);
  context.adminPopulateMatchIds_(spreadsheet);
  context.PropertiesService = {
    getScriptProperties() {
      return { getProperty(name) { return name === "ADMIN_EMAILS" ? "admin@example.com" : "spreadsheet-test"; } };
    }
  };
  context.Session = { getActiveUser() { return { getEmail() { return "admin@example.com"; } }; } };
  context.SpreadsheetApp.openById = () => spreadsheet;
  context.Utilities = { formatDate() { return "26/8/2026 18:00"; } };
  context.migrateScoringRules2026();
  registro.rows[2][22] = registro.rows[1][22];
  rankings.rows[2][2] = "999";

  const report = context.adminGetIntegrityReport_(fixture, registro, rankings);
  assert.equal(report.ok, false);
  assert.match(report.issues.join(" "), /ID duplicado/);
  assert.match(report.issues.join(" "), /Rankings A/);
});

test("el acceso falla si Google no entrega un correo verificable", () => {
  const context = createContext();
  context.PropertiesService = {
    getScriptProperties() {
      return { getProperty() { return "admin@example.com"; } };
    }
  };
  context.Session = {
    getActiveUser() { return { getEmail() { return ""; } }; }
  };

  assert.throws(
    () => context.adminAssertAuthorized_(),
    /ejecutarse como el usuario que accede/
  );
});

test("el administrador muestra la nueva fecha programada sobre el pendiente anterior", () => {
  const context = createContext();
  const match = {
    date: "12/9/2026",
    fixtureStatus: "Programado",
    fixtureNotes: "",
    scheduleType: "reprogramado"
  };
  const oldPendingRecord = {
    resultWeb: "",
    winner: "",
    status: "por_coordinar"
  };

  assert.equal(context.adminEffectiveMatchStatus_(match, oldPendingRecord), "programado");
});

test("un resultado adelantado actualiza el tipo de programación", () => {
  const context = createContext();
  assert.equal(
    context.adminScheduleTypeForPlayedDate_("2/11/2026", "7/11/2026", "oficial"),
    "adelantado"
  );
  assert.equal(
    context.adminScheduleTypeForPlayedDate_("9/11/2026", "7/11/2026", "oficial"),
    "reprogramado"
  );
  assert.equal(
    context.adminScheduleTypeForPlayedDate_("7/11/2026", "7/11/2026", "recuperacion"),
    "recuperacion"
  );
});

test("el administrador excluye los cinco partidos pendientes anulados por la renuncia de Felipe", () => {
  const context = createContext();
  const pendingMatchIds = [
    "2026-s1-a-felipe-reyes-jose-astete",
    "2026-s2-a-claudio-aedo-felipe-reyes",
    "2026-s5-a-angelo-basualto-felipe-reyes",
    "2026-s12-a-diego-fossa-felipe-reyes",
    "2026-s15-a-felipe-reyes-nicolas-collao"
  ];

  pendingMatchIds.forEach(matchId => {
    assert.equal(context.adminIsInactiveFixtureMatch_({ matchId }, "29/10/2026"), true);
    assert.equal(context.adminIsInactiveFixtureMatch_({ matchId }, "9/11/2026"), true);
    assert.equal(context.adminIsInactiveFixtureMatch_({ matchId }, "28/10/2026"), false);
  });

  assert.equal(context.adminIsInactiveFixtureMatch_({
    matchId: "2026-s9-a-felipe-reyes-tomas-gomez"
  }, "9/11/2026"), false);
  assert.equal(context.adminIsInactiveFixtureMatch_({
    matchId: "2026-s14-a-tomas-gomez-angelo-basualto"
  }, "9/11/2026"), false);
});

test("el administrador excluye los cuatro pendientes anulados por el retiro de Diego", () => {
  const context = createContext();
  const pendingMatchIds = [
    "2026-s10-b-diego-cervantes-hernan-bravo",
    "2026-s11-b-diego-cervantes-genaro-espinoza",
    "2026-s13-b-diego-cervantes-gonzalo-barros",
    "2026-s14-b-diego-cervantes-matias-arellano"
  ];

  pendingMatchIds.forEach(matchId => {
    assert.equal(context.adminIsInactiveFixtureMatch_({ matchId }, "7/12/2026"), true);
    assert.equal(context.adminIsInactiveFixtureMatch_({ matchId }, "6/12/2026"), false);
  });

  assert.equal(context.adminIsInactiveFixtureMatch_({
    matchId: "2026-s16-b-diego-cervantes-javier-gonzalez"
  }, "7/12/2026"), false);
});

test("programa la jornada extraordinaria del interclub sin cambiar cancha ni horario", () => {
  const context = createContext();
  const saved = [];
  context.adminAssertAuthorized_ = () => "admin@example.com";
  context.adminSaveMatch_ = payload => {
    saved.push({ ...payload });
    return { ok: true, matchId: payload.matchId };
  };

  const result = context.scheduleInterclubRecoveryDate2026();

  assert.equal(result.ok, true);
  assert.equal(result.date, "12/12/2026");
  assert.equal(result.updatedMatches, 6);
  assert.deepEqual(saved.map(item => item.matchId), [
    "2026-s13-a-diego-fossa-marcelo-lopez",
    "2026-s13-b-genaro-espinoza-hernan-bravo",
    "2026-s13-b-matias-arellano-oscar-morales",
    "2026-s13-a-claudio-aedo-luis-flores",
    "2026-s13-b-cristhian-linares-jaime-valdebenito",
    "2026-s13-b-daniel-vega-javier-gonzalez"
  ]);
  saved.forEach(item => {
    assert.equal(item.status, "programado");
    assert.equal(item.date, "12/12/2026");
    assert.equal(item.scheduleType, "recuperacion");
    assert.equal(Object.prototype.hasOwnProperty.call(item, "court"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(item, "turn"), false);
  });
});

test("resume la próxima jornada y separa lo pendiente, registrado y por jugar", () => {
  const context = createContext();
  const matches = [
    { matchId: "uno", week: "9", date: "12/9/2026", status: "programado" },
    { matchId: "dos", week: "9", date: "12/9/2026", status: "por_coordinar" },
    { matchId: "tres", week: "9", date: "12/9/2026", status: "jugado" },
    { matchId: "cuatro", week: "10", date: "26/9/2026", status: "programado" }
  ];

  const week = context.adminBuildWeekSummary_(matches, "1/9/2026");
  assert.equal(week.date, "12/9/2026");
  assert.equal(week.total, 3);
  assert.equal(week.toRegister, 1);
  assert.equal(week.pending, 1);
  assert.equal(week.played, 1);
  assert.deepEqual(Array.from(week.matchIds), ["uno", "dos", "tres"]);
});

test("el centro de alertas detecta fechas vencidas y resultados públicos incompletos", () => {
  const context = createContext();
  const alerts = context.adminBuildAlerts_([
    { matchId: "vencido", date: "20/8/2026", status: "programado", resultWeb: "" },
    { matchId: "incompleto", date: "21/8/2026", status: "jugado", resultWeb: "" }
  ], { ok: true, issueCount: 0, issues: [] }, "1/9/2026");

  assert.match(alerts.map(alert => alert.id).join(" "), /overdue/);
  assert.match(alerts.map(alert => alert.id).join(" "), /missing-result/);
});

test("deshacer restaura fixture y elimina un registro recién creado", () => {
  const context = createContext();
  const fixtureHeader = ["Semana", "Cancha", "Turno", "Categoría", "Jugador 1", "Jugador 2", "Fecha", "Estado", "Observaciones", "ID partido", "Fecha oficial", "Cancha oficial", "Turno oficial", "Tipo programación", "Ronda"];
  const fixtureBefore = ["9", "1", "Turno 1", "A", "Ana", "Bea", "12/9/2026", "Programado", "", "partido-9", "12/9/2026", "1", "Turno 1", "oficial", "Única"];
  const fixtureAfter = fixtureBefore.slice();
  fixtureAfter[7] = "Jugado";
  const recordAfter = Array(23).fill("");
  Object.assign(recordAfter, { 0: "12/9/2026", 1: "Ana", 2: "Bea", 5: 6, 6: 2, 7: 6, 8: 3, 11: 2, 12: 0, 13: "Ana", 14: "Bea", 15: "2 sets", 16: "Ganador Ana 6-2 6-3", 17: 3, 18: 0, 19: 3, 20: 0, 21: "ana|bea", 22: "partido-9" });
  const fixture = new MockSheet(0, "Fixture", [fixtureHeader, fixtureAfter]);
  const registro = new MockSheet(1046180821, "Registro", [Array.from({ length: 23 }, (_, index) => `Columna ${index + 1}`), recordAfter]);
  const rankings = new MockSheet(1249404240, "Rankings", [["CATEGORIA A"], ["N°", "Jugador", "Puntos", "Jugados"], ["1", "Ana", "3", "1"], ["2", "Bea", "0", "1"]]);
  const audit = new MockSheet(999, "Admin Auditoría", [
    ["Fecha y hora", "Usuario", "Acción", "ID partido", "Fila registro", "Valor anterior", "Valor nuevo"],
    [new Date(), "admin@example.com", "CREAR", "partido-9", 2, JSON.stringify({ fixture: fixtureBefore, registro: [] }), JSON.stringify({ fixture: fixtureAfter, registro: recordAfter })]
  ]);
  const spreadsheet = new MockSpreadsheet([fixture, registro, rankings, audit]);
  context.PropertiesService = { getScriptProperties() { return { getProperty() { return "spreadsheet-test"; } }; } };
  context.SpreadsheetApp.openById = () => spreadsheet;
  context.Session = { getActiveUser() { return { getEmail() { return "admin@example.com"; } }; } };
  context.Utilities = { formatDate(date, timeZone, pattern) { return pattern === "d/M/yyyy" ? "1/9/2026" : "1/9/2026 10:00"; } };

  const result = context.adminUndoLastAction_("partido-9");
  assert.equal(result.ok, true);
  assert.deepEqual(fixture.rows[1], fixtureBefore);
  assert.equal(registro.rows[1].every(value => value === ""), true);
  assert.equal(audit.rows.at(-1)[2], "DESHACER");
});
