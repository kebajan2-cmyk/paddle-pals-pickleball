import { generateRounds, matchGap, rebuildOpenRounds, teamTotal } from './randomizer.js';

const STORAGE_KEY = 'pickleball-randomizer-players-v1';
const RENTAL_KEY = 'pickleball-rentals-v1';
const MATCHUP_KEY = 'pickleball-last-matchups-v1';
const TIP_KEY = 'pickleball-ios-tip';
const SKILLS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
const GENDER_LABEL = { M: 'Man', F: 'Woman', X: 'Other' };

const els = {
  addForm: document.getElementById('add-form'),
  name: document.getElementById('player-name'),
  skill: document.getElementById('player-skill'),
  gender: document.getElementById('player-gender'),
  list: document.getElementById('player-list'),
  count: document.getElementById('player-count'),
  empty: document.getElementById('player-empty'),
  clearBtn: document.getElementById('clear-btn'),
  exampleBtn: document.getElementById('example-btn'),
  bulkInput: document.getElementById('bulk-input'),
  bulkBtn: document.getElementById('bulk-btn'),
  status: document.getElementById('players-status'),
  genderRule: document.getElementById('gender-rule'),
  rounds: document.getElementById('rounds-count'),
  courts: document.getElementById('courts-count'),
  hint: document.getElementById('setup-hint'),
  error: document.getElementById('setup-error'),
  generateBtn: document.getElementById('generate-btn'),
  summary: document.getElementById('setup-summary'),
  resultsBody: document.getElementById('results-body'),
  resultsEmpty: document.getElementById('results-empty'),
  rerollBtn: document.getElementById('reroll-btn'),
  goSetupBtn: document.getElementById('go-setup-btn'),
  resultsAdd: document.getElementById('results-add'),
  quickName: document.getElementById('quick-name'),
  quickSkill: document.getElementById('quick-skill'),
  quickGender: document.getElementById('quick-gender'),
  quickAddBtn: document.getElementById('quick-add-btn'),
  quickBackBtn: document.getElementById('quick-back-btn'),
  quickStatus: document.getElementById('quick-status'),
  installBtn: document.getElementById('install-btn'),
  installCard: document.getElementById('install-card'),
  installCardBtn: document.getElementById('install-card-btn'),
  installCopy: document.getElementById('install-copy'),
  installSteps: document.getElementById('install-steps'),
  installDismiss: document.getElementById('install-dismiss'),
  offlineNote: document.getElementById('offline-note'),
  rentalForm: document.getElementById('rental-form'),
  rentalHours: document.getElementById('rental-hours'),
  rentalCourts: document.getElementById('rental-courts'),
  rentalRate: document.getElementById('rental-rate'),
  rentalName: document.getElementById('rental-name'),
  rentalBody: document.getElementById('rental-body'),
  rentalClear: document.getElementById('rental-clear-btn'),
  rentalStatus: document.getElementById('rental-status'),
  tabs: [...document.querySelectorAll('.tab')],
  views: [...document.querySelectorAll('.view')],
};

const EXAMPLE_PLAYERS = [
  ['Maya', 3.5, 'F'],
  ['Diego', 4, 'M'],
  ['Priya', 3, 'F'],
  ['Tom', 2.5, 'M'],
  ['Alex', 4.5, 'X'],
  ['Nina', 2, 'F'],
  ['Chris', 3, 'M'],
  ['Lena', 4, 'F'],
  ['Jordan', 3.5, 'M'],
  ['Sofia', 2.5, 'F'],
  ['Marcus', 3, 'M'],
  ['Hana', 3, 'F'],
];

let players = loadPlayers();
let lastRun = null;
let lastOptions = null;
/* Who played the last game, so the next generation can rest them. */
let sessionHistory = null;
/* Court rentals plus who has paid their share. */
let rental = loadRental();
/* Players whose pledge field is currently open. */
const pledgeEdit = new Set();

/* ---------- storage ---------- */

function loadPlayers() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((p) => p && typeof p.name === 'string' && Number.isFinite(p.skill))
      .map((p) => ({
        id: typeof p.id === 'string' ? p.id : newId(),
        name: p.name.slice(0, 40),
        skill: clamp(Math.round(Number(p.skill) * 2) / 2, 1, 5),
        gender: ['M', 'F', 'X'].includes(p.gender) ? p.gender : 'X',
      }));
  } catch {
    return [];
  }
}

function savePlayers() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(players));
  } catch {
    // Storage can be unavailable (private mode, restricted origin) — the app still works.
  }
}

/* ---------- helpers ---------- */

