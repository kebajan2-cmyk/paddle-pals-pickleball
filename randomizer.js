// Pure matchup logic for the pickleball randomizer.
// Players look like: { id, name, skill: 3.5, gender: 'M' | 'F' | 'X' }

const bySkillDesc = (a, b) => b.skill - a.skill;

export function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function teamTotal(team) {
  return Math.round(team.reduce((sum, p) => sum + p.skill, 0) * 10) / 10;
}

export function matchGap(teams) {
  return Math.round(Math.abs(teamTotal(teams[0]) - teamTotal(teams[1])) * 10) / 10;
}

export function teamIsMixed(team) {
  const hasMan = team.some((p) => p.gender === 'M' || p.gender === 'X');
  const hasWoman = team.some((p) => p.gender === 'F' || p.gender === 'X');
  return hasMan && hasWoman;
}

/**
 * Deal a sorted list into `buckets` buckets, snaking back and forth so the
 * combined strength of the buckets stays close.
 */
function serpentine(items, buckets) {
  const out = Array.from({ length: buckets }, () => []);
  let index = 0;
  let dir = 1;
  for (const item of items) {
    out[index].push(item);
    if (buckets === 1) continue;
    index += dir;
    if (index === buckets) {
      index = buckets - 1;
      dir = -1;
    } else if (index < 0) {
      index = 0;
      dir = 1;
    }
  }
  return out;
}

/** Split four players into the two teams with the smallest skill gap. */
function bestSplit(four) {
  const splits = [
    [[0, 1], [2, 3]],
    [[0, 2], [1, 3]],
    [[0, 3], [1, 2]],
  ];
  let best = null;
  let bestGap = Infinity;

  for (const [[i, j], [k, l]] of splits) {
    const gap = Math.abs((four[i].skill + four[j].skill) - (four[k].skill + four[l].skill));
    if (gap < bestGap) {
      bestGap = gap;
      best = [[four[i], four[j]], [four[k], four[l]]];
    }
  }
  return best;
}

/** Pair every man with a woman, then pair any leftovers by skill. */
function mixedTeams(playing) {
  const men = shuffle(playing.filter((p) => p.gender === 'M')).sort(bySkillDesc);
  const women = shuffle(playing.filter((p) => p.gender === 'F')).sort(bySkillDesc);
  const others = shuffle(playing.filter((p) => p.gender === 'X')).sort(bySkillDesc);

  // Other/mixed players fill whichever side is shorter, keeping teams mixed.
  for (const player of others) {
    if (men.length <= women.length) men.push(player);
    else women.push(player);
  }
  men.sort(bySkillDesc);
  women.sort(bySkillDesc);

  // Pair strongest with weakest across genders so team totals finish close.
  const teams = [];
  const pairs = Math.min(men.length, women.length);
  for (let i = 0; i < pairs; i += 1) teams.push([men[i], women[women.length - 1 - i]]);

  const rest = (men.length > pairs ? men.slice(pairs) : women.slice(0, women.length - pairs)).sort(
    bySkillDesc,
  );
  for (let i = 0; i + 1 < rest.length; i += 2) teams.push([rest[i], rest[i + 1]]);
  return teams;
}

/** Pair players inside each gender, then pair gender leftovers together. */
function sameGenderTeams(playing) {
  const teams = [];
  const leftovers = [];

  for (const gender of ['M', 'F', 'X']) {
    const group = shuffle(playing.filter((p) => p.gender === gender)).sort(bySkillDesc);
    // Strongest with weakest keeps every single-gender team near the same total.
    const pairs = Math.floor(group.length / 2);
    for (let i = 0; i < pairs; i += 1) teams.push([group[i], group[group.length - 1 - i]]);
    if (group.length % 2 === 1) leftovers.push(group[pairs]);
  }

  leftovers.sort(bySkillDesc);
  for (let i = 0; i + 1 < leftovers.length; i += 2) {
    teams.push([leftovers[i], leftovers[i + 1]]);
  }
  return teams;
}

