const jwt = require("jsonwebtoken");

module.exports = function requireAuth(allowedRoles = []) {
  return (req, res, next) => {
    const portalRole = req.get("X-Portal-Role");
    if (!["admin", "staff"].includes(portalRole)) {
      return res.status(401).json({ message: "Please open the correct academy portal and sign in again." });
    }
    const header = req.headers.authorization || "";
    const bearer = header.startsWith("Bearer ") ? header.slice(7) : null;
    const cookieName = portalRole === "admin" ? "bsa_admin_session" : "bsa_member_session";
    const token = req.cookies?.[cookieName] || bearer;
    if (!token) return res.status(401).json({ message: "Login required" });
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET, {
        issuer: "bolpur-sports-academy",
        audience: "bsa-portal"
      });
      const roleMatchesPortal = portalRole === "admin"
        ? payload.role === "admin"
        : ["coach", "student", "parent"].includes(payload.role);
      if (!roleMatchesPortal) {
        return res.status(403).json({ message: "This account cannot open this portal. Please sign in with the correct account." });
      }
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
