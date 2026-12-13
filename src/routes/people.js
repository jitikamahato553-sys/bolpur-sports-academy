const router = require("express").Router();
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const User = require("../models/User");
const Counter = require("../models/Counter");
const requireAuth = require("../middleware/auth");

router.use(requireAuth(["admin"]));

async function generateStudentId() {
  const counter = await Counter.findByIdAndUpdate(
    "academy-student-id",
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const randomPart = Array.from(crypto.randomBytes(3), byte => alphabet[byte % alphabet.length]).join("");
  return `BSA-${randomPart}-${String(counter.seq).padStart(4, "0")}`;
}

router.get("/", async (_req, res) => {
  const users = await User.find().select("name username role phone batch studentId guardianName fatherName motherName guardianWhatsApp gender dateOfBirth address parentStudentIds active createdAt").sort({ createdAt: -1 }).limit(1000);
  res.json({ users });
});

router.post("/", async (req, res) => {
  try {
    const { name, username, password, role, phone = "", batch = "", studentId = "", guardianName = "", fatherName = "", motherName = "", guardianWhatsApp = "", gender = "", dateOfBirth = "", address = "", parentStudentIds = [] } = req.body || {};
    if (!name || (role !== "student" && !username) || !password || !["coach", "student", "parent"].includes(role)) {
      return res.status(400).json({ message: "Name, password and a valid coach/student/parent account type are required. Coach and parent accounts also need a username." });
    }
    if (String(password).length < 10) return res.status(400).json({ message: "Password must be at least 10 characters" });
    if (role === "student") {
      if (!String(fatherName).trim() && !String(motherName).trim()) return res.status(400).json({ message: "Enter at least the father or mother name" });
      if (!/^\\+?[0-9\\s()-]{10,18}$/.test(String(guardianWhatsApp).trim())) return res.status(400).json({ message: "Enter a valid guardian WhatsApp number with country code, e.g. 919876543210" });
      if (!dateOfBirth || !["male", "female", "other"].includes(gender) || !String(address).trim()) return res.status(400).json({ message: "Date of birth, gender and address are required for student registration" });
    }
    let linkedStudents = [];
    if (role === "parent") {
      if (!Array.isArray(parentStudentIds) || parentStudentIds.length === 0) return res.status(400).json({ message: "Enter at least one linked Student ID or username for the parent account" });
      const objectIds = parentStudentIds.filter(id => /^[a-f0-9]{24}$/i.test(String(id)));
      const usernames = parentStudentIds.map(id => String(id).trim().toLowerCase());
      linkedStudents = await User.find({ role: "student", $or: [{ _id: { $in: objectIds } }, { studentId: { $in: parentStudentIds } }, { username: { $in: usernames } }] }).select("_id");
      if (!linkedStudents.length) return res.status(400).json({ message: "No student matched the Student ID or username entered" });
    }
    const passwordHash = await bcrypt.hash(String(password), 12);
    const generatedStudentId = role === "student" ? await generateStudentId() : "";
    const accountUsername = role === "student" ? generatedStudentId : String(username).trim().toLowerCase();
    const user = await User.create({
      name, username: accountUsername, passwordHash, role, phone, batch,
      studentId: role === "student" ? generatedStudentId : studentId,
      guardianName: guardianName || fatherName || motherName, fatherName, motherName, guardianWhatsApp, gender, dateOfBirth, address,
      parentStudentIds: role === "parent" ? linkedStudents.map(student => student._id) : []
    });
    res.status(201).json({ user: { id: user.id, name: user.name, username: user.username, studentId: user.studentId || "", role: user.role } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "That username or student ID is already in use" });
    console.error("Create user error:", error.message);
    res.status(500).json({ message: "Unable to create account" });
  }
});

router.patch("/:id", async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(400).json({ message: "Invalid account ID" });
  const allowed = ["name", "phone", "batch", "studentId", "guardianName", "fatherName", "motherName", "guardianWhatsApp", "gender", "dateOfBirth", "address", "parentStudentIds", "active"];
  const update = Object.fromEntries(Object.entries(req.body || {}).filter(([key]) => allowed.includes(key)));
  const user = await User.findByIdAndUpdate(req.params.id, { $set: update }, { new: true, runValidators: true }).select("name username role phone batch studentId guardianName fatherName motherName guardianWhatsApp gender dateOfBirth address parentStudentIds active");
  if (!user) return res.status(404).json({ message: "Account not found" });
  res.json({ user });
});


router.patch("/:id/password", async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(400).json({ message: "Invalid account ID" });
  const password = String(req.body?.password || "");
  if (password.length < 10) return res.status(400).json({ message: "New password must be at least 10 characters" });
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.findByIdAndUpdate(req.params.id, { $set: { passwordHash } }, { new: true }).select("name username role");
  if (!user) return res.status(404).json({ message: "Account not found" });
  res.json({ message: "Password reset successfully", user });
});

module.exports = router;
