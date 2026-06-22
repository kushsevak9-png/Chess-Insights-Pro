
"use strict";

const COLORS = {
  text: "rgba(236, 255, 245, 0.88)",
  grid: "rgba(255, 255, 255, 0.08)",
  border: "rgba(255, 255, 255, 0.12)",
  win: "#8dc75e",
  draw: "#b8b8b8",
  loss: "#df4d4d",
  cyan: "#4bb3d2",
  yellow: "#f2c65d",
  orange: "#f29b67",
  teal: "#4bc2bd",
  blue: "#4d8dc9",
  purple: "#8d83cf",
  red: "#e96d6d"
};

const SHAPE_META = [
  { key: "smooth", wdlKey: "smoothWinDrawLoss", accKey: "smoothAccuracy", label: "Smooth", color: "#4d9ec8" },
  { key: "balanced", wdlKey: "balancedWinDrawLoss", accKey: "balancedAccuracy", label: "Balanced", color: "#55bab8" },
  { key: "sharp", wdlKey: "sharpWinDrawLoss", accKey: "sharpAccuracy", label: "Sharp", color: "#f1b357" },
  { key: "rough", wdlKey: "roughWinDrawLoss", accKey: "roughAccuracy", label: "Intense", color: "#f0906d" },
  { key: "sudden", wdlKey: "suddenWinDrawLoss", accKey: "suddenAccuracy", label: "Sudden", color: "#3ea2d5" },
  { key: "wild", wdlKey: "wildWinDrawLoss", accKey: "wildAccuracy", label: "Wild", color: "#6ea6f1" },
  { key: "throwAway", wdlKey: "throwAwayWinDrawLoss", accKey: "throwAwayAccuracy", label: "Giveaway", color: "#e77f70" }
];

const PIECE_ORDER = ["pawn", "knight", "bishop", "rook", "queen", "king"];
const PIECE_LABEL = {
  pawn: "Pawn",
  knight: "Knight",
  bishop: "Bishop",
  rook: "Rook",
  queen: "Queen",
  king: "King"
};

const CLASS_META = [
  { key: "brilliant", label: "Brilliant", color: "#2dc7c5" },
  { key: "greatfind", label: "Great Find", color: "#6cc15e" },
  { key: "best", label: "Best", color: "#8bcf57" },
  { key: "excellent", label: "Excellent", color: "#9ad56e" },
  { key: "good", label: "Good", color: "#abd89b" },
  { key: "book", label: "Book", color: "#b99c7b" },
  { key: "inaccuracy", label: "Inaccuracy", color: "#f5be4d" },
  { key: "mistake", label: "Mistake", color: "#f09741" },
  { key: "blunder", label: "Blunder", color: "#e75656" },
  { key: "missedwin", label: "Missed Win", color: "#d6c357" },
  { key: "forced", label: "Forced", color: "#707070" }
];

const REASON_LABELS = {
  checkmated: "Checkmate",
  resigned: "Resignation",
  timeout: "Timeout",
  abandoned: "Abandonment",
  agreed: "Agreement",
  repetition: "Repetition",
  stalemate: "Stalemate",
  insufficient: "Insufficient Material",
  timevsinsufficient: "Timeout vs Insufficient",
  "50move": "50 Move Rule",
  threecheck: "Three Check",
  kingofthehill: "King of the Hill"
};

const DAY_ORDER = [2, 3, 4, 5, 6, 7, 1];
const DAY_LABELS = {
  1: "Sunday",
  2: "Monday",
  3: "Tuesday",
  4: "Wednesday",
  5: "Thursday",
  6: "Friday",
  7: "Saturday"
};

const RANGE_LABELS = {
  last7: "Last 7 Days",
  last30: "Last 30 Days",
  last90: "Last 90 Days",
  lastYear: "Last Year",
  allTime: "All Time",
  customRange: "Custom Range"
};

const dom = {
  filtersForm: document.getElementById("filtersForm"),
  usernameInput: document.getElementById("usernameInput"),
  typeSelect: document.getElementById("typeSelect"),
  timeClassSelect: document.getElementById("timeClassSelect"),
  dateRangeSelect: document.getElementById("dateRangeSelect"),
  customRangeBox: document.getElementById("customRangeBox"),
  fromInput: document.getElementById("fromInput"),
  toInput: document.getElementById("toInput"),
  analyzeBtn: document.getElementById("analyzeBtn"),
  quickUsers: document.getElementById("quickUsers"),
  statusBar: document.getElementById("statusBar"),
  dashboard: document.getElementById("dashboard"),
  avatar: document.getElementById("avatar"),
  profileName: document.getElementById("profileName"),
  profileMeta: document.getElementById("profileMeta"),
  profileSubMeta: document.getElementById("profileSubMeta"),
  timeClassPill: document.getElementById("timeClassPill"),
  profileLink: document.getElementById("profileLink"),
  verifyInsightsLink: document.getElementById("verifyInsightsLink"),
  gamesPlayedValue: document.getElementById("gamesPlayedValue"),
  winsValue: document.getElementById("winsValue"),
  drawsValue: document.getElementById("drawsValue"),
  lossesValue: document.getElementById("lossesValue"),
  overallAccuracyValue: document.getElementById("overallAccuracyValue"),
  winAccuracyValue: document.getElementById("winAccuracyValue"),
  drawAccuracyValue: document.getElementById("drawAccuracyValue"),
  lossAccuracyValue: document.getElementById("lossAccuracyValue"),
  phaseEndRows: document.getElementById("phaseEndRows"),
  openingsColorSelect: document.getElementById("openingsColorSelect"),
  masteryColorSelect: document.getElementById("masteryColorSelect"),
  openingsTableBody: document.getElementById("openingsTableBody"),
  masteryAverage: document.getElementById("masteryAverage"),
  masteryTableBody: document.getElementById("masteryTableBody"),
  forksRows: document.getElementById("forksRows"),
  matesRows: document.getElementById("matesRows"),
  hangingRows: document.getElementById("hangingRows"),
  freeRows: document.getElementById("freeRows"),
  pinsRows: document.getElementById("pinsRows"),
  moveQualityBody: document.getElementById("moveQualityBody")
};

