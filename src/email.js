const { nanoid } = require("nanoid");
const { db, now } = require("./db");

const queueEmail = ({ userId, type, subject, body }) => {
  db.prepare(`
    INSERT INTO email_logs (id, user_id, type, subject, body, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'queued', ?)
  `).run(nanoid(), userId, type, subject, body, now());
};

module.exports = {
  queueEmail
};
