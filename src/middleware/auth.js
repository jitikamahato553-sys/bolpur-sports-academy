const jwt = require("jsonwebtoken");

module.exports = function requireAuth(allowedRoles = []) {
  return (req, res, next) => {
    const header = req.headers.authorization || "";
    const bearer = header.startsWith("Bearer ") ? header.slice(7) : null;
    const token = req.cookies?.bsa_session || bearer;
    if (!token) return res.status(401).json({ message: "Login required" });
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET, {
        issuer: "bolpur-sports-academy",
        audience: "bsa-portal"
      });
      req.user = payload;
      if (allowedRoles.length && !allowedRoles.includes(payload.role)) {
        return res.status(403).json({ message: "You do not have permission for this action" });
      }
      next();
    } catch (_error) {
      return res.status(401).json({ message: "Session expired or invalid. Please log in again." });
    }
  };
};