const state = {
  payload: null,
  charts: new Map()
};

function setStatus(message, type = "idle") {
  dom.statusBar.textContent = message;
  dom.statusBar.className = `status status-${type}`;
}

function toggleCustomRange(show) {
  dom.customRangeBox.classList.toggle("hidden", !show);
}

function setLoading(isLoading) {
  dom.analyzeBtn.disabled = isLoading;
  dom.analyzeBtn.textContent = isLoading ? "Loading..." : "Analyze";
}

function formatInt(value) {
  return Number(value || 0).toLocaleString();
}

function formatOne(value) {
  return Number(value || 0).toFixed(1);
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function percent(part, whole) {
  const safeWhole = toNumber(whole);
  if (safeWhole <= 0) return 0;
  return (toNumber(part) / safeWhole) * 100;
}

function sortDateKeys(obj) {
  return Object.keys(obj || {}).sort((a, b) => new Date(a) - new Date(b));
}

function extractWdl(entry) {
  if (!entry) return { win: 0, draw: 0, loss: 0 };
  if (entry.winDrawLoss) return entry.winDrawLoss;
  return entry;
}

function totalWdl(wdl) {
  return toNumber(wdl.win) + toNumber(wdl.draw) + toNumber(wdl.loss);
}

function titleCase(value) {
  if (!value) return "";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatReasonKey(key) {
  if (REASON_LABELS[key]) return REASON_LABELS[key];
  return key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function fallbackAvatar(name) {
  const letter = (name || "?").charAt(0).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#8dffbf"/>
        <stop offset="100%" stop-color="#ffe7a8"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" rx="18" fill="#13241b"/>
    <circle cx="100" cy="100" r="78" fill="url(#g)" opacity="0.32"/>
    <text x="50%" y="56%" dominant-baseline="middle" text-anchor="middle"
      font-family="Space Grotesk, sans-serif" font-size="78" fill="#f0fff8">${letter}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function parseFiltersFromUi() {
  const filters = {
    user: dom.usernameInput.value.trim(),
    type: dom.typeSelect.value,
    timeClass: dom.timeClassSelect.value,
    dateRange: dom.dateRangeSelect.value
  };

  if (filters.dateRange === "customRange") {
    filters.from = dom.fromInput.value || "30";
    filters.to = dom.toInput.value || "0";
  }

  return filters;
}

function syncQuery(filters) {
  const params = new URLSearchParams();
  params.set("user", filters.user);
  params.set("type", filters.type);
  params.set("timeClass", filters.timeClass);
  params.set("dateRange", filters.dateRange);
  if (filters.dateRange === "customRange") {
    params.set("from", String(filters.from || 30));
    params.set("to", String(filters.to || 0));
  }

  const next = `${window.location.pathname}?${params.toString()}`;
  window.history.replaceState({}, "", next);
}

function readQueryToUi() {
  const params = new URLSearchParams(window.location.search);
  dom.usernameInput.value = params.get("user") || "hikaru";
  dom.typeSelect.value = params.get("type") || "all";
  dom.timeClassSelect.value = params.get("timeClass") || "blitz";
  dom.dateRangeSelect.value = params.get("dateRange") || "last30";
  dom.fromInput.value = params.get("from") || "30";
  dom.toInput.value = params.get("to") || "0";
  toggleCustomRange(dom.dateRangeSelect.value === "customRange");
}

async function fetchPayload(filters) {
  const params = new URLSearchParams();
  params.set("user", filters.user);
  params.set("type", filters.type);
  params.set("timeClass", filters.timeClass);
  params.set("dateRange", filters.dateRange);
  if (filters.dateRange === "customRange") {
    params.set("from", String(filters.from || 30));
    params.set("to", String(filters.to || 0));
  }

  const response = await fetch(`/api/insights?${params.toString()}`);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Could not load insights.");
  }
  return data;
}

function destroyAllCharts() {
  state.charts.forEach((chart) => chart.destroy());
  state.charts.clear();
}

function createChart(id, config) {
  if (typeof Chart === "undefined") return;
  const canvas = document.getElementById(id);
  if (!canvas) return;

  const existing = state.charts.get(id);
  if (existing) existing.destroy();

  const chart = new Chart(canvas, config);
  state.charts.set(id, chart);
}

function chartCommonOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        labels: {
          color: COLORS.text,
          boxWidth: 12,
          boxHeight: 12,
          usePointStyle: true,
          pointStyle: "rectRounded"
        }
      },
      tooltip: {
        backgroundColor: "rgba(11, 17, 15, 0.94)",
        borderColor: COLORS.border,
        borderWidth: 1,
        titleColor: "#f2fff7",
        bodyColor: "#f2fff7"
      }
    },
    scales: {
      x: {
        ticks: { color: COLORS.text, maxRotation: 0 },
        grid: { color: COLORS.grid }
      },
      y: {
        ticks: { color: COLORS.text },
        grid: { color: COLORS.grid }
      }
    }
  };
}

