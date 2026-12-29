import { mountReservationsAudit } from "./reservas-historial.mjs?v=4";

const endpoints = new Map([
  ["/api/v4/week", "board"], ["/api/rejection-options", "options"], ["/api/book", "book"],
  ["/api/cancel-booking", "cancel"], ["/api/respond", "respond"],
  ["/api/reschedule-response", "answerChange"], ["/api/availability", "availability"], ["/api/audit", "audit"],
  ["/api/results", "results"], ["/api/propose-result", "proposeResult"], ["/api/confirm-result", "confirmResult"]
]);

const playerKey = name => name.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
const sessionStorageKey = "open-tennis-reservas-piloto";
const playerStorageKey = "openTennisPlayerV1";
const loadReservations = () => import("../../piloto-reservas/pilot.mjs?v=17");
const pendingProfileKey = "open-tennis-reservas-perfil-solicitado";
const wrongAccountMessage = "Esta cuenta de Google no corresponde al jugador seleccionado. Entra con el correo asignado a tu perfil.";

function loadGoogleClient() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js";
    script.integrity = "sha384-8iyj9fdzaHyaEbnrpV+/XO7DfQDpyCLUCXjvf8ZUSCdo2V6Tl2aFEkgp+PKsaN+p";
    script.crossOrigin = "anonymous";
    script.onload = () => window.supabase?.createClient ? resolve(window.supabase.createClient) : reject(new Error());
    script.onerror = reject;
    document.head.append(script);
  });
}

export function configureReservationsAuth(createClient, config) {
  return createClient(config.supabaseUrl, config.publishableKey, {
    auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
      storageKey: sessionStorageKey }
  }).auth;
}

export function selectGoogleAccount(auth, redirectTo) {
  return auth.signInWithOAuth({ provider: "google", options: { redirectTo, queryParams: { prompt: "select_account" } } });
}

