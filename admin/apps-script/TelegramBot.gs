var TELEGRAM_WEBHOOK_RECEIPT = "Open Tennis Telegram webhook";

function doPost(request) {
  try {
    telegramHandleWebhook_(request || {});
  } catch (error) {
    console.error("Falló el procesamiento de una entrega de Telegram.");
    throw new Error("No se pudo procesar la entrega de Telegram.");
  }
  // Telegram exige una respuesta directa. ContentService devuelve una redirección.
  return HtmlService.createHtmlOutput(TELEGRAM_WEBHOOK_RECEIPT);
}

function telegramConfigureBot(token, adminUserId) {
  adminAssertAuthorized_();
  var cleanToken = String(token || "").trim();
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(cleanToken)) throw new Error("La clave del bot no es válida.");

  var properties = PropertiesService.getScriptProperties();
  properties.setProperty(ADMIN_CONFIG.TELEGRAM_BOT_TOKEN_PROPERTY, cleanToken);
  if (String(adminUserId || "").trim()) {
    properties.setProperty(ADMIN_CONFIG.TELEGRAM_ADMIN_USER_ID_PROPERTY, String(adminUserId).trim());
  }
  if (!properties.getProperty(ADMIN_CONFIG.TELEGRAM_WEBHOOK_SECRET_PROPERTY)) {
    properties.setProperty(
      ADMIN_CONFIG.TELEGRAM_WEBHOOK_SECRET_PROPERTY,
      Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "")
    );
  }
  telegramRegisterCommands_();
  return telegramEnablePolling_({ dropPendingUpdates: true });
}

function telegramRegisterCommands() {
  adminAssertAuthorized_();
  return telegramRegisterCommands_();
}

function telegramRegisterCommands_() {
  var token = PropertiesService.getScriptProperties().getProperty(ADMIN_CONFIG.TELEGRAM_BOT_TOKEN_PROPERTY);
  if (!token) throw new Error("El bot no tiene una clave configurada.");
  var commands = [
    { command: "ayuda", description: "Ver todos los comandos y ejemplos" },
    { command: "programacion", description: "Revisar la programación operativa vigente" },
    { command: "agenda", description: "Consultar el calendario del piloto, por fecha" },
    { command: "modificar", description: "Eliminar, mover o corregir un bloque del piloto" },
    { command: "suspender_hoy", description: "Suspender solo la programación de hoy" },
    { command: "suspender_sabado", description: "Suspender el próximo sábado publicado" },
    { command: "suspender_fecha", description: "Suspender una fecha específica" },
    { command: "confirmar", description: "Guardar la operación mostrada" },
    { command: "cancelar", description: "Descartar la operación mostrada" }
  ];
  var response = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/setMyCommands", {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ commands: commands }),
    muteHttpExceptions: true
  });
  var result = JSON.parse(response.getContentText() || "{}");
  if (!result.ok) throw new Error("Telegram no pudo actualizar el menú de comandos: " + (result.description || "error desconocido"));
  return { ok: true, commands: commands.length };
}

function telegramAuthorizeAdmin(userId) {
  adminAssertAuthorized_();
  var cleanId = String(userId || "").trim();
  if (!/^\d+$/.test(cleanId)) throw new Error("El ID de Telegram no es válido.");
  PropertiesService.getScriptProperties()
    .setProperty(ADMIN_CONFIG.TELEGRAM_ADMIN_USER_ID_PROPERTY, cleanId);
  return { ok: true, adminUserId: cleanId };
}

function telegramRemovePublicBotNotes() {
  adminAssertAuthorized_();
  var spreadsheet = adminGetSpreadsheet_();
  var sheet = adminGetSheetByGid_(spreadsheet, ADMIN_CONFIG.REGISTRO_GID);
  var notesColumn = ADMIN_CONFIG.COLUMNS.REGISTRO.NOTES + 1;
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return { ok: true, cleared: 0 };

  var range = sheet.getRange(2, notesColumn, lastRow - 1, 1);
  var values = range.getDisplayValues();
  var cleared = 0;
  var cleaned = values.map(function(row) {
    var note = String(row[0] || "").trim();
    if (adminNormalizeText_(note).indexOf("registrado mediante el bot de telegram") >= 0) {
      cleared++;
      return [""];
    }
    return [note];
  });

  if (cleared) {
    range.setValues(cleaned);
    SpreadsheetApp.flush();
  }
  return { ok: true, cleared: cleared };
}

function telegramRegisterWebhook() {
  adminAssertAuthorized_();
  var lock = LockService.getUserLock();
  lock.waitLock(15000);
  try {
    var result = telegramRegisterWebhook_();
    console.log("Recepción directa activa. Sondeos retirados: " + result.pollingTriggersRemoved);
    return result;
  } finally {
    lock.releaseLock();
  }
}

function telegramRegisterWebhook_() {
  var properties = PropertiesService.getScriptProperties();
  var token = properties.getProperty(ADMIN_CONFIG.TELEGRAM_BOT_TOKEN_PROPERTY);
  var secret = properties.getProperty(ADMIN_CONFIG.TELEGRAM_WEBHOOK_SECRET_PROPERTY);
  var deploymentUrl = properties.getProperty(ADMIN_CONFIG.TELEGRAM_WEB_APP_URL_PROPERTY) || ScriptApp.getService().getUrl();
  if (!token || !secret || !deploymentUrl) throw new Error("Falta configurar o desplegar el bot.");

  var probe = UrlFetchApp.fetch(deploymentUrl, {
    method: "post",
    contentType: "application/json",
    payload: "{}",
    followRedirects: false,
    muteHttpExceptions: true
  });
  if (probe.getResponseCode() !== 200 || probe.getContentText().indexOf(TELEGRAM_WEBHOOK_RECEIPT) < 0) {
    throw new Error("La versión publicada no acepta entregas directas. El sondeo sigue activo.");
  }

  // Marca como recibidos únicamente los mensajes que el sondeo ya procesó.
  var offset = Number(properties.getProperty(ADMIN_CONFIG.TELEGRAM_POLL_OFFSET_PROPERTY) || 0);
  if (offset > 0) {
    var acknowledgement = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/getUpdates?limit=1&offset=" + offset, {
      muteHttpExceptions: true
    });
    if (!JSON.parse(acknowledgement.getContentText() || "{}").ok) {
      throw new Error("No se pudo comprobar la cola del bot. El sondeo sigue activo.");
    }
  }

  var webhookUrl = deploymentUrl + (deploymentUrl.indexOf("?") >= 0 ? "&" : "?") +
    "telegram=" + encodeURIComponent(secret);
  var response = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/setWebhook", {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      url: webhookUrl,
      allowed_updates: ["message"],
      max_connections: 1,
      drop_pending_updates: false
    }),
    muteHttpExceptions: true
  });
  var result = JSON.parse(response.getContentText() || "{}");
  if (!result.ok) throw new Error("Telegram rechazó el webhook: " + (result.description || "error desconocido"));
  var pollingTriggers = ScriptApp.getProjectTriggers().filter(function(trigger) {
    return trigger.getHandlerFunction() === "telegramPollUpdates";
  });
  pollingTriggers.forEach(function(trigger) { ScriptApp.deleteTrigger(trigger); });
  properties.deleteProperty(ADMIN_CONFIG.TELEGRAM_POLL_OFFSET_PROPERTY);
  return {
    ok: true,
    mode: "webhook",
    webhookConfigured: true,
    pollingTriggersRemoved: pollingTriggers.length,
    adminConfigured: Boolean(properties.getProperty(ADMIN_CONFIG.TELEGRAM_ADMIN_USER_ID_PROPERTY))
  };
}

function telegramEnablePolling() {
  adminAssertAuthorized_();
  return telegramEnablePolling_({ dropPendingUpdates: false });
}