function buildWdlPercentSeries(sourceMap, labels) {
  const wins = [];
  const draws = [];
  const losses = [];

  labels.forEach((label) => {
    const wdl = extractWdl(sourceMap[label]);
    const total = totalWdl(wdl);
    wins.push(percent(wdl.win, total));
    draws.push(percent(wdl.draw, total));
    losses.push(percent(wdl.loss, total));
  });

  return { wins, draws, losses };
}
function renderProfile(payload) {
  const user = payload.user || {};
  const profile = payload.profile || {};
  const filters = payload.filters || {};

  const displayTitle = [user.title, user.username].filter(Boolean).join(" ");
  dom.profileName.textContent = displayTitle || user.username || "-";
  dom.profileMeta.textContent =
    user.realName || profile.name || "No real name available";

  const joined = profile.joined
    ? new Date(profile.joined * 1000).toLocaleDateString()
    : "Unknown";
  const followers = formatInt(profile.followers || 0);
  const country = user.countryCode || "-";
  dom.profileSubMeta.textContent = `Country: ${country} | Joined: ${joined} | Followers: ${followers}`;

  const rangeText =
    filters.dateRange === "customRange" && filters.customRange
      ? `${filters.customRange.from}-${filters.customRange.to}d`
      : RANGE_LABELS[filters.dateRange] || filters.dateRange;
  dom.timeClassPill.textContent = `${titleCase(filters.timeClass)} | ${titleCase(
    filters.type
  )} | ${rangeText}`;

  dom.profileLink.href = user.profileUrl || "#";
  dom.verifyInsightsLink.href = user.insightsUrl || "#";
  dom.avatar.src = user.avatar || fallbackAvatar(user.username);
}

function renderOverview(insights) {
  const overview = insights.gamesOverview || {};
  dom.gamesPlayedValue.textContent = formatInt(overview.total);
  dom.winsValue.textContent = formatInt(overview.win);
  dom.drawsValue.textContent = formatInt(overview.draw);
  dom.lossesValue.textContent = formatInt(overview.loss);

  const timeline = insights.winDrawLossOverTime || {};
  const labels = sortDateKeys(timeline);
  const wins = [];
  const draws = [];
  const losses = [];

  labels.forEach((label) => {
    const day = timeline[label] || {};
    wins.push(toNumber(day.win));
    draws.push(toNumber(day.draw));
    losses.push(toNumber(day.loss));
  });

  createChart("gamesOverTimeChart", {
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: "Win", data: wins, backgroundColor: COLORS.win, stack: "wdl" },
        { label: "Draw", data: draws, backgroundColor: COLORS.draw, stack: "wdl" },
        { label: "Loss", data: losses, backgroundColor: COLORS.loss, stack: "wdl" }
      ]
    },
    options: {
      ...chartCommonOptions(),
      plugins: {
        ...chartCommonOptions().plugins,
        legend: { ...chartCommonOptions().plugins.legend, position: "bottom" }
      },
      scales: {
        x: { ...chartCommonOptions().scales.x, stacked: true },
        y: { ...chartCommonOptions().scales.y, stacked: true, beginAtZero: true }
      }
    }
  });
}

