const STORAGE_KEY = "league-lineup-tool";
const MIN_SQUAD_SIZE = 5;
const MAX_SQUAD_SIZE = 15;
const LINEUP_SIZE = 5;
const LINEUP_NUMBERS = [1, 2, 3, 4, 5];
const RESTRICTED_LINEUP_NUMBERS = [1, 2, 3, 4];
const FREE_LINEUP_NUMBER = LINEUP_NUMBERS[LINEUP_NUMBERS.length - 1];
const MAX_APPEARANCES_IN_RESTRICTED = 2;

const LINEUP_TITLES = [
  "חמישית ראשונה",
  "חמישית שנייה",
  "חמישית שלישית",
  "חמישית רביעית",
  "חמישית אחרונה",
];

function createEmptyLineups() {
  return LINEUP_NUMBERS.reduce((acc, number) => {
    acc[number] = Array(LINEUP_SIZE).fill(null);
    return acc;
  }, {});
}

const DEFAULT_STATE = {
  squadSize: MIN_SQUAD_SIZE,
  players: [],
  lineups: createEmptyLineups(),
};

let state = loadState();

const els = {
  squadSizeInput: document.getElementById("squad-size-input"),
  squadSizeWarning: document.getElementById("squad-size-warning"),
  playersTableBody: document.getElementById("players-table-body"),
  lineupsContainer: document.getElementById("lineups-container"),
  lineupTemplate: document.getElementById("lineup-card-template"),
  summaryList: document.getElementById("summary-list"),
  statusBar: document.getElementById("status-bar"),
  addPlayerForm: document.getElementById("add-player-form"),
  resetTeamButton: document.getElementById("reset-team-btn"),
  autoArrangeButton: document.getElementById("auto-arrange-btn"),
  clearLineupsButton: document.getElementById("clear-lineups-btn"),
};

init();

function init() {
  els.squadSizeInput.value = state.squadSize;
  renderPlayersTable();
  renderLineups();
  renderSummary();
  updateStatusBar();
  bindGlobalListeners();
}

function bindGlobalListeners() {
  els.squadSizeInput.addEventListener("change", (event) => {
    const value = clampNumber(
      parseInt(event.target.value, 10),
      MIN_SQUAD_SIZE,
      MAX_SQUAD_SIZE
    );
    state.squadSize = value;
    event.target.value = value;
    persistState();
    sanitizeLineups();
    updateAll();
  });

  els.addPlayerForm.addEventListener("submit", handleAddPlayer);
  els.resetTeamButton.addEventListener("click", handleResetTeam);
  els.autoArrangeButton.addEventListener("click", handleAutoArrange);
  els.clearLineupsButton.addEventListener("click", handleClearLineups);
}

function renderPlayersTable() {
  els.playersTableBody.innerHTML = "";

  state.players.forEach((player, index) => {
    const row = document.createElement("tr");

    const squadCell = document.createElement("td");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = player.inSquad;
    checkbox.addEventListener("change", () => {
      state.players[index].inSquad = checkbox.checked;
      persistState();
      sanitizeLineups();
      updateAll();
    });
    squadCell.appendChild(checkbox);

    const nameCell = document.createElement("td");
    nameCell.textContent = player.name;

    const numberCell = document.createElement("td");
    const numberInput = document.createElement("input");
    numberInput.type = "text";
    numberInput.inputMode = "numeric";
    numberInput.maxLength = 3;
    numberInput.value = player.number ?? "";
    numberInput.addEventListener("change", () => {
      state.players[index].number = sanitizeNumber(numberInput.value);
      persistState();
      updateLineupsAndSummary();
    });
    numberCell.appendChild(numberInput);

    const ratingCell = document.createElement("td");
    const ratingInput = document.createElement("input");
    ratingInput.type = "number";
    ratingInput.min = "1";
    ratingInput.max = "10";
    ratingInput.value = player.rating;
    ratingInput.addEventListener("change", () => {
      const value = clampNumber(parseInt(ratingInput.value, 10), 1, 10);
      ratingInput.value = value;
      state.players[index].rating = value;
      persistState();
      updateLineupsAndSummary();
    });
    ratingCell.appendChild(ratingInput);

    const actionsCell = document.createElement("td");
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "table-actions-button";
    removeButton.textContent = "הסר";
    removeButton.addEventListener("click", () => {
      removePlayer(player.id);
    });
    actionsCell.appendChild(removeButton);

    row.appendChild(squadCell);
    row.appendChild(nameCell);
    row.appendChild(numberCell);
    row.appendChild(ratingCell);
    row.appendChild(actionsCell);

    els.playersTableBody.appendChild(row);
  });

  updateSquadSizeWarning();
}

