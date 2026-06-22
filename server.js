const http = require("http");
const fs = require("fs/promises");
const path = require("path");

const PORT = Number(process.env.PORT || 5500);
const ROOT = process.cwd();

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

const VALID_TIME_CLASS = new Set(["rapid", "blitz", "bullet", "daily"]);
const VALID_DATE_RANGE = new Set([
  "last7",
  "last30",
  "last90",
  "lastYear",
  "allTime",
  "customRange"
]);
const VALID_TYPE = new Set(["all", "rated", "unrated"]);

const DATE_RANGE_TO_DAYS = {
  last7: { from: 7, to: 0 },
  last30: { from: 30, to: 0 },
  last90: { from: 90, to: 0 },
  lastYear: { from: 365, to: 0 }
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ARCHIVE_MONTHS = 120;
const ARCHIVE_FETCH_CONCURRENCY = 6;
const PIECE_TYPES = ["pawn", "knight", "bishop", "rook", "queen", "king"];
const DRAW_RESULTS = new Set([
  "draw",
  "drawn",
  "agreed",
  "repetition",
  "stalemate",
  "insufficient",
  "timevsinsufficient",
  "50move"
]);

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(payload)
  });
  res.end(payload);
}

function sendText(res, statusCode, text) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(text);
}

function normalizeUsername(rawValue) {
  return (rawValue || "").trim().replace(/^@/, "").toLowerCase();
}

function decodeJsEscapes(value) {
  if (typeof value !== "string") return value;

  return value
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) =>
      String.fromCharCode(Number.parseInt(hex, 16))
    )
    .replace(/\\\//g, "/")
    .replace(/\\\\/g, "\\")
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t");
}

function extractObjectBlock(source, anchor) {
  const anchorIndex = source.indexOf(anchor);
  if (anchorIndex === -1) return null;

  const openIndex = source.indexOf("{", anchorIndex);
  if (openIndex === -1) return null;

  let depth = 0;
  let quote = null;
  let escaped = false;

  for (let i = openIndex; i < source.length; i += 1) {
    const char = source[i];

    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }

    if (char === "{") {
      depth += 1;
      continue;
    }

    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openIndex, i + 1);
      }
    }
  }

  return null;
}

function readQuotedValue(source, key) {
  const pattern = new RegExp(
    `${key}\\s*:\\s*(['"])((?:\\\\.|(?!\\1).)*)\\1`,
    "m"
  );
  const match = source.match(pattern);
  return match ? decodeJsEscapes(match[2]) : null;
}

function parseInsightsUserData(html) {
  const insightsBlock = extractObjectBlock(html, "window.chesscom.insights");
  if (!insightsBlock) return null;

  const userDataBlock = extractObjectBlock(insightsBlock, "userData");
  if (!userDataBlock) return null;

  return {
    realName: readQuotedValue(userDataBlock, "realName"),
    username: readQuotedValue(userDataBlock, "username"),
    uuid: readQuotedValue(userDataBlock, "uuid"),
    countryCode: readQuotedValue(userDataBlock, "countryCode"),
    title: readQuotedValue(userDataBlock, "title"),
    avatar:
      readQuotedValue(userDataBlock, "avatar") ||
      readQuotedValue(userDataBlock, "avatarUrl")
  };
}

function parseMemberUuid(html) {
  if (!html) return null;

  const attributeMatch = html.match(
    /data-user-uuid\s*=\s*"([0-9a-f-]{36})"/i
  );
  if (attributeMatch?.[1]) {
    return attributeMatch[1].toLowerCase();
  }

  const profileBlock = extractObjectBlock(html, "window.chesscom.profile");
  if (profileBlock) {
    const uuidFromProfileBlock = readQuotedValue(profileBlock, "uuid");
    if (uuidFromProfileBlock) {
      return uuidFromProfileBlock.toLowerCase();
    }
  }

  const inlineMatch = html.match(/\buuid\s*:\s*"([0-9a-f-]{36})"/i);
  if (inlineMatch?.[1]) {
    return inlineMatch[1].toLowerCase();
  }

  return null;
}

async function fetchText(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      "user-agent": "InsightsLocalProxy/1.0",
      ...headers
    },
    redirect: "follow"
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const error = new Error(`Request failed (${response.status}) for ${url}`);
    error.status = response.status;
    error.body = body;
    throw error;
  }

  return response.text();
}

async function fetchJson(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "user-agent": "InsightsLocalProxy/1.0",
      ...headers
    },
    redirect: "follow"
  });

  const text = await response.text();
  let json = null;

  try {
    json = text ? JSON.parse(text) : null;
  } catch (error) {
    const parseError = new Error(`Invalid JSON response from ${url}`);
    parseError.status = response.status;
    parseError.body = text;
    throw parseError;
  }

  if (!response.ok) {
    const apiError = new Error(`Request failed (${response.status}) for ${url}`);
    apiError.status = response.status;
    apiError.body = text;
    throw apiError;
  }

  return { status: response.status, data: json };
}

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(key, value) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function resolveRange(dateRange, fromRaw, toRaw) {
  if (dateRange === "allTime") return { from: null, to: null };

  if (dateRange === "customRange") {
    const from = Number.parseInt(fromRaw ?? "0", 10);
    const to = Number.parseInt(toRaw ?? "0", 10);
    return {
      from: Number.isFinite(from) && from >= 0 ? from : 0,
      to: Number.isFinite(to) && to >= 0 ? to : 0
    };
  }

  return DATE_RANGE_TO_DAYS[dateRange] || DATE_RANGE_TO_DAYS.last30;
}