function renderAccuracy(insights) {
  const overview = insights.gamesOverview || {};
  dom.overallAccuracyValue.textContent = formatOne(overview.overallAccuracy || 0);
  dom.winAccuracyValue.textContent = `Win: ${formatOne(overview.winAccuracy || 0)}`;
  dom.drawAccuracyValue.textContent = `Draw: ${formatOne(overview.drawAccuracy || 0)}`;
  dom.lossAccuracyValue.textContent = `Loss: ${formatOne(overview.lossAccuracy || 0)}`;

  const accuracyOverTime = insights.accuracyOverTime || {};
  const dates = sortDateKeys(accuracyOverTime);
  const values = dates.map((d) => toNumber(accuracyOverTime[d]));

  createChart("accuracyOverTimeChart", {
    type: "line",
    data: {
      labels: dates,
      datasets: [
        {
          label: "Accuracy",
          data: values,
          borderColor: COLORS.cyan,
          backgroundColor: "rgba(75, 179, 210, 0.28)",
          fill: true,
          pointRadius: 0,
          tension: 0.28
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: chartCommonOptions().scales.x,
        y: {
          ...chartCommonOptions().scales.y,
          beginAtZero: false,
          suggestedMin: 70,
          suggestedMax: 100
        }
      }
    }
  });

  const byPly = insights.accuracyByGamePly || {};
  const plyKeys = Object.keys(byPly)
    .map((k) => Number.parseInt(k, 10))
    .filter((k) => Number.isFinite(k))
    .sort((a, b) => a - b)
    .slice(0, 80);
  const plyValues = plyKeys.map((k) => toNumber(byPly[String(k)]));

  createChart("accuracyByMoveChart", {
    type: "line",
    data: {
      labels: plyKeys,
      datasets: [
        {
          label: "Accuracy by Move",
          data: plyValues,
          borderColor: "#74d7f4",
          backgroundColor: "rgba(72, 162, 192, 0.28)",
          fill: true,
          pointRadius: 0,
          tension: 0.24
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: { ...chartCommonOptions().scales.x, title: { display: true, text: "Move Number", color: COLORS.text } },
        y: {
          ...chartCommonOptions().scales.y,
          beginAtZero: false,
          suggestedMin: 70,
          suggestedMax: 100
        }
      }
    }
  });
}

function renderOpponentRatings(insights) {
  const map = insights.winDrawLossAndAccuracyByOpponentRating || {};
  const labels = Object.keys(map).sort((a, b) => Number(a) - Number(b));
  const { wins, draws, losses } = buildWdlPercentSeries(map, labels);

  createChart("opponentRatingChart", {
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: "Win %", data: wins, backgroundColor: COLORS.win, stack: "s" },
        { label: "Draw %", data: draws, backgroundColor: COLORS.draw, stack: "s" },
        { label: "Loss %", data: losses, backgroundColor: COLORS.loss, stack: "s" }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: { ...chartCommonOptions().scales.x, stacked: true },
        y: {
          ...chartCommonOptions().scales.y,
          stacked: true,
          beginAtZero: true,
          max: 100
        }
      }
    }
  });
}

function renderReasonDonut(chartId, reasonMap, colors) {
  const entries = Object.entries(reasonMap || {})
    .map(([k, v]) => ({ key: k, label: formatReasonKey(k), value: toNumber(v) }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value);

  if (!entries.length) {
    createChart(chartId, {
      type: "doughnut",
      data: {
        labels: ["No data"],
        datasets: [{ data: [1], backgroundColor: ["rgba(255,255,255,0.14)"], borderWidth: 0 }]
      },
      options: {
        ...chartCommonOptions(),
        plugins: { ...chartCommonOptions().plugins, legend: { display: false } },
        cutout: "56%"
      }
    });
    return;
  }

  createChart(chartId, {
    type: "doughnut",
    data: {
      labels: entries.map((e) => `${e.label} (${formatOne(percent(e.value, entries.reduce((s, x) => s + x.value, 0)))}%)`),
      datasets: [
        {
          data: entries.map((e) => e.value),
          backgroundColor: colors.slice(0, entries.length),
          borderWidth: 0
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      cutout: "56%",
      plugins: {
        ...chartCommonOptions().plugins,
        legend: { ...chartCommonOptions().plugins.legend, position: "right" }
      }
    }
  });
}

function renderGameResults(insights) {
  const gameResults = insights.gameResults || {};
  renderReasonDonut("winReasonsChart", gameResults.win, ["#8ec95d", "#75b84d", "#99dc6d", "#aedf88", "#c5e6a4"]);
  renderReasonDonut("drawReasonsChart", gameResults.draw, ["#d9d9d9", "#bebebe", "#9f9f9f", "#848484", "#bcbcbc", "#a6a6a6"]);
  renderReasonDonut("lossReasonsChart", gameResults.loss, ["#f06659", "#e24d45", "#c73a3a", "#f38a7d", "#dd6262"]);
}

function renderGameShapes(insights) {
  const arc = insights.gameArc || {};

  const labels = SHAPE_META.map((shape) => shape.label);
  const totals = SHAPE_META.map((shape) =>
    totalWdl(extractWdl(arc[shape.wdlKey]))
  );
  const shapeColors = SHAPE_META.map((shape) => shape.color);

  createChart("shapeDistributionChart", {
    type: "doughnut",
    data: {
      labels,
      datasets: [{ data: totals, backgroundColor: shapeColors, borderWidth: 0 }]
    },
    options: {
      ...chartCommonOptions(),
      cutout: "56%",
      plugins: {
        ...chartCommonOptions().plugins,
        legend: { ...chartCommonOptions().plugins.legend, position: "right" }
      }
    }
  });

  const shapeWdlMap = {};
  SHAPE_META.forEach((shape) => {
    shapeWdlMap[shape.label] = extractWdl(arc[shape.wdlKey]);
  });
  const { wins, draws, losses } = buildWdlPercentSeries(shapeWdlMap, labels);

  createChart("shapeResultsChart", {
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: "Win %", data: wins, backgroundColor: COLORS.win, stack: "wdl" },
        { label: "Draw %", data: draws, backgroundColor: COLORS.draw, stack: "wdl" },
        { label: "Loss %", data: losses, backgroundColor: COLORS.loss, stack: "wdl" }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: { ...chartCommonOptions().scales.x, stacked: true },
        y: { ...chartCommonOptions().scales.y, stacked: true, beginAtZero: true, max: 100 }
      }
    }
  });

  createChart("shapeAccuracyChart", {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Accuracy",
          data: SHAPE_META.map((shape) => toNumber(arc[shape.accKey])),
          backgroundColor: "rgba(75, 179, 210, 0.8)"
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: chartCommonOptions().scales.x,
        y: { ...chartCommonOptions().scales.y, beginAtZero: true, suggestedMax: 100 }
      }
    }
  });
}

