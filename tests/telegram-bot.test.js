const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function createContext(extra = {}) {
  const context = vm.createContext({ Date, Object, String, Number, Math, RegExp, Error, JSON, ...extra });
  const directory = path.join(__dirname, "..", "admin", "apps-script");
  for (const fileName of ["Config.gs", "ResultEngine.gs", "TelegramBot.gs"]) {
    vm.runInContext(fs.readFileSync(path.join(directory, fileName), "utf8"), context, { filename: fileName });
  }
  return context;
}

test("ignora reintentos de un mismo mensaje de Telegram", () => {
  const cache = new Map();
  const context = createContext({
    CacheService: {
      getScriptCache: () => ({
        get: key => cache.has(key) ? cache.get(key) : null,
        put: (key, value) => cache.set(key, value),
        remove: key => cache.delete(key)
      })
    },
    LockService: {
      getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
    }
  });
  assert.equal(context.telegramClaimUpdate_(400), true);
  assert.equal(context.telegramClaimUpdate_(400), false);
  assert.equal(context.telegramClaimUpdate_(399), true);
  assert.equal(context.telegramClaimUpdate_(401), true);
  context.telegramReleaseUpdate_(400);
  assert.equal(context.telegramClaimUpdate_(400), true);
});

test("libera el mensaje si falla la respuesta para aceptar el reintento de Telegram", () => {
  const cache = new Map();
  const properties = new Map([
    ["TELEGRAM_WEBHOOK_SECRET", "secret"],
    ["TELEGRAM_ADMIN_USER_ID", "8824395869"]
  ]);
  const context = createContext({
    CacheService: {
      getScriptCache: () => ({
        get: key => cache.has(key) ? cache.get(key) : null,
        put: (key, value) => cache.set(key, value),
        remove: key => cache.delete(key)
      })
    },
    LockService: {
      getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: key => properties.get(key) || null })
    }
  });
  context.telegramSendMessage_ = () => { throw new Error("fallo transitorio"); };
  const request = {
    parameter: { telegram: "secret" },
    postData: { contents: JSON.stringify({
      update_id: 700,
      message: {
        from: { id: 8824395869 },
        chat: { id: 8824395869, type: "private" },
        text: "/ayuda"
      }
    }) }
  };
  assert.throws(() => context.telegramHandleWebhook_(request), /fallo transitorio/);
  assert.equal(context.telegramClaimUpdate_(700), true);
});

test("el webhook devuelve HTML directo y deja visible un fallo de procesamiento", () => {
  const context = createContext({
    HtmlService: { createHtmlOutput: text => ({ text }) },
    console: { error() {} }
  });
  context.telegramHandleWebhook_ = () => {};
  assert.equal(context.doPost({}).text, "Open Tennis Telegram webhook");
  context.telegramHandleWebhook_ = () => { throw new Error("fallo transitorio"); };
  assert.throws(() => context.doPost({}), /No se pudo procesar la entrega/);
});

test("el modo automático usa el offset de Telegram sin volver a descartar el mensaje", () => {
  const sent = [];
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => key === "TELEGRAM_ADMIN_USER_ID" ? "8824395869" : null
      })
    }
  });
  context.telegramClaimUpdate_ = () => { throw new Error("no debe aplicar el filtro del webhook"); };
  context.telegramSendMessage_ = (chatId, text) => sent.push({ chatId, text });
  context.telegramHandleUpdate_({
    update_id: 500,
    message: {
      from: { id: 8824395869 },
      chat: { id: 8824395869, type: "private" },
      text: "/ayuda"
    }
  }, { skipClaim: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chatId, "8824395869");
  assert.match(sent[0].text, /programacion/);
});

const matches = [
  { matchId: "d-cata-cami", week: "16", date: "28/11/2026", category: "D", player1: "Kamila Riquelme", player2: "Catalina Valladares", status: "programado", scheduleType: "oficial" },
  { matchId: "b-genaro-cristhian", week: "16", date: "28/11/2026", category: "B", player1: "Cristhian Linares", player2: "Genaro Espinoza", status: "programado", scheduleType: "oficial" },
  { matchId: "b-javier-diego", week: "16", date: "28/11/2026", category: "B", player1: "Diego Cervantes", player2: "Javier González", status: "programado", scheduleType: "oficial" },
  { matchId: "b-daniel-gonzalo", week: "16", date: "28/11/2026", category: "B", player1: "Gonzalo Barros", player2: "Daniel Vega", status: "programado", scheduleType: "oficial" },
  { matchId: "d-loreto-mj", week: "16", date: "28/11/2026", category: "D", player1: "María José Valladares", player2: "Loreto Pezoa", status: "programado", scheduleType: "oficial" },
  { matchId: "a-tomas-diego", week: "2", date: "30/05/2026", category: "A", player1: "Tomás Gómez", player2: "Diego Fossa", status: "por_coordinar", scheduleType: "oficial" },
  { matchId: "c-paulo-cesar", week: "15", date: "14/11/2026", category: "C", player1: "César Maturana", player2: "Paulo Barrera", status: "por_coordinar", scheduleType: "oficial" },
  { matchId: "b-oscar-hernan", week: "16", date: "28/11/2026", category: "B", player1: "Hernán Bravo", player2: "Oscar Morales", status: "programado", scheduleType: "oficial" },
  { matchId: "c-juan-hernan", week: "15", date: "14/11/2026", category: "C", player1: "Juan Muñoz", player2: "Hernán Medel", status: "por_coordinar", scheduleType: "oficial" },
  { matchId: "b-javier-daniel", week: "13", date: "31/10/2026", category: "B", player1: "Javier González", player2: "Daniel Vega", status: "por_coordinar", scheduleType: "oficial" },
  { matchId: "b-jaime-hernan", week: "7", date: "04/07/2026", category: "B", player1: "Hernán Bravo", player2: "Jaime Valdebenito", status: "por_coordinar", scheduleType: "oficial" },
  { matchId: "b-hernan-gonzalo", week: "11", date: "17/10/2026", category: "B", player1: "Gonzalo Barros", player2: "Hernán Bravo", status: "por_coordinar", scheduleType: "oficial" },
  { matchId: "c-constanza-mauricio", week: "15", date: "14/11/2026", category: "C", player1: "Mauricio Bustamante", player2: "Constanza Núñez", status: "por_coordinar", scheduleType: "oficial" },
  { matchId: "c-hernan-cesar", week: "12", date: "24/10/2026", category: "C", player1: "Hernán Medel", player2: "César Maturana", status: "por_coordinar", scheduleType: "oficial" }
];