/** Put the strongest teams on court 1, pairing similar team totals together. */
function courtsFromTeams(teams, courts) {
  const sorted = teams.slice().sort((a, b) => teamTotal(b) - teamTotal(a) || Math.random() - 0.5);
  return Array.from({ length: courts }, (_, i) => ({
    court: i + 1,
    teams: [sorted[i * 2], sorted[i * 2 + 1]],
  }));
}

function unconstrainedDoubles(playing, courts) {
  const sorted = shuffle(playing).sort(bySkillDesc);
  return serpentine(sorted, courts).map((four, i) => ({
    court: i + 1,
    teams: bestSplit(four),
  }));
}

function doubles(playing, courts, genderRule) {
  if (genderRule === 'any') {
    return { matches: unconstrainedDoubles(playing, courts), note: '' };
  }

  const teams =
    genderRule === 'mixed' ? mixedTeams(playing) : sameGenderTeams(playing);
  const matches = courtsFromTeams(teams, courts);

  const offending = teams.filter((team) =>
    genderRule === 'mixed' ? !teamIsMixed(team) : team[0].gender !== team[1].gender,
  );

  let note = '';
  if (offending.length) {
    note =
      genderRule === 'mixed'
        ? `${offending.length} team${offending.length === 1 ? '' : 's'} could not be mixed — there aren't enough men and women. They use the best available pairing.`
        : `${offending.length} team${offending.length === 1 ? '' : 's'} could not be single-gender — there aren't enough players of one gender. They use the best available pairing.`;
  }
  return { matches, note };
}

function mixedCompatible(a, b) {
  const manSide = [a, b].some((p) => p.gender === 'M' || p.gender === 'X');
  const womanSide = [a, b].some((p) => p.gender === 'F' || p.gender === 'X');
  return manSide && womanSide;
}

/** Greedy nearest-skill pairing that keeps singles matches mixed. */
function mixedSinglesPairs(playing) {
  const pool = shuffle(playing).sort(bySkillDesc);
  const pairs = [];
  let forced = 0;

  while (pool.length > 1) {
    const first = pool.shift();
    let bestIndex = -1;
    let bestGap = Infinity;
    for (let i = 0; i < pool.length; i += 1) {
      if (!mixedCompatible(first, pool[i])) continue;
      const gap = Math.abs(first.skill - pool[i].skill);
      if (gap < bestGap) {
        bestGap = gap;
        bestIndex = i;
      }
    }
    if (bestIndex === -1) {
      bestIndex = 0;
      forced += 1;
    }
    pairs.push([first, pool.splice(bestIndex, 1)[0]]);
  }
  return { pairs, forced };
}

function singles(playing, courts, genderRule) {
  if (genderRule === 'mixed') {
    const { pairs, forced } = mixedSinglesPairs(playing);
    const matches = pairs.slice(0, courts).map((pair, i) => ({
      court: i + 1,
      teams: [[pair[0]], [pair[1]]],
    }));
    const note = forced
      ? `${forced} match${forced === 1 ? '' : 'es'} could not be mixed — there aren't enough men and women.`
      : '';
    return { matches, note };
  }

  const sorted = shuffle(playing).sort(bySkillDesc);
  const pairs = [];
  for (let i = 0; i + 1 < sorted.length; i += 2) pairs.push([sorted[i], sorted[i + 1]]);
  const matches = pairs.slice(0, courts).map((pair, i) => ({
    court: i + 1,
    teams: [[pair[0]], [pair[1]]],
  }));
  const note =
    genderRule === 'same' ? 'Single-gender teams only apply to doubles; singles pairs by skill.' : '';
  return { matches, note };
}

export function buildMatches(playing, courts, format, genderRule) {
  if (format === 'singles') return singles(playing, courts, genderRule);
  return doubles(playing, courts, genderRule);
}