function renderGamePhases(insights) {
  const phase = insights.gamePhase || {};
  const entries = [
    { key: "opening", label: "Opening", count: toNumber(phase.openingEnd), color: "#5ba7db" },
    { key: "middlegame", label: "Middlegame", count: toNumber(phase.middlegameEnd), color: "#4bc2bd" },
    { key: "endgame", label: "Endgame", count: toNumber(phase.endgameEnd), color: "#8ccf5f" }
  ];

  const maxCount = Math.max(...entries.map((entry) => entry.count), 1);
  dom.phaseEndRows.innerHTML = "";

  entries.forEach((entry) => {
    const row = document.createElement("div");
    row.className = "phase-row";
    row.innerHTML = `
      <span>${entry.label}</span>
      <strong>${formatInt(entry.count)}</strong>
      <div class="phase-bar"><i style="width:${percent(entry.count, maxCount)}%; background:${entry.color};"></i></div>
    `;
    dom.phaseEndRows.appendChild(row);
  });

  createChart("phaseAccuracyChart", {
    type: "bar",
    data: {
      labels: entries.map((entry) => entry.label),
      datasets: [
        {
          label: "Accuracy",
          data: [
            toNumber(phase.openingAccuracy),
            toNumber(phase.middlegameAccuracy),
            toNumber(phase.endgameAccuracy)
          ],
          backgroundColor: ["#64b4db", "#55c1bb", "#92d567"]
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: chartCommonOptions().scales.x,
        y: { ...chartCommonOptions().scales.y, beginAtZero: true, suggestedMax: 100 }
      }
    }
  });

  const phaseMap = {
    Opening: extractWdl(phase.openingWinDrawLoss),
    Middlegame: extractWdl(phase.middlegameWinDrawLoss),
    Endgame: extractWdl(phase.endgameWinDrawLoss)
  };
  const labels = Object.keys(phaseMap);
  const { wins, draws, losses } = buildWdlPercentSeries(phaseMap, labels);

  createChart("phaseResultsChart", {
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: "Win %", data: wins, backgroundColor: COLORS.win, stack: "wdl" },
        { label: "Draw %", data: draws, backgroundColor: COLORS.draw, stack: "wdl" },
        { label: "Loss %", data: losses, backgroundColor: COLORS.loss, stack: "wdl" }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: { ...chartCommonOptions().scales.x, stacked: true },
        y: { ...chartCommonOptions().scales.y, stacked: true, beginAtZero: true, max: 100 }
      }
    }
  });
}

function buildPerformanceBarHtml(win, draw, loss) {
  const total = win + draw + loss;
  const winPct = percent(win, total);
  const drawPct = percent(draw, total);
  const lossPct = percent(loss, total);

  return `
    <div class="row-muted">${formatOne(winPct)}% W | ${formatOne(drawPct)}% D | ${formatOne(lossPct)}% L</div>
    <div class="perf-track">
      <i style="width:${winPct}%; background:${COLORS.win};"></i>
      <i style="width:${drawPct}%; background:${COLORS.draw};"></i>
      <i style="width:${lossPct}%; background:${COLORS.loss};"></i>
    </div>
  `;
}