function telegramResetToReliablePolling() {
  adminAssertAuthorized_();
  return telegramEnablePolling_({ dropPendingUpdates: true });
}

function telegramEnablePolling_(options) {
  options = options || {};
  var dropPendingUpdates = Boolean(options.dropPendingUpdates);
  var properties = PropertiesService.getScriptProperties();
  var token = properties.getProperty(ADMIN_CONFIG.TELEGRAM_BOT_TOKEN_PROPERTY);
  if (!token) throw new Error("El bot no tiene una clave configurada.");

  var response = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/deleteWebhook", {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ drop_pending_updates: dropPendingUpdates }),
    muteHttpExceptions: true
  });
  var result = JSON.parse(response.getContentText() || "{}");
  if (!result.ok) throw new Error("No se pudo desactivar el webhook: " + (result.description || "error desconocido"));

  telegramRegisterCommands_();

  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (trigger.getHandlerFunction() === "telegramPollUpdates") ScriptApp.deleteTrigger(trigger);
  });
  if (dropPendingUpdates) properties.deleteProperty(ADMIN_CONFIG.TELEGRAM_POLL_OFFSET_PROPERTY);
  ScriptApp.newTrigger("telegramPollUpdates").timeBased().everyMinutes(1).create();

  var firstRun = telegramPollUpdates();
  return {
    ok: true,
    mode: "polling",
    intervalMinutes: 1,
    pendingUpdatesDiscarded: dropPendingUpdates,
    processedNow: firstRun && firstRun.processed || 0
  };
}

function telegramPollUpdates() {
  var lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return { ok: true, skipped: true, processed: 0 };
  try {
    var properties = PropertiesService.getScriptProperties();
    var token = properties.getProperty(ADMIN_CONFIG.TELEGRAM_BOT_TOKEN_PROPERTY);
    if (!token) throw new Error("El bot no tiene una clave configurada.");

    var offset = Number(properties.getProperty(ADMIN_CONFIG.TELEGRAM_POLL_OFFSET_PROPERTY) || 0);
    var url = "https://api.telegram.org/bot" + token + "/getUpdates?timeout=0&limit=100&allowed_updates=" +
      encodeURIComponent(JSON.stringify(["message"]));
    if (offset > 0) url += "&offset=" + encodeURIComponent(String(offset));

    var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    var result = JSON.parse(response.getContentText() || "{}");
    if (!result.ok) throw new Error("Telegram no entregó las novedades: " + (result.description || "error desconocido"));

    var updates = result.result || [];
    var processed = 0;
    var failed = 0;
    for (var index = 0; index < updates.length; index++) {
      var update = updates[index];
      try {
        // getUpdates + offset ya garantiza que cada mensaje se entregue una sola vez.
        // El filtro del webhook no se debe volver a aplicar en este modo.
        telegramHandleUpdate_(update, { skipClaim: true });
        processed++;
        var nextOffset = Number(update.update_id) + 1;
        if (Number.isFinite(nextOffset)) {
          properties.setProperty(ADMIN_CONFIG.TELEGRAM_POLL_OFFSET_PROPERTY, String(nextOffset));
        }
      } catch (error) {
        failed++;
        console.error("Telegram polling update " + update.update_id + ": " + (error && error.stack || error));
        // No avanzamos el offset: el siguiente ciclo debe reintentar este
        // mensaje antes de procesar los posteriores y conservar el orden real.
        break;
      }
    }
    console.log("Telegram polling: recibidos=" + updates.length + ", procesados=" + processed + ", fallidos=" + failed);
    return { ok: true, received: updates.length, processed: processed, failed: failed };
  } finally {
    lock.releaseLock();
  }
}

function telegramTransportStatus() {
  adminAssertAuthorized_();
  var properties = PropertiesService.getScriptProperties();
  var token = properties.getProperty(ADMIN_CONFIG.TELEGRAM_BOT_TOKEN_PROPERTY);
  if (!token) throw new Error("El bot no tiene una clave configurada.");
  var response = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/getWebhookInfo", {
    muteHttpExceptions: true
  });
  var result = JSON.parse(response.getContentText() || "{}");
  if (!result.ok) throw new Error("No se pudo consultar Telegram: " + (result.description || "error desconocido"));
  var info = result.result || {};
  var triggers = ScriptApp.getProjectTriggers().filter(function(trigger) {
    return trigger.getHandlerFunction() === "telegramPollUpdates";
  }).length;
  return {
    ok: true,
    webhookActive: Boolean(info.url),
    pendingUpdates: Number(info.pending_update_count || 0),
    lastError: String(info.last_error_message || ""),
    pollingTriggers: triggers,
    pollOffset: properties.getProperty(ADMIN_CONFIG.TELEGRAM_POLL_OFFSET_PROPERTY) || ""
  };
}

function telegramHandleWebhook_(request) {
  var properties = PropertiesService.getScriptProperties();
  var expectedSecret = properties.getProperty(ADMIN_CONFIG.TELEGRAM_WEBHOOK_SECRET_PROPERTY);
  var receivedSecret = request && request.parameter && request.parameter.telegram;
  if (!expectedSecret || receivedSecret !== expectedSecret) return;

  var update = JSON.parse(String(request.postData && request.postData.contents || "{}"));
  if (!telegramClaimUpdate_(update.update_id)) return;
  try {
    return telegramHandleUpdate_(update, { skipClaim: true });
  } catch (error) {
    // Si Telegram o Google fallan antes de responder, permitimos que el mismo
    // update se procese nuevamente en el siguiente intento.
    telegramReleaseUpdate_(update.update_id);
    throw error;
  }
}

