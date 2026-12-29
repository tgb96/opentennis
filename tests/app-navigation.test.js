const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const appSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "js", "app.js"),
  "utf8"
);
const matchesSource = fs.readFileSync(
  path.join(__dirname, "..", "partidos.html"),
  "utf8"
);
const appCssSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "css", "app.css"),
  "utf8"
);
const desktopCssSource = fs.readFileSync(
  path.join(__dirname, "..", "assets", "css", "desktop.css"),
  "utf8"
);
const publicPages = [
  "index.html", "partidos.html", "tablas.html", "eventos.html", "torneo.html",
  "competencia.html", "resultados-2025.html", "reglas.html", "reglas-2027.html", "marcador.html"
];

test("el doble atrás se limita a la aplicación instalada en Android", () => {
  assert.match(appSource, /isStandalone\(\) && isAndroid/);
  assert.doesNotMatch(appSource, /isStandalone\(\) \|\| isTouchDevice/);
});

test("el segundo atrás no recorre todo el historial previo", () => {
  assert.match(appSource, /setTimeout\(\(\) => window\.history\.back\(\), 0\)/);
  assert.doesNotMatch(appSource, /history\.go\(-window\.history\.length\)/);
});

test("la navegación interna reemplaza la entrada base de la PWA", () => {
  assert.match(appSource, /window\.location\.replace\(destination\)/);
  assert.match(appSource, /pendingNavigation = destination\.href/);
});

test("todas las páginas públicas muestran el actualizador general", () => {
  publicPages.forEach(file => {
    const html = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.match(html, /assets\/js\/app\.js\?v=\d+/, file);
  });
  assert.match(appSource, /id = 'appGlobalRefresh'/);
  assert.match(appSource, /Actualizar toda la aplicación/);
});