test("la ayuda explica todos los comandos y los formatos de resultado", () => {
  const context = createContext();
  const help = context.telegramHelpText_();
  for (const command of ["/programacion", "/suspender_hoy", "/suspender_sabado", "/suspender_fecha", "/confirmar", "/cancelar", "/ayuda"]) {
    assert.match(help, new RegExp(command.replace("/", "\\/")));
  }
  assert.match(help, /Tomás 6 4 10/);
  assert.match(help, /Javier pasa WO a Diego/);
  assert.match(help, /programación oficial/i);
});

test("publica el menú de comandos en Telegram", () => {
  let request;
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: key => key === "TELEGRAM_BOT_TOKEN" ? "123:token" : null })
    },
    UrlFetchApp: {
      fetch: (url, options) => {
        request = { url, options };
        return { getContentText: () => JSON.stringify({ ok: true }) };
      }
    }
  });
  const result = context.telegramRegisterCommands_();
  const payload = JSON.parse(request.options.payload);
  assert.equal(result.commands, 9);
  assert.match(request.url, /setMyCommands$/);
  assert.deepEqual(Array.from(payload.commands, item => item.command), [
    "ayuda", "programacion", "agenda", "modificar", "suspender_hoy", "suspender_sabado", "suspender_fecha", "confirmar", "cancelar"
  ]);
});

test("activar el webhook elimina el proceso lento sin descartar mensajes", () => {
  const values = new Map([
    ["TELEGRAM_BOT_TOKEN", "123:token"],
    ["TELEGRAM_WEBHOOK_SECRET", "secret"],
    ["TELEGRAM_WEB_APP_URL", "https://example.test/exec"],
    ["TELEGRAM_ADMIN_USER_ID", "8824395869"],
    ["TELEGRAM_POLL_OFFSET", "100"]
  ]);
  const pollingTrigger = { getHandlerFunction: () => "telegramPollUpdates" };
  const otherTrigger = { getHandlerFunction: () => "otraFuncion" };
  const deleted = [];
  const requests = [];
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => values.has(key) ? values.get(key) : null,
        deleteProperty: key => values.delete(key)
      })
    },
    ScriptApp: {
      getProjectTriggers: () => [pollingTrigger, otherTrigger],
      deleteTrigger: trigger => deleted.push(trigger)
    },
    UrlFetchApp: {
      fetch: (url, options) => {
        requests.push({ url, options });
        if (url === "https://example.test/exec") {
          return { getResponseCode: () => 200, getContentText: () => "Open Tennis Telegram webhook" };
        }
        return { getContentText: () => JSON.stringify({ ok: true }) };
      }
    },
    console: { log() {} }
  });
  const result = context.telegramRegisterWebhook_();
  const payload = JSON.parse(requests[2].options.payload);
  assert.equal(result.mode, "webhook");
  assert.equal(result.pollingTriggersRemoved, 1);
  assert.deepEqual(deleted, [pollingTrigger]);
  assert.equal(values.has("TELEGRAM_POLL_OFFSET"), false);
  assert.equal(payload.drop_pending_updates, false);
  assert.equal(payload.max_connections, 1);
  assert.deepEqual(payload.allowed_updates, ["message"]);
  assert.equal(requests[0].options.followRedirects, false);
  assert.match(requests[1].url, /getUpdates\?limit=1&offset=100$/);
});

test("si la versión publicada redirige, conserva el transporte actual", () => {
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => ({
          TELEGRAM_BOT_TOKEN: "123:token",
          TELEGRAM_WEBHOOK_SECRET: "secret",
          TELEGRAM_WEB_APP_URL: "https://example.test/exec"
        })[key] || null
      })
    },
    UrlFetchApp: {
      fetch: url => {
        assert.equal(url, "https://example.test/exec");
        return { getResponseCode: () => 302 };
      }
    }
  });
  assert.throws(() => context.telegramRegisterWebhook_(), /El sondeo sigue activo/);
});