function telegramHandleUpdate_(update, options) {
  var properties = PropertiesService.getScriptProperties();
  if (!(options && options.skipClaim) && !telegramClaimUpdate_(update.update_id)) return;
  var message = update.message;
  if (!message || !message.from || !message.chat || message.chat.type !== "private") return;

  var chatId = String(message.chat.id || "");
  var userId = String(message.from.id || "");
  var text = String(message.text || message.caption || "").trim();
  if (!text) return telegramSendMessage_(chatId, "Por ahora necesito que me envíes el resultado o la programación como texto.");

  var adminId = properties.getProperty(ADMIN_CONFIG.TELEGRAM_ADMIN_USER_ID_PROPERTY);
  if (!adminId) {
    if (/^\/start(?:@\w+)?$/i.test(text)) {
      telegramSendMessage_(chatId,
        "Bot creado correctamente. Tu ID de Telegram es " + userId +
        ". Falta autorizar este ID desde el administrador antes de modificar datos.");
    }
    return;
  }
  if (userId !== adminId || chatId !== adminId) return;

  if (/^\/start(?:@\w+)?$/i.test(text) || /^\/ayuda(?:@\w+)?$/i.test(text)) {
    return telegramSendMessage_(chatId, telegramHelpText_());
  }
  if (/^\/cancelar(?:@\w+)?$/i.test(text)) {
    telegramClearPending_(chatId);
    return telegramSendMessage_(chatId, "Operación cancelada. No se modificó ningún dato.");
  }
  if (/^\/confirmar(?:@\w+)?$/i.test(text)) return telegramConfirmPending_(chatId);
  if (/^\/programacion(?:@\w+)?$/i.test(text)) return telegramSendCurrentSchedule_(chatId);
  var agendaCommand = text.match(/^\/(agenda|modificar|programacion)(?:@\w+)?(?:\s+(.+))?$/i);
  if (agendaCommand) {
    try { return telegramAgendaList_(chatId, agendaCommand[2], agendaCommand[1].toLowerCase() === "modificar"); }
    catch (error) { return telegramSendMessage_(chatId, error.message); }
  }
  var agendaEdit = text.match(/^(\d{1,3})\s+(eliminar|mover|cambiar)(?:\s+(.+))?$/i);
  if (agendaEdit) {
    try { return telegramAgendaEdit_(chatId, Number(agendaEdit[1]), agendaEdit[2].toLowerCase(), agendaEdit[3]); }
    catch (error) { return telegramSendMessage_(chatId, error.message); }
  }
  var suspendToday = text.match(/^\/suspender_hoy(?:@\w+)?(?:\s+(.+))?$/i) ||
    text.match(/^suspender\s+(?:la\s+)?programaci[oó]n\s+de\s+hoy(?:\s+por\s+(.+))?$/i);
  if (suspendToday) return telegramPrepareScheduleSuspension_(chatId, suspendToday[1] || "Uso de canchas suspendido");
  var suspendSaturday = text.match(/^\/suspender_sabado(?:@\w+)?(?:\s+(.+))?$/i) ||
    text.match(/^suspender\s+(?:la\s+)?programaci[oó]n\s+(?:del\s+)?s[aá]bado(?:\s+por\s+(.+))?$/i);
  if (suspendSaturday) return telegramPrepareSaturdaySuspension_(chatId, suspendSaturday[1] || "Uso de canchas suspendido");
  var suspendDate = text.match(/^\/suspender_fecha(?:@\w+)?\s+(\d{1,2}[\/-]\d{1,2}[\/-]\d{4})(?:\s+(.+))?$/i);
  if (suspendDate) {
    return telegramPrepareScheduleSuspension_(chatId, suspendDate[2] || "Uso de canchas suspendido", suspendDate[1]);
  }

  try {
    var isSchedule = /solicitud\s+de\s+canchas|^\s*\*?\s*cancha\s+\d+\s*:/im.test(text);
    var parsed;
    if (isSchedule) {
      var today = adminToday_();
      var candidate = telegramParseSchedule_(text, [], [], today);
      var future = candidate.dates.filter(function(date) { return adminComparableDate_(date) >= "2027-01-01"; });
      if (future.length) {
        if (future.length !== candidate.dates.length) throw new Error("Envía las fechas de 2026 y del piloto 2027 en mensajes separados.");
        return telegramAgendaPreview_(chatId, candidate.slots.map(function(slot) {
          return { day: adminComparableDate_(slot.date), start: slot.start, end: slot.end, court: slot.court, label: slot.rawLabel };
        }));
      }
      var dashboard = adminGetDashboard_({ matchesOnly: true, includeActiveClubNames: true });
      parsed = telegramParseSchedule_(text, dashboard.matches || [], dashboard.clubNames, today);
    } else {
      var dashboard = adminGetDashboard_({ matchesOnly: true });
      parsed = telegramParseResult_(text, dashboard.matches || [], adminToday_());
    }
    telegramSetPending_(chatId, parsed);
    return telegramSendMessage_(chatId, telegramPendingPreview_(parsed));
  } catch (error) {
    return telegramSendMessage_(chatId,
      "No pude interpretar ese mensaje. No se guardó nada.\n\n" +
      String(error && error.message || error) +
      "\n\nCorrige el texto y vuelve a enviarlo, o usa /ayuda.");
  }
}

function telegramClaimUpdate_(updateId) {
  var numericId = Number(updateId);
  if (!Number.isFinite(numericId) || numericId < 0) return true;

  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var cache = CacheService.getScriptCache();
    var key = telegramUpdateCacheKey_(numericId);
    if (cache.get(key)) return false;
    // Apps Script admite hasta seis horas. Es suficiente para cubrir los
    // reintentos de Telegram sin bloquear updates nuevos o fuera de orden.
    cache.put(key, "1", 21600);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function telegramReleaseUpdate_(updateId) {
  var numericId = Number(updateId);
  if (!Number.isFinite(numericId) || numericId < 0) return;
  CacheService.getScriptCache().remove(telegramUpdateCacheKey_(numericId));
}

function telegramUpdateCacheKey_(updateId) {
  return "telegram_update_" + String(updateId);
}

function telegramHelpText_() {
  return [
    "Open Tennis Huechuraba",
    "",
    "Siempre te mostraré una vista previa. Ningún dato se guarda hasta que respondas /confirmar.",
    "",
    "RESULTADOS",
    "Envía dos líneas, con el nombre y los games de cada jugador:",
    "Tomás 6 4 10",
    "Diego 3 6 7",
    "Para un W/O: Javier pasa WO a Diego",
    "El resultado se propone con la fecha de hoy y solo para un cruce pendiente.",
    "",
    "PROGRAMACIÓN OPERATIVA",
    "Pega el mensaje completo, un solo día o varios días. Acepto jornadas ordinarias y extraordinarias cualquier día de la semana. Esto no cambia la programación oficial de la escalerilla.",
    "/programacion · revisar la programación operativa vigente",
    "/agenda [fecha] · ver los bloques guardados en el piloto 2027",
    "/modificar [fecha] · elegir un bloque para moverlo, liberarlo o corregir los nombres",
    "Puedes escribir sábado 2 de enero, 2/1/2027 o 2027-01-02. Si omites el año, buscaré la próxima fecha.",
    "",
    "SUSPENSIONES OPERATIVAS",
    "/suspender_hoy [motivo] · suspender los bloques de hoy",
    "/suspender_sabado [motivo] · suspender el próximo sábado publicado",
    "/suspender_fecha DD/MM/AAAA [motivo] · suspender una fecha publicada",
    "Ejemplo: /suspender_sabado Cambio de focos",
    "Ejemplo: /suspender_fecha 05/12/2026 Concierto municipal",
    "Las suspensiones no modifican el fixture oficial, los partidos pendientes ni la fecha real de juego.",
    "",
    "CONFIRMAR O DESCARTAR",
    "/confirmar · guardar la última vista previa",
    "/cancelar · descartarla sin modificar datos",
    "/ayuda · volver a ver todas estas instrucciones"
  ].join("\n");
}

function telegramPrepareSaturdaySuspension_(chatId, reason) {
  var raw = PropertiesService.getScriptProperties().getProperty(ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY);
  var schedule = raw ? JSON.parse(raw) : { week: "", slots: [] };
  var today = telegramDateObject_(adminNormalizeDate_(adminToday_()));
  var dates = (schedule.slots || []).map(function(slot) { return slot.date; }).filter(function(date, index, all) {
    return all.indexOf(date) === index;
  }).map(function(date) {
    return { text: date, value: telegramDateObject_(date) };
  }).filter(function(item) {
    return item.value && item.value.getDay() === 6 && item.value.getTime() >= today.getTime();
  }).sort(function(first, second) {
    return first.value.getTime() - second.value.getTime();
  });
  if (!dates.length) {
    return telegramSendMessage_(chatId, "No hay un sábado futuro publicado en la programación operativa.");
  }
  return telegramPrepareScheduleSuspension_(chatId, reason, dates[0].text);
}

function telegramPrepareScheduleSuspension_(chatId, reason, targetDate) {
  var date = adminNormalizeDate_(targetDate || adminToday_());
  var raw = PropertiesService.getScriptProperties().getProperty(ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY);
  var schedule = raw ? JSON.parse(raw) : { week: "", slots: [] };
  var affected = (schedule.slots || []).filter(function(slot) {
    try { return adminNormalizeDate_(slot.date) === date; }
    catch (error) { return false; }
  });
  if (!affected.length) {
    return telegramSendMessage_(chatId,
      "No hay bloques publicados para " + telegramPublicDayLabel_(telegramDateObject_(date)) + ".");
  }
  var pending = {
    kind: "schedule_cancel",
    date: date,
    reason: String(reason || "Uso de canchas suspendido").trim(),
    affectedSlots: affected.length
  };
  telegramSetPending_(chatId, pending);
  return telegramSendMessage_(chatId, telegramScheduleSuspensionPreview_(pending));
}

function telegramScheduleSuspensionPreview_(pending) {
  var date = telegramDateObject_(pending.date);
  return [
    "Vista previa de suspensión",
    telegramPublicDayLabel_(date),
    "Se retirarán " + pending.affectedSlots + " bloques de la programación semanal publicada.",
    "Motivo: " + pending.reason,
    "",
    "Esto no modifica la programación oficial, los partidos pendientes ni la fecha real de juego.",
    "",
    "Responde /confirmar para suspenderla o /cancelar para descartar."
  ].join("\n");
}

function telegramSendMessage_(chatId, text) {
  var token = PropertiesService.getScriptProperties().getProperty(ADMIN_CONFIG.TELEGRAM_BOT_TOKEN_PROPERTY);
  if (!token) throw new Error("El bot no tiene una clave configurada.");
  var response = UrlFetchApp.fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ chat_id: chatId, text: String(text || ""), disable_web_page_preview: true }),
    muteHttpExceptions: true
  });
  var result = JSON.parse(response.getContentText() || "{}");
  if (!result.ok) throw new Error("No se pudo responder por Telegram: " + (result.description || "error desconocido"));
  return result;
}