function renderLineups() {
  els.lineupsContainer.innerHTML = "";

  Object.entries(state.lineups).forEach(([lineupNumber, slots], idx) => {
    const card = els.lineupTemplate.content.cloneNode(true);
    const cardRoot = card.querySelector(".lineup-card");

    cardRoot.dataset.lineup = lineupNumber;
    cardRoot.querySelector(".lineup-title").textContent =
      LINEUP_TITLES[idx] || `חמישית ${lineupNumber}`;

    const selectsContainer = cardRoot.querySelector(".lineup-selects");
    slots.forEach((selectedPlayerId, slotIndex) => {
      const select = document.createElement("select");
      select.dataset.lineup = lineupNumber;
      select.dataset.slot = slotIndex.toString();

      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "בחר שחקן";
      select.appendChild(placeholder);

      getAllowedOptions(Number(lineupNumber), slotIndex).forEach((player) => {
        const option = document.createElement("option");
        option.value = player.id;
        option.textContent = formatPlayerDisplayName(player);
        select.appendChild(option);
      });

      select.value = selectedPlayerId ?? "";

      select.addEventListener("change", handleLineupChange);

      selectsContainer.appendChild(select);
    });

    cardRoot.querySelector(".rating-value").textContent =
      calculateLineupRating(Number(lineupNumber));

    els.lineupsContainer.appendChild(cardRoot);
  });
}

function handleLineupChange(event) {
  const select = event.target;
  const lineupNumber = Number(select.dataset.lineup);
  const slotIndex = Number(select.dataset.slot);
  const value = select.value || null;

  const updatedLineups = { ...state.lineups };
  updatedLineups[lineupNumber] = [...updatedLineups[lineupNumber]];
  updatedLineups[lineupNumber][slotIndex] = value;

  state.lineups = updatedLineups;

  persistState();
  sanitizeLineups();
  updateAll();
}

function handleAddPlayer(event) {
  event.preventDefault();
  const formData = new FormData(event.target);
  const name = (formData.get("player-name") || "").toString().trim();
  const number = sanitizeNumber(formData.get("player-number"));
  const rating = clampNumber(
    parseInt(formData.get("player-rating"), 10),
    1,
    10
  );

  if (!name) {
    return;
  }

  const newPlayer = {
    id: createId(),
    name,
    number,
    rating,
    inSquad: true,
  };

  state.players = [...state.players, newPlayer];
  state.squadSize = clampNumber(
    getActivePlayers().length,
    MIN_SQUAD_SIZE,
    MAX_SQUAD_SIZE
  );

  persistState();
  sanitizeLineups();
  updateAll();

  event.target.reset();
  event.target.querySelector('input[name="player-rating"]').value = "6";
}

function handleResetTeam() {
  const shouldReset = window.confirm(
    "למחוק את הסגל הנוכחי ולהתחיל קבוצה חדשה?"
  );
  if (!shouldReset) return;

  state = {
    ...clone(DEFAULT_STATE),
    players: [],
    squadSize: MIN_SQUAD_SIZE,
    lineups: clone(DEFAULT_STATE.lineups),
  };

  persistState();
  updateAll();
}

function handleClearLineups() {
  const shouldClear = window.confirm("לאפס את כל החמישיות?");
  if (!shouldClear) return;

  state.lineups = createEmptyLineups();
  persistState();
  updateLineupsAndSummary();
}