function newId() {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatSkill(skill) {
  return Number.isInteger(skill) ? `${skill}.0` : String(skill);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showView(name) {
  for (const view of els.views) {
    view.classList.toggle('is-active', view.id === `view-${name}`);
  }
  for (const tab of els.tabs) {
    const active = tab.dataset.view === name;
    tab.classList.toggle('is-active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

function setStatus(message, tone = 'info') {
  if (!message) {
    els.status.hidden = true;
    els.status.textContent = '';
    return;
  }
  els.status.hidden = false;
  els.status.textContent = message;
  els.status.style.background = tone === 'warn' ? '#fdf6e3' : '';
  els.status.style.color = tone === 'warn' ? '#7d6110' : '';
}

/* ---------- player list ---------- */

function renderPlayers() {
  els.count.textContent = String(players.length);
  els.clearBtn.disabled = players.length === 0;
  els.empty.hidden = players.length > 0;
  els.list.innerHTML = '';

  for (const player of players) {
    const li = document.createElement('li');
    li.className = 'player';
    li.innerHTML = `
      <span class="avatar g-${player.gender}" aria-hidden="true">${escapeHtml(player.name.slice(0, 1).toUpperCase())}</span>
      <span class="player-name">${escapeHtml(player.name)}</span>
      <span class="tag skill">${formatSkill(player.skill)}</span>
      <span class="tag g-${player.gender}">${player.gender}</span>
      <button class="remove" type="button" title="Remove" aria-label="Remove ${escapeHtml(player.name)}">&times;</button>
    `;
    li.querySelector('.remove').addEventListener('click', () => {
      players = players.filter((p) => p.id !== player.id);
      savePlayers();
      renderPlayers();
    });
    els.list.append(li);
  }

  renderSetupSummary();
  updateCourtsHint();
  renderRental();
}

function renderSetupSummary() {
  if (!players.length) {
    els.summary.hidden = true;
    els.summary.innerHTML = '';
    return;
  }
  const counts = { F: 0, M: 0, X: 0 };
  for (const p of players) counts[p.gender] += 1;
  const parts = [];
  if (counts.F) parts.push(`${counts.F} women`);
  if (counts.M) parts.push(`${counts.M} men`);
  if (counts.X) parts.push(`${counts.X} other`);
  els.summary.hidden = false;
  els.summary.innerHTML = `${players.length} players ready<span class="muted">${parts.join(' · ')}</span>`;
}

function updateCourtsHint() {
  const format = document.querySelector('input[name="format"]:checked').value;
  const perCourt = format === 'singles' ? 2 : 4;
  const noun = format === 'singles' ? 'Singles' : 'Doubles';
  const courts = clamp(parseInt(els.courts.value, 10) || 1, 1, 6);
  const needed = courts * perCourt;
  const courtLabel = `${courts} court${courts === 1 ? '' : 's'}`;

  if (players.length < perCourt) {
    els.hint.textContent = `${noun} needs ${perCourt} players per court — add ${perCourt - players.length} more.`;
    return;
  }
  if (players.length < needed) {
    els.hint.textContent = `${noun} on ${courtLabel} needs ${needed} players — add ${needed - players.length} more, or pick fewer courts.`;
    return;
  }
  els.hint.textContent = `${noun} uses ${perCourt} players on each of ${courtLabel} (${needed} playing). Extra players rest and rotate in each round.`;
}

/* ---------- adding players ---------- */

function normaliseGender(value) {
  const v = String(value || '').trim().toLowerCase();
  if (['m', 'man', 'male', 'boy', '1'].includes(v)) return 'M';
  if (['f', 'w', 'woman', 'female', 'girl', '2'].includes(v)) return 'F';
  if (['x', 'o', 'other', 'nb', 'nonbinary', 'non-binary', '3'].includes(v)) return 'X';
  return null;
}

function normaliseSkill(value, fallback = 3) {
  const num = parseFloat(String(value).replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(num)) return fallback;
  return clamp(Math.round(num * 2) / 2, 1, 5);
}

function addPlayer(name, skill, gender) {
  const player = {
    id: newId(),
    name: String(name).trim().slice(0, 40),
    skill: normaliseSkill(skill),
    gender: normaliseGender(gender) || 'X',
  };
  players.push(player);
  return player;
}

function parseBulk(text) {
  const added = [];
  const skipped = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;

    let parts = line.split(/\s*[,;\t|]\s*/).filter(Boolean);
    if (parts.length < 2) {
      const tokens = line.split(/\s+/);
      const gender = normaliseGender(tokens[tokens.length - 1]);
      if (gender && tokens.length >= 3 && Number.isFinite(parseFloat(tokens[tokens.length - 2]))) {
        parts = [tokens.slice(0, -2).join(' '), tokens[tokens.length - 2], tokens[tokens.length - 1]];
      } else if (tokens.length >= 2 && Number.isFinite(parseFloat(tokens[tokens.length - 1]))) {
        parts = [tokens.slice(0, -1).join(' '), tokens[tokens.length - 1], ''];
      } else {
        parts = [line, '', ''];
      }
    }

    const name = (parts[0] || '').trim();
    if (!name) {
      skipped.push(line);
      continue;
    }
    addPlayer(name, parts[1], parts[2]);
    added.push(name);
  }
  return { added, skipped };
}

/* ---------- generating ---------- */

function readOptions() {
  const format = document.querySelector('input[name="format"]:checked').value;
  return {
    format,
    genderRule: els.genderRule.value,
    courts: clamp(parseInt(els.courts.value, 10) || 1, 1, 6),
    rounds: clamp(parseInt(els.rounds.value, 10) || 1, 1, 30),
  };
}

function generate() {
  const options = readOptions();
  const perCourt = options.format === 'singles' ? 2 : 4;
  els.error.hidden = true;

  if (players.length < perCourt) {
    els.error.textContent = `Add at least ${perCourt} players for ${options.format}.`;
    els.error.hidden = false;
    showView('players');
    return;
  }

  const previouslyPlayed = sessionHistory?.playedLast || [];
  const previousHistory = sessionHistory;
  lastRun = generateRounds(players, { ...options, history: sessionHistory });
  lastRun.baseHistory = previousHistory;
  lastRun.doneMatches = [];
  lastRun.repeated = lastRun.rounds[0].matches
    .flatMap((match) => match.teams.flat())
    .filter((player) => previouslyPlayed.includes(player.id)).length;
  lastOptions = options;
  sessionHistory = lastRun.history;
  renderResults(lastRun, options);
  renderRental();
  showView('results');
}

function qualityClass(gap) {
  if (gap <= 0.5) return ['even', 'Even match'];
  if (gap <= 1.5) return ['close', 'Close match'];
  return ['lopsided', 'Lopsided'];
}

function playerChip(player) {
  return `<span class="player-chip" data-player-id="${player.id}">${escapeHtml(player.name)}<span class="g">${player.gender}</span><small>${formatSkill(player.skill)}</small></span>`;
}

function teamMarkup(team, index, winner = null) {
  const won = winner === index;
  return `
    <div class="team${index === 1 ? ' team-b' : ''}${won ? ' is-winner' : ''}">
      <div class="team-players">${team.map(playerChip).join('')}</div>
      ${won ? '<span class="won-tag">Winner</span>' : ''}
      <span class="team-total">${formatSkill(teamTotal(team))}</span>
    </div>
  `;
}

function winnerMarkup(match, round) {
  const picked = match.winner ?? null;
  return `
    <div class="winner-row">
      <span class="winner-label">${picked === null ? 'Who won?' : `${picked === 0 ? 'Team A' : 'Team B'} won`}</span>
      <div class="winner-btns">
        ${[0, 1]
          .map(
            (team) => `
          <button
            class="mini-btn win${picked === team ? ' is-selected' : ''}"
            type="button"
            data-action="winner"
            data-round="${round.number}"
            data-court="${match.court}"
            data-team="${team}"
            aria-pressed="${picked === team}"
          >Team ${team === 0 ? 'A' : 'B'}</button>`,
          )
          .join('')}
      </div>
    </div>
  `;
}

function courtMarkup(match, round, format) {
  const gap = matchGap(match.teams);
  let cls = 'even';
  let label = 'Matched';
  if (format !== 'singles') {
    [cls, label] = qualityClass(gap);
  } else if (gap > 1) {
    cls = 'close';
    label = 'Close match';
  }

  const bench = round.sitting;
  const benchMarkup = bench.length
    ? `<div class="bench-swap">
        <span class="bench-label">${match.done ? 'Bench' : 'Swap in from the bench — tap a player, then the player they replace'}</span>
        <div class="bench-chips">
          ${bench
            .map(
              (p) =>
                `<button type="button" class="bench-chip" data-action="bench" data-id="${p.id}"${match.done ? ' disabled' : ''}>${escapeHtml(p.name)} <small>${formatSkill(p.skill)}</small></button>`,
            )
            .join('')}
        </div>
      </div>`
    : '<p class="bench-empty">Nobody resting — everyone is on court.</p>';

  return `
    <div
      class="court${match.done ? ' is-done' : ''}"
      data-round="${round.number}"
      data-court="${match.court}"
    >
      <div class="court-head">
        <span>Court ${match.court}</span>
        <span class="badge ${cls}">${match.done ? 'Played' : label}</span>
      </div>
      <div class="teams">
        ${teamMarkup(match.teams[0], 0, match.winner ?? null)}
        <div class="vs">vs</div>
        ${teamMarkup(match.teams[1], 1, match.winner ?? null)}
      </div>
      <div class="court-foot">Team skill gap: ${formatSkill(gap)}</div>
      ${winnerMarkup(match, round)}
      ${benchMarkup}
      <div class="court-actions">
        <button
          class="mini-btn${match.done ? '' : ' ok'}"
          type="button"
          data-action="done"
          data-round="${round.number}"
          data-court="${match.court}"
        >${match.done ? 'Undo' : 'Mark done'}</button>
        <button
          class="mini-btn to-all"
          type="button"
          data-action="to-all"
          data-round="${round.number}"
          data-court="${match.court}"
        >Go back to All Matches</button>
      </div>
    </div>
  `;
}

function renderResults(run, options) {
  const { rounds } = run;
  const notes = [...new Set(rounds.map((r) => r.note).filter(Boolean))];
  if (run.courtsRequested > run.courts) {
    notes.unshift(
      `Only ${run.courts} court${run.courts === 1 ? '' : 's'} can be filled with ${players.length} players — used ${run.courts} of ${run.courtsRequested} requested.`,
    );
  }
  if (run.repeated) {
    notes.unshift(
      `Only ${players.length} players available, so ${run.repeated} who just played stay on court — add more players to give everyone a rest.`,
    );
  }

  const totalMatches = rounds.reduce((sum, round) => sum + round.matches.length, 0);
  const doneMatches = rounds.reduce(
    (sum, round) => sum + round.matches.filter((match) => match.done).length,
    0,
  );
  const summary = `${players.length} players · ${options.format === 'singles' ? 'Singles' : 'Doubles'} · ${run.courts} court${run.courts === 1 ? '' : 's'} · ${rounds.length} round${rounds.length === 1 ? '' : 's'}${doneMatches ? ` · ${doneMatches}/${totalMatches} played` : ''}`;

  const matchRows = rounds
    .flatMap((round) =>
      round.matches.map((match) => {
        const gap = matchGap(match.teams);
        const [cls] = qualityClass(gap);
        return `
          <tr class="${match.done ? 'is-done' : ''}" data-round="${round.number}" data-court="${match.court}">
            <td class="num">${round.number}</td>
            <td class="num">${match.court}</td>
            <td>${match.teams[0].map((p) => escapeHtml(p.name)).join(' & ')}</td>
            <td>${match.teams[1].map((p) => escapeHtml(p.name)).join(' & ')}</td>
            <td class="num"><span class="gap-dot ${cls}"></span>${formatSkill(gap)}</td>
            <td class="num">${match.winner === 0 ? 'A' : match.winner === 1 ? 'B' : '—'}</td>
            <td class="num">${match.done ? 'Played' : '—'}</td>
            <td class="num"><button class="mini-btn table-done${match.done ? ' is-played' : ' ok'}" type="button" data-action="done" data-round="${round.number}" data-court="${match.court}">${match.done ? 'Undo' : 'Mark done'}</button></td>
          </tr>`;
      }),
    )
    .join('');

  const matchTable = `
    <div class="card match-table-card">
      <span class="field-label">All matches</span>
      <p class="hint match-table-hint">Double tap match to redirect to that match window.</p>
      <button class="mini-btn open-add" type="button" data-action="add-player">Add a player</button>
      <div class="match-table-wrap">
        <table class="match-table">
          <thead>
            <tr><th class="num">Rd</th><th class="num">Court</th><th>Team A</th><th>Team B</th><th class="num">Gap</th><th class="num">Won</th><th class="num">Status</th><th class="num">Done</th></tr>
          </thead>
          <tbody>${matchRows}</tbody>
        </table>
      </div>
    </div>
  `;

  const roundsMarkup = rounds
    .map((round) => {
      const playing = round.matches.length * (options.format === 'singles' ? 2 : 4);
      const sitting = round.sitting.length
        ? `<div class="sit"><strong>Resting:</strong> ${round.sitting.map((p) => escapeHtml(p.name)).join(', ')}</div>`
        : '';
      return `
        <article class="round">
          <div class="round-head">
            <h3>Round ${round.number}</h3>
            <span class="meta">${playing} playing${round.sitting.length ? ` · ${round.sitting.length} resting` : ''}</span>
          </div>
          <div class="courts">
            ${round.matches.map((match) => courtMarkup(match, round, options.format)).join('')}
          </div>
          ${round.note ? `<p class="note" style="margin-top:10px">${escapeHtml(round.note)}</p>` : ''}
          ${sitting}
        </article>
      `;
    })
    .join('');

  els.resultsEmpty.hidden = true;
  els.rerollBtn.hidden = false;
  els.resultsAdd.hidden = false;
  els.resultsBody.innerHTML = `
    <p class="run-summary">${summary}</p>
    ${notes.map((note) => `<p class="note">${escapeHtml(note)}</p>`).join('')}
    ${matchTable}
    ${roundsMarkup}
  `;
  saveLastRun();
}

/* ---------- keeping the last batch across reloads ---------- */

function saveLastRun() {
  try {
    if (!lastRun || !lastOptions) {
      localStorage.removeItem(MATCHUP_KEY);
      return;
    }
    localStorage.setItem(
      MATCHUP_KEY,
      JSON.stringify({
        options: lastOptions,
        run: {
          rounds: lastRun.rounds,
          courts: lastRun.courts,
          courtsRequested: lastRun.courtsRequested,
          perCourt: lastRun.perCourt,
          repeated: lastRun.repeated,
          history: lastRun.history,
          baseHistory: lastRun.baseHistory || null,
        },
      }),
    );
  } catch {
    // Storage unavailable or full — matchups just won't survive a reload.
  }
}

/** Reload the last generated batch, so rentals still split by who was on court. */
function restoreMatchups() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(MATCHUP_KEY) || 'null');
  } catch {
    return;
  }
  const dropSaved = () => {
    try {
      localStorage.removeItem(MATCHUP_KEY);
    } catch {
      // ignore
    }
  };
  if (!saved || !saved.options || !saved.run || !Array.isArray(saved.run.rounds)) {
    dropSaved();
    return;
  }

  const byId = new Map(players.map((player) => [player.id, player]));
  const rounds = [];
  for (const round of saved.run.rounds) {
    if (!round || !Array.isArray(round.matches)) {
      dropSaved();
      return;
    }
    const matches = [];
    for (const match of round.matches) {
      if (!match || !Array.isArray(match.teams) || match.teams.length !== 2) {
        dropSaved();
        return;
      }
      const teams = match.teams.map((team) =>
        Array.isArray(team) ? team.map((player) => byId.get(player?.id)) : null,
      );
      // Roster changed since this batch (someone removed) — drop it.
      if (teams.some((team) => !team || team.some((player) => !player))) {
        dropSaved();
        return;
      }
      matches.push({ ...match, teams, winner: match.winner ?? null });
    }
    rounds.push({
      ...round,
      matches,
      sitting: Array.isArray(round.sitting)
        ? round.sitting.map((player) => byId.get(player?.id)).filter(Boolean)
        : [],
    });
  }

  lastRun = { ...saved.run, rounds };
  lastRun.doneMatches = rounds
    .flatMap((round) => round.matches)
    .filter((match) => match.done);
  lastOptions = saved.options;
  sessionHistory = lastRun.history || null;
  renderResults(lastRun, lastOptions);
}

/* ---------- editing a generated game ---------- */

function findMatch(roundNumber, courtNumber) {
  const round = lastRun?.rounds.find((r) => r.number === roundNumber);
  const match = round?.matches.find((m) => m.court === courtNumber);
  return { round, match };
}

function refreshResults() {
  if (!lastRun || !lastOptions) return;
  renderResults(lastRun, lastOptions);
  renderRental();
}

/** Swap one player on court with a resting player, keeping the team slot. */
function swapPlayer(round, match, outId, inId) {
  const incoming = round.sitting.find((p) => p.id === inId);
  if (!incoming) return false;

  for (const team of match.teams) {
    const index = team.findIndex((p) => p.id === outId);
    if (index === -1) continue;
    const outgoing = team[index];
    team[index] = incoming;
    round.sitting = round.sitting.filter((p) => p.id !== incoming.id);
    round.sitting.push(outgoing);
    // A new line-up means any previous winner pick no longer applies.
    match.winner = null;
    return true;
  }
  return false;
}

/**
 * Rest history follows the matches actually marked as played; with none
 * marked, the whole generated batch counts as played (as before).
 */
function syncSessionHistory() {
  if (!lastRun) return;
  const done = lastRun.doneMatches || [];
  if (!done.length) {
    sessionHistory = lastRun.history;
    return;
  }

  const gamesPlayed = { ...(lastRun.baseHistory?.gamesPlayed || {}) };
  let playedLast = [...(lastRun.baseHistory?.playedLast || [])];
  for (const match of done) {
    const played = match.teams.flat();
    for (const player of played) gamesPlayed[player.id] = (gamesPlayed[player.id] || 0) + 1;
    playedLast = played.map((player) => player.id);
  }
  sessionHistory = { gamesPlayed, playedLast };
}

/**
 * After a player is added from the Matchups tab, put them into every round
 * that still has unplayed matches. Played matches and their players stay put;
 * if the new player does not fit on a court, they go to that round's bench.
 */
function updateOpenMatchups(newPlayer) {
  if (!lastRun || !lastOptions) return null;
  // Count only the matches actually played, so rest order stays fair.
  syncSessionHistory();
  const base = sessionHistory || lastRun.history || null;
  const result = rebuildOpenRounds(lastRun.rounds, players, lastOptions, base, newPlayer.id);
  if (!result.updated) return null;

  sessionHistory = result.history;
  lastRun.history = result.history;
  refreshResults();
  return result;
}

let lastRowTap = { row: null, time: 0 };

/** Scroll to the match card for this row and flash it, so the player can find it. */
function focusMatchCard(roundNumber, courtNumber) {
  const card = els.resultsBody.querySelector(
    `.court[data-round="${roundNumber}"][data-court="${courtNumber}"]`,
  );
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.remove('is-focused');
  void card.offsetWidth;
  card.classList.add('is-focused');
  window.setTimeout(() => card.classList.remove('is-focused'), 1800);
}

/** Scroll up to the All matches card and flash it. */
function focusAllMatches() {
  const card = els.resultsBody.querySelector('.match-table-card');
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  card.classList.remove('is-focused');
  void card.offsetWidth;
  card.classList.add('is-focused');
  card.setAttribute('tabindex', '-1');
  card.focus({ preventScroll: true });
  window.setTimeout(() => card.classList.remove('is-focused'), 1800);
}

/** Scroll to the All matches row for this match card and flash it. */
function focusMatchRow(roundNumber, courtNumber) {
  const row = els.resultsBody.querySelector(
    `.match-table tbody tr[data-round="${roundNumber}"][data-court="${courtNumber}"]`,
  );
  if (!row) return;
  row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  row.classList.remove('is-focused');
  void row.offsetWidth;
  row.classList.add('is-focused');
  window.setTimeout(() => row.classList.remove('is-focused'), 1800);
}

function toggleMatchDone(match) {
  if (!lastRun) return;
  lastRun.doneMatches = lastRun.doneMatches || [];
  if (match.done) {
    match.done = false;
    lastRun.doneMatches = lastRun.doneMatches.filter((m) => m !== match);
  } else {
    match.done = true;
    lastRun.doneMatches.push(match);
  }
  syncSessionHistory();
  refreshResults();
}

els.resultsBody.addEventListener('click', (event) => {
  if (!lastRun) return;

  // Jump from All matches down to the Add a player card.
  const addPlayerButton = event.target.closest('[data-action="add-player"]');
  if (addPlayerButton) {
    if (!els.resultsAdd.hidden) {
      els.resultsAdd.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => els.quickName.focus({ preventScroll: true }), 450);
    }
    return;
  }

  // Jump from a match card back to its row in All matches.
  const toAllButton = event.target.closest('[data-action="to-all"]');
  if (toAllButton) {
    focusMatchRow(toAllButton.dataset.round, toAllButton.dataset.court);
    return;
  }

  // Double tap a row in All matches to jump to that match card.
  const tableRow = event.target.closest('.match-table tbody tr[data-round]');
  if (tableRow && !event.target.closest('button')) {
    const now = Date.now();
    if (lastRowTap.row === tableRow && now - lastRowTap.time < 450) {
      lastRowTap = { row: null, time: 0 };
      focusMatchCard(tableRow.dataset.round, tableRow.dataset.court);
    } else {
      lastRowTap = { row: tableRow, time: now };
    }
    return;
  }

  // Pick the resting player who should come on.
  const benchChip = event.target.closest('[data-action="bench"]');
  if (benchChip) {
    const court = benchChip.closest('.court');
    const alreadySelected = court.dataset.swapIn === benchChip.dataset.id;
    for (const chip of court.querySelectorAll('.bench-chip')) chip.classList.remove('is-selected');
    court.classList.toggle('is-swapping', !alreadySelected);
    if (alreadySelected) {
      delete court.dataset.swapIn;
    } else {
      court.dataset.swapIn = benchChip.dataset.id;
      benchChip.classList.add('is-selected');
    }
    return;
  }

  // Then tap the player on court they replace.
  const target = event.target.closest('.player-chip');
  if (target) {
    const court = target.closest('.court');
    if (!court || !court.classList.contains('is-swapping')) return;
    const inId = court.dataset.swapIn;
    if (!inId) return;
    const { round, match } = findMatch(
      Number(court.dataset.round),
      Number(court.dataset.court),
    );
    if (round && match && swapPlayer(round, match, target.dataset.playerId, inId)) {
      refreshResults();
    }
    return;
  }

  // Pick (or clear) the winning team for a match.
  const winnerButton = event.target.closest('[data-action="winner"]');
  if (winnerButton) {
    const { round, match } = findMatch(
      Number(winnerButton.dataset.round),
      Number(winnerButton.dataset.court),
    );
    if (!round || !match) return;
    const team = Number(winnerButton.dataset.team);
    match.winner = match.winner === team ? null : team;
    refreshResults();
    return;
  }

  const doneButton = event.target.closest('[data-action="done"]');
  if (!doneButton) return;
  const { round, match } = findMatch(
    Number(doneButton.dataset.round),
    Number(doneButton.dataset.court),
  );
  if (round && match) toggleMatchDone(match);
});