function getColorSplit(colorKey) {
  const split = state.payload?.splitByColor || {};
  return split[colorKey] || null;
}
function renderOpeningsTable() {
  const color = dom.openingsColorSelect.value;
  const split = getColorSplit(color);
  const openings = Array.isArray(split?.ecoFamilies) ? split.ecoFamilies : [];
  const rows = [...openings].sort((a, b) => toNumber(b.occurrences) - toNumber(a.occurrences)).slice(0, 12);

  dom.openingsTableBody.innerHTML = "";
  if (!rows.length) {
    dom.openingsTableBody.innerHTML = '<tr><td colspan="4" class="row-muted">No opening data for this filter.</td></tr>';
    return;
  }

  rows.forEach((opening) => {
    const win = toNumber(opening.result?.win);
    const draw = toNumber(opening.result?.draw);
    const loss = toNumber(opening.result?.loss);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${opening.name || "-"}</strong></td>
      <td>${opening.moves || "-"}</td>
      <td>${formatInt(opening.occurrences)}</td>
      <td>${buildPerformanceBarHtml(win, draw, loss)}</td>
    `;
    dom.openingsTableBody.appendChild(tr);
  });
}

function renderMastery() {
  const color = dom.masteryColorSelect.value;
  const split = getColorSplit(color);
  const book = split?.movesBeforeLeavingBook || {};
  const overTime = book.overTime || {};

  dom.masteryAverage.textContent = formatOne(book.average || 0);

  const labels = sortDateKeys(overTime);
  const values = labels.map((d) => toNumber(overTime[d]));
  createChart("bookMovesOverTimeChart", {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Avg Book Move",
          data: values,
          backgroundColor: "rgba(139, 128, 196, 0.82)"
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: chartCommonOptions().scales.x,
        y: { ...chartCommonOptions().scales.y, beginAtZero: true }
      }
    }
  });

  const openings = Array.isArray(split?.ecoFamilies) ? split.ecoFamilies : [];
  const rows = [...openings].sort((a, b) => toNumber(b.occurrences) - toNumber(a.occurrences)).slice(0, 12);
  dom.masteryTableBody.innerHTML = "";

  if (!rows.length) {
    dom.masteryTableBody.innerHTML = '<tr><td colspan="4" class="row-muted">No mastery data for this filter.</td></tr>';
    return;
  }

  rows.forEach((opening) => {
    const total = toNumber(opening.occurrences);
    const leaveFirst = toNumber(opening.userLeftTheBook);
    const leavePct = percent(leaveFirst, total);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${opening.name || "-"}</strong></td>
      <td>${formatInt(total)}</td>
      <td>${formatOne(leavePct)}% (${formatInt(leaveFirst)})</td>
      <td>${formatOne(opening.userLeftTheBookDepth || 0)}</td>
    `;
    dom.masteryTableBody.appendChild(tr);
  });
}

function renderFoundMissedRows(container, dataMap, options = {}) {
  const { order = Object.keys(dataMap || {}), labelMap = {}, onlyMissed = false } = options;
  container.innerHTML = "";

  const rows = order
    .map((key) => {
      const source = dataMap?.[key] || {};
      return {
        key,
        label: labelMap[key] || key,
        found: toNumber(source.found),
        missed: toNumber(source.missed)
      };
    })
    .filter((row) => row.found > 0 || row.missed > 0);

  if (!rows.length) {
    container.innerHTML = '<p class="empty-note">No data for this section.</p>';
    return;
  }

  const missedTotal = rows.reduce((sum, row) => sum + row.missed, 0) || 1;

  rows.forEach((row) => {
    const total = row.found + row.missed;
    const foundPct = onlyMissed ? 0 : percent(row.found, total);
    const missedPct = onlyMissed ? percent(row.missed, missedTotal) : percent(row.missed, total);

    const line = document.createElement("div");
    line.className = "tactic-line";
    line.innerHTML = `
      <div class="name">${row.label}</div>
      <div class="progress">
        ${onlyMissed ? "" : `<i style="width:${foundPct}%; background:${COLORS.win};"></i>`}
        <i style="width:${missedPct}%; background:${onlyMissed ? COLORS.red : COLORS.loss};"></i>
      </div>
      <div class="value">${onlyMissed ? formatInt(row.missed) : `${formatInt(row.found)} / ${formatInt(row.missed)}`}</div>
    `;
    container.appendChild(line);
  });
}

function renderMatesRows(container, matesMap) {
  const ordered = ["1", "2", "3", "4"];
  const data = {};

  ordered.forEach((key) => {
    data[`Mate in ${key}`] = matesMap?.[key] || { found: 0, missed: 0 };
  });

  const plus = Object.entries(matesMap || {}).reduce(
    (acc, [key, value]) => {
      if (Number.parseInt(key, 10) >= 5) {
        acc.found += toNumber(value.found);
        acc.missed += toNumber(value.missed);
      }
      return acc;
    },
    { found: 0, missed: 0 }
  );
  data["Mate in 5+"] = plus;

  renderFoundMissedRows(container, data, { order: Object.keys(data) });
}

function renderTactics(insights) {
  renderFoundMissedRows(dom.forksRows, insights.tacticsForks, {
    order: PIECE_ORDER,
    labelMap: PIECE_LABEL
  });

  renderMatesRows(dom.matesRows, insights.tacticsMates || {});

  const hanging = insights.tacticsHangingPieces?.hanging || {};
  const hangingMap = {};
  PIECE_ORDER.forEach((piece) => {
    hangingMap[piece] = { found: 0, missed: toNumber(hanging[piece]) };
  });
  renderFoundMissedRows(dom.hangingRows, hangingMap, {
    order: PIECE_ORDER,
    labelMap: PIECE_LABEL,
    onlyMissed: true
  });

  renderFoundMissedRows(dom.freeRows, insights.tacticsFreePieces, {
    order: PIECE_ORDER,
    labelMap: PIECE_LABEL
  });

  renderFoundMissedRows(dom.pinsRows, insights.tacticsPins, {
    order: PIECE_ORDER,
    labelMap: PIECE_LABEL
  });
}

