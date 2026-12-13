const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const User = require("../models/User");

const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });

// Prefer bcrypt hashes. For easier private Render setup, long plaintext values may
// also be entered as environment variables; they are hashed in memory at startup.
async function resolveAdminHash(hashName, plainName, minLength) {
  const configuredHash = String(process.env[hashName] || "");
  if (configuredHash.startsWith("$2")) return configuredHash;
  const plainSecret = String(process.env[plainName] || configuredHash);
  if (plainSecret.length < minLength) return "";
  return bcrypt.hash(plainSecret, 12);
}
const adminCredentialHashes = Promise.all([
  resolveAdminHash("ADMIN_PASSWORD_HASH", "ADMIN_PASSWORD", 12),
  resolveAdminHash("ADMIN_SECRET_CODE_HASH", "ADMIN_SECRET_CODE", 6)
]);
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 24 * 60 * 60 * 1000 });

function createToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "1d", issuer: "bolpur-sports-academy", audience: "bsa-portal" }
  );
}
function finishLogin(res, user) {
  // Admin and academy-member sessions must never overwrite one another.
  res.clearCookie("bsa_session", cookieOptions());
  const cookieName = user.role === "admin" ? "bsa_admin_session" : "bsa_member_session";
  res.cookie(cookieName, createToken(user), cookieOptions());
  res.json({ user: { id: user.id, name: user.name, username: user.username, role: user.role } });
}

router.post("/login", loginLimit, async (req, res) => {
  try {
    const username = String(req.body.username || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!username || !password) return res.status(400).json({ message: "Username and password are required" });
    const user = await User.findOne({ username, active: true, role: { $in: ["coach", "student", "parent"] } }).select("+passwordHash");
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ message: "Invalid username or password" });
    finishLogin(res, user);
  } catch (error) {
    console.error("Login error:", error.message);
    res.status(500).json({ message: "Unable to log in right now" });
  }
});

router.post("/admin-login", loginLimit, async (req, res) => {
  try {
    const phone = String(req.body.phone || "").replace(/\D/g, "");
    const password = String(req.body.password || "");
    const secretCode = String(req.body.secretCode || "");
    if (!phone || !password || !secretCode) return res.status(400).json({ message: "Mobile number, admin password and secret code are required" });
    const expectedPhone = String(process.env.ADMIN_PHONE || "").replace(/\D/g, "");
    const [passwordHash, secretCodeHash] = await adminCredentialHashes;
    if (!expectedPhone || !passwordHash || !secretCodeHash) {
      return res.status(503).json({ message: "Admin login is not configured. Set the admin mobile number, a password of at least 12 characters and a secret code of at least 6 characters in private hosting settings." });
    }
    const [phoneMatches, passwordMatches, codeMatches] = await Promise.all([
      Promise.resolve(phone === expectedPhone),
      bcrypt.compare(password, passwordHash).catch(() => false),
      bcrypt.compare(secretCode, secretCodeHash).catch(() => false)
    ]);
    if (!(phoneMatches && passwordMatches && codeMatches)) return res.status(401).json({ message: "Invalid admin credentials" });
    finishLogin(res, { id: "environment-admin", role: "admin", name: "Academy Admin", username: "admin" });
  } catch (error) {
    console.error("Admin login error:", error.message);
    res.status(500).json({ message: "Unable to log in right now" });
  }
});

router.post("/logout", (req, res) => {
  const portalRole = req.get("X-Portal-Role");
  if (portalRole === "admin") res.clearCookie("bsa_admin_session", cookieOptions());
  else res.clearCookie("bsa_member_session", cookieOptions());
  res.clearCookie("bsa_session", cookieOptions());
  res.json({ ok: true });
});

module.exports = router;
