const jwt = require("jsonwebtoken");
const { jwtSecret } = require("./config");
const { db } = require("./db");

const signToken = (user) => {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    jwtSecret,
    { expiresIn: "7d" }
  );
};

const authRequired = (req, res, next) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "Authentication required" });
  }

  try {
    const payload = jwt.verify(token, jwtSecret);
    const user = db.prepare("SELECT id, name, email, role, charity_percentage, selected_charity_id FROM users WHERE id = ?")
      .get(payload.sub);

    if (!user) {
      return res.status(401).json({ error: "Invalid token" });
    }

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
};

const roleRequired = (role) => (req, res, next) => {
  if (!req.user || req.user.role !== role) {
    return res.status(403).json({ error: "Insufficient permissions" });
  }
  next();
};

module.exports = {
  signToken,
  authRequired,
  roleRequired
};
