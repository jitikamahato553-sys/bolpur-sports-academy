const router = require("express").Router();
const crypto = require("crypto");
const QRCode = require("qrcode");
const multer = require("multer");
const cloudinary = require("cloudinary").v2;
const mongoose = require("mongoose");
const requireAuth = require("../middleware/auth");
const User = require("../models/User");
const { Attendance, Batch, Fee, Payment, Notice, Event, Assessment, Result, Notification, Settings, QrSession } = require("../models/Academy");

router.use(requireAuth(["admin", "coach", "student", "parent"]));
const qrUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, ["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) });
const adminOnly = (req, res, next) => req.user.role === "admin" ? next() : res.status(403).json({ message: "Admin access required" });
const staffOnly = (req, res, next) => ["admin", "coach"].includes(req.user.role) ? next() : res.status(403).json({ message: "Coach or admin access required" });
const idOf = (req) => req.user.sub;
const isId = (value) => mongoose.isValidObjectId(value);
const monthYear = () => { const d = new Date(); return { month: d.getMonth() + 1, year: d.getFullYear() }; };
let resultHistoryIndexMigration;
async function ensureResultHistoryIndex() {
  if (!resultHistoryIndexMigration) {
    resultHistoryIndexMigration = Result.collection.dropIndex("assessment_1_student_1").catch((error) => {
      if (![26, 27].includes(error.code)) throw error;
    });
  }
  await resultHistoryIndexMigration;
}

const safeUser = (u) => ({ id: u.id, name: u.name, username: u.username, role: u.role, phone: u.phone, batch: u.batch, studentId: u.studentId || "", guardianName: u.guardianName || "" });

async function canViewStudent(req, studentId) {
  if (req.user.role === "admin" || req.user.role === "coach") return true;
  if (req.user.role === "student") return String(idOf(req)) === String(studentId);
  if (req.user.role === "parent") {
    const parent = await User.findById(idOf(req)).select("parentStudentIds");
    return Boolean(parent && parent.parentStudentIds.some((id) => String(id) === String(studentId)));
  }
  return false;
}
async function notifyUser(recipient, title, body, type) {
  await Notification.create({ recipient, audience: "all", title, body, type });
}

async function sendGuardianAbsenceAlert(student, date) {
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const templateName = process.env.WHATSAPP_ABSENCE_TEMPLATE || "bsa_absence_alert";
  if (!phoneId || !token) return { status: "not_configured" };
  const to = String(student.guardianWhatsApp || "").replace(/\\D/g, "");
  if (!to) return { status: "no_guardian_number" };
  try {
    const response = await fetch(`https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_API_VERSION || "v22.0"}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: templateName,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en" },
          components: [{ type: "body", parameters: [
            { type: "text", text: student.name },
            { type: "text", text: date },
            { type: "text", text: student.studentId || "Student" }
          ] }]
        }
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("WhatsApp absence alert failed:", response.status, result.error?.message || "Provider error");
      return { status: "failed" };
    }
    return { status: "sent" };
  } catch (error) {
    console.error("WhatsApp absence alert error:", error.message);
    return { status: "failed" };
  }
}

// Dashboard summary, tailored to the signed-in role.
router.get("/dashboard", async (req, res) => {
  try {
    if (req.user.role === "admin") {
      const { month, year } = monthYear();
      const [students, coaches, batches, todayAttendance, feeRows, pendingPayments, unpaidFees] = await Promise.all([
        User.countDocuments({ role: "student", active: true }),
        User.countDocuments({ role: "coach", active: true }),
        Batch.countDocuments({ active: true }),
        Attendance.countDocuments({ date: new Date().toISOString().slice(0, 10), status: "present" }),
        Fee.find({ month, year }).lean(),
        Payment.countDocuments({ status: "pending" }),
        Fee.countDocuments({ month, year, status: "unpaid" })
      ]);
      return res.json({ role: "admin", stats: { students, coaches, batches, presentToday: todayAttendance, feesCollected: feeRows.filter(f => f.status === "paid").reduce((s, f) => s + f.amount, 0), pendingPayments, unpaidFees } });
    }
    let studentIds = [];
    if (req.user.role === "student") studentIds = [idOf(req)];
    else if (req.user.role === "parent") {
      const p = await User.findById(idOf(req)).select("parentStudentIds");
      studentIds = (p?.parentStudentIds || []).map(String);
    }
    if (req.user.role === "coach") {
      const [students, batches] = await Promise.all([User.countDocuments({ role: "student", active: true }), Batch.find({ coach: idOf(req), active: true }).lean()]);
      return res.json({ role: "coach", stats: { students, batches: batches.length }, batches });
    }
    const [attendance, fees, notices, results] = await Promise.all([
      Attendance.find({ student: { $in: studentIds } }).sort({ date: -1 }).limit(10).lean(),
      Fee.find({ student: { $in: studentIds } }).sort({ year: -1, month: -1 }).limit(12).lean(),
      Notice.find({ active: true, audience: { $in: ["all", req.user.role] } }).sort({ createdAt: -1 }).limit(10).lean(),
      Result.find({ student: { $in: studentIds }, approved: true }).populate("assessment", "title date").sort({ createdAt: -1 }).limit(10).lean()
    ]);
    res.json({ role: req.user.role, studentIds, attendance, fees, notices, results });
  } catch (error) { console.error(error); res.status(500).json({ message: "Could not load dashboard" }); }
});

// Student and coach directory management.
router.get("/students", staffOnly, async (_req, res) => {
  const students = await User.find({ role: "student" }).select("name username phone batch studentId guardianName fatherName motherName guardianWhatsApp gender dateOfBirth address active createdAt").sort({ name: 1 }).limit(1000);
  res.json({ students });
});
router.get("/coaches", adminOnly, async (_req, res) => {
  const coaches = await User.find({ role: "coach" }).select("name username phone active createdAt").sort({ name: 1 });
  res.json({ coaches });
});
router.patch("/students/:id", adminOnly, async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid student ID" });
  const allowed = ["name", "phone", "batch", "studentId", "guardianName", "fatherName", "motherName", "guardianWhatsApp", "gender", "dateOfBirth", "address", "active"];
  const update = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => allowed.includes(k)));
  const student = await User.findOneAndUpdate({ _id: req.params.id, role: "student" }, { $set: update }, { new: true, runValidators: true }).select("name username phone batch studentId guardianName fatherName motherName guardianWhatsApp gender dateOfBirth address active");
  if (!student) return res.status(404).json({ message: "Student not found" });
  res.json({ student });
});

// Batches.
router.get("/batches", async (_req, res) => {
  const batches = await Batch.find({ active: true }).populate("coach", "name").sort({ name: 1 }).lean();
  res.json({ batches });
});
router.post("/batches", adminOnly, async (req, res) => {
  const { name, sport = "", coach = null, schedule = "" } = req.body || {};
  if (!String(name || "").trim()) return res.status(400).json({ message: "Batch name is required" });
  if (coach && !isId(coach)) return res.status(400).json({ message: "Invalid coach ID" });
  const batch = await Batch.create({ name, sport, coach, schedule });
  res.status(201).json({ batch });
});
router.patch("/batches/:id", adminOnly, async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid batch ID" });
  const allowed = ["name", "sport", "coach", "schedule", "active"];
  const update = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => allowed.includes(k)));
  const batch = await Batch.findByIdAndUpdate(req.params.id, { $set: update }, { new: true, runValidators: true }).populate("coach", "name");
  if (!batch) return res.status(404).json({ message: "Batch not found" });
  res.json({ batch });
});

// Attendance history for a signed-in student or their linked parent.
router.get("/attendance/history", async (req, res) => {
  let studentIds = [];
  if (req.user.role === "student") studentIds = [idOf(req)];
  else if (req.user.role === "parent") {
    const parent = await User.findById(idOf(req)).select("parentStudentIds");
    studentIds = (parent?.parentStudentIds || []).map(String);
  } else {
    return res.status(403).json({ message: "Attendance history is available from the student or parent portal" });
  }
  const rows = await Attendance.find({ student: { $in: studentIds } })
    .populate("student", "name studentId")
    .sort({ date: -1 })
    .limit(3000)
    .lean();
  res.json({ attendance: rows });
});

// Attendance: manual register and QR sessions.
router.get("/attendance", staffOnly, async (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const filter = { date };
  if (req.query.batch && isId(req.query.batch)) filter.batch = req.query.batch;
  const rows = await Attendance.find(filter).populate("student", "name studentId phone batch").sort({ createdAt: -1 }).lean();
  res.json({ attendance: rows });
});
router.post("/attendance", staffOnly, async (req, res) => {
  const { studentId, date = new Date().toISOString().slice(0, 10), status = "present", batch = null, note = "" } = req.body || {};
  if (!isId(studentId) || !["present", "absent", "late", "excused"].includes(status)) return res.status(400).json({ message: "Valid student and attendance status are required" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ message: "Date must be YYYY-MM-DD" });
  const student = await User.findOne({ _id: studentId, role: "student" });
  if (!student) return res.status(404).json({ message: "Student not found" });
  const previous = await Attendance.findOne({ student: studentId, date }).select("status").lean();
  const row = await Attendance.findOneAndUpdate({ student: studentId, date }, { $set: { status, batch: batch && isId(batch) ? batch : null, note, markedBy: idOf(req), method: "manual" } }, { upsert: true, new: true, runValidators: true });
  await notifyUser(studentId, "Attendance updated", `Your attendance for ${date} is marked ${status}.`, "attendance");
  const guardians = await User.find({ role: "parent", parentStudentIds: studentId }).select("_id");
  await Promise.all(guardians.map(parent => notifyUser(parent._id, "Child attendance updated", `Attendance for your child on ${date} is marked ${status}.`, "attendance")));
  let guardianAlert = { status: "not_needed" };
  if (status === "absent" && previous?.status !== "absent") guardianAlert = await sendGuardianAbsenceAlert(student, date);
  res.json({ attendance: row, guardianAlert });
});
router.post("/attendance/qr-session", staffOnly, async (req, res) => {
  const settings = await Settings.findOne({ key: "academy" }).lean();
  if (settings?.attendanceQrEnabled === false) return res.status(403).json({ message: "QR attendance is disabled in academy settings" });
  const code = crypto.randomBytes(18).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  const session = await QrSession.create({ code, batch: req.body?.batch && isId(req.body.batch) ? req.body.batch : null, expiresAt, createdBy: idOf(req) });
  const origin = process.env.PUBLIC_APP_URL || process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get("host")}`;
  const cleanOrigin = origin.endsWith("/") ? origin.slice(0, -1) : origin;
  const checkinUrl = `${cleanOrigin}/?attendance=${code}`;
  const qrDataUrl = await QRCode.toDataURL(checkinUrl || `BSA-ATTENDANCE:${code}`);
  res.status(201).json({ code, expiresAt, qrDataUrl, checkinUrl: checkinUrl || null });
});
router.post("/attendance/qr-checkin", async (req, res) => {
  if (!["student", "parent"].includes(req.user.role)) return res.status(403).json({ message: "Only student or parent accounts can check in" });
  const { code, studentId } = req.body || {};
  const session = await QrSession.findOne({ code, expiresAt: { $gt: new Date() } });
  if (!session) return res.status(400).json({ message: "This attendance QR has expired or is invalid" });
  let target = idOf(req);
  if (req.user.role === "parent") {
    if (!studentId || !await canViewStudent(req, studentId)) return res.status(403).json({ message: "Choose a linked student" });
    target = studentId;
  }
  const student = await User.findOne({ _id: target, role: "student", active: true });
  if (!student) return res.status(403).json({ message: "Student account required" });
  const date = new Date().toISOString().slice(0, 10);
  const existing = await Attendance.findOne({ student: target, date }).select("_id").lean();
  if (existing) return res.status(409).json({ message: "Attendance is already marked for this student today." });
  let row;
  try {
    row = await Attendance.create({ student: target, date, status: "present", batch: session.batch, markedBy: "qr", method: "qr" });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "Attendance is already marked for this student today." });
    throw error;
  }
  await notifyUser(target, "QR attendance recorded", `Your attendance for ${date} was recorded by QR scan.`, "attendance");
  const guardians = await User.find({ role: "parent", parentStudentIds: target }).select("_id");
  await Promise.all(guardians.map(parent => notifyUser(parent._id, "Child checked in", `Your child checked in at Bolpur Sports Academy on ${date}.`, "attendance")));
  res.status(201).json({ attendance: row, message: "Attendance recorded successfully." });
});