test("reiniciar el transporte elimina la cola vieja y deja un solo sondeo por minuto", () => {
  const values = new Map([
    ["TELEGRAM_BOT_TOKEN", "123:token"],
    ["TELEGRAM_POLL_OFFSET", "900"]
  ]);
  const pollingTrigger = { getHandlerFunction: () => "telegramPollUpdates" };
  const deleted = [];
  const requests = [];
  let created = 0;
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => values.has(key) ? values.get(key) : null,
        deleteProperty: key => values.delete(key)
      })
    },
    ScriptApp: {
      getProjectTriggers: () => [pollingTrigger],
      deleteTrigger: trigger => deleted.push(trigger),
      newTrigger: handler => ({
        timeBased: () => ({
          everyMinutes: minutes => ({
            create: () => { created++; return { handler, minutes }; }
          })
        })
      })
    },
    UrlFetchApp: {
      fetch: (url, options) => {
        requests.push({ url, options });
        return { getContentText: () => JSON.stringify({ ok: true }) };
      }
    }
  });
  context.telegramPollUpdates = () => ({ ok: true, processed: 0 });

  const result = context.telegramEnablePolling_({ dropPendingUpdates: true });
  const deleteRequest = requests.find(item => /deleteWebhook$/.test(item.url));
  assert.equal(JSON.parse(deleteRequest.options.payload).drop_pending_updates, true);
  assert.equal(values.has("TELEGRAM_POLL_OFFSET"), false);
  assert.deepEqual(deleted, [pollingTrigger]);
  assert.equal(created, 1);
  assert.equal(result.mode, "polling");
  assert.equal(result.pendingUpdatesDiscarded, true);
});

test("interpreta los marcadores reenviados y conserva el super tie-break", () => {
  const context = createContext();
  const cata = context.telegramParseResult_("Cata  4  1\nCami  6  6", matches, "28/11/2026");
  assert.equal(cata.matchId, "d-cata-cami");
  assert.equal(cata.summary, "Kamila Riquelme venció a Catalina Valladares 6-4, 6-1");
  assert.equal(cata.payload.set1Player1, 6);
  assert.equal(cata.payload.set2Player2, 1);
  assert.equal(cata.payload.notes, "");

  const genaro = context.telegramParseResult_("Genaro 6 5 10\nCristhian 2 7 5", matches, "28/11/2026");
  assert.equal(genaro.summary, "Genaro Espinoza venció a Cristhian Linares 6-2, 5-7, 10-5");
  assert.equal(genaro.payload.stbPlayer2, 10);
});

test("aplica la convención del club: quien pasa el W/O es el ganador", () => {
  const context = createContext();
  const pending = context.telegramParseResult_("Javier González pasa WO a Diego Cervantes", matches, "28/11/2026");
  assert.equal(pending.payload.status, "wo_j1");
  assert.equal(pending.summary, "Javier González ganó a Diego Cervantes por W/O 6-0, 6-0");
  assert.equal(pending.payload.notes, "");
});

test("reconoce alias con tildes, abreviaciones y nombres compuestos", () => {
  const context = createContext();
  const loreto = context.telegramParseResult_("Loreto 6 6\nM° José 1 1", matches, "28/11/2026");
  assert.equal(loreto.matchId, "d-loreto-mj");
  assert.equal(loreto.summary, "Loreto Pezoa venció a María José Valladares 6-1, 6-1");
});

test("separa escalerilla, amistosos, espacios libres y reservas incompletas", () => {
  const context = createContext();
  const text = `SEMANA 16

Solicitud de canchas sábado 28 de noviembre
Horario 12:00 a 22:00

⏰ 12:00 - 13:30
* Cancha 1: Cristhian Linares vs Genaro Espinoza
* Cancha 2: Catalina Valladares vs Kamila Riquelme

⏰ 15:30 - 17:00
* Cancha 1: johan - invitado
* Cancha 2: oscar / herman

⏰ 17:15 - 18:45
* Cancha 1: Juan- Luis
* Cancha 2: Libre

⏰ 20:30 - 22:00
* Cancha 1: Constanza
* Cancha 2:

Solicitud de canchas lunes 30 de noviembre
Horario 20:00 a 22:00

⏰ 20:00 - 21:00
* Cancha 1: paulo vs cesar
* Cancha 2: Tomás vs Diego (e)

⏰ 21:00 - 22:00
* Cancha 1: paulo vs cesar
* Cancha 2: Tomás vs Diego (e)`;
  const parsed = context.telegramParseSchedule_(text, matches);
  assert.equal(parsed.week, "16");
  assert.equal(parsed.counts.escalerilla, 5);
  assert.equal(parsed.counts.amistoso, 3);
  assert.equal(parsed.counts.libre, 1);
  assert.equal(parsed.counts.sin_asignar, 1);
  const mondayMatch = parsed.slots.find(slot => slot.matchId === "a-tomas-diego");
  assert.equal(mondayMatch.start, "20:00");
  assert.equal(mondayMatch.end, "22:00");
  assert.equal(mondayMatch.type, "escalerilla");
});