/**
 * Build one or more rounds. Players who sat out the most are picked first,
 * and players who played the previous game go behind anyone who rested, so
 * nobody plays two games in a row while there is bench available. `history`
 * carries that state across separate generations (adding players, reshuffle).
 */
export function generateRounds(
  players,
  { courts, rounds, format, genderRule, history = null },
) {
  const perCourt = format === 'singles' ? 2 : 4;
  const maxCourts = Math.max(1, Math.floor(players.length / perCourt));
  const usedCourts = Math.min(courts, maxCourts);
  const gamesPlayed = new Map(
    players.map((p) => [p.id, Math.max(0, Number(history?.gamesPlayed?.[p.id]) || 0)]),
  );
  let playedLast = new Set(history?.playedLast || []);
  const list = [];

  for (let r = 1; r <= rounds; r += 1) {
    const ordered = players.slice().sort((a, b) => {
      // Anyone who played the previous game goes behind everyone who rested.
      const recent = (playedLast.has(a.id) ? 1 : 0) - (playedLast.has(b.id) ? 1 : 0);
      if (recent !== 0) return recent;
      // Then fewest games played first, so new players and the bench get on.
      const diff = gamesPlayed.get(a.id) - gamesPlayed.get(b.id);
      return diff !== 0 ? diff : Math.random() - 0.5;
    });

    const playingCount = usedCourts * perCourt;
    const playing = ordered.slice(0, playingCount);
    const sitting = ordered.slice(playingCount);
    for (const p of playing) gamesPlayed.set(p.id, gamesPlayed.get(p.id) + 1);
    playedLast = new Set(playing.map((p) => p.id));

    list.push({ number: r, ...buildMatches(playing, usedCourts, format, genderRule), sitting });
  }

  return {
    rounds: list,
    courts: usedCourts,
    courtsRequested: courts,
    perCourt,
    history: { gamesPlayed: Object.fromEntries(gamesPlayed), playedLast: [...playedLast] },
  };
}

/**
 * Rebuild only the rounds that still have unplayed matches, so a player added
 * mid-session is scheduled in them. Played matches keep their line-ups and the
 * players locked into them stay out of the rebuild. A player who cannot fit on
 * a court goes to that round's bench (the sitting list).
 */
export function rebuildOpenRounds(
  rounds,
  players,
  { format, genderRule },
  history = null,
  newPlayerId = null,
) {
  const perCourt = format === 'singles' ? 2 : 4;
  const gamesPlayed = { ...(history?.gamesPlayed || {}) };
  let playedLast = [...(history?.playedLast || [])];
  let updated = 0;
  let playing = 0;
  let resting = 0;

  for (const round of rounds) {
    const openMatches = round.matches.filter((match) => !match.done);
    if (!openMatches.length) continue;

    const locked = new Set(
      round.matches
        .filter((match) => match.done)
        .flatMap((match) => match.teams.flat().map((player) => player.id)),
    );
    const pool = players.filter((player) => !locked.has(player.id));
    if (pool.length < perCourt) continue;

    const run = generateRounds(pool, {
      courts: openMatches.length,
      rounds: 1,
      format,
      genderRule,
      history: { gamesPlayed, playedLast },
    });
    const fresh = run.rounds[0];

    openMatches.forEach((match, index) => {
      const next = fresh.matches[index];
      if (!next) return;
      match.teams = next.teams;
      match.winner = null;
    });
    round.sitting = fresh.sitting;
    round.note = fresh.note || '';

    const onCourt = fresh.matches.flatMap((match) => match.teams.flat());
    for (const player of onCourt) gamesPlayed[player.id] = (gamesPlayed[player.id] || 0) + 1;
    playedLast = onCourt.map((player) => player.id);
    updated += 1;
    if (newPlayerId) {
      if (onCourt.some((player) => player.id === newPlayerId)) playing += 1;
      else resting += 1;
    }
  }

  return { updated, playing, resting, history: { gamesPlayed, playedLast } };
}