// Monthly fees and UPI/QR payment verification.
router.get("/fees", async (req, res) => {
  let filter = {};
  if (req.user.role === "student") filter.student = idOf(req);
  if (req.user.role === "parent") {
    const p = await User.findById(idOf(req)).select("parentStudentIds");
    filter.student = { $in: p?.parentStudentIds || [] };
  }
  if (req.query.month) filter.month = Number(req.query.month);
  if (req.query.year) filter.year = Number(req.query.year);
  const fees = await Fee.find(filter).populate("student", "name studentId phone").sort({ year: -1, month: -1 }).limit(1000).lean();
  res.json({ fees });
});
router.post("/fees/generate-month", adminOnly, async (req, res) => {
  const { month, year, amount, dueDate = "" } = req.body || {};
  if (!Number.isInteger(Number(month)) || Number(month) < 1 || Number(month) > 12 || !Number.isInteger(Number(year)) || Number(year) < 2020 || Number(amount) < 0) return res.status(400).json({ message: "Valid month, year and fee amount are required" });
  const students = await User.find({ role: "student", active: true }).select("_id");
  let created = 0;
  for (const student of students) {
    try { await Fee.create({ student: student._id, month: Number(month), year: Number(year), amount: Number(amount), dueDate }); created++; }
    catch (error) { if (error.code !== 11000) throw error; }
  }
  await Notification.create({ audience: "student", title: "Monthly fee generated", body: `Monthly fee for ${month}/${year} is now available. Please check your fee section.`, type: "fee" });
  await Notification.create({ audience: "parent", title: "Monthly fee generated", body: `Monthly fee for ${month}/${year} is now available for your linked child. Please check the fee section.`, type: "fee" });
  res.json({ created, totalStudents: students.length });
});
router.post("/fees", adminOnly, async (req, res) => {
  const { studentId, month, year, amount, dueDate = "" } = req.body || {};
  if (!isId(studentId) || !Number.isInteger(Number(month)) || !Number.isInteger(Number(year)) || Number(amount) < 0) return res.status(400).json({ message: "Student, month, year and amount are required" });
  const fee = await Fee.create({ student: studentId, month: Number(month), year: Number(year), amount: Number(amount), dueDate });
  res.status(201).json({ fee });
});
router.post("/payments", async (req, res) => {
  if (!["student", "parent"].includes(req.user.role)) return res.status(403).json({ message: "Only student or parent accounts can submit payment" });
  const { feeId, utr, receiptUrl = "", studentId } = req.body || {};
  if (!isId(feeId) || !String(utr || "").trim()) return res.status(400).json({ message: "Fee and UTR/transaction reference are required" });
  const fee = await Fee.findById(feeId);
  if (!fee || !await canViewStudent(req, fee.student)) return res.status(404).json({ message: "Fee not found for your account" });
  const reservedFee = await Fee.findOneAndUpdate({ _id: feeId, status: "unpaid" }, { $set: { status: "pending" } }, { new: true });
  if (!reservedFee) return res.status(409).json({ message: "This fee is already paid or has a payment awaiting review" });
  let payment;
  try {
    payment = await Payment.create({ fee: feeId, student: fee.student, amount: fee.amount, utr, receiptUrl });
  } catch (error) {
    await Fee.updateOne({ _id: feeId, status: "pending" }, { $set: { status: "unpaid" } });
    throw error;
  }
  await Notification.create({ audience: "admin", title: "Payment submitted", body: `A payment of ₹${fee.amount} has been submitted for verification.`, type: "payment" });
  res.status(201).json({ payment: { id: payment.id, status: payment.status, amount: payment.amount } });
});
router.get("/payments", adminOnly, async (_req, res) => {
  const payments = await Payment.find().populate("student", "name studentId phone").populate("fee", "month year amount status").sort({ createdAt: -1 }).limit(500).lean();
  res.json({ payments });
});
router.patch("/payments/:id/review", adminOnly, async (req, res) => {
  if (!isId(req.params.id) || !["approved", "rejected"].includes(req.body?.status)) return res.status(400).json({ message: "Valid payment and review status required" });
  const payment = await Payment.findOneAndUpdate({ _id: req.params.id, status: "pending" }, { $set: { status: req.body.status, reviewedBy: idOf(req), reviewedAt: new Date(), reviewNote: String(req.body.note || "").slice(0, 500) } }, { new: true });
  if (!payment) return res.status(404).json({ message: "Pending payment not found or already reviewed" });
  const fee = await Fee.findById(payment.fee);
  if (fee) {
    fee.status = payment.status === "approved" ? "paid" : "unpaid";
    fee.paidAt = payment.status === "approved" ? new Date() : null;
    await fee.save();
  }
  await notifyUser(payment.student, payment.status === "approved" ? "Payment approved" : "Payment needs attention", payment.status === "approved" ? "Your fee payment has been verified and marked PAID." : `Your payment was not approved. ${payment.reviewNote}`, "payment");
  const guardians = await User.find({ role: "parent", parentStudentIds: payment.student }).select("_id");
  await Promise.all(guardians.map(parent => notifyUser(parent._id, payment.status === "approved" ? "Child fee paid" : "Child payment needs attention", payment.status === "approved" ? "Your child monthly fee payment was verified and marked PAID." : `Your child payment was not approved. ${payment.reviewNote}`, "payment")));
  if (payment.status === "approved") { const student = await User.findById(payment.student).select("name studentId"); await Notification.create({ audience: "admin", title: "Monthly fee marked PAID", body: `${student?.name || "A student"} (${student?.studentId || "Student"}) paid ₹${payment.amount} for the monthly fee.`, type: "payment" }); }
  res.json({ payment, fee });
});