test("acepta solo la programación del lunes aunque no incluya la línea SEMANA", () => {
  const context = createContext();
  const text = `Solicitud de canchas lunes 30 de noviembre
Horario 20:00 a 22:00

⏰ 20:00 - 21:00
* Cancha 1:paulo vs cesar (e)
* Cancha 2: Tomás vs Diego (e)

⏰ 21:00 - 22:00
* Cancha 1:paulo vs cesar (e)
* Cancha 2:Tomás vs Diego (e)`;
  const parsed = context.telegramParseSchedule_(text, matches);
  assert.equal(parsed.week, "16");
  assert.equal(parsed.partial, true);
  assert.deepEqual(Array.from(parsed.dates), ["30/11/2026"]);
  assert.equal(parsed.slots.length, 2);
  assert.equal(parsed.slots.find(slot => slot.matchId === "a-tomas-diego").end, "22:00");
  const preview = context.telegramPendingPreview_(parsed);
  assert.match(preview, /🎾 PARTIDOS DE ESCALERILLA \(2\)/);
  assert.match(preview, /Lunes 30 de noviembre/);
  assert.match(preview, /Tomás Gómez vs Diego Fossa · Categoría A/);
});

test("detalla por separado los partidos de escalerilla y los amistosos identificados", () => {
  const context = createContext();
  const parsed = context.telegramParseSchedule_(`SEMANA 16

Solicitud de canchas sábado 28 de noviembre
Horario 12:00 a 22:00

⏰ 12:00 - 13:30
* Cancha 1: Cristhian Linares vs Genaro Espinoza
* Cancha 2: johan - invitado`, matches);
  const preview = context.telegramPendingPreview_(parsed);
  assert.match(preview, /🎾 PARTIDOS DE ESCALERILLA \(1\)/);
  assert.match(preview, /Cristhian Linares vs Genaro Espinoza · Categoría B/);
  assert.match(preview, /🤝 AMISTOSOS \/ USO DEL CLUB \(1\)/);
  assert.match(preview, /johan - invitado/);
});

test("reconoce como escalerilla abreviaciones, guiones sin espacios y la marca es", () => {
  const context = createContext();
  const parsed = context.telegramParseSchedule_(`SEMANA 13

Solicitud de canchas sábado 12 de diciembre
Horario 19:00 a 22:00

⏰ 19:00 - 20:30
* Cancha 1: Juan M - Hernán Medel (E)
* Cancha 2: Hernán Medel - invitado

Solicitud de canchas lunes 14 de diciembre
Horario 20:00 a 22:00

⏰ 20:00 - 21:00
* Cancha 1: javier-daniel ( es )
* Cancha 2: Hernan Medel - cesar (es)

⏰ 21:00 - 22:00
* Cancha 1: Javier- Daniel ( es )
* Cancha 2: Hernan Medel - Cesar (es)`, matches);
  assert.equal(parsed.counts.escalerilla, 3);
  assert.equal(parsed.counts.amistoso, 1);
  assert.equal(parsed.slots.find(slot => slot.matchId === "c-juan-hernan").label, "Juan Muñoz vs Hernán Medel");
  assert.equal(parsed.slots.find(slot => slot.matchId === "b-javier-daniel").end, "22:00");
  assert.equal(parsed.slots.find(slot => slot.matchId === "c-hernan-cesar").end, "22:00");
});

test("acepta variantes habituales de la marca de escalerilla", () => {
  const context = createContext();
  const variants = [
    "Jaime / Hernán (e)",
    "Jaime / Hernán (ES)",
    "Jaime / Hernán (esc)",
    "Jaime / Hernán (ESC.)",
    "Jaime / Hernán [esc]",
    "Jaime / Hernán (esca)",
    "Jaime / Hernán (escal)",
    "Jaime / Hernán (escalera)",
    "Jaime / Hernán (escalerilla)",
    "Jaime / Hernán ESC",
    "Jaime / Hernán escalerilla",
    "Jaime Valdebenito / Hernan Bravo (esc)",
    "Jaime /Hernan (esc)"
  ];
  variants.forEach(value => {
    const assignment = context.telegramScheduleAssignment_(value, matches);
    assert.equal(assignment.type, "escalerilla", value);
    assert.equal(assignment.matchId, "b-jaime-hernan", value);
    assert.equal(assignment.label, "Hernán Bravo vs Jaime Valdebenito", value);
  });
});

test("reconoce una jornada extraordinaria con la fecha en una línea separada", () => {
  const context = createContext();
  const parsed = context.telegramParseSchedule_(`JORNADA EXTRAORDINARIA 🎾

Horarios disponibles mañana martes para recuperar partidos de escalerilla.

Solicitud de canchas

MARTES 22 DE DICIEMBRE

Horario: 18:00 a 22:00

⏰ 18:00 - 20:00

* Cancha 1: Constanza vs Mauricio (e)
* Cancha 2:

⏰ 20:00 - 22:00
* Cancha 1: Hernán - Gonzalo
* Cancha 2: Hernan Medel - invitado`, matches);

  assert.equal(parsed.extraordinary, true);
  assert.deepEqual(Array.from(parsed.dates), ["22/12/2026"]);
  assert.equal(parsed.partial, true);
  assert.equal(parsed.counts.escalerilla, 2);
  assert.equal(parsed.counts.amistoso, 1);
  assert.equal(parsed.counts.sin_asignar, 1);
  assert.equal(parsed.slots.find(slot => slot.matchId === "c-constanza-mauricio").label, "Mauricio Bustamante vs Constanza Núñez");
  assert.equal(parsed.slots.find(slot => slot.matchId === "b-hernan-gonzalo").label, "Gonzalo Barros vs Hernán Bravo");
  assert.equal(parsed.slots.find(slot => slot.type === "amistoso").label, "Hernán Medel - invitado");
  assert.match(context.telegramPendingPreview_(parsed), /Vista previa de la jornada extraordinaria/);
});