function telegramSetPending_(chatId, pending) {
  var record = Object.assign({}, pending, { createdAt: new Date().toISOString() });
  PropertiesService.getScriptProperties().setProperty(
    ADMIN_CONFIG.TELEGRAM_PENDING_PREFIX + chatId,
    JSON.stringify(record)
  );
}

function telegramGetPending_(chatId) {
  var raw = PropertiesService.getScriptProperties().getProperty(ADMIN_CONFIG.TELEGRAM_PENDING_PREFIX + chatId);
  if (!raw) return null;
  var pending = JSON.parse(raw);
  var created = new Date(pending.createdAt || 0);
  var age = new Date().getTime() - created.getTime();
  if (!created.getTime() || age < 0 || age > ADMIN_CONFIG.TELEGRAM_PENDING_MINUTES * 60 * 1000) {
    telegramClearPending_(chatId);
    return null;
  }
  return pending;
}

function telegramClearPending_(chatId) {
  PropertiesService.getScriptProperties().deleteProperty(ADMIN_CONFIG.TELEGRAM_PENDING_PREFIX + chatId);
}

function telegramAgendaRequest_(input) {
  var raw = PropertiesService.getScriptProperties().getProperty("TELEGRAM_PILOT_AGENDA_CONNECTION");
  if (!raw) throw new Error("La agenda privada del piloto todavía no está conectada. No se publicó nada.");
  var config = JSON.parse(raw);
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/reservas-piloto$/.test(config.endpoint)) {
    throw new Error("La dirección de la agenda privada no es válida.");
  }
  var response = UrlFetchApp.fetch(config.endpoint, {
    method: "post", contentType: "application/json", muteHttpExceptions: true, followRedirects: false,
    headers: { apikey: config.gateway, Authorization: "Bearer " + config.gatewayJwt, "X-OpenTennis-Agenda": config.secret },
    payload: JSON.stringify(input)
  });
  var body;
  try { body = JSON.parse(response.getContentText()); } catch (error) { body = {}; }
  if (response.getResponseCode() !== 200) throw new Error(body.error || "No pude comunicarme con la agenda del piloto.");
  return body;
}

function telegramCheckPilotAgenda() {
  adminAssertAuthorized_();
  var current = telegramAgendaRequest_({ action: "list" });
  console.log("Agenda del piloto conectada. Bloques vigentes: " + current.blocks.length);
}

function telegramAgendaDate_(text) {
  var date = telegramDateHeader_(text, adminToday_());
  if (!date) throw new Error("Indica una fecha, por ejemplo 2/1/2027 o sábado 2 de enero.");
  return adminComparableDate_(date.date);
}

function telegramAgendaLines_(blocks, numbered) {
  var lines = [];
  var date = "";
  (blocks || []).forEach(function(block, index) {
    if (block.day !== date) {
      date = block.day;
      lines.push("\n" + telegramPublicDayLabel_(telegramDateObject_(date)) + " · " + adminNormalizeDate_(date));
    }
    var kind = block.kind === "ladder_linked" ? " · Escalerilla" : block.kind === "ladder_unlinked" ? " · Escalerilla por vincular" : "";
    lines.push((numbered ? (index + 1) + ". " : "• ") + block.start + "–" + block.end + " · C" + block.court + " · " + block.label + kind);
  });
  return lines;
}

function telegramAgendaMessage_(chatId, lines) {
  var chunk = "";
  lines.forEach(function(line) {
    if (chunk.length + line.length > 3700) {
      telegramSendMessage_(chatId, chunk);
      chunk = "";
    }
    chunk += (chunk ? "\n" : "") + line;
  });
  if (chunk) telegramSendMessage_(chatId, chunk);
}

function telegramAgendaList_(chatId, dateText, editing) {
  var day = dateText ? telegramAgendaDate_(dateText) : null;
  var data = telegramAgendaRequest_({ action: "list", day: day });
  if (!data.blocks.length) return telegramSendMessage_(chatId, "No hay bloques guardados en el piloto para esa consulta.");
  if (editing && !day) {
    var days = data.blocks.map(function(block) { return block.day; }).filter(function(value, i, all) { return all.indexOf(value) === i; });
    return telegramAgendaMessage_(chatId, ["¿Qué fecha quieres modificar?"].concat(days.map(function(value) {
      return "/modificar " + adminNormalizeDate_(value);
    })));
  }
  var lines = telegramAgendaLines_(data.blocks, editing);
  if (editing) {
    telegramSetPending_(chatId, { kind: "pilot_edit_menu", ids: data.blocks.map(function(block) { return block.id; }) });
    lines.push("", "Indica número y acción, por ejemplo:",
      "2 eliminar", "2 mover 9/1/2027 13:45–15:15 C2", "2 cambiar Tomás Gómez vs Diego Fossa (e)",
      "Eliminar deja el horario libre. El bot te mostrará el cambio antes de que confirmes.");
  }
  return telegramAgendaMessage_(chatId, [editing ? "¿Qué bloque quieres editar?" : "Programación del piloto 2027"].concat(lines));
}

function telegramAgendaEdit_(chatId, number, operation, argument) {
  var menu = telegramGetPending_(chatId);
  var id = menu && menu.kind === "pilot_edit_menu" && menu.ids[number - 1];
  if (!id) throw new Error("Elige primero una fecha con /modificar DD/MM/AAAA.");
  var edit = { id: id, operation: operation === "eliminar" ? "remove" : operation === "mover" ? "move" : "rename" };
  if (operation === "mover") {
    var target = String(argument || "").match(/^(.+?)\s+(\d{1,2}[:.]\d{2})\s*[-–—]\s*(\d{1,2}[:.]\d{2})\s*(?:c(?:ancha)?\s*)?([12])$/i);
    if (!target) throw new Error("Ejemplo: 2 mover 9/1/2027 13:45–15:15 C2");
    edit.destination = { day: telegramAgendaDate_(target[1]), start: telegramScheduleTime_(target[2]), end: telegramScheduleTime_(target[3]), court: target[4] };
  } else if (operation === "cambiar") {
    if (!argument) throw new Error("Escribe el nuevo nombre o enfrentamiento después de cambiar.");
    edit.label = argument;
  }
  return telegramAgendaPreview_(chatId, null, edit);
}

function telegramAgendaPreview_(chatId, blocks, edit) {
  var data = telegramAgendaRequest_({ action: "preview", blocks: blocks, edit: edit });
  telegramSetPending_(chatId, { kind: "pilot_schedule", id: data.id });
  return telegramAgendaMessage_(chatId, ["Vista previa · Piloto 2027"].concat(telegramAgendaLines_(data.blocks, false),
    ["", "Responde /confirmar para guardar en el piloto o /cancelar para descartar."]));
}