function makeInsightsQuery(uuid, type, range) {
  const params = new URLSearchParams();
  params.set("uuid", uuid);

  if (type !== "all") {
    params.set("rated", type === "rated" ? "1" : "0");
  }

  if (range.from !== null && range.to !== null) {
    params.set("from", String(range.from));
    params.set("to", String(range.to));
  }

  return params;
}

function toFiniteNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function toSafeCount(value) {
  return Math.max(0, Math.trunc(toFiniteNumber(value)));
}

function readStatsRecord(stats, timeClass) {
  const section = stats?.[`chess_${timeClass}`];
  const record = section?.record;
  if (!record) return { win: 0, draw: 0, loss: 0 };

  return {
    win: toSafeCount(record.win),
    draw: toSafeCount(record.draw),
    loss: toSafeCount(record.loss)
  };
}

function buildFallbackInsightsFromStats(stats, timeClass) {
  const record = readStatsRecord(stats, timeClass);
  const total = record.win + record.draw + record.loss;

  return {
    gamesOverview: {
      total,
      win: record.win,
      draw: record.draw,
      loss: record.loss,
      overallAccuracy: 0,
      winAccuracy: 0,
      drawAccuracy: 0,
      lossAccuracy: 0
    },
    winDrawLossOverTime: {},
    accuracyOverTime: {},
    accuracyByGamePly: {},
    winDrawLossAndAccuracyByOpponentRating: {},
    gameResults: {
      win: {},
      draw: {},
      loss: {}
    },
    gameArc: {},
    gamePhase: {},
    tacticsForks: {},
    tacticsMates: {},
    tacticsHangingPieces: { hanging: {} },
    tacticsFreePieces: {},
    tacticsPins: {},
    movesByClassification: {},
    movesByClassificationOverTime: {},
    movesAndAccuracyByPieceAndGamePhase: {},
    castlingByGamePhase: {},
    timeOfDay: {},
    dayOfWeek: {
      winDrawLossByDay: {},
      accuracyByDay: {}
    }
  };
}

function buildFallbackSplitByColor() {
  return {
    white: { ecoFamilies: [], movesBeforeLeavingBook: { average: 0, overTime: {} } },
    black: { ecoFamilies: [], movesBeforeLeavingBook: { average: 0, overTime: {} } }
  };
}

function roundTo(value, digits = 2) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function avgFrom(sum, count) {
  return count > 0 ? sum / count : 0;
}

function emptyWdl() {
  return { win: 0, draw: 0, loss: 0 };
}

function addOutcomeCount(wdl, outcome) {
  if (!wdl || !Object.prototype.hasOwnProperty.call(wdl, outcome)) return;
  wdl[outcome] += 1;
}

function normalizeResultKey(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function normalizeReasonKey(raw) {
  const key = normalizeResultKey(raw);
  if (!key) return "unknown";
  if (key === "lose" || key === "lost") return "resigned";
  if (key === "checkmate") return "checkmated";
  if (key === "insufficientmaterial") return "insufficient";
  if (key === "timeoutvsinsufficient") return "timevsinsufficient";
  if (key === "fiftymove" || key === "50moverule") return "50move";
  return key;
}

function getOutcomeDetails(userResultRaw, opponentResultRaw) {
  const userResult = normalizeResultKey(userResultRaw);
  const opponentResult = normalizeResultKey(opponentResultRaw);

  if (userResult === "win") {
    return {
      outcome: "win",
      reason: normalizeReasonKey(opponentResult || "unknown")
    };
  }

  if (DRAW_RESULTS.has(userResult)) {
    return {
      outcome: "draw",
      reason: normalizeReasonKey(userResult || "draw")
    };
  }

  return {
    outcome: "loss",
    reason: normalizeReasonKey(userResult || "unknown")
  };
}

function bucketOpponentRating(rating) {
  const value = toSafeCount(rating);
  if (value <= 0) return "Unknown";
  const lower = Math.floor(value / 100) * 100;
  return `${lower}-${lower + 99}`;
}

function parsePgnTag(pgn, tag) {
  if (typeof pgn !== "string" || !pgn) return "";
  const escapedTag = String(tag).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`\\[${escapedTag}\\s+"([^"]*)"\\]`, "i");
  const match = pgn.match(pattern);
  return match?.[1] || "";
}

function extractPgnMoveTokens(pgn) {
  if (typeof pgn !== "string" || !pgn) return [];

  const sections = pgn.split(/\r?\n\r?\n/);
  let moves = sections.length > 1 ? sections.slice(1).join(" ") : pgn;

  moves = moves.replace(/\{[^}]*\}/g, " ");
  while (/\([^()]*\)/.test(moves)) {
    moves = moves.replace(/\([^()]*\)/g, " ");
  }

  moves = moves
    .replace(/;[^\r\n]*/g, " ")
    .replace(/\$\d+/g, " ")
    .replace(/\d+\.(\.\.)?/g, " ")
    .replace(/1-0|0-1|1\/2-1\/2|\*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!moves) return [];

  return moves
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token && token !== "..." && token !== "--");
}