test("publica una jornada extraordinaria desde el día anterior hasta su término", () => {
  const context = createContext();
  const schedule = { week: "", slots: [
    { date: "22/12/2026", start: "18:00", end: "20:00", court: "1", type: "escalerilla", label: "Mauricio Bustamante vs Constanza Núñez" }
  ] };
  assert.equal(context.telegramPublicSchedule_(schedule, new Date(2026, 11, 20, 23, 59)).active, false);
  assert.equal(context.telegramPublicSchedule_(schedule, new Date(2026, 11, 21, 0, 0)).active, true);
  assert.equal(context.telegramPublicSchedule_(schedule, new Date(2026, 11, 22, 23, 59)).active, true);
  assert.equal(context.telegramPublicSchedule_(schedule, new Date(2026, 11, 23, 0, 0)).active, false);
});

test("reclasifica los tres bloques guardados o pendientes sin alterar el amistoso real", () => {
  const schedule = {
    week: "13",
    slots: [
      { type: "amistoso", label: "Juan M - Hernán Medel (E)", date: "12/12/2026", start: "19:00", end: "20:30", court: "1" },
      { type: "amistoso", label: "Hernán Medel - invitado", date: "12/12/2026", start: "20:30", end: "22:00", court: "2" },
      { type: "amistoso", label: "javier-daniel ( es )", date: "14/12/2026", start: "20:00", end: "22:00", court: "1" },
      { type: "amistoso", label: "Hernan Medel - cesar (es)", date: "14/12/2026", start: "20:00", end: "22:00", court: "2" }
    ]
  };
  const pendingSchedule = Object.assign({
    kind: "schedule",
    counts: { amistoso: 4 }
  }, schedule);
  const properties = new Map([
    ["TELEGRAM_LIVE_SCHEDULE", JSON.stringify(schedule)],
    ["TELEGRAM_PENDING_8824395869", JSON.stringify(pendingSchedule)]
  ]);
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => properties.get(key) || null,
        setProperty: (key, value) => properties.set(key, value),
        getProperties: () => Object.fromEntries(properties)
      })
    },
    Logger: { log() {} }
  });
  context.adminGetDashboard_ = () => ({ matches });
  const result = context.telegramReclassifyCurrentSchedule();
  const saved = JSON.parse(properties.get("TELEGRAM_LIVE_SCHEDULE"));
  const pending = JSON.parse(properties.get("TELEGRAM_PENDING_8824395869"));
  assert.equal(result.updated, 3);
  assert.equal(result.pendingUpdated, 3);
  assert.equal(result.pendingPreviews, 1);
  assert.equal(saved.slots.filter(slot => slot.type === "escalerilla").length, 3);
  assert.equal(saved.slots.filter(slot => slot.type === "amistoso").length, 1);
  assert.equal(saved.slots.find(slot => slot.type === "amistoso").label, "Hernán Medel - invitado");
  assert.equal(pending.counts.escalerilla, 3);
  assert.equal(pending.counts.amistoso, 1);
  assert.equal(pending.slots.find(slot => slot.type === "amistoso").label, "Hernán Medel - invitado");
});

test("programacion vuelve a contrastar una clasificación antigua antes de mostrarla", () => {
  const schedule = {
    week: "16",
    slots: [
      { type: "amistoso", label: "Jaime /Hernan (esc)", date: "28/12/2026", start: "20:00", end: "22:00", court: "1" }
    ]
  };
  const properties = new Map([["TELEGRAM_LIVE_SCHEDULE", JSON.stringify(schedule)]]);
  const sent = [];
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => properties.get(key) || null,
        setProperty: (key, value) => properties.set(key, value)
      })
    }
  });
  context.adminGetDashboard_ = () => ({ matches });
  context.telegramSendMessage_ = (chatId, text) => sent.push({ chatId, text });

  context.telegramSendCurrentSchedule_("8824395869");

  const saved = JSON.parse(properties.get("TELEGRAM_LIVE_SCHEDULE"));
  assert.equal(saved.slots[0].type, "amistoso");
  assert.match(sent[0].text, /Hernán Bravo vs Jaime Valdebenito/);
  assert.doesNotMatch(sent[0].text, /AMISTOSOS \/ USO DEL CLUB/);
});

test("completa nombres de socios en amistosos nuevos y ya guardados", () => {
  const context = createContext();
  const roster = matches.concat(
    { player1: "Nicolás Collao", player2: "Luis Flores", status: "jugado" },
    { player1: "Nicolás Pérez", player2: "Rafael Silva", status: "jugado" }
  );
  const reservations = [
    ["Genaro - invitado", "Genaro Espinoza - invitado"],
    ["Genaro invitado", "Genaro Espinoza - invitado"],
    ["Nicolás C - Invitado", "Nicolás Collao - invitado"],
    ["Juan / Luis", "Juan Muñoz / Luis Flores"],
    ["Hernán - invitado", "Hernán - invitado"],
    ["Nicolás - invitado", "Nicolás - invitado"],
    ["johan - invitado", "johan - invitado"]
  ];
  const agenda = context.telegramParseSchedule_(
    ["Solicitud de canchas sábado 26 de diciembre", "19:00 - 20:30"]
      .concat(reservations.map(([input], index) => "* Cancha " + (index + 1) + ": " + input))
      .join("\n"),
    roster
  );
  const legacySlots = reservations.map(([label]) => ({ type: "amistoso", label }));
  const refreshed = context.telegramReclassifyScheduleSlots_(legacySlots, roster);
  for (const slots of [agenda.slots, refreshed.slots]) {
    assert.deepEqual(Array.from(slots, slot => slot.label), reservations.map(([, expected]) => expected));
    assert.ok(slots.every(slot => slot.type === "amistoso" && !slot.matchId && !slot.category));
  }
});