function telegramConfirmPending_(chatId) {
  var pending = telegramGetPending_(chatId);
  if (!pending) return telegramSendMessage_(chatId, "No hay una operación pendiente o la vista previa ya venció.");

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (pending.kind === "pilot_schedule") {
      var changed = telegramAgendaRequest_({ action: "confirm", id: pending.id });
      telegramClearPending_(chatId);
      return telegramSendMessage_(chatId, "✅ Agenda del piloto actualizada. " + changed.count + " bloques guardados.");
    }
    if (pending.kind === "result") {
      var dashboard = adminGetDashboard_({ matchesOnly: true });
      var current = (dashboard.matches || []).find(function(match) { return match.matchId === pending.matchId; });
      if (!current) throw new Error("El partido ya no existe en la programación.");
      if (adminIsFinalStatus_(current.status)) throw new Error("Ese partido ya tiene un resultado registrado.");
      adminSaveMatch_(pending.payload);
      telegramClearPending_(chatId);
      return telegramSendMessage_(chatId, "✅ Resultado guardado: " + pending.summary);
    }
    if (pending.kind === "schedule") {
      var properties = PropertiesService.getScriptProperties();
      var currentRaw = properties.getProperty(ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY);
      var currentSchedule = currentRaw ? JSON.parse(currentRaw) : { week: "", slots: [] };
      var replacedDates = {};
      (pending.dates || []).forEach(function(date) { replacedDates[date] = true; });
      var preservedSlots = pending.partial
        ? (currentSchedule.slots || []).filter(function(slot) { return !replacedDates[slot.date]; })
        : [];
      var schedule = {
        week: pending.week || currentSchedule.week || "",
        updatedAt: new Date().toISOString(),
        slots: preservedSlots.concat(pending.slots),
        suspensions: (currentSchedule.suspensions || []).filter(function(item) { return !replacedDates[item.date]; })
      };
      properties.setProperty(
        ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY,
        JSON.stringify(schedule)
      );
      telegramClearPending_(chatId);
      return telegramSendMessage_(chatId, "✅ Programación actualizada. " + pending.slots.length + " bloques guardados.");
    }
    if (pending.kind === "schedule_cancel") {
      var cancelProperties = PropertiesService.getScriptProperties();
      var cancelRaw = cancelProperties.getProperty(ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY);
      var cancelSchedule = cancelRaw ? JSON.parse(cancelRaw) : { week: "", slots: [] };
      var remainingSlots = (cancelSchedule.slots || []).filter(function(slot) {
        try { return adminNormalizeDate_(slot.date) !== pending.date; }
        catch (error) { return true; }
      });
      var removedCount = (cancelSchedule.slots || []).length - remainingSlots.length;
      if (!removedCount) throw new Error("Esa fecha ya no tiene bloques publicados en la programación operativa.");
      var suspensions = (cancelSchedule.suspensions || []).filter(function(item) {
        try { return adminNormalizeDate_(item.date) !== pending.date; }
        catch (error) { return true; }
      });
      suspensions.push({ date: pending.date, reason: pending.reason, suspendedAt: new Date().toISOString() });
      cancelProperties.setProperty(ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY, JSON.stringify({
        week: cancelSchedule.week || "",
        updatedAt: new Date().toISOString(),
        slots: remainingSlots,
        suspensions: suspensions
      }));
      telegramClearPending_(chatId);
      return telegramSendMessage_(chatId,
        "✅ Programación semanal suspendida para " + telegramPublicDayLabel_(telegramDateObject_(pending.date)) +
        ". Se retiraron " + removedCount + " bloques. La programación oficial no fue modificada.");
    }
    throw new Error("La operación pendiente no es reconocida.");
  } catch (error) {
    return telegramSendMessage_(chatId, "No se guardó nada: " + error.message);
  } finally {
    lock.releaseLock();
  }
}

function telegramPendingPreview_(pending) {
  if (pending.kind === "result") {
    return [
      "Vista previa del resultado",
      pending.category ? "Categoría " + pending.category + " · Semana " + pending.week : "Semana " + pending.week,
      pending.summary,
      "Fecha: " + pending.date,
      "",
      "Responde /confirmar para guardar o /cancelar para descartar."
    ].filter(Boolean).join("\n");
  }
  var counts = pending.counts || {};
  var previewTitle = pending.extraordinary
    ? "Vista previa de la jornada extraordinaria"
    : (pending.week ? "Vista previa de la programación · Semana " + pending.week : "Vista previa de la programación próxima fecha");
  var preview = [
    previewTitle,
    pending.slots.length + " bloques detectados",
    "Escalerilla: " + (counts.escalerilla || 0) + " · Amistosos/uso club: " + (counts.amistoso || 0),
    "Libres: " + (counts.libre || 0) + " · Sin asignar: " + (counts.sin_asignar || 0),
    ""
  ];
  telegramAppendScheduleSummary_(preview, pending.slots);
  preview.push("", "Responde /confirmar para guardar o /cancelar para descartar.");
  return preview.join("\n");
}

function telegramAppendScheduleSummary_(lines, slots) {
  var sections = [
    { type: "escalerilla", title: "🎾 PARTIDOS DE ESCALERILLA" },
    { type: "amistoso", title: "🤝 AMISTOSOS / USO DEL CLUB" },
    { type: "libre", title: "🟢 CANCHAS LIBRES" },
    { type: "sin_asignar", title: "⚠️ SIN ASIGNAR" }
  ];
  sections.forEach(function(section) {
    var sectionSlots = (slots || []).filter(function(slot) { return slot.type === section.type; });
    if (!sectionSlots.length) return;
    lines.push(section.title + " (" + sectionSlots.length + ")");
    var lastDate = "";
    sectionSlots.forEach(function(slot) {
      if (slot.date !== lastDate) {
        lines.push(telegramPublicDayLabel_(telegramDateObject_(slot.date)));
        lastDate = slot.date;
      }
      var category = slot.type === "escalerilla" && slot.category ? " · Categoría " + slot.category : "";
      lines.push("• " + slot.start + "-" + slot.end + " · Cancha " + slot.court + " · " + slot.label + category);
    });
    lines.push("");
  });
}

function telegramParseResult_(text, matches, today) {
  var cleanText = String(text || "").trim();
  var wo = cleanText.match(/^(.+?)\s+pasa\s+(?:w\s*\/?\s*o|walkover)\s+a\s+(.+?)\s*$/i);
  if (wo) return telegramBuildWoPending_(wo[1], wo[2], matches, today);

  var lines = cleanText.split(/\r?\n/).map(function(line) { return line.trim(); }).filter(Boolean);
  if (lines.length !== 2) throw new Error("Envía dos líneas: un jugador y su marcador en cada línea.");
  var scoreLines = lines.map(telegramParseScoreLine_);
  var resolved = telegramFindMatch_(scoreLines[0].name, scoreLines[1].name, matches, true);
  var match = resolved.match;
  var playerScores = {};
  playerScores[resolved.firstIsPlayer1 ? "player1" : "player2"] = scoreLines[0].scores;
  playerScores[resolved.firstIsPlayer1 ? "player2" : "player1"] = scoreLines[1].scores;
  var score1 = playerScores.player1;
  var score2 = playerScores.player2;
  if (score1.length !== score2.length || score1.length < 2 || score1.length > 3) {
    throw new Error("Ambos jugadores deben tener dos sets y, si corresponde, el super tie-break.");
  }

  var input = {
    player1: match.player1,
    player2: match.player2,
    set1Player1: score1[0], set1Player2: score2[0],
    set2Player1: score1[1], set2Player2: score2[1],
    stbPlayer1: score1.length === 3 ? score1[2] : "",
    stbPlayer2: score2.length === 3 ? score2[2] : ""
  };
  var calculated = adminCalculatePlayedResult_(input);
  var payload = Object.assign({}, input, {
    matchId: match.matchId,
    status: ADMIN_STATUSES.JUGADO,
    date: adminNormalizeDate_(today),
    scheduleType: match.scheduleType || ADMIN_CONFIG.SCHEDULE_TYPES.OFICIAL,
    notes: ""
  });
  var winnerScore = calculated.winnerIndex === 0 ? score1 : score2;
  var loserScore = calculated.winnerIndex === 0 ? score2 : score1;
  var score = winnerScore.map(function(value, index) { return value + "-" + loserScore[index]; }).join(", ");
  return {
    kind: "result",
    matchId: match.matchId,
    week: match.week,
    category: match.category,
    date: payload.date,
    payload: payload,
    summary: calculated.winner + " venció a " + calculated.loser + " " + score
  };
}