// Payment QR and academy settings.
router.get("/settings", async (_req, res) => {
  const settings = await Settings.findOne({ key: "academy" }).lean() || {};
  res.json({ settings: { academyName: settings.academyName || "Bolpur Sports Academy", paymentQrUrl: settings.paymentQrUrl || "", upiId: settings.upiId || "", monthlyGymFee: settings.monthlyGymFee || 0, feeDueDay: settings.feeDueDay || 10, attendanceQrEnabled: settings.attendanceQrEnabled !== false } });
});
router.put("/settings", adminOnly, async (req, res) => {
  const allowed = ["academyName", "paymentQrUrl", "upiId", "monthlyGymFee", "feeDueDay", "attendanceQrEnabled"];
  const update = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => allowed.includes(k)));
  if (update.paymentQrUrl && !/^https:\/\//i.test(update.paymentQrUrl)) return res.status(400).json({ message: "QR image must use a secure https URL" });
  const settings = await Settings.findOneAndUpdate({ key: "academy" }, { $set: { ...update, updatedBy: idOf(req) } }, { upsert: true, new: true, runValidators: true });
  res.json({ settings });
});

// Notices, tests/assessments, results and rankings.
router.get("/notices", async (req, res) => {
  const notices = await Notice.find({ active: true, audience: { $in: ["all", req.user.role] } }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ notices });
});
router.post("/notices", adminOnly, async (req, res) => {
  const { title, body, audience = "all" } = req.body || {};
  if (!String(title || "").trim() || !String(body || "").trim()) return res.status(400).json({ message: "Notice title and message are required" });
  const notice = await Notice.create({ title, body, audience, createdBy: idOf(req) });
  await Notification.create({ audience, title: `New notice: ${title}`, body: String(body).slice(0, 900), type: "notice" });
  res.status(201).json({ notice });
});
// Academy events and programs.
router.get("/events", async (_req, res) => {
  const events = await Event.find({ active: true }).sort({ date: 1, createdAt: -1 }).limit(500).lean();
  res.json({ events });
});
router.post("/events", adminOnly, async (req, res) => {
  const { title, date, time = "", location = "", description = "" } = req.body || {};
  if (!String(title || "").trim() || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) {
    return res.status(400).json({ message: "Event name and a valid date are required" });
  }
  const event = await Event.create({ title: String(title).trim(), date, time, location, description, createdBy: idOf(req) });
  await Notification.create({ audience: "all", title: "New academy event", body: `${event.title} — ${event.date}${event.time ? " at " + event.time : ""}. ${event.location || ""}`, type: "info" });
  res.status(201).json({ event });
});
// Soft-delete only the selected calendar event; existing results/history are untouched.
router.delete("/events/:id", adminOnly, async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid event ID" });
  const event = await Event.findOneAndUpdate({ _id: req.params.id, active: true }, { $set: { active: false } }, { new: true });
  if (!event) return res.status(404).json({ message: "Event not found or already deleted" });
  res.json({ success: true, eventId: event.id });
});
router.get("/assessments", async (_req, res) => {
  const assessments = await Assessment.find({ active: { $ne: false } }).sort({ date: -1, createdAt: -1 }).limit(500).lean();
  res.json({ assessments });
});
router.post("/assessments", adminOnly, async (req, res) => {
  const { title, sport = "Athletics", eventKey = "", metricType = "score", unit = "points", better = "higher", date, description = "" } = req.body || {};
  if (!String(title || "").trim() || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return res.status(400).json({ message: "Event name and valid date are required" });
  if (!["time", "distance", "reps", "score"].includes(metricType) || !["lower", "higher"].includes(better)) return res.status(400).json({ message: "Choose a valid performance measurement" });
  const assessment = await Assessment.create({ title: String(title).trim(), sport, eventKey: String(eventKey || title).trim().toLowerCase(), metricType, unit, better, date, description, createdBy: idOf(req) });
  res.status(201).json({ assessment });
});
// Hide only the selected test from the active event list. Its saved performance history remains.
router.delete("/assessments/:id", adminOnly, async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid test ID" });
  const assessment = await Assessment.findOneAndUpdate({ _id: req.params.id, active: { $ne: false } }, { $set: { active: false } }, { new: true });
  if (!assessment) return res.status(404).json({ message: "Test not found or already deleted" });
  res.json({ success: true, assessmentId: assessment.id });
});
// Students may submit a performance only for their own account and an active event published by staff.
router.post("/results/self", async (req, res) => {
  if (req.user.role !== "student") return res.status(403).json({ message: "Student account required" });
  const { assessmentId, metricValue } = req.body || {};
  if (!isId(assessmentId)) return res.status(400).json({ message: "Choose an available event" });
  const assessment = await Assessment.findOne({ _id: assessmentId, active: { $ne: false } }).lean();
  if (!assessment) return res.status(404).json({ message: "This event is not currently available" });
  const value = Number(metricValue);
  if (!Number.isFinite(value) || value < 0 || value > 1000000) return res.status(400).json({ message: "Enter a valid performance value" });
  const existingSubmission = await Result.findOne({ assessment: assessmentId, student: idOf(req) }).select("_id").lean();
  if (existingSubmission) return res.status(409).json({ message: "You have already submitted your performance for this event. Only one submission is allowed." });
  await ensureResultHistoryIndex();
  const result = await Result.create({
    assessment: assessmentId,
    student: idOf(req),
    score: value,
    maxScore: assessment.metricType === "score" ? 100 : Math.max(value, 1),
    metricValue: value,
    note: "Submitted by student",
    approved: true
  });
  await notifyUser(idOf(req), "Performance submitted", `Your ${assessment.title} result has been added to the leaderboard.`, "info");
  res.status(201).json({ result, pendingApproval: false });
});