function renderMoveQuality(insights) {
  const classifications = insights.movesByClassification || {};
  const total = CLASS_META.reduce(
    (sum, entry) => sum + toNumber(classifications[entry.key]),
    0
  );

  dom.moveQualityBody.innerHTML = "";
  CLASS_META.forEach((entry) => {
    const count = toNumber(classifications[entry.key]);
    if (count <= 0) return;
    const pct = percent(count, total);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${entry.label}</td>
      <td>${formatOne(pct)}%</td>
      <td>${formatInt(count)}</td>
    `;
    dom.moveQualityBody.appendChild(tr);
  });

  const overTime = insights.movesByClassificationOverTime || {};
  const labels = sortDateKeys(overTime);
  const enabledClasses = CLASS_META.filter((entry) =>
    labels.some((label) => toNumber(overTime[label]?.[entry.key]) > 0)
  );

  const datasets = enabledClasses.map((entry) => ({
    label: entry.label,
    data: labels.map((label) => {
      const day = overTime[label] || {};
      const dayTotal = Object.values(day).reduce((sum, value) => sum + toNumber(value), 0) || 1;
      return percent(day[entry.key], dayTotal);
    }),
    borderColor: entry.color,
    backgroundColor: `${entry.color}66`,
    fill: true,
    stack: "moveQuality",
    pointRadius: 0,
    tension: 0.2
  }));

  createChart("moveQualityOverTimeChart", {
    type: "line",
    data: { labels, datasets },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: chartCommonOptions().scales.x,
        y: {
          ...chartCommonOptions().scales.y,
          beginAtZero: true,
          max: 100,
          stacked: true
        }
      }
    }
  });
}

function renderPieces(insights) {
  const byPiece = insights.movesAndAccuracyByPieceAndGamePhase || {};
  const labels = PIECE_ORDER.map((piece) => PIECE_LABEL[piece]);
  const moveData = PIECE_ORDER.map((piece) => toNumber(byPiece[piece]?.overall?.moves));
  const accuracyData = PIECE_ORDER.map((piece) => toNumber(byPiece[piece]?.overall?.accuracy));

  createChart("movesPerPieceChart", {
    type: "doughnut",
    data: {
      labels,
      datasets: [
        {
          data: moveData,
          backgroundColor: [COLORS.blue, COLORS.teal, COLORS.yellow, COLORS.orange, COLORS.cyan, COLORS.purple],
          borderWidth: 0
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      cutout: "55%",
      plugins: {
        ...chartCommonOptions().plugins,
        legend: { ...chartCommonOptions().plugins.legend, position: "right" }
      }
    }
  });

  createChart("pieceAccuracyChart", {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Accuracy",
          data: accuracyData,
          backgroundColor: "rgba(75, 179, 210, 0.82)"
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: chartCommonOptions().scales.x,
        y: { ...chartCommonOptions().scales.y, beginAtZero: true, suggestedMax: 100 }
      }
    }
  });
}

function renderCastling(insights) {
  const byPhase = insights.castlingByGamePhase || {};
  const labels = ["Opening", "Middlegame", "Endgame", "No Castling"];
  const keys = ["opening", "middlegame", "endgame", "noCastling"];
  const totals = keys.map((key) => totalWdl(extractWdl(byPhase[key])));

  createChart("castlingPhaseChart", {
    type: "doughnut",
    data: {
      labels,
      datasets: [
        {
          data: totals,
          backgroundColor: [COLORS.orange, COLORS.cyan, COLORS.win, COLORS.draw],
          borderWidth: 0
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      cutout: "56%",
      plugins: {
        ...chartCommonOptions().plugins,
        legend: { ...chartCommonOptions().plugins.legend, position: "right" }
      }
    }
  });

  const map = {};
  keys.forEach((key, i) => {
    map[labels[i]] = extractWdl(byPhase[key]);
  });
  const { wins, draws, losses } = buildWdlPercentSeries(map, labels);

  createChart("castlingResultsChart", {
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: "Win %", data: wins, backgroundColor: COLORS.win, stack: "wdl" },
        { label: "Draw %", data: draws, backgroundColor: COLORS.draw, stack: "wdl" },
        { label: "Loss %", data: losses, backgroundColor: COLORS.loss, stack: "wdl" }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: { ...chartCommonOptions().scales.x, stacked: true },
        y: { ...chartCommonOptions().scales.y, stacked: true, beginAtZero: true, max: 100 }
      }
    }
  });
}

function renderCalendar(insights) {
  const tod = insights.timeOfDay || {};
  const todLabels = ["Morning", "Afternoon", "Evening", "Night"];
  const todAccuracy = [
    toNumber(tod.morningAccuracy),
    toNumber(tod.afternoonAccuracy),
    toNumber(tod.eveningAccuracy),
    toNumber(tod.nightAccuracy)
  ];

  createChart("timeOfDayAccuracyChart", {
    type: "bar",
    data: {
      labels: todLabels,
      datasets: [{ label: "Accuracy", data: todAccuracy, backgroundColor: "rgba(75, 179, 210, 0.82)" }]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: chartCommonOptions().scales.x,
        y: { ...chartCommonOptions().scales.y, beginAtZero: true, suggestedMax: 100 }
      }
    }
  });

  const todMap = {
    Morning: extractWdl(tod.morningWinDrawLoss),
    Afternoon: extractWdl(tod.afternoonWinDrawLoss),
    Evening: extractWdl(tod.eveningWinDrawLoss),
    Night: extractWdl(tod.nightWinDrawLoss)
  };
  const todSeries = buildWdlPercentSeries(todMap, todLabels);

  createChart("timeOfDayResultsChart", {
    type: "bar",
    data: {
      labels: todLabels,
      datasets: [
        { label: "Win %", data: todSeries.wins, backgroundColor: COLORS.win, stack: "wdl" },
        { label: "Draw %", data: todSeries.draws, backgroundColor: COLORS.draw, stack: "wdl" },
        { label: "Loss %", data: todSeries.losses, backgroundColor: COLORS.loss, stack: "wdl" }
      ]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: { ...chartCommonOptions().scales.x, stacked: true },
        y: { ...chartCommonOptions().scales.y, stacked: true, beginAtZero: true, max: 100 }
      }
    }
  });

  const byDayWdl = insights.dayOfWeek?.winDrawLossByDay || {};
  const byDayAccuracy = insights.dayOfWeek?.accuracyByDay || {};

  const orderedLabels = DAY_ORDER.map((day) => DAY_LABELS[day]);
  const dayTotals = DAY_ORDER.map((day) => totalWdl(extractWdl(byDayWdl[String(day)])));
  const dayAccuracy = DAY_ORDER.map((day) => toNumber(byDayAccuracy[String(day)]));

  createChart("dayOfWeekGamesChart", {
    type: "doughnut",
    data: {
      labels: orderedLabels,
      datasets: [
        {
          data: dayTotals,
          backgroundColor: ["#f2c65d", "#4d8dc9", "#4bc2bd", "#f0906d", "#8d83cf", "#7ab8e3", "#8dc75e"],
          borderWidth: 0
        }
      ]
    },
    options: {
      ...chartCommonOptions(),
      cutout: "56%",
      plugins: {
        ...chartCommonOptions().plugins,
        legend: { ...chartCommonOptions().plugins.legend, position: "right" }
      }
    }
  });

  createChart("dayOfWeekAccuracyChart", {
    type: "bar",
    data: {
      labels: orderedLabels,
      datasets: [{ label: "Accuracy", data: dayAccuracy, backgroundColor: "rgba(75, 179, 210, 0.82)" }]
    },
    options: {
      ...chartCommonOptions(),
      scales: {
        x: chartCommonOptions().scales.x,
        y: { ...chartCommonOptions().scales.y, beginAtZero: true, suggestedMax: 100 }
      }
    }
  });
}
function renderAll(payload) {
  state.payload = payload;

  const insights = payload.insights || {};
  renderProfile(payload);
  renderOverview(insights);
  renderAccuracy(insights);
  renderOpponentRatings(insights);
  renderGameResults(insights);
  renderGameShapes(insights);
  renderGamePhases(insights);
  renderOpeningsTable();
  renderMastery();
  renderTactics(insights);
  renderMoveQuality(insights);
  renderPieces(insights);
  renderCastling(insights);
  renderCalendar(insights);
}

async function runAnalysis(syncUrlParam = true) {
  const filters = parseFiltersFromUi();
  if (!filters.user) {
    setStatus("Please enter a username.", "error");
    return;
  }

  setLoading(true);
  setStatus(`Loading ${filters.user}...`, "loading");

  try {
    const payload = await fetchPayload(filters);
    destroyAllCharts();
    renderAll(payload);
    dom.dashboard.classList.remove("hidden");

    if (syncUrlParam) {
      syncQuery(filters);
    }

    const loadedAt = new Date(payload.fetchedAt).toLocaleString();
    if (payload.notice) {
      setStatus(`${payload.notice} Loaded @${payload.user.username} on ${loadedAt}.`, "warning");
    } else {
      setStatus(`Loaded @${payload.user.username} on ${loadedAt}.`, "success");
    }
  } catch (error) {
    dom.dashboard.classList.add("hidden");
    setStatus(error.message || "Failed to load insights.", "error");
  } finally {
    setLoading(false);
  }
}

function wireEvents() {
  dom.filtersForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runAnalysis(true);
  });

  dom.dateRangeSelect.addEventListener("change", () => {
    toggleCustomRange(dom.dateRangeSelect.value === "customRange");
  });

  dom.quickUsers.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-user]");
    if (!button) return;
    dom.usernameInput.value = button.dataset.user;
    runAnalysis(true);
  });

  dom.openingsColorSelect.addEventListener("change", () => {
    if (state.payload) renderOpeningsTable();
  });

  dom.masteryColorSelect.addEventListener("change", () => {
    if (state.payload) renderMastery();
  });
}

function init() {
  readQueryToUi();
  wireEvents();
  runAnalysis(false);
}

init();