test("una marca de escalerilla no identificada queda advertida y no como amistoso", () => {
  const context = createContext();
  const assignment = context.telegramScheduleAssignment_("Jugador desconocido / Otro (esc)", matches);
  assert.equal(assignment.type, "sin_asignar");
});

test("la agenda mantiene como escalerilla los cruces ya jugados en la fecha del bloque", () => {
  const context = createContext();
  const playedCrosses = [
    { matchId: "b-jaime-cristhian", player1: "Jaime Valdebenito", player2: "Cristhian Linares", category: "B", status: "jugado", date: "24/10/2026", record: { date: "26/12/2026" } },
    { matchId: "a-angelo-diego", player1: "Angelo Basualto", player2: "Diego Fossa", category: "A", status: "jugado", date: "26/12/2026" },
    { matchId: "d-loreto-cata-ida", player1: "Catalina Valladares", player2: "Loreto Pezoa", category: "D", status: "jugado", date: "14/11/2026" },
    { matchId: "d-loreto-cata-vuelta", player1: "Loreto Pezoa", player2: "Catalina Valladares", category: "D", status: "jugado", date: "26/12/2026" }
  ];
  const roster = ["Diego Fossa", "Diego Cervantes", "Cristhian Linares", "Jaime Valdebenito",
    "Angelo Basualto", "Loreto Pezoa", "Catalina Valladares", "Aníbal Valenzuela", "Oscar Morales"];
  const { slots } = context.telegramParseSchedule_(`Solicitud de canchas sábado 26 de diciembre
09:00-10:30
* Cancha 1: Jaime Valdebenito- Cristhian Linares
* Cancha 2: diego - Angelo Basualto
10:30-12:00
* Cancha 1: Aníbal Valenzuela + Oscar Morales
* Cancha 2: Loreto Pezoa - Catalina Valladares`, playedCrosses, roster);
  const ladderSlots = slots.filter(slot => slot.type === "escalerilla");
  assert.deepEqual(Array.from(ladderSlots, slot => slot.matchId), ["b-jaime-cristhian", "a-angelo-diego", "d-loreto-cata-vuelta"]);
  assert.equal(ladderSlots[1].label, "Angelo Basualto vs Diego Fossa");
  const legacySlot = { date: "26/12/2026", type: "amistoso", label: "diego - Angelo Basualto" };
  const updated = context.telegramReclassifyScheduleSlots_([legacySlot], playedCrosses, roster);
  assert.equal(updated.slots[0].type, "escalerilla");
  assert.equal(updated.slots[0].player2, "Diego Fossa");
  assert.equal(context.telegramScheduleAssignment_(legacySlot.label, playedCrosses, roster, "28/12/2026").type, "amistoso");
  assert.equal(context.telegramScheduleAssignment_("Jaime Valdebenito + Cristhian Linares", playedCrosses, roster, "26/12/2026").type, "amistoso");
});

test("la vista previa completa nombres usando el padrón activo y no la lista de cruces", () => {
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => key === "TELEGRAM_ADMIN_USER_ID" ? "123" : null
      })
    }
  });
  context.adminToday_ = () => "25/12/2026";
  context.adminGetDashboard_ = options => {
    assert.equal(options.includeActiveClubNames, true);
    return { matches, clubNames: ["Genaro Espinoza", "Nicolás Collao", "Aníbal Valenzuela", "Oscar Morales", "Luis Flores"] };
  };
  const sent = [];
  context.telegramSetPending_ = () => {};
  context.telegramSendMessage_ = (chatId, text) => sent.push(text);
  context.telegramHandleUpdate_({
    message: {
      from: { id: 123 },
      chat: { id: 123, type: "private" },
      text: "Solicitud de canchas sábado 26 de diciembre\n19:00 - 20:30\n" +
        "* Cancha 1: Genaro - invitado\n* Cancha 2: Nicolás C - invitado\n* Cancha 3: Javier - invitado\n" +
        "* Cancha 4: Aníbal + oscar\n* Cancha 5: Mica - Luis Flores"
    }
  }, { skipClaim: true });
  assert.match(sent[0], /Genaro Espinoza - invitado/);
  assert.match(sent[0], /Nicolás Collao - invitado/);
  assert.match(sent[0], /Javier - invitado/);
  assert.doesNotMatch(sent[0], /Javier González/);
  assert.match(sent[0], /Aníbal Valenzuela \+ Oscar Morales/);
  assert.match(sent[0], /Mica - Luis Flores/);
});

