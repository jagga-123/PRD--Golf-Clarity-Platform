const dayjs = require("dayjs");
const { nanoid } = require("nanoid");
const { db, now } = require("./db");
const { prizeDistribution } = require("./config");
const { queueEmail } = require("./email");

const parseJson = (value, fallback = []) => {
  try {
    return JSON.parse(value);
  } catch (error) {
    return fallback;
  }
};

const getDrawConfig = () => {
  const config = db.prepare("SELECT draw_mode FROM draw_configs WHERE id = 1").get();
  return config?.draw_mode || "random";
};

const setDrawConfig = (mode) => {
  db.prepare("UPDATE draw_configs SET draw_mode = ?, updated_at = ? WHERE id = 1")
    .run(mode, now());
};

const randomNumbers = () => {
  const values = new Set();
  while (values.size < 5) {
    values.add(Math.floor(Math.random() * 45) + 1);
  }
  return Array.from(values).sort((a, b) => a - b);
};

const weightedNumbers = () => {
  const rows = db.prepare("SELECT score FROM scores").all();
  if (rows.length === 0) {
    return randomNumbers();
  }

  const frequency = new Map();
  for (let i = 1; i <= 45; i += 1) {
    frequency.set(i, 0);
  }
  rows.forEach((row) => {
    const current = frequency.get(row.score) || 0;
    frequency.set(row.score, current + 1);
  });

  const allScores = Array.from(frequency.entries());
  const mostFrequent = [...allScores].sort((a, b) => b[1] - a[1]).slice(0, 20);
  const leastFrequent = [...allScores].sort((a, b) => a[1] - b[1]).slice(0, 20);

  const bag = [];
  mostFrequent.forEach(([score, count]) => {
    const weight = Math.max(1, count + 1);
    for (let i = 0; i < weight; i += 1) bag.push(score);
  });
  leastFrequent.forEach(([score]) => {
    for (let i = 0; i < 2; i += 1) bag.push(score);
  });

  const values = new Set();
  while (values.size < 5) {
    const pick = bag[Math.floor(Math.random() * bag.length)];
    values.add(pick);
  }
  return Array.from(values).sort((a, b) => a - b);
};

const generateDrawNumbers = (mode) => {
  if (mode === "algorithmic") return weightedNumbers();
  return randomNumbers();
};

const getLatestFiveScores = (userId) => {
  return db.prepare(`
    SELECT score
    FROM scores
    WHERE user_id = ?
    ORDER BY date_played DESC, created_at DESC
    LIMIT 5
  `).all(userId).map((item) => item.score);
};

const countMatches = (drawNumbers, userNumbers) => {
  const drawSet = new Set(drawNumbers);
  let matches = 0;
  userNumbers.forEach((value) => {
    if (drawSet.has(value)) matches += 1;
  });
  return matches;
};

const getActiveSubscribers = () => {
  return db.prepare(`
    SELECT u.id, u.email, u.name
    FROM users u
    INNER JOIN subscriptions s ON s.user_id = u.id
    WHERE s.status = 'active'
  `).all();
};

const getRolloverJackpot = () => {
  const row = db.prepare(`
    SELECT jackpot_cents
    FROM draws
    WHERE status = 'published'
    ORDER BY published_at DESC
    LIMIT 1
  `).get();
  return row?.jackpot_cents || 0;
};

const getBasePrizePool = () => {
  const row = db.prepare(`
    SELECT COALESCE(SUM(prize_amount_cents), 0) AS pool
    FROM subscriptions
    WHERE status = 'active'
  `).get();
  return row.pool || 0;
};