router.post("/results", staffOnly, async (req, res) => {
  const { assessmentId, studentId, score, maxScore, metricValue, rank = null, note = "" } = req.body || {};
  if (!isId(assessmentId) || !isId(studentId)) return res.status(400).json({ message: "Choose a valid event and student" });
  const assessment = await Assessment.findOne({ _id: assessmentId, active: { $ne: false } }).lean();
  if (!assessment) return res.status(404).json({ message: "Active event/test not found" });
  const value = metricValue === undefined || metricValue === "" ? Number(score) : Number(metricValue);
  if (!Number.isFinite(value) || value < 0) return res.status(400).json({ message: "Enter a valid performance value" });
  const maximum = Number(maxScore || 100);
  if (assessment.metricType === "score" && (!Number.isFinite(maximum) || maximum <= 0 || value > maximum)) return res.status(400).json({ message: "Score must be within the maximum score" });
  await ensureResultHistoryIndex();
  const result = await Result.create({
    assessment: assessmentId,
    student: studentId,
    score: value,
    maxScore: assessment.metricType === "score" ? maximum : Math.max(value, 1),
    metricValue: value,
    rank: rank ? Number(rank) : null,
    note,
    approved: req.user.role === "admin"
  });
  await notifyUser(studentId, "Performance updated", `Your ${assessment.title} performance has been saved.`, "info");
  res.json({ result });
});
router.get("/leaderboard", async (req, res) => {
  if (req.user.role !== "admin" && req.user.role !== "coach") return res.status(403).json({ message: "Leaderboard is available to academy staff only" });
  const rows = await Result.aggregate([
    { $match: { approved: true } },
    { $addFields: { percentage: { $multiply: [{ $divide: ["$score", "$maxScore"] }, 100] } } },
    { $group: { _id: "$student", averagePercent: { $avg: "$percentage" }, tests: { $sum: 1 } } },
    { $sort: { averagePercent: -1, tests: -1 } },
    { $limit: 10 },
    { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "student" } },
    { $unwind: "$student" },
    { $project: { _id: 0, studentId: "$student.studentId", name: "$student.name", averagePercent: { $round: ["$averagePercent", 1] }, tests: 1 } }
  ]);
  res.json({ leaderboard: rows.map((row, index) => ({ rank: index + 1, ...row })) });
});
router.get("/results", async (req, res) => {
  let filter = req.user.role === "admin" || req.user.role === "coach" ? {} : { student: idOf(req) };
  if (req.user.role === "parent") {
    const p = await User.findById(idOf(req)).select("parentStudentIds");
    filter = { student: { $in: p?.parentStudentIds || [] } };
  }
  if (req.query.assessment && isId(req.query.assessment)) filter.assessment = req.query.assessment;
  const results = await Result.find(filter).populate("student", "name studentId").populate("assessment", "title date eventKey metricType unit better").sort({ createdAt: 1 }).limit(2000).lean();
  res.json({ results });
});
router.get("/event-rankings", async (_req, res) => {
  const rows = await Result.find({ approved: true })
    .populate("student", "name studentId")
    .populate("assessment", "title date eventKey metricType unit better")
    .sort({ createdAt: 1 })
    .limit(5000)
    .lean();
  const groups = new Map();
  for (const row of rows) {
    if (!row.student || !row.assessment) continue;
    const a = row.assessment;
    const eventKey = a.eventKey || String(a.title || "other").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const metricType = a.metricType || "score";
    const unit = a.unit || (metricType === "time" ? "sec" : metricType === "distance" ? "m" : metricType === "reps" ? "reps" : "points");
    const value = Number(row.metricValue ?? row.score);
    if (!Number.isFinite(value)) continue;
    if (!groups.has(eventKey)) groups.set(eventKey, { eventKey, title: a.title, metricType, unit, better: a.better || (metricType === "time" ? "lower" : "higher"), students: new Map() });
    const group = groups.get(eventKey);
    const studentKey = String(row.student._id);
    const previous = group.students.get(studentKey);
    const isBetter = !previous || (group.better === "lower" ? value < previous.value : value > previous.value);
    if (isBetter) group.students.set(studentKey, { value, name: row.student.name, studentId: row.student.studentId || "", date: a.date, attempts: (previous?.attempts || 0) + 1 });
    else if (previous) previous.attempts += 1;
  }
  const rankings = [...groups.values()].map(group => {
    const students = [...group.students.values()].sort((a, b) => group.better === "lower" ? a.value - b.value : b.value - a.value).slice(0, 10);
    return { eventKey: group.eventKey, title: group.title, metricType: group.metricType, unit: group.unit, leaderboard: students.map((student, index) => ({ rank: index + 1, ...student })) };
  }).sort((a, b) => a.title.localeCompare(b.title));
  res.json({ rankings });
});
router.patch("/results/:id/approve", adminOnly, async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid result ID" });
  const result = await Result.findByIdAndUpdate(req.params.id, { $set: { approved: true } }, { new: true });
  if (!result) return res.status(404).json({ message: "Result not found" });
  res.json({ result });
});