/* ---------- court rentals ---------- */

function newRentalId() {
  return `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function loadRental() {
  try {
    const raw = JSON.parse(localStorage.getItem(RENTAL_KEY) || '{}');
    const items = Array.isArray(raw.items)
      ? raw.items
          .filter((item) => item && Number.isFinite(item.hours) && Number.isFinite(item.rate))
          .map((item) => ({
            id: typeof item.id === 'string' ? item.id : newRentalId(),
            label: typeof item.label === 'string' ? item.label.slice(0, 30) : '',
            courts: clamp(Number(item.courts) || 1, 1, 12),
            hours: clamp(Number(item.hours), 0, 24),
            rate: Math.max(0, Number(item.rate)),
          }))
          .filter((item) => item.hours > 0)
      : [];
    const paid = raw.paid && typeof raw.paid === 'object' ? raw.paid : {};
    const pledges = {};
    if (raw.pledges && typeof raw.pledges === 'object') {
      for (const [id, amount] of Object.entries(raw.pledges)) {
        const value = Number(amount);
        if (Number.isFinite(value) && value > 0) pledges[id] = value;
      }
    }
    return { items, paid, pledges };
  } catch {
    return { items: [], paid: {}, pledges: {} };
  }
}

function saveRental() {
  try {
    localStorage.setItem(RENTAL_KEY, JSON.stringify(rental));
  } catch {
    // Storage can be unavailable — the totals still work.
  }
}

const PESO = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  currencyDisplay: 'narrowSymbol',
});

function money(amount) {
  return PESO.format(amount);
}

/**
 * The players the cost is split between: everyone on court in at least one
 * round of the current matchups, or the whole roster when nothing is generated.
 */
function rentalSharers() {
  if (!lastRun) return { list: players, fromMatchups: false };
  const ids = new Set();
  for (const round of lastRun.rounds) {
    for (const match of round.matches) {
      for (const team of match.teams) {
        for (const player of team) ids.add(player.id);
      }
    }
  }
  const list = players.filter((player) => ids.has(player.id));
  return list.length ? { list, fromMatchups: true } : { list: players, fromMatchups: false };
}

function rentalTotal(items) {
  return items.reduce((sum, item) => sum + item.hours * item.rate * (item.courts || 1), 0);
}

function rentalAmount(item) {
  return item.hours * item.rate * (item.courts || 1);
}

/**
 * Pledges come off the total first; whatever is left is split evenly between
 * the players who did not pledge a bigger amount.
 */
function rentalTotals() {
  const total = rentalTotal(rental.items);
  const { list: sharers, fromMatchups } = rentalSharers();
  const heads = sharers.length;
  const pledges = rental.pledges || {};
  // What an even split would cost before any pledges. A pledge below this is
  // not a bigger contribution, so it is ignored rather than lowering shares.
  const baseShare = heads ? total / heads : 0;

  const pledgeOf = (player) => {
    const value = Number(pledges[player.id]) || 0;
    return value > 0 && value >= baseShare - 0.005 ? value : 0;
  };
  const pledgeTotal = sharers.reduce((sum, player) => sum + pledgeOf(player), 0);
  const covered = total > 0 && pledgeTotal >= total - 0.005;
  const remaining = Math.max(0, total - Math.min(pledgeTotal, total));
  const sharersLeft = sharers.filter((player) => pledgeOf(player) === 0);
  const perPlayer = sharersLeft.length ? remaining / sharersLeft.length : 0;
  // Pledges never count for more than the rental itself: when they add up to
  // more than the total, each pledge is scaled down so payments can't exceed it.
  const pledgeScale = covered && pledgeTotal > 0 ? total / pledgeTotal : 1;
  const dueOf = (player) =>
    pledgeOf(player) ? pledgeOf(player) * pledgeScale : perPlayer;

  const dues = new Map(sharers.map((player) => [player.id, dueOf(player)]));

  // Progress only tracks players who actually owe something; anyone whose
  // share is fully covered by pledges is settled from the start.
  const owing = sharers.filter((player) => (dues.get(player.id) || 0) > 0.005);
  const paidPlayers = owing.filter((player) => rental.paid[player.id]);
  const dueCount = owing.length;
  const paidCount = paidPlayers.length;
  const collected = paidPlayers.reduce((sum, player) => sum + (dues.get(player.id) || 0), 0);

  return {
    total,
    sharers,
    fromMatchups,
    heads,
    pledgeOf,
    baseShare,
    pledgeTotal,
    pledgeScale,
    covered,
    perPlayer,
    sharersLeft: sharersLeft.length,
    dues,
    dueCount,
    paidCount,
    collected,
    outstanding: Math.max(0, total - collected),
  };
}

function formatHours(hours) {
  return String(Math.round(hours * 100) / 100);
}

function setRentalStatus(message) {
  if (!message) {
    els.rentalStatus.hidden = true;
    els.rentalStatus.textContent = '';
    return;
  }
  els.rentalStatus.hidden = false;
  els.rentalStatus.textContent = message;
}

function renderRental() {
  const {
    total,
    sharers,
    fromMatchups,
    heads,
    perPlayer,
    pledgeOf,
    baseShare,
    pledgeTotal,
    pledgeScale,
    covered,
    sharersLeft,
    dues,
    dueCount,
    paidCount,
    collected,
    outstanding,
  } = rentalTotals();
  const items = rental.items;
  const meter = dueCount
    ? Math.round((paidCount / dueCount) * 100)
    : heads && pledgeTotal > 0
      ? 100
      : 0;
  const splitNote = !heads
    ? 'Add players on the Players tab to split the cost.'
    : !items.length
      ? 'No rentals yet — add one above to split the cost.'
      : covered
        ? `Pledges total ${money(pledgeTotal)}, which covers the whole ${money(total)} rental — nobody else owes anything.`
        : pledgeTotal > 0
          ? sharersLeft
            ? `${money(pledgeTotal)} pledged up front — the remaining ${money(total - pledgeTotal)} is split between the other ${sharersLeft} player${sharersLeft === 1 ? '' : 's'}.`
            : `${money(pledgeTotal)} pledged — that covers the whole rental.`
        : fromMatchups
          ? `Split evenly between the ${heads} player${heads === 1 ? '' : 's'} playing in the current matchups.`
          : `Split evenly between the ${heads} player${heads === 1 ? '' : 's'} in your list — generate matchups to split only among players on court.`;

  const summary = `
    <div class="card rental-summary">
      <div class="rental-figures">
        <div><span>Total</span><strong>${money(total)}</strong></div>
        <div>
          <span>Per player</span>
          <strong>${covered ? '—' : heads ? money(perPlayer) : '—'}</strong>
          ${covered ? '<small class="rental-figure-note">Covered by pledges</small>' : ''}
        </div>
        <div><span>Collected</span><strong class="ok">${money(collected)}</strong></div>
        <div><span>Still due</span><strong class="${outstanding > 0.005 ? 'due' : 'ok'}">${money(outstanding)}</strong></div>
      </div>
      <p class="hint rental-hint">${splitNote}</p>
    </div>`;

  const rentalsCard = items.length
    ? `
    <div class="card">
      <span class="field-label">Rentals (${items.length})</span>
      <ul class="rental-list">
        ${items
          .map(
            (item) => {
              const courts = Math.max(1, parseInt(item.courts, 10) || 1);
              const perCourt = rentalAmount(item) / courts;
              const courtSplit = `Each court: ${formatHours(item.hours)} h for ${money(perCourt)}`;
              return `
          <li class="rental-item">
            <div class="rental-item-main">
              <span class="rental-item-name">${escapeHtml(item.label || 'Court rental')}</span>
              <span class="rental-item-meta">${
                courts > 1 ? `${courts} courts × ` : ''
              }${formatHours(item.hours)} h × ${money(item.rate)}/h</span>
              ${courts > 1 ? `<span class="rental-item-split">${courtSplit}</span>` : ''}
            </div>
            <span class="rental-item-amount">${money(rentalAmount(item))}</span>
            <button class="rental-remove" type="button" data-rental-remove="${item.id}" aria-label="Remove ${escapeHtml(item.label || 'rental')}">&times;</button>
          </li>`;
            },
          )
          .join('')}
      </ul>
    </div>`
    : '';

  const payCard = heads
    ? `
    <div class="card">
      <div class="rental-head">
        <span class="field-label rental-head-label">Who has paid</span>
        <span class="rental-progress">${
          dueCount
            ? `${paidCount}/${dueCount} paid`
            : heads && pledgeTotal > 0
              ? 'All settled'
              : 'Nothing to pay'
        }</span>
      </div>
      <div class="rental-meter" role="presentation"><span style="width:${meter}%"></span></div>
      <p class="hint rental-hint">${
        covered
          ? 'Pledges cover the whole rental — nothing left to share. Tap a player to mark them paid.'
          : pledgeTotal > 0
            ? `Pledges come off the total first, so each other player shares ${money(perPlayer)}. Tap a player to mark them paid.`
            : `Each player's share is ${money(perPlayer)}. Tap a player to mark them paid.`
      }</p>
      <ul class="pay-list">
        ${sharers
          .map((player) => {
            const paid = !!rental.paid[player.id];
            const pledge = Number(rental.pledges[player.id]) || 0;
            const applied = pledgeOf(player);
            const belowShare = pledge > 0 && applied === 0;
            const due = dues.get(player.id) || 0;
            const editing = pledgeEdit.has(player.id);
            // A pledge larger than the remaining cost is scaled down so the
            // money collected can never pass the rental total.
            const counted = applied && pledgeScale < 1 ? ` · counts ${money(due)}` : '';
            const settled = due <= 0.005 && pledgeTotal > 0;
            const state = belowShare
              ? `Pledge ${money(pledge)} is below the ${money(baseShare)} share — raise or clear it`
              : settled
                ? 'Settled — covered by pledges'
                : paid
                  ? applied
                    ? `Paid · pledged ${money(applied)}${counted}`
                    : 'Paid'
                  : applied
                    ? `Pledged ${money(applied)}${counted} — tap to mark paid`
                    : 'Tap to mark paid';
            return `
          <li class="pay-item${paid && !settled ? ' is-paid' : ''}${pledge ? ' has-pledge' : ''}${settled ? ' is-settled' : ''}">
            <div class="pay-row">
              <button class="pay-btn" type="button" data-pay="${player.id}" aria-pressed="${paid && !settled}"${settled ? ' disabled' : ''}>
                <span class="pay-top">
                  <span class="pay-check" aria-hidden="true">${settled ? '–' : paid ? '✓' : ''}</span>
                  <span class="pay-name">${escapeHtml(player.name)}</span>
                  <span class="pay-share">${money(due)}</span>
                </span>
                <span class="pay-state">${state}</span>
              </button>
              <button
                class="pay-pledge${pledge ? ' has-pledge' : ''}"
                type="button"
                data-pledge-edit="${player.id}"
                aria-label="${pledge ? 'Change' : 'Set'} pledge for ${escapeHtml(player.name)}"
              >${pledge ? 'Edit' : 'Pledge'}</button>
            </div>
            ${
              editing
                ? `<div class="pledge-editor">
              <input
                class="pledge-input"
                type="number"
                inputmode="decimal"
                min="${baseShare.toFixed(2)}"
                step="1"
                data-pledge-input="${player.id}"
                value="${pledge ? pledge : ''}"
                placeholder="${baseShare.toFixed(2)}"
                aria-label="Pledge amount for ${escapeHtml(player.name)}"
              />
              <button class="mini-btn" type="button" data-pledge-save="${player.id}">Set</button>
              <button class="mini-btn" type="button" data-pledge-cancel="${player.id}">Cancel</button>
            </div>`
                : ''
            }
          </li>`;
          })
          .join('')}
      </ul>
      <p class="hint rental-hint">Pledges must be at least ${money(baseShare)} — the equal share before pledges.</p>
    </div>`
    : '';

  els.rentalBody.innerHTML = summary + rentalsCard + payCard;
  els.rentalClear.hidden = !items.length && !paidCount;
}

function addRental(label, hours, rate, courts = 1) {
  rental.items.push({
    id: newRentalId(),
    label: String(label || '').trim().slice(0, 30),
    courts: clamp(Math.round(courts), 1, 12),
    hours: clamp(hours, 0.5, 24),
    rate: Math.max(0, rate),
  });
  saveRental();
  renderRental();
}

/* ---------- install / offline ---------- */

let installEvent = null;

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIos() {
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function installDismissed() {
  try {
    return localStorage.getItem(TIP_KEY) === 'dismissed';
  } catch {
    return false;
  }
}

/** `mode` is 'prompt' (Android/desktop has a real install dialog) or 'ios'. */
function showInstallCard(mode) {
  if (isStandalone() || installDismissed()) return;
  const ios = mode === 'ios';
  els.installCard.hidden = false;
  els.installSteps.hidden = !ios;
  els.installCardBtn.hidden = ios;
  els.installCopy.textContent = ios
    ? 'Add Paddle Pals to your iPhone home screen for full-screen play. It also works offline.'
    : 'Install Paddle Pals for full-screen play. Once added, it opens offline too.';
}

async function promptInstall() {
  if (!installEvent) {
    showInstallCard(isIos() ? 'ios' : 'prompt');
    return;
  }
  const event = installEvent;
  installEvent = null;
  event.prompt();
  let accepted = false;
  try {
    const choice = await event.userChoice;
    accepted = choice?.outcome === 'accepted';
  } catch {
    // user dismissed the prompt
  }
  if (accepted) {
    els.installBtn.hidden = true;
    els.installCard.hidden = true;
  }
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installEvent = event;
  els.installBtn.hidden = false;
  showInstallCard('prompt');
});

window.addEventListener('appinstalled', () => {
  installEvent = null;
  els.installBtn.hidden = true;
  els.installCard.hidden = true;
});

els.installBtn.addEventListener('click', promptInstall);
els.installCardBtn.addEventListener('click', promptInstall);

els.installDismiss.addEventListener('click', () => {
  els.installCard.hidden = true;
  try {
    localStorage.setItem(TIP_KEY, 'dismissed');
  } catch {
    // ignore
  }
});

// iPhones never fire beforeinstallprompt, so show the Add to Home Screen steps.
if (isIos() && !isStandalone()) showInstallCard('ios');

if ('serviceWorker' in navigator && ['http:', 'https:'].includes(location.protocol)) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('./sw.js');
      await navigator.serviceWorker.ready;
      els.offlineNote.hidden = false;
    } catch {
      // Offline support is optional; the app still runs online.
    }
  });
}

/* ---------- wiring ---------- */

for (const skill of SKILLS) {
  const option = document.createElement('option');
  option.value = String(skill);
  option.textContent = formatSkill(skill);
  if (skill === 3) option.selected = true;
  els.skill.append(option);

  const quickOption = option.cloneNode(true);
  els.quickSkill.append(quickOption);
}

els.addForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = els.name.value.trim();
  if (!name) {
    els.name.focus();
    return;
  }
  addPlayer(name, els.skill.value, els.gender.value);
  savePlayers();
  renderPlayers();
  els.name.value = '';
  setStatus(`Added ${name}.`);
  els.name.focus();
});

els.bulkBtn.addEventListener('click', () => {
  const { added, skipped } = parseBulk(els.bulkInput.value);
  if (!added.length) {
    setStatus('No players found — use one player per line.', 'warn');
    return;
  }
  savePlayers();
  renderPlayers();
  els.bulkInput.value = '';
  setStatus(
    skipped.length
      ? `Added ${added.length} player${added.length === 1 ? '' : 's'}, skipped ${skipped.length} line${skipped.length === 1 ? '' : 's'}.`
      : `Added ${added.length} player${added.length === 1 ? '' : 's'}.`,
    skipped.length ? 'warn' : 'info',
  );
});

els.clearBtn.addEventListener('click', () => {
  if (!players.length) return;
  if (!window.confirm('Remove all players?')) return;
  players = [];
  savePlayers();
  renderPlayers();
  els.resultsBody.innerHTML = '';
  els.resultsEmpty.hidden = false;
  els.rerollBtn.hidden = true;
  els.resultsAdd.hidden = true;
  lastRun = null;
  lastOptions = null;
  sessionHistory = null;
  saveLastRun();
  renderRental();
  setStatus('Player list cleared.');
});

els.exampleBtn.addEventListener('click', () => {
  if (players.length && !window.confirm('Replace the current player list with the 12-player example?')) {
    return;
  }
  players = EXAMPLE_PLAYERS.map(([name, skill, gender]) => ({
    id: newId(),
    name,
    skill,
    gender,
  }));
  sessionHistory = null;
  savePlayers();
  renderPlayers();
  setStatus('Loaded 12 example players.');
});

els.generateBtn.addEventListener('click', generate);

els.rerollBtn.addEventListener('click', () => {
  if (lastRun) generate();
});

els.goSetupBtn.addEventListener('click', () => showView('setup'));

function quickAddPlayer() {
  const name = els.quickName.value.trim();
  if (!name) {
    els.quickName.focus();
    return;
  }
  const player = addPlayer(name, els.quickSkill.value, els.quickGender.value);
  savePlayers();
  renderPlayers();
  els.quickName.value = '';
  els.quickStatus.hidden = false;

  const change = updateOpenMatchups(player);
  if (!change) {
    els.quickStatus.textContent = `Added ${name}. No unplayed matchups to update — tap New matchups to schedule them.`;
  } else {
    const parts = [];
    if (change.playing) parts.push(`plays in ${change.playing} round${change.playing === 1 ? '' : 's'}`);
    if (change.resting) parts.push(`waits on the bench in ${change.resting} round${change.resting === 1 ? '' : 's'}`);
    els.quickStatus.textContent = `Added ${name}. Updated ${change.updated} unplayed round${change.updated === 1 ? '' : 's'} — ${name} ${parts.join(' and ')}.`;
  }
  els.quickName.focus();
}

els.quickAddBtn.addEventListener('click', quickAddPlayer);
els.quickBackBtn.addEventListener('click', focusAllMatches);

els.quickName.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  quickAddPlayer();
});

for (const tab of els.tabs) {
  tab.addEventListener('click', () => showView(tab.dataset.view));
}

els.rentalForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const hours = parseFloat(els.rentalHours.value);
  const courts = parseFloat(els.rentalCourts.value);
  const rate = parseFloat(els.rentalRate.value);
  if (!Number.isFinite(hours) || hours <= 0) {
    els.rentalHours.focus();
    setRentalStatus('Enter how many hours the court is rented.');
    return;
  }
  if (!Number.isFinite(rate) || rate < 0) {
    els.rentalRate.focus();
    setRentalStatus('Enter the price per hour.');
    return;
  }
  const label = els.rentalName.value.trim() || `Court ${rental.items.length + 1}`;
  addRental(label, hours, rate, Number.isFinite(courts) && courts > 0 ? courts : 1);
  els.rentalName.value = '';
  setRentalStatus(
    `Added ${label}: ${formatHours(hours)} h on ${clamp(Math.round(Number.isFinite(courts) && courts > 0 ? courts : 1), 1, 12)} court${courts > 1 ? 's' : ''} at ${money(rate)}/h each.`,
  );
});

function setPledge(id, raw) {
  const value = parseFloat(raw);
  const { baseShare, heads } = rentalTotals();
  // A pledge only counts when it is bigger than the equal share.
  if (Number.isFinite(value) && value > 0 && value < baseShare - 0.005) {
    setRentalStatus(
      `Pledges must be at least ${money(baseShare)} — the equal share for ${heads} player${heads === 1 ? '' : 's'}.`,
    );
    return;
  }
  if (!Number.isFinite(value) || value <= 0) delete rental.pledges[id];
  else rental.pledges[id] = Math.round(value * 100) / 100;
  pledgeEdit.delete(id);
  saveRental();
  setRentalStatus('');
  renderRental();
}

els.rentalBody.addEventListener('click', (event) => {
  const payBtn = event.target.closest('[data-pay]');
  if (payBtn) {
    const id = payBtn.dataset.pay;
    if (rental.paid[id]) delete rental.paid[id];
    else rental.paid[id] = true;
    saveRental();
    renderRental();
    return;
  }

  const pledgeBtn = event.target.closest('[data-pledge-edit]');
  if (pledgeBtn) {
    const id = pledgeBtn.dataset.pledgeEdit;
    if (pledgeEdit.has(id)) pledgeEdit.delete(id);
    else pledgeEdit.add(id);
    renderRental();
    const input = els.rentalBody.querySelector(`[data-pledge-input="${id}"]`);
    if (input) {
      input.focus();
      input.select();
    }
    return;
  }

  const pledgeSave = event.target.closest('[data-pledge-save]');
  if (pledgeSave) {
    const id = pledgeSave.dataset.pledgeSave;
    const input = els.rentalBody.querySelector(`[data-pledge-input="${id}"]`);
    setPledge(id, input ? input.value : '');
    return;
  }

  const pledgeCancel = event.target.closest('[data-pledge-cancel]');
  if (pledgeCancel) {
    pledgeEdit.delete(pledgeCancel.dataset.pledgeCancel);
    renderRental();
    return;
  }

  const removeBtn = event.target.closest('[data-rental-remove]');
  if (!removeBtn) return;
  rental.items = rental.items.filter((item) => item.id !== removeBtn.dataset.rentalRemove);
  saveRental();
  renderRental();
  setRentalStatus('');
});

// Committing a pledge with Enter or by leaving the field.
els.rentalBody.addEventListener('change', (event) => {
  const input = event.target.closest('[data-pledge-input]');
  if (input) setPledge(input.dataset.pledgeInput, input.value);
});

els.rentalBody.addEventListener('keydown', (event) => {
  const input = event.target.closest('[data-pledge-input]');
  if (!input || event.key !== 'Enter') return;
  event.preventDefault();
  setPledge(input.dataset.pledgeInput, input.value);
});

els.rentalClear.addEventListener('click', () => {
  if (!rental.items.length && !Object.keys(rental.paid).length) return;
  if (!window.confirm('Clear all rentals and payment marks?')) return;
  rental = { items: [], paid: {}, pledges: {} };
  pledgeEdit.clear();
  saveRental();
  renderRental();
  setRentalStatus('Rentals and payments cleared.');
});

for (const radio of document.querySelectorAll('input[name="format"]')) {
  radio.addEventListener('change', updateCourtsHint);
}

els.courts.addEventListener('input', updateCourtsHint);

restoreMatchups();
renderPlayers();
