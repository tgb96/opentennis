const endpoints = new Map([
  ["/api/v4/week", "board"], ["/api/rejection-options", "options"], ["/api/book", "book"],
  ["/api/cancel-booking", "cancel"], ["/api/respond", "respond"],
  ["/api/reschedule-response", "answerChange"], ["/api/availability", "availability"]
]);

const playerKey = name => name.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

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
      storageKey: "open-tennis-reservas-piloto" }
  }).auth;
}

export function selectGoogleAccount(auth, redirectTo) {
  return auth.signInWithOAuth({ provider: "google", options: { redirectTo, queryParams: { prompt: "select_account" } } });
}

export async function setupHomeReservations(config, auth) {
  const { mountReservations } = await import("../../piloto-reservas/pilot.mjs?v=10");
  const $ = id => document.getElementById(id);
  const select = $("myPlayerSelect");
  const sessionBox = $("pilotSession");
  const login = $("pilotLogin");
  const logout = $("pilotLogout");
  const changeAccount = $("pilotSwitch");
  const myProfile = $("pilotMyProfile");
  const status = $("pilotAuthMessage");
  const weekly = $("pilotWeekly");
  const results = $("roundResultsCard");
  const enabledProfiles = config.profiles.map(playerKey);
  const endpoint = new URL("/functions/v1/reservas-piloto", config.supabaseUrl);
  const redirect = new URL("./index.html", location.href);
  redirect.searchParams.set("reservas", "volver");
  let returnToProfile = new URL(location.href).searchParams.get("reservas") === "volver";
  let identity = null;
  let member = null;

  function setStatus(text = "") {
    status.textContent = text;
    status.hidden = !text;
  }

  function paintSession() {
    const hasAccount = Boolean(identity);
    const showControls = hasAccount || enabledProfiles.includes(playerKey(select.value));
    sessionBox.hidden = !showControls;
    $("profileHeading").classList.toggle("with-pilot-session", showControls);
    login.hidden = hasAccount;
    logout.hidden = !hasAccount;
    changeAccount.hidden = !hasAccount;
    myProfile.hidden = !member || playerKey(select.value) === playerKey(member.name);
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

  const controller = mountReservations({
    async managedRequest(path, values) {
      const expectedIdentity = identity;
      const { data: { session }, error } = await auth.getSession();
      if (error || !identity || session?.user.id !== expectedIdentity) throw new Error("Inicia sesión para continuar.");
      const route = new URL(path, location.origin);
      const response = await fetch(endpoint, {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`, apikey: config.publishableKey },
        body: JSON.stringify({ ...values, ...(route.searchParams.has("id") && { id: route.searchParams.get("id") }),
          action: endpoints.get(route.pathname) })
      });
      if (expectedIdentity !== identity) throw new Error("La cuenta cambió. Actualiza tus reservas.");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "No se pudieron cargar las reservas.");
      return result;
    },
    showProfile(profile) {
      member = profile;
      if (returnToProfile && goToProfile()) {
        returnToProfile = false;
        const current = new URL(location.href);
        current.searchParams.delete("reservas");
        history.replaceState(history.state, "", current);
      }
      paintSession();
      const ownProfile = playerKey(select.value) === playerKey(profile.name);
      weekly.hidden = !ownProfile;
      if (ownProfile) $("board").after(results);
      setStatus(ownProfile ? `Sesión de ${profile.name} · Piloto de reservas` : `Sesión de ${profile.name}`);
      return ownProfile;
    }
  });

  function resetProfile() {
    member = null;
    weekly.hidden = true;
    myProfile.hidden = true;
    controller.clear();
    $("profileHeading").before(results);
    setStatus();
  }

  async function update() {
    paintSession();
    if (!identity) return;
    if (member && !returnToProfile && playerKey(select.value) !== playerKey(member.name)) {
      weekly.hidden = true;
      controller.clear();
      $("profileHeading").before(results);
      setStatus(`Sesión de ${member.name}`);
      return;
    }
    const expectedIdentity = identity;
    try {
      await controller.refresh();
    } catch (error) {
      if (identity === expectedIdentity) {
        weekly.hidden = true;
        controller.clear();
        setStatus(error.message);
      }
    }
  }

  const launch = async () => {
    const { error } = await selectGoogleAccount(auth, redirect.href);
    if (error) setStatus("No pudimos abrir Google. Intenta de nuevo.");
  };

  const leave = async () => {
    identity = null;
    returnToProfile = false;
    resetProfile();
    paintSession();
    const { error } = await auth.signOut({ scope: "local" });
    if (error) setStatus("La sesión del teléfono se cerró. El servidor no respondió al cierre.");
  };

  login.addEventListener("click", launch);
  logout.addEventListener("click", leave);
  changeAccount.addEventListener("click", async () => { await leave(); await launch(); });
  myProfile.addEventListener("click", goToProfile);
  select.addEventListener("change", update);
  new MutationObserver(() => {
    if (returnToProfile) goToProfile();
    update();
  }).observe(select, { childList: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && identity) update(); });
  auth.onAuthStateChange((event, session) => {
    if (!["INITIAL_SESSION", "SIGNED_IN", "SIGNED_OUT"].includes(event)) return;
    const next = session?.user.id || null;
    if (next !== identity) resetProfile();
    identity = next;
    setTimeout(update, 0);
  });
  paintSession();
}

async function boot() {
  try {
    const response = await fetch(new URL("../../data/reservas-piloto.json", import.meta.url), { cache: "no-store" });
    if (!response.ok) return;
    const config = await response.json();
    if (!config.enabled || !config.supabaseUrl || !config.publishableKey) return;
    await setupHomeReservations(config, configureReservationsAuth(await loadGoogleClient(), config));
  } catch (error) {
    console.warn("No se pudo cargar el piloto de reservas.", error.name);
  }
}

if (typeof document !== "undefined") boot();