const runDraw = ({ month, mode, publish }) => {
  const normalizedMonth = month || dayjs().format("YYYY-MM");
  const drawMode = mode || getDrawConfig();
  const drawNumbers = generateDrawNumbers(drawMode);
  const timestamp = now();
  const drawId = nanoid();
  const basePool = getBasePrizePool();
  const rollover = getRolloverJackpot();
  const tierFivePool = Math.round(basePool * prizeDistribution.fiveMatch) + rollover;
  const tierFourPool = Math.round(basePool * prizeDistribution.fourMatch);
  const tierThreePool = Math.round(basePool * prizeDistribution.threeMatch);

  const participants = getActiveSubscribers();
  const entries = [];

  participants.forEach((participant) => {
    const latestScores = getLatestFiveScores(participant.id);
    if (latestScores.length < 5) return;
    entries.push({
      id: nanoid(),
      userId: participant.id,
      userName: participant.name,
      userEmail: participant.email,
      numbers: latestScores,
      matches: countMatches(drawNumbers, latestScores)
    });
  });

  const fiveMatchWinners = entries.filter((entry) => entry.matches === 5);
  const fourMatchWinners = entries.filter((entry) => entry.matches === 4);
  const threeMatchWinners = entries.filter((entry) => entry.matches === 3);

  const amountPerFive = fiveMatchWinners.length > 0 ? Math.floor(tierFivePool / fiveMatchWinners.length) : 0;
  const amountPerFour = fourMatchWinners.length > 0 ? Math.floor(tierFourPool / fourMatchWinners.length) : 0;
  const amountPerThree = threeMatchWinners.length > 0 ? Math.floor(tierThreePool / threeMatchWinners.length) : 0;
  const nextJackpot = fiveMatchWinners.length > 0 ? 0 : tierFivePool;

  db.prepare(`
    INSERT INTO draws (id, month, draw_numbers, mode, status, simulation, jackpot_cents, base_prize_pool_cents, created_at, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    drawId,
    normalizedMonth,
    JSON.stringify(drawNumbers),
    drawMode,
    publish ? "published" : "simulated",
    publish ? 0 : 1,
    nextJackpot,
    basePool,
    timestamp,
    publish ? timestamp : null
  );

  const entryStmt = db.prepare(`
    INSERT INTO draw_entries (id, draw_id, user_id, user_numbers, matches, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  entries.forEach((entry) => {
    entryStmt.run(entry.id, drawId, entry.userId, JSON.stringify(entry.numbers), entry.matches, timestamp);
  });

  const winnerRows = [];
  if (publish) {
    const winnerInsert = db.prepare(`
      INSERT INTO winners (id, draw_id, user_id, match_type, amount_cents, payment_status, verification_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pending', 'pending', ?, ?)
    `);
    const notificationInsert = db.prepare(`
      INSERT INTO notifications (id, user_id, type, title, message, created_at)
      VALUES (?, ?, 'draw_win', ?, ?, ?)
    `);

    fiveMatchWinners.forEach((winner) => {
      const winnerId = nanoid();
      winnerInsert.run(winnerId, drawId, winner.userId, "5-match", amountPerFive, timestamp, timestamp);
      notificationInsert.run(
        nanoid(),
        winner.userId,
        "Jackpot winner",
        `You won a 5-match jackpot for ${normalizedMonth}.`
          + ` Please upload your score proof to start verification.`,
        timestamp
      );
      queueEmail({
        userId: winner.userId,
        type: "draw_win_5_match",
        subject: `Jackpot Winner Alert - ${normalizedMonth}`,
        body: `Congratulations. You matched 5 numbers and won ${amountPerFive} cents. Upload proof in your dashboard for verification.`
      });
      winnerRows.push({ userId: winner.userId, userName: winner.userName, matchType: "5-match", amountCents: amountPerFive });
    });

    fourMatchWinners.forEach((winner) => {
      const winnerId = nanoid();
      winnerInsert.run(winnerId, drawId, winner.userId, "4-match", amountPerFour, timestamp, timestamp);
      notificationInsert.run(
        nanoid(),
        winner.userId,
        "4-match winner",
        `You won a 4-match reward for ${normalizedMonth}. Upload proof for verification.`,
        timestamp
      );
      queueEmail({
        userId: winner.userId,
        type: "draw_win_4_match",
        subject: `4-Match Winner Alert - ${normalizedMonth}`,
        body: `You won ${amountPerFour} cents for the 4-match tier. Upload proof in your dashboard for verification.`
      });
      winnerRows.push({ userId: winner.userId, userName: winner.userName, matchType: "4-match", amountCents: amountPerFour });
    });

    threeMatchWinners.forEach((winner) => {
      const winnerId = nanoid();
      winnerInsert.run(winnerId, drawId, winner.userId, "3-match", amountPerThree, timestamp, timestamp);
      notificationInsert.run(
        nanoid(),
        winner.userId,
        "3-match winner",
        `You won a 3-match reward for ${normalizedMonth}. Upload proof for verification.`,
        timestamp
      );
      queueEmail({
        userId: winner.userId,
        type: "draw_win_3_match",
        subject: `3-Match Winner Alert - ${normalizedMonth}`,
        body: `You won ${amountPerThree} cents for the 3-match tier. Upload proof in your dashboard for verification.`
      });
      winnerRows.push({ userId: winner.userId, userName: winner.userName, matchType: "3-match", amountCents: amountPerThree });
    });
  }

  return {
    drawId,
    month: normalizedMonth,
    mode: drawMode,
    drawNumbers,
    basePrizePoolCents: basePool,
    pools: {
      fiveMatchPoolCents: tierFivePool,
      fourMatchPoolCents: tierFourPool,
      threeMatchPoolCents: tierThreePool
    },
    participants: entries.length,
    potentialWinners: {
      fiveMatch: fiveMatchWinners.length,
      fourMatch: fourMatchWinners.length,
      threeMatch: threeMatchWinners.length
    },
    published: publish,
    winners: winnerRows,
    jackpotRolloverCents: nextJackpot
  };
};

const listDraws = () => {
  const rows = db.prepare(`
    SELECT *
    FROM draws
    ORDER BY created_at DESC
  `).all();
  return rows.map((row) => ({
    ...row,
    draw_numbers: parseJson(row.draw_numbers, [])
  }));
};

module.exports = {
  getDrawConfig,
  setDrawConfig,
  runDraw,
  listDraws
};