// In-app notifications, including fee/payment events.
router.get("/notifications", async (req, res) => {
  const clauses = [{ recipient: null, audience: { $in: ["all", req.user.role] } }];
  if (isId(idOf(req))) clauses.unshift({ recipient: idOf(req) });
  const rows = await Notification.find({ $or: clauses }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ notifications: rows });
});
router.post("/notifications/:id/read", async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).json({ message: "Invalid notification ID" });
  const clauses = [{ recipient: null, audience: { $in: ["all", req.user.role] } }];
  if (isId(idOf(req))) clauses.unshift({ recipient: idOf(req) });
  const row = await Notification.findOne({ _id: req.params.id, $or: clauses });
  if (!row) return res.status(404).json({ message: "Notification not found" });
  const readerId = String(idOf(req));
  if (!row.readBy.includes(readerId)) row.readBy.push(readerId);
  await row.save();
  res.json({ ok: true });
});

router.get("/me", async (req, res) => {
  if (req.user.role === "admin") return res.json({ user: { id: idOf(req), name: req.user.name || "Academy Admin", username: "admin", role: "admin", phone: "", batch: "", studentId: "" } });
  const user = await User.findById(idOf(req)).select("name username role phone batch studentId guardianName parentStudentIds");
  if (!user) return res.status(404).json({ message: "Profile not found" });
  if (req.user.role !== "parent") return res.json({ user: safeUser(user) });
  const children = await User.find({ _id: { $in: user.parentStudentIds || [] }, role: "student" }).select("name studentId batch");
  res.json({ user: safeUser(user), children });
});