test("interpreta enero del año siguiente y jornadas extraordinarias en cualquier día", () => {
  const context = createContext();
  const parsed = context.telegramParseSchedule_(`JORNADA EXTRAORDINARIA
SÁBADO 2 DE ENERO
12.00 – 13.30
Cancha 1: Genaro - invitado
martes 5/1
20:00 a 22:00
Cancha 2: Libre`, [], [], "29/12/2026");
  assert.deepEqual(Array.from(parsed.slots, slot => [slot.date, slot.start, slot.rawLabel]), [
    ["2/1/2027", "12:00", "Genaro - invitado"], ["5/1/2027", "20:00", "Libre"]
  ]);
  assert.throws(() => context.telegramDateHeader_("domingo 2 de enero", "29/12/2026"), /cae sabado/);
});

test("responde con el motivo cuando un mensaje no se puede interpretar", () => {
  const sent = [];
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => key === "TELEGRAM_ADMIN_USER_ID" ? "8824395869" : null
      })
    }
  });
  context.adminGetDashboard_ = () => ({ matches });
  context.telegramSendMessage_ = (chatId, text) => sent.push({ chatId, text });
  context.telegramHandleUpdate_({
    update_id: 501,
    message: {
      from: { id: 8824395869 },
      chat: { id: 8824395869, type: "private" },
      text: "Solicitud de canchas lunes 30 de noviembre"
    }
  }, { skipClaim: true });
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /No pude interpretar/);
  assert.match(sent[0].text, /No se guardó nada/);
});

test("confirmar solo el lunes conserva la programación del sábado", () => {
  const stored = new Map([["TELEGRAM_LIVE_SCHEDULE", JSON.stringify({
    week: "16",
    slots: [{ date: "28/11/2026", start: "12:00", end: "13:30", court: "1", label: "A vs B", type: "escalerilla" }]
  })]]);
  const sent = [];
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => stored.has(key) ? stored.get(key) : null,
        setProperty: (key, value) => stored.set(key, value),
        deleteProperty: key => stored.delete(key)
      })
    },
    LockService: {
      getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
    }
  });
  context.telegramGetPending_ = () => ({
    kind: "schedule",
    week: "16",
    partial: true,
    dates: ["30/11/2026"],
    slots: [{ date: "30/11/2026", start: "20:00", end: "22:00", court: "2", label: "Tomás Gómez vs Diego Fossa", type: "escalerilla" }]
  });
  context.telegramSendMessage_ = (chatId, text) => sent.push({ chatId, text });
  context.telegramConfirmPending_("8824395869");
  const saved = JSON.parse(stored.get("TELEGRAM_LIVE_SCHEDULE"));
  assert.deepEqual(Array.from(saved.slots, slot => slot.date), ["28/11/2026", "30/11/2026"]);
  assert.match(sent[0].text, /Programación actualizada/);
});

test("suspender hoy retira solo la agenda operativa y conserva los partidos oficiales", () => {
  const stored = new Map([["TELEGRAM_LIVE_SCHEDULE", JSON.stringify({
    week: "16",
    slots: [
      { date: "28/11/2026", start: "12:00", end: "13:30", court: "1", label: "A vs B", type: "escalerilla" },
      { date: "30/11/2026", start: "20:00", end: "22:00", court: "1", label: "César Maturana vs Paulo Barrera", type: "escalerilla" },
      { date: "30/11/2026", start: "20:00", end: "22:00", court: "2", label: "Tomás Gómez vs Diego Fossa", type: "escalerilla" }
    ]
  })]]);
  const sent = [];
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => stored.has(key) ? stored.get(key) : null,
        setProperty: (key, value) => stored.set(key, value),
        deleteProperty: key => stored.delete(key)
      })
    },
    LockService: {
      getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
    }
  });
  context.telegramGetPending_ = () => ({
    kind: "schedule_cancel",
    date: "30/11/2026",
    reason: "Cambio de focos",
    affectedSlots: 2
  });
  context.telegramSendMessage_ = (chatId, text) => sent.push({ chatId, text });
  context.adminSaveMatch_ = () => { throw new Error("no debe modificar el fixture"); };
  context.telegramConfirmPending_("8824395869");
  const saved = JSON.parse(stored.get("TELEGRAM_LIVE_SCHEDULE"));
  assert.deepEqual(Array.from(saved.slots, slot => slot.date), ["28/11/2026"]);
  assert.equal(saved.suspensions[0].date, "30/11/2026");
  assert.equal(saved.suspensions[0].reason, "Cambio de focos");
  assert.match(sent[0].text, /programación oficial no fue modificada/i);
});

test("suspender sábado elige el próximo sábado publicado aunque todavía sea jueves", () => {
  const stored = new Map([["TELEGRAM_LIVE_SCHEDULE", JSON.stringify({
    week: "17",
    slots: [
      { date: "05/12/2026", start: "12:00", end: "13:30", court: "1", label: "A vs B", type: "escalerilla" },
      { date: "07/12/2026", start: "20:00", end: "21:00", court: "1", label: "C vs D", type: "escalerilla" }
    ]
  })]]);
  const sent = [];
  let pending;
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: key => stored.has(key) ? stored.get(key) : null })
    }
  });
  context.adminToday_ = () => "03/12/2026";
  context.telegramSetPending_ = (chatId, value) => { pending = value; };
  context.telegramSendMessage_ = (chatId, text) => sent.push(text);
  context.telegramPrepareSaturdaySuspension_("8824395869", "Cambio de focos");
  assert.equal(pending.kind, "schedule_cancel");
  assert.equal(pending.date, "5/12/2026");
  assert.equal(pending.affectedSlots, 1);
  assert.match(sent[0], /Sábado 5 de diciembre/i);
  assert.match(sent[0], /programación oficial/i);
});