export async function setupHomeReservations(config, auth, renderer = loadReservations()) {
  const { mountReservations } = await renderer;
  const $ = id => document.getElementById(id);
  const select = $("myPlayerSelect");
  const sessionBox = $("pilotSession");
  const login = $("pilotLogin");
  const logout = $("pilotLogout");
  const myProfile = $("pilotMyProfile");
  const status = $("pilotAuthMessage");
  const weekly = $("pilotWeekly");
  const waiting = $("pilotWeeklyLoading");
  const board = $("board");
  const results = $("roundResultsCard");
  const enabledProfiles = config.profiles.map(playerKey);
  const endpoint = new URL("/functions/v1/reservas-piloto", config.supabaseUrl);
  const redirect = new URL("./index.html", location.href);
  redirect.searchParams.set("reservas", "volver");
  let returnToProfile = new URL(location.href).searchParams.get("reservas") === "volver";
  let pendingProfile = returnToProfile ? sessionStorage.getItem(pendingProfileKey) || (enabledProfiles.length === 1 ? enabledProfiles[0] : null) : null;
  let identity = null;
  let currentSession = null;
  let refreshing = null;
  let lastLoadedAt = 0;
  let member = null;
  let signingOut = false;
  let view2027;
  let load2027;
  let viewData;

  function show2027(profile, data) {
    viewData = profile && config.app2027Profile && playerKey(profile.name) === playerKey(config.app2027Profile)
      ? { profile, data, identity }
      : null;
    if (!viewData) {
      view2027?.close();
      return;
    }
    if (view2027) {
      view2027.show(profile, data);
      return;
    }
    load2027 ||= import("./piloto-2027.mjs?v=1").then(({ mountPilot2027 }) => {
      view2027 = mountPilot2027({
        nodes: { weekly, board, results, status, profile: $("profileHeading"), personal: $("myOpenTennisContent"), audit: $("pilotAudit") },
        request: managedRequest
      });
      if (viewData && viewData.identity === identity) view2027.show(viewData.profile, viewData.data);
    }).catch(() => {
      load2027 = null;
      setStatus("No se pudo abrir la vista 2027. Intenta actualizar.", true);
    });
  }

  function selectedProfile() {
    if (select.options[0]?.disabled) {
      return pendingProfile || playerKey(localStorage.getItem(playerStorageKey) || "");
    }
    return playerKey(select.value);
  }

  function placeAgenda(visible, loading = false) {
    weekly.hidden = !visible;
    waiting.hidden = !loading;
    if (view2027?.open) return;
    if (visible) {
      if (results.previousElementSibling !== board) board.after(results);
    } else if (results.nextElementSibling !== $("profileHeading")) {
      $("profileHeading").before(results);
    }
  }

  function setStatus(text = "", isError = false) {
    status.textContent = text;
    status.hidden = !text;
    status.dataset.error = String(isError);
  }

  function paintSession() {
    const hasAccount = Boolean(member);
    const showControls = Boolean(identity) || enabledProfiles.includes(selectedProfile());
    sessionBox.hidden = !showControls;
    $("profileHeading").classList.toggle("with-pilot-session", showControls);
    login.hidden = Boolean(identity);
    login.disabled = signingOut;
    logout.hidden = !hasAccount;
    myProfile.hidden = !member || selectedProfile() === playerKey(member.name);
  }

  function finishOAuth() {
    returnToProfile = false;
    pendingProfile = null;
    sessionStorage.removeItem(pendingProfileKey);
    const current = new URL(location.href);
    if (current.searchParams.get("reservas") === "volver") {
      for (const key of ["reservas", "error", "error_code", "error_description"]) current.searchParams.delete(key);
      if (new URLSearchParams(current.hash.slice(1)).has("error")) current.hash = "";
      history.replaceState(history.state, "", current);
    }
  }

  function goToProfile() {
    if (!member) return false;
    const option = [...select.options].find(item => playerKey(item.value) === playerKey(member.name));
    if (!option) return false;
    if (select.value !== option.value) {
      select.value = option.value;
      select.dispatchEvent(new Event("change"));
    }
    return true;
  }

  async function managedRequest(path, values) {
    const expectedIdentity = identity;
    const route = new URL(path, location.origin);
    let session = currentSession;
    if (!["/api/v4/week", "/api/results"].includes(route.pathname) || !(session?.expires_at > Date.now() / 1000 + 30)) {
      const { data, error } = await auth.getSession();
      session = error ? null : data.session;
    }
    if (!identity || identity !== expectedIdentity || session?.user.id !== expectedIdentity) {
      throw new Error("Inicia sesión para continuar.");
    }
    const response = await fetch(endpoint, {
      method: "POST", cache: "no-store", headers: { "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`, apikey: config.publishableKey },
      body: JSON.stringify({ ...values, ...(route.searchParams.has("id") && { id: route.searchParams.get("id") }),
        action: endpoints.get(route.pathname) })
    });
    if (expectedIdentity !== identity) throw new Error("La cuenta cambió. Actualiza tus reservas.");
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(result?.error || "No se pudieron cargar las reservas.");
      error.status = response.status;
      error.code = result?.code;
      throw error;
    }
    return result;
  }

  const paintAudit = mountReservationsAudit(values => managedRequest("/api/audit", values));
  const controller = mountReservations({
    managedRequest,
    showProfile(profile, data) {
      if (returnToProfile && pendingProfile && playerKey(profile.name) !== pendingProfile) {
        const error = new Error(wrongAccountMessage);
        error.status = 403;
        throw error;
      }
      member = profile;
      if (returnToProfile && goToProfile()) finishOAuth();
      paintSession();
      const ownProfile = selectedProfile() === playerKey(profile.name);
      paintAudit(ownProfile && data.auditAvailable === true);
      placeAgenda(ownProfile);
      setStatus(ownProfile ? `Sesión de ${profile.name} · Piloto de reservas` : `Sesión de ${profile.name}`);
      show2027(ownProfile ? profile : null, data);
      return ownProfile;
    }
  });

  function resetProfile() {
    show2027(null);
    member = null;
    refreshing = null;
    lastLoadedAt = 0;
    placeAgenda(false);
    myProfile.hidden = true;
    controller.clear();
    paintAudit(false);
    setStatus();
  }

  async function update(force = false) {
    paintSession();
    if (!identity) return;
    const selected = selectedProfile();
    if (member && !returnToProfile && selected !== playerKey(member.name)) {
      show2027(null);
      if (!weekly.hidden || refreshing) {
        refreshing = null;
        placeAgenda(false);
        paintAudit(false);
        controller.clear();
      }
      setStatus(`Sesión de ${member.name}`);
      return;
    }
    if (refreshing || (!board.hidden && (!force || Date.now() - lastLoadedAt < 15000))) return;
    if (enabledProfiles.includes(pendingProfile || selected) && board.hidden) placeAgenda(true, true);

    const request = {};
    refreshing = request;
    try {
      await controller.refresh();
      if (refreshing === request) lastLoadedAt = Date.now();
    } catch (error) {
      if (refreshing !== request) return;
      if (error.status === 401 || error.status === 403) {
        await leave(error.status === 403 ? wrongAccountMessage : "No se pudo validar esta sesión. Entra con el correo asignado a tu perfil.");
        return;
      }
      show2027(null);
      placeAgenda(false);
      paintAudit(false);
      controller.clear();
      setStatus(error.message, true);
    } finally {
      if (refreshing === request) refreshing = null;
    }
  }

  const launch = async () => {
    sessionStorage.setItem(pendingProfileKey, selectedProfile());
    const { error } = await selectGoogleAccount(auth, redirect.href);
    if (error) {
      sessionStorage.removeItem(pendingProfileKey);
      setStatus("No pudimos abrir Google. Intenta de nuevo.", true);
    }
  };

  const leave = async (rejectionMessage = "") => {
    signingOut = true;
    currentSession = null;
    identity = null;
    finishOAuth();
    resetProfile();
    paintSession();
    if (rejectionMessage) setStatus(rejectionMessage, true);
    try {
      const { error } = await auth.signOut({ scope: "local" });
      if (error && !rejectionMessage) setStatus("La sesión del teléfono se cerró. El servidor no respondió al cierre.", true);
    } catch {
      if (!rejectionMessage) setStatus("No pudimos confirmar el cierre de sesión.", true);
    } finally {
      signingOut = false;
      paintSession();
    }
  };

  login.addEventListener("click", launch);
  logout.addEventListener("click", () => leave());
  myProfile.addEventListener("click", goToProfile);
  select.addEventListener("change", () => update());
  new MutationObserver(() => {
    if (returnToProfile) goToProfile();
    update();
  }).observe(select, { childList: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && identity) update(true); });
  auth.onAuthStateChange((event, session) => {
    if (!["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)) return;
    const next = session?.user.id || null;
    if (signingOut && next) return;
    const identityChanged = next !== identity;
    if (identity || !next) {
      if (identityChanged || event === "INITIAL_SESSION") resetProfile();
    }
    identity = next;
    currentSession = session;
    if (!identityChanged && event !== "INITIAL_SESSION") return;
    if (event === "INITIAL_SESSION" && !next && returnToProfile) {
      finishOAuth();
      setStatus("No se completó el acceso. Entra con el correo asignado a tu perfil.", true);
    }
    setTimeout(update, 0);
  });
  paintSession();
}

async function boot() {
  try {
    const configRequest = fetch(new URL("../../data/reservas-piloto.json", import.meta.url), { cache: "no-store" });
    const returning = new URL(location.href).searchParams.get("reservas") === "volver";
    const hasSession = Boolean(localStorage.getItem(sessionStorageKey));
    const earlyClient = (returning || hasSession) ? loadGoogleClient().catch(() => null) : null;
    const response = await configRequest;
    if (!response.ok) return;
    const config = await response.json();
    if (!config.enabled || !config.supabaseUrl || !config.publishableKey) return;

    // Solo anticipamos el espacio de la agenda. Los datos y controles necesitan la sesión validada.
    const select = document.getElementById("myPlayerSelect");
    const selected = select.options[0]?.disabled ? localStorage.getItem(playerStorageKey) : select.value;
    if ((hasSession || returning) && config.profiles.some(name => playerKey(name) === playerKey(selected || ""))) {
      document.getElementById("pilotWeekly").hidden = false;
      document.getElementById("pilotWeeklyLoading").hidden = false;
      document.getElementById("board").after(document.getElementById("roundResultsCard"));
    }
    const [createClient, renderer] = await Promise.all([
      earlyClient ? earlyClient.then(client => client || loadGoogleClient()) : loadGoogleClient(),
      loadReservations()
    ]);
    await setupHomeReservations(config, configureReservationsAuth(createClient, config), renderer);
  } catch (error) {
    const weekly = document.getElementById("pilotWeekly");
    if (!weekly.hidden) {
      weekly.hidden = true;
      document.getElementById("pilotWeeklyLoading").hidden = true;
      document.getElementById("profileHeading").before(document.getElementById("roundResultsCard"));
      const status = document.getElementById("pilotAuthMessage");
      status.textContent = "No se pudieron cargar las reservas. Intenta actualizar.";
      status.dataset.error = "true";
      status.hidden = false;
    }
    console.warn("No se pudo cargar el piloto de reservas.", error.name);
  }
}

if (typeof document !== "undefined") boot();