function handleAutoArrange() {
  const activePlayers = getActivePlayers();
  const requiredSlots = RESTRICTED_LINEUP_NUMBERS.length * LINEUP_SIZE;
  const minimumRequiredPlayers = Math.ceil(
    requiredSlots / MAX_APPEARANCES_IN_RESTRICTED
  );

  if (activePlayers.length === 0) {
    window.alert("אין שחקנים בסגל. הוסף או סמן שחקנים לפני הסידור.");
    return;
  }

  if (activePlayers.length > MAX_SQUAD_SIZE) {
    window.alert(
      "יש יותר מ-15 שחקנים בסגל. צמצם את הסגל לפני סידור אוטומטי."
    );
    return;
  }

  if (
    activePlayers.length * MAX_APPEARANCES_IN_RESTRICTED <
    requiredSlots
  ) {
    window.alert(
      `לא ניתן ליצור חמישיות חוקיות: נדרשים לפחות ${minimumRequiredPlayers} שחקנים בסגל כדי לעמוד במגבלת שתי הופעות לשחקן בארבעת החמישיות הראשונות.`
    );
    return;
  }

  const sortedPlayers = [...activePlayers].sort(
    (a, b) => b.rating - a.rating
  );

  const lineups = createEmptyLineups();
  const lineupTotals = RESTRICTED_LINEUP_NUMBERS.reduce((acc, number) => {
    acc[number] = 0;
    return acc;
  }, {});
  const appearances = {};

  const assignPlayer = (player, maxAppearancesAllowed) => {
    const currentAppearances = appearances[player.id] || 0;
    if (currentAppearances >= maxAppearancesAllowed) {
      return false;
    }

    const eligible = RESTRICTED_LINEUP_NUMBERS.map((number) => [
      number,
      lineups[number],
    ])
      .filter(([, slots]) => slots.includes(null) && !slots.includes(player.id))
      .sort((a, b) => {
        const totalDiff = lineupTotals[a[0]] - lineupTotals[b[0]];
        if (totalDiff !== 0) {
          return totalDiff;
        }
        return parseInt(a[0], 10) - parseInt(b[0], 10);
      });

    if (!eligible.length) {
      return false;
    }

    const [lineupNumber, slots] = eligible[0];
    const slotIndex = slots.indexOf(null);
    slots[slotIndex] = player.id;
    lineupTotals[lineupNumber] += player.rating;
    appearances[player.id] = currentAppearances + 1;
    return true;
  };

  const unableToAssign = [];
  sortedPlayers.forEach((player) => {
    if (!assignPlayer(player, 1)) {
      unableToAssign.push(player);
    }
  });

  if (unableToAssign.length) {
    window.alert(
      "לא ניתן לשבץ את כל השחקנים לפחות פעם אחת בארבעת החמישיות הראשונות. ודא שהסגל עומד במגבלות הליגה."
    );
    return;
  }

  let progress = true;
  while (hasEmptyRestrictedSlots(lineups) && progress) {
    progress = false;
    for (const player of sortedPlayers) {
      if (assignPlayer(player, MAX_APPEARANCES_IN_RESTRICTED)) {
        progress = true;
        if (!hasEmptyRestrictedSlots(lineups)) {
          break;
        }
      }
    }
  }

  if (hasEmptyRestrictedSlots(lineups)) {
    window.alert(
      "לא הצלחנו לבנות חמישיות חוקיות עם ההרכב הנוכחי. בדוק שסימנת מספיק שחקנים ואתה עומד במגבלות הליגה."
    );
    return;
  }

  lineups[FREE_LINEUP_NUMBER] = sortedPlayers
    .slice(0, LINEUP_SIZE)
    .map((player) => player.id);
  while (lineups[FREE_LINEUP_NUMBER].length < LINEUP_SIZE) {
    lineups[FREE_LINEUP_NUMBER].push(null);
  }

  state.lineups = lineups;
  persistState();
  updateLineupsAndSummary();
}

function renderSummary() {
  const activePlayers = getActivePlayers();

  els.summaryList.innerHTML = "";

  const appearancesByPlayer = getPlayerSummary();

  activePlayers.forEach((player) => {
    const item = document.createElement("li");
    item.classList.add("summary-item");

    const data = appearancesByPlayer[player.id] || {
      total: 0,
      lineups: [],
      restricted: 0,
    };

    if (data.restricted === 0) {
      item.classList.add("red");
    } else if (data.restricted > MAX_APPEARANCES_IN_RESTRICTED) {
      item.classList.add("orange");
    } else {
      item.classList.add("green");
    }

    const nameEl = document.createElement("strong");
    nameEl.textContent = formatPlayerDisplayName(player);

    const appearancesEl = document.createElement("span");
    appearancesEl.textContent = `מופיע: ${data.total} (${data.lineups.join(
      ", "
    ) || "—"})`;

    item.appendChild(nameEl);
    item.appendChild(appearancesEl);
    els.summaryList.appendChild(item);
  });
}