test("suspender fecha permite elegir directamente un día futuro publicado", () => {
  const stored = new Map([["TELEGRAM_LIVE_SCHEDULE", JSON.stringify({
    week: "17",
    slots: [{ date: "07/12/2026", start: "20:00", end: "21:00", court: "1", label: "A vs B", type: "escalerilla" }]
  })]]);
  let pending;
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: key => stored.has(key) ? stored.get(key) : null })
    }
  });
  context.telegramSetPending_ = (chatId, value) => { pending = value; };
  context.telegramSendMessage_ = () => {};
  context.telegramPrepareScheduleSuspension_("8824395869", "Mantención", "07-12-2026");
  assert.equal(pending.date, "7/12/2026");
  assert.equal(pending.reason, "Mantención");
});

test("confirma dos resultados del día mediante el mismo flujo seguro del bot", () => {
  const saved = [];
  const sent = [];
  let pending;
  const context = createContext({
    LockService: {
      getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
    }
  });
  context.adminGetDashboard_ = () => ({ matches });
  context.telegramGetPending_ = () => pending;
  context.telegramClearPending_ = () => {};
  context.telegramSendMessage_ = (chatId, text) => sent.push(text);
  context.adminSaveMatch_ = payload => saved.push(payload);

  pending = context.telegramParseResult_("Tomás 4 6 10\nDiego 6 2 7", matches, "30/11/2026");
  context.telegramConfirmPending_("8824395869");
  pending = context.telegramParseResult_("Paulo 6 6\nCésar 4 3", matches, "30/11/2026");
  context.telegramConfirmPending_("8824395869");

  assert.equal(saved.length, 2);
  assert.deepEqual(Array.from(saved, payload => payload.matchId), ["a-tomas-diego", "c-paulo-cesar"]);
  assert.deepEqual(Array.from(saved, payload => payload.date), ["30/11/2026", "30/11/2026"]);
  assert.match(sent[0], /Resultado guardado: Tomás Gómez venció a Diego Fossa/);
  assert.match(sent[1], /Resultado guardado: Paulo Barrera venció a César Maturana/);
});

test("una nueva programación del día deja sin efecto su suspensión operativa", () => {
  const stored = new Map([["TELEGRAM_LIVE_SCHEDULE", JSON.stringify({
    week: "16",
    slots: [],
    suspensions: [{ date: "30/11/2026", reason: "Cambio de focos" }]
  })]]);
  const context = createContext({
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: key => stored.has(key) ? stored.get(key) : null,
        setProperty: (key, value) => stored.set(key, value),
        deleteProperty: key => stored.delete(key)
      })
    },
    LockService: {
      getScriptLock: () => ({ waitLock() {}, releaseLock() {} })
    }
  });
  context.telegramGetPending_ = () => ({
    kind: "schedule",
    week: "16",
    partial: true,
    dates: ["30/11/2026"],
    slots: [{ date: "30/11/2026", start: "20:00", end: "22:00", court: "2", label: "Tomás Gómez vs Diego Fossa", type: "escalerilla" }]
  });
  context.telegramSendMessage_ = () => {};
  context.telegramConfirmPending_("8824395869");
  const saved = JSON.parse(stored.get("TELEGRAM_LIVE_SCHEDULE"));
  assert.equal(saved.slots.length, 1);
  assert.deepEqual(Array.from(saved.suspensions), []);
});

test("publica una sola tarjeta desde el domingo y retira cada día al terminar", () => {
  const context = createContext();
  const schedule = {
    week: "16",
    updatedAt: "2026-11-29T10:00:00.000Z",
    slots: [
      { date: "28/11/2026", start: "12:00", end: "13:30", court: "1", type: "escalerilla", label: "A vs B" },
      { date: "30/11/2026", start: "20:00", end: "22:00", court: "2", type: "escalerilla", label: "Tomás Gómez vs Diego Fossa" }
    ]
  };
  const sundayBefore = context.telegramPublicSchedule_(schedule, new Date(2026, 10, 22, 0, 0));
  assert.equal(sundayBefore.cards[0].title, "Programación");
  assert.deepEqual(Array.from(sundayBefore.cards[0].days, day => day.label), ["Sábado 28 de noviembre", "Lunes 30 de noviembre"]);

  const afterSaturday = context.telegramPublicSchedule_(schedule, new Date(2026, 10, 29, 0, 0));
  assert.deepEqual(Array.from(afterSaturday.cards[0].days, day => day.label), ["Lunes 30 de noviembre"]);
  assert.equal(context.telegramPublicSchedule_(schedule, new Date(2026, 10, 30, 23, 59)).active, true);
  assert.equal(context.telegramPublicSchedule_(schedule, new Date(2026, 11, 1, 0, 0)).active, false);
});

test("una programación solo del lunes comienza el domingo anterior", () => {
  const context = createContext();
  const schedule = { week: "16", slots: [
    { date: "30/11/2026", start: "20:00", end: "22:00", court: "2", type: "escalerilla", label: "Tomás Gómez vs Diego Fossa" }
  ] };
  assert.equal(context.telegramPublicSchedule_(schedule, new Date(2026, 10, 28, 23, 59)).active, false);
  assert.equal(context.telegramPublicSchedule_(schedule, new Date(2026, 10, 29, 0, 0)).active, true);
});