test("la versión de computador usa navegación lateral sin cambiar la navegación móvil", () => {
  assert.match(appSource, /id = 'appDesktopSidebar'/);
  assert.match(appSource, /className = 'desktop-sidebar'/);
  assert.match(appSource, /assets\/css\/desktop\.css\?v=6/);
  assert.match(desktopCssSource, /@media \(min-width: 1050px\)/);
  assert.match(desktopCssSource, /grid-template-columns:minmax\(0,1fr\) !important/);
  assert.match(desktopCssSource, /> \.v5-hero-card \{ display:none !important; \}/);
  assert.match(desktopCssSource, /grid-template-columns:145px minmax\(460px,\.92fr\) minmax\(350px,\.72fr\)/);
  assert.match(desktopCssSource, /#appBottomNav\.app-bottom-nav \{ display:none !important; \}/);
  assert.match(desktopCssSource, /@media \(max-width: 1049px\)/);
});

test("Inicio usa un resumen horizontal y dos columnas independientes en escritorio", () => {
  assert.match(desktopCssSource, /\.round-results-slot \{ grid-column:1 !important; grid-row:3 !important;/);
  assert.match(desktopCssSource, /#myOpenTennisContent > \.season-card \{ grid-column:1\/-1 !important; grid-row:2 !important;/);
  assert.match(desktopCssSource, /\.home-desktop-secondary \{ grid-column:2 !important; grid-row:3 !important;/);
  assert.match(desktopCssSource, /:not\(:has\(\.round-results-slot > \*\)\)/);
  assert.doesNotMatch(desktopCssSource, /:not\(:has\(\.round-results-card\)\)/);
});

test("Tablas crea categorías laterales y una ficha fija del jugador en computador", () => {
  const tablesSource = fs.readFileSync(path.join(__dirname, "..", "tablas.html"), "utf8");
  assert.match(tablesSource, /id="desktopCategoryNav"/);
  assert.match(tablesSource, /id="desktopPlayerPanel"/);
  assert.match(tablesSource, /function configurarVistaEscritorio/);
  assert.match(tablesSource, /function mostrarDetalleEscritorio/);
});

test("Partidos usa semanas desplegables y permite contraer el calendario personal en computador", () => {
  assert.match(matchesSource, /class="bloque bloque-programacion"/);
  assert.match(matchesSource, /id="desktopMyMatchesToggle"/);
  assert.match(matchesSource, /function configurarPanelMisPartidosEscritorio/);
  assert.match(matchesSource, /openTennisDesktopMatchesPanelV1/);
  assert.match(desktopCssSource, /#accordionSemanas\.mobile-view \{ display:block !important; \}/);
  assert.match(desktopCssSource, /\.semana-box\.activa \.semana-contenido \{ display:grid !important/);
  assert.match(desktopCssSource, /\.programacion-app \{ max-width:1500px !important; margin:0 auto !important; display:grid !important; grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test("la actualización general conserva preferencias y renueva solo las copias de la app", () => {
  assert.match(appSource, /key\.startsWith\(DATA_CACHE_PREFIX\)/);
  assert.match(appSource, /key\.startsWith\('open-tennis-'\)/);
  assert.match(appSource, /key !== ACTIVE_CACHE_NAME/);
  assert.match(appSource, /registration\.update\(\)/);
  assert.match(appSource, /window\.fetch\(checkUrl\.href, \{ cache: 'no-store' \}\)/);
  assert.doesNotMatch(appSource, /localStorage\.clear\(\)/);
  assert.doesNotMatch(appSource, /registration\.unregister\(\)/);
});

test("la próxima fecha se recalcula al retomar la aplicación o cambiar el día", () => {
  assert.match(matchesSource, /function actualizarProgramacionSiCambioElDia/);
  assert.match(matchesSource, /visibilitychange/);
  assert.match(matchesSource, /window\.addEventListener\("focus"/);
  assert.match(matchesSource, /obtenerSemanaProxima\(publicRows\)/);
  assert.match(matchesSource, /normalizeStatus\(estadoFinal\(fila\)\) !== "programado"/);
});

test("programación y resultados se renuevan como un solo conjunto coherente", () => {
  assert.match(matchesSource, /OPEN_TENNIS_CACHE\.loadMany\(\[FIXTURE_URL, REGISTRO_URL\]\)/);
  const tablesSource = fs.readFileSync(path.join(__dirname, "..", "tablas.html"), "utf8");
  assert.match(tablesSource, /OPEN_TENNIS_CACHE\.loadMany\(fuentes\)/);
  assert.match(tablesSource, /OPEN_TENNIS_PERSONAL\.headToHeadSummary/);
  assert.match(tablesSource, /OPEN_TENNIS_PERSONAL\.headToHeadExplorerHtml/);
  assert.match(tablesSource, /\.sort\(\(a, b\) => parseFechaPartido\(a\.fechaSemana\) - parseFechaPartido\(b\.fechaSemana\)\)\[0\]/);
});

test("Partidos consume la resolución central sin reconstruir el W\/O", () => {
  const retirementBlock = matchesSource.slice(
    matchesSource.indexOf("function aplicarResolucionRetiro"),
    matchesSource.indexOf("function filaParaProgramacion")
  );
  assert.match(retirementBlock, /classificationRecordForMatch\(fila\)/);
  assert.doesNotMatch(retirementBlock, /Ganador .* por W\/O 6-0 6-0/);
});

test("la programación completa separa y ordena una fecha extraordinaria", () => {
  assert.match(matchesSource, /function agruparProgramacionPorJornada/);
  assert.match(matchesSource, /Fecha extra · \$\{fecha\}/);
  assert.match(matchesSource, /agruparProgramacionPorJornada\(filas, mapaSemanas\)/);
  assert.match(matchesSource, /normalizar\(fila\.tipoProgramacion\) === "recuperacion"/);
  assert.match(matchesSource, /\? etiquetaJornadaProgramacion\(\[fila\], mapaSemanas\)/);
  assert.match(matchesSource, /tieneProgramacionExplicita/);
});

test("el calendario personal conserva la fecha canónica de cada semana", () => {
  assert.match(matchesSource, /function completarMapaSemanasCanonicas/);
  assert.match(matchesSource, /const oficiales = filasSemana\.filter/);
  assert.match(matchesSource, /: etiquetaSemana\(fila\.semana, mapaSemanas\)/);
  assert.match(matchesSource, /estado === "programado"\s*\? fila\.fechaSemana \|\| fila\.fechaOficial\s*:\s*fila\.fechaOficial \|\| fila\.fechaSemana/);
});

test("las tarjetas no repiten estados administrativos", () => {
  assert.match(matchesSource, /isAdministrativeStatusNote\(obs\)\) return ""/);
  assert.match(matchesSource, /!\["oficial", "reprogramado"\]\.includes\(type\)/);
});

test("Partidos reúne selector, vistas y calendario en una sola tarjeta compacta", () => {
  assert.match(matchesSource, /select id="publicPlayerSelect" aria-label="Mi jugador"/);
  assert.doesNotMatch(matchesSource, /<label>Mi jugador/);
  assert.match(matchesSource, /id="personalResultsBlock" class="bloque match-experience personal-results-block"/);
  assert.match(matchesSource, /class="personal-match-results"/);
  assert.doesNotMatch(matchesSource, /Calendario personalizado|id="buscador"|searchResultsTitle/);
  assert.doesNotMatch(matchesSource, /data-public-view="results"/);
  assert.match(matchesSource, /data-public-view="pending">Pendientes</);
  assert.doesNotMatch(matchesSource, /<h1 class="page-title">Partidos y resultados<\/h1>/);
});

test("Tablas abre directamente en la temporada sin encabezados redundantes", () => {
  const tablesSource = fs.readFileSync(path.join(__dirname, "..", "tablas.html"), "utf8");
  assert.match(tablesSource, /class="tablas-page tablas-2026-page v5-page"/);
  assert.doesNotMatch(tablesSource, /<h1 class="page-title">Tablas de posiciones<\/h1>/);
  assert.doesNotMatch(tablesSource, /Toca cualquier jugador de la tabla/);
  assert.match(appCssSource, /\.tablas-2026-page \.app-main\s*\{[^}]*padding-top:\s*10px !important;/s);
});

test("el calendario personal simplifica cada partido según su estado", () => {
  assert.match(matchesSource, /function programacionPersonalHTML\(fila, mapaSemanas\)/);
  assert.match(matchesSource, /if \(estado !== "programado"\) return `<div class="card-top">\$\{programacionVigente\}<\/div>`/);
  assert.match(matchesSource, /function estadoPersonalHTML\(fila\)/);
  assert.match(matchesSource, /includes\(estado\)\) return ""/);
  assert.match(matchesSource, /crearFilaPersonalHTML\(fila, mapaSemanas/);
  const personalCardSource = matchesSource.slice(
    matchesSource.indexOf("function crearCardBusquedaHTML"),
    matchesSource.indexOf("function crearCardBusqueda(fila")
  );
  assert.doesNotMatch(personalCardSource, /Categoría/);
});

test("Partidos excluye de Mi jugador a quienes se retiraron", () => {
  assert.match(matchesSource, /\.filter\(jugadorPersonalDisponible\)/);
  assert.match(matchesSource, /withdrawalForPlayer\(player\)/);
  assert.match(matchesSource, /localStorage\.removeItem\(PERSONAL_PLAYER_KEY\)/);
});

test("usa la programación vigente para mostrar fechas y determinar pendientes", () => {
  assert.match(matchesSource, /function fechaProgramacionVigenteYaPaso\(fila\)/);
  assert.match(matchesSource, /fila\.fechaSemana \|\| fila\.fechaOficial/);
  assert.match(matchesSource, /fechaVigente < inicioDiaActualSantiago\(\)/);
  assert.match(matchesSource, /<th>Fecha programada<\/th>/);
  assert.doesNotMatch(matchesSource, /<th>Programación original<\/th>/);
  assert.match(matchesSource, /vista === "pending" && !esPartidoPendienteVigente\(fila\)/);
});

test("la programación completa conserva Semana 1 a 16 y deja la fecha extra al final", () => {
  assert.match(matchesSource, /const esFechaExtra = tipoProgramacion === "recuperacion"/);
  assert.match(matchesSource, /: `semana:\$\{semana\}`/);
  assert.match(matchesSource, /if \(a\.esFechaExtra !== b\.esFechaExtra\) return a\.esFechaExtra \? 1 : -1/);
  assert.match(matchesSource, /return a\.numeroSemana - b\.numeroSemana/);
  assert.match(matchesSource, /\? etiquetaJornadaProgramacion\(grupo\.filas, mapaSemanas\)/);
  assert.match(matchesSource, /: etiquetaSemana\(grupo\.semana, mapaSemanas\)/);
});

test("el historial del próximo rival conserva contraste dentro de la tarjeta verde", () => {
  assert.match(appCssSource, /\.next-h2h \.h2h-competition-group \{[^}]*background:rgba\(5,45,34/);
  assert.match(appCssSource, /\.next-h2h \.h2h-competition-group \.next-h2h-matches li \{ color:#f2f7f4; \}/);
});