function updateStatusBar() {
  const issues = collectIssues();
  els.statusBar.textContent = issues.length
    ? `❗ ${issues[0]}`
    : "✅ ההרכב עומד בחוקי הליגה.";

  els.statusBar.className = issues.length
    ? "status-bar status-warning"
    : "status-bar status-ok";
}

function updateAll() {
  renderPlayersTable();
  renderLineups();
  renderSummary();
  updateStatusBar();
}

function sanitizeLineups() {
  const active = new Set(getActivePlayers().map((player) => player.id));

  const newLineups = { ...state.lineups };

  Object.keys(newLineups).forEach((key) => {
    newLineups[key] = newLineups[key].map((playerId) => {
      if (!playerId) return null;
      if (!active.has(playerId)) return null;
      return playerId;
    });
  });

  state.lineups = newLineups;
  persistState();
}

function updateSquadSizeWarning() {
  const activeCount = getActivePlayers().length;
  if (activeCount !== state.squadSize) {
    els.squadSizeWarning.classList.remove("hidden");
  } else {
    els.squadSizeWarning.classList.add("hidden");
  }
}

function collectIssues() {
  const issues = [];
  const activePlayers = getActivePlayers();
  const activeIds = new Set(activePlayers.map((p) => p.id));

  // Squad count warning
  if (activePlayers.length !== state.squadSize) {
    issues.push("מספר השחקנים בסגל אינו תואם את המספר שנבחר.");
  }
  if (activePlayers.length > MAX_SQUAD_SIZE) {
    issues.push("לא ניתן לסמן יותר מ-15 שחקנים בסגל למשחק.");
  }

  // Appearance constraints for first four lineups
  const appearances = {};

  RESTRICTED_LINEUP_NUMBERS.forEach((lineupNumber) => {
    state.lineups[lineupNumber].forEach((playerId) => {
      if (!playerId) return;
      appearances[playerId] = (appearances[playerId] || 0) + 1;
    });
  });

  Object.entries(appearances).forEach(([playerId, count]) => {
    if (count > MAX_APPEARANCES_IN_RESTRICTED) {
      const player = state.players.find((p) => p.id === playerId);
      if (player) {
        issues.push(
          `${player.name} שובץ יותר מפעמיים בארבע הראשונות.`
        );
      }
    }
  });

  activePlayers.forEach((player) => {
    if ((appearances[player.id] || 0) === 0) {
      issues.push(
        `${player.name} טרם שובץ באחת מארבעת החמישיות הראשונות.`
      );
    }
  });

  // Duplicates within lineups
  Object.entries(state.lineups).forEach(([lineupNumber, slots]) => {
    const seen = new Set();
    slots.forEach((playerId) => {
      if (!playerId) return;
      if (seen.has(playerId)) {
        const player = state.players.find((p) => p.id === playerId);
        if (player) {
          issues.push(
            `${player.name} מופיע יותר מפעם אחת בחמישית ${lineupNumber}.`
          );
        }
      }
      seen.add(playerId);
    });
  });

  // Non-squad players accidentally assigned
  Object.entries(state.lineups).forEach(([lineupNumber, slots]) => {
    slots.forEach((playerId) => {
      if (!playerId) return;
      if (!activeIds.has(playerId)) {
        const player = state.players.find((p) => p.id === playerId);
        issues.push(
          `${player ? player.name : playerId} שובץ למרות שאינו בסגל (חמישית ${lineupNumber}).`
        );
      }
    });
  });

  return issues;
}

function removePlayer(playerId) {
  state.players = state.players.filter((player) => player.id !== playerId);
  sanitizeLineups();
  state.squadSize = clampNumber(
    getActivePlayers().length || MIN_SQUAD_SIZE,
    MIN_SQUAD_SIZE,
    MAX_SQUAD_SIZE
  );
  persistState();
  updateAll();
}