router.post("/settings/payment-qr", adminOnly, qrUpload.single("image"), async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "Choose a PNG, JPG or WEBP QR image (maximum 5 MB)" });
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    return res.status(503).json({ message: "QR image upload is not configured. Add private Cloudinary settings first." });
  }
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
  try {
    const uploaded = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({ folder: "bolpur-sports-academy/payment-qr", resource_type: "image" }, (error, result) => error ? reject(error) : resolve(result));
      stream.end(req.file.buffer);
    });
    const settings = await Settings.findOneAndUpdate({ key: "academy" }, { $set: { paymentQrUrl: uploaded.secure_url, updatedBy: idOf(req) } }, { upsert: true, new: true });
    res.json({ paymentQrUrl: settings.paymentQrUrl });
  } catch (error) {
    console.error("QR upload error:", error.message);
    res.status(500).json({ message: "QR image upload failed" });
  }
});

router.get("/reports/summary", adminOnly, async (req, res) => {
  const from = String(req.query.from || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
  const to = String(req.query.to || new Date().toISOString().slice(0, 10));
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(from) || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(to) || from > to) return res.status(400).json({ message: "Choose a valid date range" });
  const fromPeriod = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7));
  const toPeriod = Number(to.slice(0, 4)) * 12 + Number(to.slice(5, 7));
  const [attendance, fees, payments, students, assessments] = await Promise.all([
    Attendance.aggregate([{ $match: { date: { $gte: from, $lte: to } } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Fee.aggregate([{ $match: { $expr: { $and: [
      { $gte: [{ $add: [{ $multiply: ["$year", 12] }, "$month"] }, fromPeriod] },
      { $lte: [{ $add: [{ $multiply: ["$year", 12] }, "$month"] }, toPeriod] }
    ] } } }, { $group: { _id: "$status", total: { $sum: "$amount" }, count: { $sum: 1 } } }]),
    Payment.aggregate([{ $match: { createdAt: { $gte: new Date(from), $lte: new Date(to + "T23:59:59.999Z") } } }, { $group: { _id: "$status", total: { $sum: "$amount" }, count: { $sum: 1 } } }]),
    User.countDocuments({ role: "student", active: true }),
    Assessment.find({ date: { $gte: from, $lte: to } }).select("_id").lean()
  ]);
  const performance = assessments.length ? await Result.find({ assessment: { $in: assessments.map(a => a._id) } })
    .populate("student", "name studentId")
    .populate("assessment", "title date metricType unit better")
    .sort({ createdAt: 1 }).limit(3000).lean() : [];
  res.json({ from, to, activeStudents: students, attendance, fees, payments, performance });
});


router.get("/backup/export", adminOnly, async (_req, res) => {
  try {
    const [users, attendance, batches, fees, payments, notices, events, assessments, results, notifications, settings] = await Promise.all([
      User.find().select("-passwordHash").lean(), Attendance.find().lean(), Batch.find().lean(),
      Fee.find().lean(), Payment.find().lean(), Notice.find().lean(), Event.find().lean(), Assessment.find().lean(),
      Result.find().lean(), Notification.find().lean(), Settings.find().lean()
    ]);
    res.setHeader("Content-Disposition", `attachment; filename="bolpur-academy-backup-${new Date().toISOString().slice(0,10)}.json"`);
    res.json({ exportedAt: new Date().toISOString(), warning: "User password hashes are intentionally excluded. Keep this backup private.", collections: { users, attendance, batches, fees, payments, notices, events, assessments, results, notifications, settings } });
  } catch (error) {
    console.error("Backup export error:", error.message);
    res.status(500).json({ message: "Could not create academy backup" });
  }
});

module.exports = router;
