const dotenv = require("dotenv");

dotenv.config();

const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

module.exports = {
  port: toInt(process.env.PORT, 4000),
  jwtSecret: process.env.JWT_SECRET || "dev_secret_change_me",
  appBaseUrl: process.env.APP_BASE_URL || "http://localhost:4000",
  pricing: {
    monthlyCents: toInt(process.env.MONTHLY_PRICE_CENTS, 1999),
    yearlyCents: toInt(process.env.YEARLY_PRICE_CENTS, 19999),
    defaultPrizePercent: toInt(process.env.DEFAULT_PRIZE_PERCENT, 35)
  },
  constraints: {
    minStableford: 1,
    maxStableford: 45,
    maxScoresPerUser: 5,
    minCharityPercent: 10
  },
  prizeDistribution: {
    fiveMatch: 0.4,
    fourMatch: 0.35,
    threeMatch: 0.25
  }
};