function getActivePlayers() {
  return state.players.filter((player) => player.inSquad);
}

function getAppearances(
  playerId,
  lineupNumbers = RESTRICTED_LINEUP_NUMBERS
) {
  return lineupNumbers.reduce((count, lineupNumber) => {
    const lineup = state.lineups[lineupNumber];
    const occurrences = lineup.filter((id) => id === playerId).length;
    return count + occurrences;
  }, 0);
}

function calculateLineupRating(lineupNumber) {
  const lineup = state.lineups[lineupNumber];
  if (!lineup) return 0;
  return lineup.reduce((sum, playerId) => {
    if (!playerId) return sum;
    const player = state.players.find((p) => p.id === playerId);
    return player ? sum + player.rating : sum;
  }, 0);
}

function getAllowedOptions(lineupNumber, slotIndex) {
  const activePlayers = getActivePlayers();
  const currentLineup = state.lineups[lineupNumber];
  const currentSelection = currentLineup[slotIndex];

  return activePlayers.filter((player) => {
    if (currentSelection === player.id) {
      return true;
    }

    if (currentLineup.includes(player.id)) {
      return false;
    }

    if (RESTRICTED_LINEUP_NUMBERS.includes(lineupNumber)) {
      const appearances = getAppearances(player.id);
      if (appearances >= MAX_APPEARANCES_IN_RESTRICTED) {
        return false;
      }
    }

    return true;
  });
}

function getPlayerSummary() {
  const result = {};

  Object.entries(state.lineups).forEach(([lineupNumber, slots]) => {
    slots.forEach((playerId) => {
      if (!playerId) return;
      if (!result[playerId]) {
        result[playerId] = { total: 0, lineups: [], restricted: 0 };
      }
      result[playerId].total += 1;
      result[playerId].lineups.push(lineupNumber);
      if (RESTRICTED_LINEUP_NUMBERS.includes(Number(lineupNumber))) {
        result[playerId].restricted += 1;
      }
    });
  });

  return result;
}

function persistState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error("שמירת נתונים נכשלה", error);
  }
}

function loadState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const base = clone(DEFAULT_STATE);

    if (stored) {
      const parsed = JSON.parse(stored);

      if (typeof parsed.squadSize === "number") {
        base.squadSize = clampNumber(
          parsed.squadSize,
          MIN_SQUAD_SIZE,
          MAX_SQUAD_SIZE
        );
      }

      if (Array.isArray(parsed.players)) {
        base.players = parsed.players.map((player) => ({
          id: player.id,
          name: player.name,
          number: sanitizeNumber(player.number),
          rating: clampNumber(parseInt(player.rating, 10) || 1, 1, 10),
          inSquad: Boolean(player.inSquad),
        }));
      }

      if (parsed.lineups && typeof parsed.lineups === "object") {
        base.lineups = { ...DEFAULT_STATE.lineups };
        Object.entries(parsed.lineups).forEach(([lineupNumber, slots]) => {
          if (!Array.isArray(slots)) return;
          base.lineups[lineupNumber] = slots
            .slice(0, LINEUP_SIZE)
            .map((playerId) => (typeof playerId === "string" ? playerId : null));
        });
      }
    }
    return base;
  } catch (error) {
    console.error("טעינת נתונים נכשלה", error);
  }
  return clone(DEFAULT_STATE);
}

function clampNumber(value, min, max) {
  if (Number.isNaN(value)) return min;
  return Math.min(Math.max(value, min), max);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sanitizeNumber(value) {
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value !== "string") {
    return "";
  }
  return value.replace(/\D+/g, "").slice(0, 3);
}

function createId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `player-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
}

function formatPlayerDisplayName(player) {
  if (player.number) {
    return `#${player.number} ${player.name}`;
  }
  return player.name;
}

function updateLineupsAndSummary() {
  renderLineups();
  renderSummary();
  updateStatusBar();
}

function hasEmptyRestrictedSlots(lineups) {
  return RESTRICTED_LINEUP_NUMBERS.some((number) =>
    lineups[number].some((slot) => slot === null)
  );
}