function telegramParseScoreLine_(line) {
  var firstNumber = String(line || "").search(/\d/);
  if (firstNumber < 1) throw new Error("No pude reconocer el nombre y el marcador en: " + line);
  var name = line.slice(0, firstNumber).trim();
  var scoreText = line.slice(firstNumber).trim();
  if (!/^\d+(?:\s+\d+){1,2}$/.test(scoreText)) throw new Error("Marcador no reconocido en: " + line);
  return { name: name, scores: scoreText.split(/\s+/).map(Number) };
}

function telegramBuildWoPending_(winnerHint, loserHint, matches, today) {
  var resolved = telegramFindMatch_(winnerHint, loserHint, matches, true);
  var match = resolved.match;
  var winnerIsPlayer1 = resolved.firstIsPlayer1;
  var winner = winnerIsPlayer1 ? match.player1 : match.player2;
  var loser = winnerIsPlayer1 ? match.player2 : match.player1;
  return {
    kind: "result",
    matchId: match.matchId,
    week: match.week,
    category: match.category,
    date: adminNormalizeDate_(today),
    payload: {
      matchId: match.matchId,
      status: winnerIsPlayer1 ? ADMIN_STATUSES.WO_J2 : ADMIN_STATUSES.WO_J1,
      date: adminNormalizeDate_(today),
      scheduleType: match.scheduleType || ADMIN_CONFIG.SCHEDULE_TYPES.OFICIAL,
      notes: ""
    },
    summary: winner + " ganó a " + loser + " por W/O 6-0, 6-0"
  };
}

function telegramFindMatch_(firstHint, secondHint, matches, onlyUnplayed) {
  var candidates = telegramMatchingCrosses_(firstHint, secondHint, matches).filter(function(match) {
    return !onlyUnplayed || !adminIsFinalStatus_(match.status);
  });
  if (!candidates.length) throw new Error("No encontré un partido pendiente entre " + firstHint + " y " + secondHint + ".");
  if (candidates.length > 1) throw new Error("Hay más de un cruce pendiente entre esos jugadores; necesito que lo elijas en el administrador.");
  var match = candidates[0];
  return { match: match, firstIsPlayer1: telegramHintMatchesPlayer_(firstHint, match.player1) };
}

function telegramMatchingCrosses_(firstHint, secondHint, matches) {
  return (matches || []).filter(function(match) {
    if (!match || !match.player1 || !match.player2) return false;
    return (
      telegramHintMatchesPlayer_(firstHint, match.player1) && telegramHintMatchesPlayer_(secondHint, match.player2)
    ) || (
      telegramHintMatchesPlayer_(firstHint, match.player2) && telegramHintMatchesPlayer_(secondHint, match.player1)
    );
  });
}

function telegramScheduleCrosses_(firstHint, secondHint, matches, date, explicitLadder) {
  var candidates = telegramMatchingCrosses_(firstHint, secondHint, matches);
  var day = adminComparableDate_(date);
  if (day) {
    var onDate = candidates.filter(function(match) {
      var playedDate = adminIsFinalStatus_(match.status) && match.record && match.record.date;
      return adminComparableDate_(playedDate || match.date) === day;
    });
    if (onDate.length) return onDate;
  }
  var pending = candidates.filter(function(match) { return !adminIsFinalStatus_(match.status); });
  return pending.length || !explicitLadder ? pending : candidates;
}