function initialSideFromPgn(pgn) {
  const fen = parsePgnTag(pgn, "FEN");
  if (!fen) return "white";
  const parts = fen.trim().split(/\s+/);
  return parts[1] === "b" ? "black" : "white";
}

function pieceFromSan(san) {
  const clean = String(san || "").replace(/[+#?!]+/g, "");
  if (!clean) return "pawn";
  if (/^O-O(-O)?$/i.test(clean)) return "king";

  switch (clean[0]) {
    case "N":
      return "knight";
    case "B":
      return "bishop";
    case "R":
      return "rook";
    case "Q":
      return "queen";
    case "K":
      return "king";
    default:
      return "pawn";
  }
}

function analyzePgnForColor(pgn, color) {
  const tokens = extractPgnMoveTokens(pgn);
  const pieceMoves = {
    pawn: 0,
    knight: 0,
    bishop: 0,
    rook: 0,
    queen: 0,
    king: 0
  };

  let sideToMove = initialSideFromPgn(pgn);
  let castlingPly = null;
  let ply = 1;

  tokens.forEach((token) => {
    if (sideToMove === color) {
      const clean = token.replace(/[+#?!]+/g, "");
      const piece = pieceFromSan(clean);
      pieceMoves[piece] += 1;
      if (castlingPly === null && /^O-O(-O)?$/i.test(clean)) {
        castlingPly = ply;
      }
    }

    sideToMove = sideToMove === "white" ? "black" : "white";
    ply += 1;
  });

  return {
    pieceMoves,
    castlingPly,
    plyCount: tokens.length
  };
}

function normalizeOpeningName(rawName) {
  return String(rawName || "")
    .replace(/\.{3}/g, " ")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseOpeningNameFromGame(game, pgn) {
  const ecoCode = parsePgnTag(pgn, "ECO") || "";
  const openingTag = parsePgnTag(pgn, "Opening");
  if (openingTag) {
    return {
      name: openingTag,
      moves: ecoCode || "-"
    };
  }

  const ecoUrl =
    (typeof game?.eco === "string" && game.eco) || parsePgnTag(pgn, "ECOUrl");
  if (ecoUrl) {
    try {
      const parsed = new URL(ecoUrl);
      const slug = decodeURIComponent(parsed.pathname.split("/").pop() || "");
      const name = normalizeOpeningName(slug);
      if (name) {
        return {
          name,
          moves: ecoCode || "-"
        };
      }
    } catch {
      // Ignore malformed ECO URLs and continue to fallback.
    }
  }

  return {
    name: ecoCode || "Unknown Opening",
    moves: ecoCode || "-"
  };
}

function inferBookDepth(plyCount) {
  const plies = toSafeCount(plyCount);
  if (plies <= 0) return 0;
  return Math.max(0, Math.min(20, Math.round(plies / 6)));
}

function archiveMonthIndex(url) {
  const match = String(url || "").match(/\/games\/(\d{4})\/(\d{1,2})$/);
  if (!match) return null;

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return null;
  }

  return year * 12 + month;
}

function selectArchiveUrls(archives, range) {
  const entries = (Array.isArray(archives) ? archives : [])
    .map((url) => ({ url, index: archiveMonthIndex(url) }))
    .filter((entry) => entry.index !== null);

  if (!entries.length) return [];

  if (range.from === null || range.to === null) {
    return entries.slice(-MAX_ARCHIVE_MONTHS).map((entry) => entry.url);
  }

  const older = Math.max(toSafeCount(range.from), toSafeCount(range.to));
  const newer = Math.min(toSafeCount(range.from), toSafeCount(range.to));

  const oldestDate = new Date(Date.now() - older * DAY_MS);
  const newestDate = new Date(Date.now() - newer * DAY_MS);
  const minIndex = oldestDate.getUTCFullYear() * 12 + (oldestDate.getUTCMonth() + 1);
  const maxIndex = newestDate.getUTCFullYear() * 12 + (newestDate.getUTCMonth() + 1);

  return entries
    .filter((entry) => entry.index >= minIndex && entry.index <= maxIndex)
    .slice(-MAX_ARCHIVE_MONTHS)
    .map((entry) => entry.url);
}

function inSelectedRange(endTimeMs, range) {
  if (range.from === null || range.to === null) return true;

  const older = Math.max(toSafeCount(range.from), toSafeCount(range.to));
  const newer = Math.min(toSafeCount(range.from), toSafeCount(range.to));
  const ageDays = (Date.now() - endTimeMs) / DAY_MS;
  return ageDays >= newer - 0.01 && ageDays <= older + 0.99;
}

function classifyShape(outcome, plyCount) {
  const plies = toSafeCount(plyCount);
  if (outcome === "loss" && plies > 0 && plies <= 24) return "throwAway";
  if (plies <= 20) return "sudden";
  if (plies <= 40) return "sharp";
  if (plies <= 70) return "balanced";
  if (plies <= 100) return "smooth";
  if (plies <= 140) return "rough";
  return "wild";
}

function classifyGameEndPhase(plyCount) {
  const plies = toSafeCount(plyCount);
  if (plies <= 40) return "opening";
  if (plies <= 100) return "middlegame";
  return "endgame";
}

function classifyCastlingPhase(castlingPly) {
  const ply = toSafeCount(castlingPly);
  if (ply <= 0) return "noCastling";
  if (ply <= 20) return "opening";
  if (ply <= 60) return "middlegame";
  return "endgame";
}

function classifyTimeOfDay(utcHour) {
  const hour = toSafeCount(utcHour);
  if (hour >= 6 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  if (hour >= 18 && hour < 24) return "evening";
  return "night";
}

async function fetchArchiveGames(username, range) {
  const archivesUrl = `https://api.chess.com/pub/player/${encodeURIComponent(
    username
  )}/games/archives`;

  const archivesResponse = await fetchJson(archivesUrl).catch(() => ({
    status: 0,
    data: null
  }));
  const archiveUrls = selectArchiveUrls(archivesResponse.data?.archives, range);
  if (!archiveUrls.length) return [];

  const games = [];
  for (let i = 0; i < archiveUrls.length; i += ARCHIVE_FETCH_CONCURRENCY) {
    const chunk = archiveUrls.slice(i, i + ARCHIVE_FETCH_CONCURRENCY);
    const chunkResponses = await Promise.all(
      chunk.map((url) =>
        fetchJson(url).catch(() => ({
          status: 0,
          data: null
        }))
      )
    );

    chunkResponses.forEach((response) => {
      const monthGames = response.data?.games;
      if (Array.isArray(monthGames) && monthGames.length > 0) {
        games.push(...monthGames);
      }
    });
  }

  return games;
}

function finalizeSplitColor(colorAgg) {
  const ecoFamilies = [...colorAgg.openings.values()]
    .sort((a, b) => b.occurrences - a.occurrences)
    .map((entry) => ({
      name: entry.name,
      moves: entry.moves,
      occurrences: entry.occurrences,
      result: entry.result,
      userLeftTheBook: entry.occurrences,
      userLeftTheBookDepth: roundTo(avgFrom(entry.depthSum, entry.occurrences))
    }));

  const overTime = {};
  Object.keys(colorAgg.overTime)
    .sort()
    .forEach((dateKey) => {
      const bucket = colorAgg.overTime[dateKey];
      overTime[dateKey] = roundTo(avgFrom(bucket.sum, bucket.count));
    });

  return {
    ecoFamilies,
    movesBeforeLeavingBook: {
      average: roundTo(avgFrom(colorAgg.depthSum, colorAgg.depthCount)),
      overTime
    }
  };
}

function buildArchiveInsightsFromGames(games) {
  if (!Array.isArray(games) || games.length === 0) return null;

  const overviewWdl = emptyWdl();
  let overallAccuracySum = 0;
  let overallAccuracyCount = 0;
  const outcomeAccuracy = {
    win: { sum: 0, count: 0 },
    draw: { sum: 0, count: 0 },
    loss: { sum: 0, count: 0 }
  };

  const winDrawLossOverTime = {};
  const accuracyByDate = {};
  const opponentRatingBuckets = {};
  const gameResults = {
    win: {},
    draw: {},
    loss: {}
  };

  const shapeAgg = {
    smooth: { wdl: emptyWdl(), sum: 0, count: 0 },
    balanced: { wdl: emptyWdl(), sum: 0, count: 0 },
    sharp: { wdl: emptyWdl(), sum: 0, count: 0 },
    rough: { wdl: emptyWdl(), sum: 0, count: 0 },
    sudden: { wdl: emptyWdl(), sum: 0, count: 0 },
    wild: { wdl: emptyWdl(), sum: 0, count: 0 },
    throwAway: { wdl: emptyWdl(), sum: 0, count: 0 }
  };

  const phaseAgg = {
    opening: { count: 0, wdl: emptyWdl(), sum: 0, accCount: 0 },
    middlegame: { count: 0, wdl: emptyWdl(), sum: 0, accCount: 0 },
    endgame: { count: 0, wdl: emptyWdl(), sum: 0, accCount: 0 }
  };

  const splitAgg = {
    white: { openings: new Map(), depthSum: 0, depthCount: 0, overTime: {} },
    black: { openings: new Map(), depthSum: 0, depthCount: 0, overTime: {} }
  };

  const pieceAgg = {};
  PIECE_TYPES.forEach((piece) => {
    pieceAgg[piece] = { moves: 0, sum: 0, count: 0 };
  });

  const castlingByGamePhase = {
    opening: emptyWdl(),
    middlegame: emptyWdl(),
    endgame: emptyWdl(),
    noCastling: emptyWdl()
  };

  const timeOfDayAgg = {
    morning: { wdl: emptyWdl(), sum: 0, count: 0 },
    afternoon: { wdl: emptyWdl(), sum: 0, count: 0 },
    evening: { wdl: emptyWdl(), sum: 0, count: 0 },
    night: { wdl: emptyWdl(), sum: 0, count: 0 }
  };

  const dayOfWeekAgg = {};
  for (let day = 1; day <= 7; day += 1) {
    dayOfWeekAgg[String(day)] = {
      wdl: emptyWdl(),
      sum: 0,
      count: 0
    };
  }

  games.forEach((game) => {
    addOutcomeCount(overviewWdl, game.outcome);

    if (game.accuracy !== null) {
      overallAccuracySum += game.accuracy;
      overallAccuracyCount += 1;
      outcomeAccuracy[game.outcome].sum += game.accuracy;
      outcomeAccuracy[game.outcome].count += 1;
    }

    if (!winDrawLossOverTime[game.dateKey]) {
      winDrawLossOverTime[game.dateKey] = emptyWdl();
    }
    addOutcomeCount(winDrawLossOverTime[game.dateKey], game.outcome);

    if (game.accuracy !== null) {
      if (!accuracyByDate[game.dateKey]) {
        accuracyByDate[game.dateKey] = { sum: 0, count: 0 };
      }
      accuracyByDate[game.dateKey].sum += game.accuracy;
      accuracyByDate[game.dateKey].count += 1;
    }

    const ratingBucket = bucketOpponentRating(game.opponentRating);
    if (!opponentRatingBuckets[ratingBucket]) {
      opponentRatingBuckets[ratingBucket] = emptyWdl();
    }
    addOutcomeCount(opponentRatingBuckets[ratingBucket], game.outcome);

    const reason = game.reason || "unknown";
    gameResults[game.outcome][reason] = (gameResults[game.outcome][reason] || 0) + 1;

    const shapeKey = classifyShape(game.outcome, game.plyCount);
    const shape = shapeAgg[shapeKey];
    addOutcomeCount(shape.wdl, game.outcome);
    if (game.accuracy !== null) {
      shape.sum += game.accuracy;
      shape.count += 1;
    }

    const phaseKey = classifyGameEndPhase(game.plyCount);
    const phase = phaseAgg[phaseKey];
    phase.count += 1;
    addOutcomeCount(phase.wdl, game.outcome);
    if (game.accuracy !== null) {
      phase.sum += game.accuracy;
      phase.accCount += 1;
    }

    const split = splitAgg[game.color];
    const openingKey = `${game.opening.moves}|${game.opening.name}`;
    if (!split.openings.has(openingKey)) {
      split.openings.set(openingKey, {
        name: game.opening.name,
        moves: game.opening.moves,
        occurrences: 0,
        result: emptyWdl(),
        depthSum: 0
      });
    }

    const openingEntry = split.openings.get(openingKey);
    openingEntry.occurrences += 1;
    addOutcomeCount(openingEntry.result, game.outcome);
    openingEntry.depthSum += game.bookDepth;

    split.depthSum += game.bookDepth;
    split.depthCount += 1;
    if (!split.overTime[game.dateKey]) {
      split.overTime[game.dateKey] = { sum: 0, count: 0 };
    }
    split.overTime[game.dateKey].sum += game.bookDepth;
    split.overTime[game.dateKey].count += 1;

    PIECE_TYPES.forEach((piece) => {
      const count = toSafeCount(game.pieceMoves?.[piece]);
      if (count <= 0) return;
      pieceAgg[piece].moves += count;
      if (game.accuracy !== null) {
        pieceAgg[piece].sum += game.accuracy * count;
        pieceAgg[piece].count += count;
      }
    });

    const castlingPhase = classifyCastlingPhase(game.castlingPly);
    addOutcomeCount(castlingByGamePhase[castlingPhase], game.outcome);

    const dayTimeKey = classifyTimeOfDay(game.endDate.getUTCHours());
    const dayTime = timeOfDayAgg[dayTimeKey];
    addOutcomeCount(dayTime.wdl, game.outcome);
    if (game.accuracy !== null) {
      dayTime.sum += game.accuracy;
      dayTime.count += 1;
    }

    const dayRaw = game.endDate.getUTCDay();
    const dayKey = String(dayRaw === 0 ? 1 : dayRaw + 1);
    addOutcomeCount(dayOfWeekAgg[dayKey].wdl, game.outcome);
    if (game.accuracy !== null) {
      dayOfWeekAgg[dayKey].sum += game.accuracy;
      dayOfWeekAgg[dayKey].count += 1;
    }
  });

  const accuracyOverTime = {};
  Object.keys(accuracyByDate)
    .sort()
    .forEach((dateKey) => {
      const bucket = accuracyByDate[dateKey];
      accuracyOverTime[dateKey] = roundTo(avgFrom(bucket.sum, bucket.count));
    });

  const sortedRatingBuckets = {};
  Object.keys(opponentRatingBuckets)
    .sort((a, b) => {
      if (a === "Unknown") return 1;
      if (b === "Unknown") return -1;
      return Number.parseInt(a, 10) - Number.parseInt(b, 10);
    })
    .forEach((key) => {
      sortedRatingBuckets[key] = opponentRatingBuckets[key];
    });

  const movesAndAccuracyByPieceAndGamePhase = {};
  PIECE_TYPES.forEach((piece) => {
    movesAndAccuracyByPieceAndGamePhase[piece] = {
      overall: {
        moves: pieceAgg[piece].moves,
        accuracy: roundTo(avgFrom(pieceAgg[piece].sum, pieceAgg[piece].count))
      }
    };
  });

  const dayOfWeek = {
    winDrawLossByDay: {},
    accuracyByDay: {}
  };
  for (let day = 1; day <= 7; day += 1) {
    const key = String(day);
    const bucket = dayOfWeekAgg[key];
    dayOfWeek.winDrawLossByDay[key] = bucket.wdl;
    dayOfWeek.accuracyByDay[key] = roundTo(avgFrom(bucket.sum, bucket.count));
  }

  return {
    gameCount: games.length,
    insights: {
      gamesOverview: {
        total: games.length,
        win: overviewWdl.win,
        draw: overviewWdl.draw,
        loss: overviewWdl.loss,
        overallAccuracy: roundTo(avgFrom(overallAccuracySum, overallAccuracyCount)),
        winAccuracy: roundTo(
          avgFrom(outcomeAccuracy.win.sum, outcomeAccuracy.win.count)
        ),
        drawAccuracy: roundTo(
          avgFrom(outcomeAccuracy.draw.sum, outcomeAccuracy.draw.count)
        ),
        lossAccuracy: roundTo(
          avgFrom(outcomeAccuracy.loss.sum, outcomeAccuracy.loss.count)
        )
      },
      winDrawLossOverTime,
      accuracyOverTime,
      accuracyByGamePly: {},
      winDrawLossAndAccuracyByOpponentRating: sortedRatingBuckets,
      gameResults,
      gameArc: {
        smoothWinDrawLoss: shapeAgg.smooth.wdl,
        balancedWinDrawLoss: shapeAgg.balanced.wdl,
        sharpWinDrawLoss: shapeAgg.sharp.wdl,
        roughWinDrawLoss: shapeAgg.rough.wdl,
        suddenWinDrawLoss: shapeAgg.sudden.wdl,
        wildWinDrawLoss: shapeAgg.wild.wdl,
        throwAwayWinDrawLoss: shapeAgg.throwAway.wdl,
        smoothAccuracy: roundTo(avgFrom(shapeAgg.smooth.sum, shapeAgg.smooth.count)),
        balancedAccuracy: roundTo(
          avgFrom(shapeAgg.balanced.sum, shapeAgg.balanced.count)
        ),
        sharpAccuracy: roundTo(avgFrom(shapeAgg.sharp.sum, shapeAgg.sharp.count)),
        roughAccuracy: roundTo(avgFrom(shapeAgg.rough.sum, shapeAgg.rough.count)),
        suddenAccuracy: roundTo(avgFrom(shapeAgg.sudden.sum, shapeAgg.sudden.count)),
        wildAccuracy: roundTo(avgFrom(shapeAgg.wild.sum, shapeAgg.wild.count)),
        throwAwayAccuracy: roundTo(
          avgFrom(shapeAgg.throwAway.sum, shapeAgg.throwAway.count)
        )
      },
      gamePhase: {
        openingEnd: phaseAgg.opening.count,
        middlegameEnd: phaseAgg.middlegame.count,
        endgameEnd: phaseAgg.endgame.count,
        openingAccuracy: roundTo(
          avgFrom(phaseAgg.opening.sum, phaseAgg.opening.accCount)
        ),
        middlegameAccuracy: roundTo(
          avgFrom(phaseAgg.middlegame.sum, phaseAgg.middlegame.accCount)
        ),
        endgameAccuracy: roundTo(
          avgFrom(phaseAgg.endgame.sum, phaseAgg.endgame.accCount)
        ),
        openingWinDrawLoss: phaseAgg.opening.wdl,
        middlegameWinDrawLoss: phaseAgg.middlegame.wdl,
        endgameWinDrawLoss: phaseAgg.endgame.wdl
      },
      tacticsForks: {},
      tacticsMates: {},
      tacticsHangingPieces: { hanging: {} },
      tacticsFreePieces: {},
      tacticsPins: {},
      movesByClassification: {},
      movesByClassificationOverTime: {},
      movesAndAccuracyByPieceAndGamePhase,
      castlingByGamePhase,
      timeOfDay: {
        morningAccuracy: roundTo(
          avgFrom(timeOfDayAgg.morning.sum, timeOfDayAgg.morning.count)
        ),
        afternoonAccuracy: roundTo(
          avgFrom(timeOfDayAgg.afternoon.sum, timeOfDayAgg.afternoon.count)
        ),
        eveningAccuracy: roundTo(
          avgFrom(timeOfDayAgg.evening.sum, timeOfDayAgg.evening.count)
        ),
        nightAccuracy: roundTo(
          avgFrom(timeOfDayAgg.night.sum, timeOfDayAgg.night.count)
        ),
        morningWinDrawLoss: timeOfDayAgg.morning.wdl,
        afternoonWinDrawLoss: timeOfDayAgg.afternoon.wdl,
        eveningWinDrawLoss: timeOfDayAgg.evening.wdl,
        nightWinDrawLoss: timeOfDayAgg.night.wdl
      },
      dayOfWeek
    },
    splitByColor: {
      white: finalizeSplitColor(splitAgg.white),
      black: finalizeSplitColor(splitAgg.black)
    }
  };
}

async function buildArchiveFallback({ username, timeClass, type, range }) {
  const normalizedUser = normalizeUsername(username);
  const rawGames = await fetchArchiveGames(normalizedUser, range);
  if (!rawGames.length) return null;

  const filteredGames = [];

  rawGames.forEach((game) => {
    const gameTimeClass = String(game?.time_class || "").toLowerCase();
    if (gameTimeClass !== timeClass) return;

    const rules = String(game?.rules || "chess").toLowerCase();
    if (rules !== "chess") return;

    const rated = Boolean(game?.rated);
    if (type === "rated" && !rated) return;
    if (type === "unrated" && rated) return;

    const endTime = toFiniteNumber(game?.end_time);
    if (!Number.isFinite(endTime) || endTime <= 0) return;
    const endTimeMs = endTime * 1000;
    if (!inSelectedRange(endTimeMs, range)) return;

    const whiteUsername = normalizeUsername(game?.white?.username || "");
    const blackUsername = normalizeUsername(game?.black?.username || "");
    const color =
      whiteUsername === normalizedUser
        ? "white"
        : blackUsername === normalizedUser
          ? "black"
          : null;
    if (!color) return;

    const self = game[color] || {};
    const opponent = game[color === "white" ? "black" : "white"] || {};
    const outcomeDetails = getOutcomeDetails(self.result, opponent.result);

    const pgn = typeof game?.pgn === "string" ? game.pgn : "";
    const pgnAnalysis = analyzePgnForColor(pgn, color);
    const plyCountTag = Number.parseInt(parsePgnTag(pgn, "PlyCount"), 10);
    const plyCount =
      Number.isFinite(plyCountTag) && plyCountTag > 0
        ? plyCountTag
        : pgnAnalysis.plyCount;

    const opening = parseOpeningNameFromGame(game, pgn);
    const accuracyRaw =
      color === "white"
        ? toFiniteNumber(game?.accuracies?.white)
        : toFiniteNumber(game?.accuracies?.black);
    const accuracy =
      Number.isFinite(accuracyRaw) && accuracyRaw > 0 ? accuracyRaw : null;

    const endDate = new Date(endTimeMs);
    filteredGames.push({
      color,
      outcome: outcomeDetails.outcome,
      reason: outcomeDetails.reason,
      opponentRating: toSafeCount(opponent?.rating),
      accuracy,
      plyCount,
      castlingPly: pgnAnalysis.castlingPly,
      pieceMoves: pgnAnalysis.pieceMoves,
      opening,
      bookDepth: inferBookDepth(plyCount),
      endDate,
      dateKey: endDate.toISOString().slice(0, 10)
    });
  });

  return buildArchiveInsightsFromGames(filteredGames);
}

async function getInsightsPayload({
  username,
  timeClass,
  dateRange,
  type,
  customFrom,
  customTo
}) {
  const normalizedUser = normalizeUsername(username);
  if (!normalizedUser) {
    const error = new Error("Username is required.");
    error.status = 400;
    throw error;
  }

  const safeTimeClass = VALID_TIME_CLASS.has(timeClass) ? timeClass : "blitz";
  const safeDateRange = VALID_DATE_RANGE.has(dateRange) ? dateRange : "last30";
  const safeType = VALID_TYPE.has(type) ? type : "all";
  const range = resolveRange(safeDateRange, customFrom, customTo);

  const cacheKey = JSON.stringify({
    user: normalizedUser,
    timeClass: safeTimeClass,
    dateRange: safeDateRange,
    type: safeType,
    from: range.from,
    to: range.to
  });

  const fromCache = cacheGet(cacheKey);
  if (fromCache) return fromCache;

  const profileUrl = `https://api.chess.com/pub/player/${encodeURIComponent(
    normalizedUser
  )}`;
  const statsUrl = `https://api.chess.com/pub/player/${encodeURIComponent(
    normalizedUser
  )}/stats`;

  const profileResponse = await fetchJson(profileUrl);
  const profileUsername = String(profileResponse.data?.username || "").toLowerCase();
  if (!profileUsername || profileUsername !== normalizedUser) {
    const error = new Error(`Chess.com user "${normalizedUser}" was not found.`);
    error.status = 404;
    throw error;
  }

  const insightsPageUrl = `https://www.chess.com/insights/${encodeURIComponent(
    normalizedUser
  )}`;
  const insightsHtml = await fetchText(insightsPageUrl);
  const userData = parseInsightsUserData(insightsHtml);

  const insightsUsername = normalizeUsername(userData?.username || "");
  const trustedUserData =
    insightsUsername && insightsUsername === normalizedUser ? userData : null;
  let uuid = userData?.uuid || null;

  if (!uuid || insightsUsername !== normalizedUser) {
    const memberPageUrl = `https://www.chess.com/member/${encodeURIComponent(
      normalizedUser
    )}`;
    const memberHtml = await fetchText(memberPageUrl);
    uuid = parseMemberUuid(memberHtml);
  }

  if (!uuid) {
    const error = new Error("Could not resolve user UUID from Chess.com Insights.");
    error.status = 422;
    throw error;
  }

  const queryParams = makeInsightsQuery(uuid, safeType, range);
  const baseInsightsPath =
    safeDateRange === "allTime"
      ? `${uuid}/${safeTimeClass}/all-time`
      : `${uuid}/${safeTimeClass}`;
  const insightsUrl = `https://www.chess.com/service/insights/${baseInsightsPath}?${queryParams.toString()}`;

  const splitQuery = new URLSearchParams(queryParams);
  splitQuery.set(
    "insights",
    [
      "movesByClassification",
      "accuracyByGamePly",
      "gamePhase",
      "movesBeforeLeavingBook",
      "ecoFamilies"
    ].join(",")
  );

  const splitPath =
    safeDateRange === "allTime"
      ? `${uuid}/${safeTimeClass}/split-by/color/all-time`
      : `${uuid}/${safeTimeClass}/split-by/color`;
  const splitUrl = `https://www.chess.com/service/insights/${splitPath}?${splitQuery.toString()}`;

  const statsPromise = fetchJson(statsUrl).catch(() => ({
    status: 0,
    data: null
  }));
  const splitPromise = fetchJson(splitUrl, { "stable-version": "true" }).catch(() => ({
    status: 0,
    data: null
  }));

  let insightsResponse = null;
  let notice = null;

  try {
    insightsResponse = await fetchJson(insightsUrl, { "stable-version": "true" });
  } catch (error) {
    if (error?.status !== 403) {
      throw error;
    }

    insightsResponse = {
      status: 403,
      data: null
    };
  }

  const [splitResponse, statsResponse] = await Promise.all([splitPromise, statsPromise]);
  const usingFallbackInsights = !insightsResponse?.data;
  let archiveFallback = null;

  if (usingFallbackInsights) {
    archiveFallback = await buildArchiveFallback({
      username: normalizedUser,
      timeClass: safeTimeClass,
      type: safeType,
      range
    }).catch(() => null);

    if (!archiveFallback?.gameCount) {
      notice = `Insights are blocked for "${normalizedUser}" (403). Showing limited data from public stats.`;
    }
  }

  const insightsData = usingFallbackInsights
    ? archiveFallback?.insights ||
      buildFallbackInsightsFromStats(statsResponse.data, safeTimeClass)
    : insightsResponse.data;
  const splitData =
    splitResponse.data ||
    archiveFallback?.splitByColor ||
    (usingFallbackInsights ? buildFallbackSplitByColor() : null);

  const payload = {
    fetchedAt: new Date().toISOString(),
    notice,
    filters: {
      timeClass: safeTimeClass,
      dateRange: safeDateRange,
      type: safeType,
      customRange:
        range.from !== null && range.to !== null
          ? { from: range.from, to: range.to }
          : null
    },
    user: {
      uuid,
      username: profileResponse.data?.username || normalizedUser,
      realName: profileResponse.data?.name || trustedUserData?.realName || null,
      title: profileResponse.data?.title || trustedUserData?.title || null,
      countryCode:
        (typeof profileResponse.data?.country === "string"
          ? profileResponse.data.country.split("/").pop()
          : trustedUserData?.countryCode || null),
      avatar: profileResponse.data?.avatar || trustedUserData?.avatar || null,
      profileUrl:
        profileResponse.data?.url ||
        `https://www.chess.com/member/${normalizedUser}`,
      insightsUrl: `https://www.chess.com/insights/${normalizedUser}#overview`
    },
    profile: profileResponse.data,
    stats: statsResponse.data,
    insights: insightsData,
    splitByColor: splitData
  };

  cacheSet(cacheKey, payload);
  return payload;
}

async function serveFile(res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const cleaned = path.posix.normalize(requested).replace(/^(\.\.[/\\])+/, "");
  const resolved = path.resolve(ROOT, `.${cleaned}`);

  if (!resolved.startsWith(ROOT)) {
    sendText(res, 400, "Invalid path");
    return;
  }

  let stat;
  try {
    stat = await fs.stat(resolved);
  } catch {
    sendText(res, 404, "Not found");
    return;
  }

  let filePath = resolved;
  if (stat.isDirectory()) {
    filePath = path.join(resolved, "index.html");
  }

  try {
    const file = await fs.readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    const contentType = MIME[extension] || "application/octet-stream";

    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store"
    });
    res.end(file);
  } catch {
    sendText(res, 404, "Not found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host}`);

    if (url.pathname === "/api/health") {
      sendJson(res, 200, { ok: true, now: new Date().toISOString() });
      return;
    }

    if (url.pathname === "/api/insights") {
      const payload = await getInsightsPayload({
        username: url.searchParams.get("user"),
        timeClass: url.searchParams.get("timeClass"),
        dateRange: url.searchParams.get("dateRange"),
        type: url.searchParams.get("type"),
        customFrom: url.searchParams.get("from"),
        customTo: url.searchParams.get("to")
      });
      sendJson(res, 200, payload);
      return;
    }

    await serveFile(res, url.pathname);
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 500;
    sendJson(res, status, {
      error: error.message || "Unexpected server error",
      details: error.body || null
    });
  }
});

server.listen(PORT, () => {
  console.log(`Insights app running at http://localhost:${PORT}`);
});
