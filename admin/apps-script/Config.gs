var ADMIN_CONFIG = Object.freeze({
  SEASON: "2026",
  TIME_ZONE: "America/Santiago",
  FIXTURE_GID: 0,
  REGISTRO_GID: 1046180821,
  RANKINGS_GID: 1249404240,
  AUDIT_SHEET_NAME: "Admin Auditoría",
  SPREADSHEET_ID_PROPERTY: "SPREADSHEET_ID",
  ADMIN_EMAILS_PROPERTY: "ADMIN_EMAILS",
  TELEGRAM_BOT_TOKEN_PROPERTY: "TELEGRAM_BOT_TOKEN",
  TELEGRAM_WEBHOOK_SECRET_PROPERTY: "TELEGRAM_WEBHOOK_SECRET",
  TELEGRAM_ADMIN_USER_ID_PROPERTY: "TELEGRAM_ADMIN_USER_ID",
  TELEGRAM_WEB_APP_URL_PROPERTY: "TELEGRAM_WEB_APP_URL",
  TELEGRAM_LIVE_SCHEDULE_PROPERTY: "TELEGRAM_LIVE_SCHEDULE",
  TELEGRAM_LAST_UPDATE_ID_PROPERTY: "TELEGRAM_LAST_UPDATE_ID",
  TELEGRAM_POLL_OFFSET_PROPERTY: "TELEGRAM_POLL_OFFSET",
  TELEGRAM_PENDING_PREFIX: "TELEGRAM_PENDING_",
  TELEGRAM_PENDING_MINUTES: 30,
  UNDO_WINDOW_MINUTES: 10,
  REGISTRO_COLUMN_COUNT: 23,
  INACTIVE_FIXTURES: Object.freeze([
    Object.freeze({
      EFFECTIVE_FROM: "29/10/2026",
      REASON: "Renuncia de Felipe Reyes al club",
      MATCH_IDS: Object.freeze([
        "2026-s1-a-felipe-reyes-jose-astete",
        "2026-s2-a-claudio-aedo-felipe-reyes",
        "2026-s5-a-angelo-basualto-felipe-reyes",
        "2026-s12-a-diego-fossa-felipe-reyes",
        "2026-s15-a-felipe-reyes-nicolas-collao"
      ])
    }),
    Object.freeze({
      EFFECTIVE_FROM: "07/12/2026",
      REASON: "Retiro de Diego Cervantes de la escalerilla",
      MATCH_IDS: Object.freeze([
        "2026-s10-b-diego-cervantes-hernan-bravo",
        "2026-s11-b-diego-cervantes-genaro-espinoza",
        "2026-s13-b-diego-cervantes-gonzalo-barros",
        "2026-s14-b-diego-cervantes-matias-arellano"
      ])
    })
  ]),
  INTERCLUB_RECOVERY: Object.freeze({
    DATE: "12/12/2026",
    NOTES: "Jornada extraordinaria · recuperación por interclub del 07/11/2026",
    MATCH_IDS: Object.freeze([
      "2026-s13-a-diego-fossa-marcelo-lopez",
      "2026-s13-b-genaro-espinoza-hernan-bravo",
      "2026-s13-b-matias-arellano-oscar-morales",
      "2026-s13-a-claudio-aedo-luis-flores",
      "2026-s13-b-cristhian-linares-jaime-valdebenito",
      "2026-s13-b-daniel-vega-javier-gonzalez"
    ]),
    ROLLBACK_MATCHES: Object.freeze([
      Object.freeze({ MATCH_ID: "2026-s14-a-angelo-basualto-tomas-gomez", DATE: "14/11/2026" }),
      Object.freeze({ MATCH_ID: "2026-s14-a-jose-astete-nicolas-collao", DATE: "14/11/2026" }),
      Object.freeze({ MATCH_ID: "2026-s14-b-diego-cervantes-matias-arellano", DATE: "14/11/2026" }),
      Object.freeze({ MATCH_ID: "2026-s14-b-gonzalo-barros-javier-gonzalez", DATE: "14/11/2026" }),
      Object.freeze({ MATCH_ID: "2026-s14-c-cesar-maturana-constanza-nunez", DATE: "14/11/2026" }),
      Object.freeze({ MATCH_ID: "2026-s14-b-daniel-vega-genaro-espinoza", DATE: "14/11/2026" }),
      Object.freeze({
        MATCH_ID: "2026-s13-c-anibal-valenzuela-hernan-medel",
        DATE: "02/11/2026",
        STATUS: "Jugado",
        NOTES: "Partido adelantado",
        SCHEDULE_TYPE: "adelantado"
      })
    ])
  }),
  PUBLIC_DATA_URLS: Object.freeze({
    FIXTURE: "https://docs.google.com/spreadsheets/d/e/2PACX-1vR4Uc2YiXkim8OTwSbwK4AYfC1oWWNTX1TCE4RXFyzaK5azjuaHx4nWT1v6Ubiq2Lm9kpYFTJmY6C1d/pub?gid=0&single=true&output=csv",
    REGISTRO: "https://docs.google.com/spreadsheets/d/e/2PACX-1vR4Uc2YiXkim8OTwSbwK4AYfC1oWWNTX1TCE4RXFyzaK5azjuaHx4nWT1v6Ubiq2Lm9kpYFTJmY6C1d/pub?gid=1046180821&single=true&output=csv",
    RANKINGS: "https://docs.google.com/spreadsheets/d/e/2PACX-1vR4Uc2YiXkim8OTwSbwK4AYfC1oWWNTX1TCE4RXFyzaK5azjuaHx4nWT1v6Ubiq2Lm9kpYFTJmY6C1d/pub?gid=1249404240&single=true&output=csv"
  }),
  SCHEDULE_TYPES: Object.freeze({
    OFICIAL: "oficial",
    ADELANTADO: "adelantado",
    REPROGRAMADO: "reprogramado",
    RECUPERACION: "recuperacion"
  }),
  COLUMNS: Object.freeze({
    FIXTURE: Object.freeze({
      WEEK: 0,
      COURT: 1,
      TURN: 2,
      CATEGORY: 3,
      PLAYER_1: 4,
      PLAYER_2: 5,
      DATE: 6,
      STATUS: 7,
      NOTES: 8,
      MATCH_ID: 9,
      ORIGINAL_DATE: 10,
      ORIGINAL_COURT: 11,
      ORIGINAL_TURN: 12,
      SCHEDULE_TYPE: 13,
      ROUND: 14
    }),
    REGISTRO: Object.freeze({
      DATE: 0,
      PLAYER_1: 1,
      PLAYER_2: 2,
      PENDING: 3,
      NOTES: 4,
      SET_1_PLAYER_1: 5,
      SET_1_PLAYER_2: 6,
      SET_2_PLAYER_1: 7,
      SET_2_PLAYER_2: 8,
      STB_PLAYER_1: 9,
      STB_PLAYER_2: 10,
      SETS_PLAYER_1: 11,
      SETS_PLAYER_2: 12,
      WINNER: 13,
      LOSER: 14,
      RESULT_TYPE: 15,
      RESULT_WEB: 16,
      POINTS_PLAYER_1: 17,
      POINTS_PLAYER_2: 18,
      POINTS_WINNER: 19,
      POINTS_LOSER: 20,
      LEGACY_KEY: 21,
      MATCH_ID: 22
    })
  })
});