function telegramNormalizeHint_(value) {
  return adminNormalizeText_(String(value || "")
    .replace(/m[\u00b0º]\s*/ig, "maría ")
    .replace(/[()]/g, " ")
    .replace(/\b\(e\)\b/ig, " "))
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function telegramCanonicalHint_(value) {
  var hint = telegramNormalizeHint_(value);
  var aliases = {
    "cata": "catalina valladares",
    "catalina": "catalina valladares",
    "cami": "kamila riquelme",
    "kamila": "kamila riquelme",
    "maria jose": "maria jose valladares",
    "m jose": "maria jose valladares",
    "nico": "nicolas collao",
    "juan": "juan munoz",
    "juan m": "juan munoz",
    "javier": "javier gonzalez",
    "daniel": "daniel vega",
    "cesar": "cesar maturana",
    "cristhian": "cristhian linares",
    "christian": "cristhian linares"
  };
  if (hint === "herman") hint = "hernan";
  return aliases[hint] || hint;
}

function telegramHintMatchesPlayer_(hintValue, playerValue) {
  var hint = telegramCanonicalHint_(hintValue);
  var player = telegramCanonicalHint_(playerValue);
  if (!hint || !player) return false;
  if (hint === player) return true;
  var hintTokens = hint.split(" ").filter(Boolean);
  var playerTokens = player.split(" ").filter(Boolean);
  return hintTokens.every(function(token) { return playerTokens.indexOf(token) >= 0; });
}

function telegramSchedulePlayerNames_(matches) {
  var names = Object.create(null);
  (matches || []).forEach(function(match) {
    if (!match) return;
    [match.player1, match.player2].forEach(function(name) {
      var key = telegramNormalizeHint_(name);
      if (key && !names[key]) names[key] = name;
    });
  });
  return Object.keys(names).map(function(key) { return names[key]; });
}

function telegramFriendlyPlayerName_(value, names) {
  var hint = telegramNormalizeHint_(value);
  if (/^invitad[oa]s?$/.test(hint)) return hint;
  var exactName = names.find(function(name) { return telegramNormalizeHint_(name) === hint; });
  if (exactName) return exactName;

  var hintTokens = hint.split(" ");
  var lastToken = hintTokens[hintTokens.length - 1];
  var hasSurnameInitial = hintTokens.length > 1 && /^[a-z]$/.test(lastToken);
  var candidates = names.filter(function(name) {
    if (telegramHintMatchesPlayer_(value, name)) return true;
    if (!hasSurnameInitial) return false;
    var nameTokens = telegramNormalizeHint_(name).split(" ");
    if (nameTokens.length < hintTokens.length) return false;
    return hintTokens.slice(0, -1).every(function(token, index) {
      return token === nameTokens[index];
    }) && nameTokens.slice(hintTokens.length - 1).some(function(token) {
      return token.charAt(0) === lastToken;
    });
  });
  return candidates.length === 1 ? candidates[0] : value;
}

function telegramDateHeader_(raw, today) {
  var line = adminNormalizeText_(String(raw || "").replace(/^[\s*#📅📆🗓️]+|[\s*:]+$/gu, ""))
    .replace(/^(?:(?:solicitud de canchas|programacion)(?: del?| para(?: el)?)?\s*)/, "");
  var days = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
  var date = line.match(/^(?:(domingo|lunes|martes|miercoles|jueves|viernes|sabado)\s*,?\s*)?(\d{1,2})(?:\s+de\s+([a-z]+)|[/-](\d{1,2}))(?:(?:\s+(?:de\s+)?|[/-])(\d{4}))?$/);
  var iso = line.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!date && !iso) return null;
  var months = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  var day = Number(iso ? iso[3] : date[2]);
  var month = Number(iso ? iso[2] : date[3] ? months.indexOf(date[3] === "setiembre" ? "septiembre" : date[3]) + 1 : date[4]);
  var explicitYear = iso ? iso[1] : date[5];
  var anchor = adminComparableDate_(today || ("1/1/" + ADMIN_CONFIG.SEASON));
  var year = Number(explicitYear || anchor.slice(0, 4));
  if (!explicitYear && (month * 100 + day) < (Number(anchor.slice(5, 7)) * 100 + Number(anchor.slice(8, 10)))) year++;
  var normalized = adminNormalizeDate_(day + "/" + month + "/" + year);
  var dayName = days[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  if (date && date[1] && date[1] !== dayName) {
    throw new Error("El " + normalized + " cae " + dayName + ", no " + date[1] + ". Confirma la fecha con el año.");
  }
  return { date: normalized, day: dayName };
}

function telegramParseSchedule_(text, matches, clubNames, today) {
  var lines = String(text || "").split(/\r?\n/);
  var weekMatch = String(text || "").match(/SEMANA\s+(\d+)/i);
  var week = weekMatch ? weekMatch[1] : "";
  var extraordinary = /JORNADA\s+EXTRAORDINARIA/i.test(String(text || ""));
  var currentDate = "";
  var currentDay = "";
  var currentStart = "";
  var currentEnd = "";
  var slots = [];
  var names = clubNames || telegramSchedulePlayerNames_(matches);

  lines.forEach(function(rawLine) {
    var line = rawLine.trim();
    var dateMatch = telegramDateHeader_(line, today);
    if (dateMatch) {
      currentDay = dateMatch.day;
      currentDate = dateMatch.date;
      currentStart = "";
      currentEnd = "";
      return;
    }
    var timeMatch = line.match(/^(?:⏰\s*)?(\d{1,2}[:.]\d{2})\s*(?:[-–—]|a)\s*(\d{1,2}[:.]\d{2})\s*(?:h(?:rs)?\.?|horas)?\s*$/i);
    if (timeMatch && currentDate) {
      currentStart = telegramScheduleTime_(timeMatch[1]);
      currentEnd = telegramScheduleTime_(timeMatch[2]);
      if (currentEnd <= currentStart) throw new Error("El bloque debe terminar después de que empieza.");
      return;
    }
    var courtMatch = line.match(/^\*?\s*Cancha\s+(\d+)\s*:\s*(.*)$/i);
    if (!courtMatch || !currentDate || !currentStart) return;
    var assignment = telegramScheduleAssignment_(courtMatch[2], matches, names, currentDate);
    slots.push({
      day: currentDay,
      date: currentDate,
      start: currentStart,
      end: currentEnd,
      court: courtMatch[1],
      type: assignment.type,
      label: assignment.label,
      rawLabel: courtMatch[2].trim(),
      player1: assignment.player1 || "",
      player2: assignment.player2 || "",
      matchId: assignment.matchId || "",
      category: assignment.category || ""
    });
  });
  if (!slots.length) throw new Error("No encontré bloques de cancha en el mensaje.");
  slots = telegramMergeScheduleSlots_(slots);
  if (!week) week = telegramInferScheduleWeek_(slots, matches);
  var counts = slots.reduce(function(result, slot) {
    result[slot.type] = (result[slot.type] || 0) + 1;
    return result;
  }, {});
  var dates = slots.map(function(slot) { return slot.date; }).filter(function(date, index, all) {
    return all.indexOf(date) === index;
  });
  return { kind: "schedule", week: week, extraordinary: extraordinary, slots: slots, counts: counts, dates: dates, partial: dates.length === 1 };
}

function telegramScheduleTime_(value) {
  var time = String(value).replace(".", ":").split(":").map(Number);
  if (time[0] < 0 || time[0] > 23 || time[1] < 0 || time[1] > 59) throw new Error("Hora no válida: " + value);
  return String(time[0]).padStart(2, "0") + ":" + String(time[1]).padStart(2, "0");
}

function telegramInferScheduleWeek_(slots, matches) {
  var targetDates = {};
  (slots || []).forEach(function(slot) {
    var date = telegramDateObject_(slot.date);
    if (!date) return;
    if (date.getDay() === 1) date.setDate(date.getDate() - 2);
    if (date.getDay() === 6) {
      targetDates[date.getDate() + "/" + (date.getMonth() + 1) + "/" + date.getFullYear()] = true;
    }
  });
  var counts = {};
  (matches || []).forEach(function(match) {
    var dateValues = [match.date, match.originalDate].filter(Boolean);
    var belongs = dateValues.some(function(value) {
      try { return Boolean(targetDates[adminNormalizeDate_(value)]); }
      catch (error) { return false; }
    });
    if (belongs && match.week) counts[match.week] = (counts[match.week] || 0) + 1;
  });
  return Object.keys(counts).sort(function(first, second) {
    return counts[second] - counts[first] || Number(second) - Number(first);
  })[0] || "";
}

function telegramScheduleAssignment_(rawValue, matches, names, date) {
  var value = String(rawValue || "").trim();
  if (!value) return { type: "sin_asignar", label: "Sin asignar" };
  if (adminNormalizeText_(value) === "libre") return { type: "libre", label: "Libre" };

  var ladderMarker = telegramScheduleLadderMarker_(value);
  var explicitLadder = ladderMarker.explicit;
  var segments = ladderMarker.clean.split(/(\s+vs\.?\s+|\s*[\/+–—-]\s*)/i);
  var parts = segments.filter(function(part, index) { return index % 2 === 0; }).map(function(part) { return part.trim(); });
  var candidates = [];
  if (parts.length === 2 && parts[0] && parts[1] && (explicitLadder || segments[1].trim() !== "+")) {
    candidates = telegramScheduleCrosses_(parts[0], parts[1], matches, date, explicitLadder);
  }
  if (candidates.length === 1) {
    var match = candidates[0];
    return {
      type: "escalerilla",
      label: match.player1 + " vs " + match.player2,
      player1: match.player1,
      player2: match.player2,
      matchId: match.matchId,
      category: match.category
    };
  }
  if (explicitLadder || candidates.length > 1) return { type: "sin_asignar", label: value };

  if (parts.length === 1) {
    var guestBooking = parts[0].match(/^(.+?)\s+(invitad[oa]s?)$/i);
    if (guestBooking) {
      parts = [guestBooking[1], guestBooking[2]];
      segments = [guestBooking[1], " - ", guestBooking[2]];
    }
  }
  var roster = names || telegramSchedulePlayerNames_(matches);
  var players = parts.map(function(part) { return telegramFriendlyPlayerName_(part, roster); });
  return {
    type: "amistoso",
    label: segments.map(function(part, index) {
      return index % 2 ? part : players[index / 2];
    }).join(""),
    player1: players[0] || "",
    player2: players[1] || ""
  };
}

function telegramScheduleLadderMarker_(rawValue) {
  var value = String(rawValue || "").trim();
  var wrappedMarker = /[\(\[]\s*(?:e|es|esc\.?|esca|escal|escalera|escalerilla)\s*[\)\]]/i;
  var wrappedMarkers = /[\(\[]\s*(?:e|es|esc\.?|esca|escal|escalera|escalerilla)\s*[\)\]]/ig;
  var trailingMarker = /\s+(?:esc\.?|esca|escal|escalera|escalerilla)\s*$/i;
  return {
    explicit: wrappedMarker.test(value) || trailingMarker.test(value),
    clean: value.replace(wrappedMarkers, " ").replace(trailingMarker, " ").replace(/\s+/g, " ").trim()
  };
}

function telegramMergeScheduleSlots_(slots) {
  var merged = [];
  (slots || []).forEach(function(slot) {
    var previous = null;
    for (var index = merged.length - 1; index >= 0; index--) {
      if (merged[index].date === slot.date && merged[index].court === slot.court) {
        previous = merged[index];
        break;
      }
    }
    var sameReservation = previous && previous.date === slot.date && previous.court === slot.court &&
      previous.end === slot.start && previous.type === slot.type &&
      telegramNormalizeHint_(previous.label) === telegramNormalizeHint_(slot.label) &&
      slot.type !== "libre" && slot.type !== "sin_asignar";
    if (sameReservation) previous.end = slot.end;
    else merged.push(Object.assign({}, slot));
  });
  return merged;
}

function telegramSendCurrentSchedule_(chatId) {
  var raw = PropertiesService.getScriptProperties().getProperty(ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY);
  if (!raw) return telegramSendMessage_(chatId, "Todavía no hay una programación semanal guardada.");
  var schedule = JSON.parse(raw);
  var dashboard = adminGetDashboard_({ matchesOnly: true, includeActiveClubNames: true });
  var slots = telegramReclassifyScheduleSlots_(
    schedule.slots, dashboard.matches || [], dashboard.clubNames
  ).slots;
  var counts = slots.reduce(function(result, slot) {
    result[slot.type] = (result[slot.type] || 0) + 1;
    return result;
  }, {});
  var lines = [
    schedule.week ? "Programación vigente · Semana " + schedule.week : "Programación próxima fecha vigente",
    "Escalerilla: " + (counts.escalerilla || 0) + " · Amistosos/uso club: " + (counts.amistoso || 0),
    "Libres: " + (counts.libre || 0) + " · Sin asignar: " + (counts.sin_asignar || 0),
    ""
  ];
  telegramAppendScheduleSummary_(lines, slots);
  return telegramSendMessage_(chatId, lines.join("\n"));
}

function telegramReclassifyCurrentSchedule() {
  var properties = PropertiesService.getScriptProperties();
  var dashboard = adminGetDashboard_({ matchesOnly: true, includeActiveClubNames: true });
  var matches = dashboard.matches || [];
  var updated = 0;
  var pendingUpdated = 0;
  var pendingPreviews = 0;
  var raw = properties.getProperty(ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY);
  var schedule = raw ? JSON.parse(raw) : null;
  if (schedule) {
    var liveResult = telegramReclassifyScheduleSlots_(schedule.slots, matches, dashboard.clubNames);
    schedule.slots = liveResult.slots;
    updated += liveResult.updated;
    schedule.updatedAt = new Date().toISOString();
    properties.setProperty(ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY, JSON.stringify(schedule));
  }

  var allProperties = properties.getProperties();
  Object.keys(allProperties).forEach(function(key) {
    if (key.indexOf(ADMIN_CONFIG.TELEGRAM_PENDING_PREFIX) !== 0) return;
    var pending;
    try { pending = JSON.parse(allProperties[key]); }
    catch (error) { return; }
    if (!pending || pending.kind !== "schedule") return;
    var pendingResult = telegramReclassifyScheduleSlots_(pending.slots, matches, dashboard.clubNames);
    if (!pendingResult.updated) return;
    pending.slots = pendingResult.slots;
    pending.counts = pending.slots.reduce(function(result, slot) {
      result[slot.type] = (result[slot.type] || 0) + 1;
      return result;
    }, {});
    properties.setProperty(key, JSON.stringify(pending));
    pendingUpdated += pendingResult.updated;
    pendingPreviews++;
  });

  if (!schedule && !pendingPreviews) throw new Error("No hay una programación guardada ni una vista previa pendiente.");
  Logger.log(
    "Programación reclasificada: " + updated + " bloque(s) publicados y " +
    pendingUpdated + " bloque(s) en " + pendingPreviews + " vista(s) previa(s)."
  );
  return {
    updated: updated,
    pendingUpdated: pendingUpdated,
    pendingPreviews: pendingPreviews,
    slots: schedule ? (schedule.slots || []).length : 0
  };
}

function telegramReclassifyScheduleSlots_(slots, matches, clubNames) {
  var updated = 0;
  var names = clubNames || telegramSchedulePlayerNames_(matches);
  var classified = (slots || []).map(function(slot) {
    if (["amistoso", "sin_asignar"].indexOf(slot.type) < 0) return slot;
    if (!slot.label || slot.label === "Sin asignar") return slot;
    var assignment = telegramScheduleAssignment_(slot.label, matches, names, slot.date);
    if (assignment.type === slot.type && assignment.label === slot.label) return slot;
    updated++;
    return Object.assign({}, slot, {
      type: assignment.type,
      label: assignment.label,
      player1: assignment.player1 || "",
      player2: assignment.player2 || "",
      matchId: assignment.matchId || "",
      category: assignment.category || ""
    });
  });
  return { updated: updated, slots: classified };
}

function telegramWeeklyScheduleApiResponse_() {
  var raw = PropertiesService.getScriptProperties().getProperty(ADMIN_CONFIG.TELEGRAM_LIVE_SCHEDULE_PROPERTY);
  var schedule = raw ? JSON.parse(raw) : { week: "", updatedAt: "", slots: [] };
  var now = new Date();
  var payload = telegramPublicSchedule_(schedule, now);
  var activeDates = payload.cards.flatMap(function(card) {
    return card.days.map(function(day) { return day.date; });
  });
  var needsRefresh = (schedule.slots || []).some(function(slot) {
    return activeDates.indexOf(slot.date) >= 0 && (slot.type === "amistoso" ||
      (slot.type === "sin_asignar" && slot.label && slot.label !== "Sin asignar"));
  });
  if (needsRefresh) {
    try {
      var dashboard = adminGetDashboard_({ matchesOnly: true, includeActiveClubNames: true });
      schedule.slots = telegramReclassifyScheduleSlots_(
        schedule.slots, dashboard.matches || [], dashboard.clubNames
      ).slots;
      payload = telegramPublicSchedule_(schedule, now);
    } catch (error) {
      console.warn("No se pudo contrastar la agenda operativa con el registro de partidos.");
    }
  }
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function telegramPublicSchedule_(schedule, now) {
  var groups = {};
  (schedule.slots || []).forEach(function(slot) {
    if (!groups[slot.date]) groups[slot.date] = [];
    groups[slot.date].push(slot);
  });

  var dateGroups = Object.keys(groups).map(function(dateText) {
    var date = telegramDateObject_(dateText);
    return date ? { dateText: dateText, date: date, slots: groups[dateText] } : null;
  }).filter(Boolean).sort(function(first, second) {
    return first.date.getTime() - second.date.getTime();
  });
  var scheduledDates = {};
  dateGroups.forEach(function(group) {
    scheduledDates[group.date.getTime()] = true;
  });

  var days = [];
  dateGroups.forEach(function(group) {
    var date = group.date;
    var day = date.getDay();
    var start;
    var end = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59);
    if (day === 6) {
      start = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 6, 0, 0, 0);
    } else if (day === 1) {
      var precedingSaturday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 2, 12, 0, 0);
      start = scheduledDates[precedingSaturday.getTime()]
        ? new Date(date.getFullYear(), date.getMonth(), date.getDate() - 8, 0, 0, 0)
        : new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 0, 0, 0);
    } else {
      start = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 0, 0, 0);
    }
    if (now < start || now > end) return;
    days.push({
      label: telegramPublicDayLabel_(date),
      date: group.dateText,
      slots: group.slots.filter(function(slot) { return slot.type !== "sin_asignar"; })
    });
  });
  return {
    ok: true,
    active: days.length > 0,
    week: schedule.week || "",
    updatedAt: schedule.updatedAt || "",
    cards: days.length ? [{ title: "Programación", days: days }] : []
  };
}

function telegramPublicDayLabel_(date) {
  var days = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  var months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  return days[date.getDay()] + " " + date.getDate() + " de " + months[date.getMonth()];
}

function telegramDateObject_(value) {
  var match = String(value || "").match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (!match) return null;
  var date = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]), 12, 0, 0);
  return date.getFullYear() === Number(match[3]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[1])
    ? date
    : null;
}
