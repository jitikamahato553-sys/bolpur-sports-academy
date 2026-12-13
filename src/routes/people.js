const router = require("express").Router();
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const requireAuth = require("../middleware/auth");

router.get("/", requireAuth(["admin"]), async (_req, res) => {
  const users = await User.find().select("name username role phone batch active createdAt").sort({ createdAt: -1 }).limit(500);
  res.json({ users });
});

router.post("/", requireAuth(["admin"]), async (req, res) => {
  try {
    const { name, username, password, role, phone = "", batch = "" } = req.body;
    if (!name || !username || !password || !["coach", "student"].includes(role)) {
      return res.status(400).json({ message: "Name, username, password and coach/student role are required" });
    }
    if (String(password).length < 10) return res.status(400).json({ message: "Password must be at least 10 characters" });
    const passwordHash = await bcrypt.hash(String(password), 12);
    const user = await User.create({ name, username, passwordHash, role, phone, batch });
    res.status(201).json({ user: { id: user.id, name: user.name, username: user.username, role: user.role } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "That username is already in use" });
    console.error("Create user error:", error.message);
    res.status(500).json({ message: "Unable to create account" });
  }
});

module.exports = router;
