const mongoose = require("mongoose");
const { Schema } = mongoose;

const attendanceSchema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  batch: { type: Schema.Types.ObjectId, ref: "Batch", default: null },
  date: { type: String, required: true, index: true },
  status: { type: String, enum: ["present", "absent", "late", "excused"], required: true },
  markedBy: { type: String, required: true },
  method: { type: String, enum: ["manual", "qr"], default: "manual" },
  note: { type: String, maxlength: 500, default: "" }
}, { timestamps: true });
attendanceSchema.index({ student: 1, date: 1 }, { unique: true });

const batchSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  sport: { type: String, trim: true, default: "" },
  coach: { type: Schema.Types.ObjectId, ref: "User", default: null },
  schedule: { type: String, trim: true, default: "" },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const feeSchema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  month: { type: Number, min: 1, max: 12, required: true },
  year: { type: Number, min: 2020, max: 2100, required: true },
  amount: { type: Number, min: 0, required: true },
  dueDate: { type: String, default: "" },
  status: { type: String, enum: ["unpaid", "pending", "paid", "waived"], default: "unpaid" },
  paidAt: { type: Date, default: null },
  note: { type: String, maxlength: 500, default: "" }
}, { timestamps: true });
feeSchema.index({ student: 1, month: 1, year: 1 }, { unique: true });

const paymentSchema = new Schema({
  fee: { type: Schema.Types.ObjectId, ref: "Fee", required: true, index: true },
  student: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  amount: { type: Number, min: 0, required: true },
  utr: { type: String, required: true, trim: true, maxlength: 100 },
  receiptUrl: { type: String, trim: true, default: "" },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
  reviewedBy: { type: String, default: "" },
  reviewedAt: { type: Date, default: null },
  reviewNote: { type: String, maxlength: 500, default: "" }
}, { timestamps: true });

const noticeSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  body: { type: String, required: true, maxlength: 5000 },
  audience: { type: String, enum: ["all", "student", "coach", "parent"], default: "all" },
  active: { type: Boolean, default: true },
  createdBy: { type: String, required: true }
}, { timestamps: true });

const eventSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  date: { type: String, required: true, index: true },
  time: { type: String, trim: true, default: "" },
  location: { type: String, trim: true, maxlength: 160, default: "" },
  description: { type: String, maxlength: 2000, default: "" },
  createdBy: { type: String, required: true },
  active: { type: Boolean, default: true }
}, { timestamps: true });

const assessmentSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  sport: { type: String, trim: true, default: "Athletics" },
  eventKey: { type: String, trim: true, lowercase: true, index: true, default: "" },
  metricType: { type: String, enum: ["time", "distance", "reps", "score"], default: "score" },
  unit: { type: String, trim: true, maxlength: 20, default: "points" },
  better: { type: String, enum: ["lower", "higher"], default: "higher" },
  date: { type: String, required: true, index: true },
  description: { type: String, maxlength: 2000, default: "" },
  createdBy: { type: String, required: true },
  active: { type: Boolean, default: true, index: true }
}, { timestamps: true });

const resultSchema = new Schema({
  assessment: { type: Schema.Types.ObjectId, ref: "Assessment", required: true, index: true },
  student: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  score: { type: Number, min: 0, required: true },
  maxScore: { type: Number, min: 0, required: true },
  metricValue: { type: Number, min: 0, default: null },
  rank: { type: Number, min: 1, default: null },
  note: { type: String, maxlength: 1000, default: "" },
  approved: { type: Boolean, default: false }
}, { timestamps: true });
resultSchema.index({ assessment: 1, student: 1 }, { unique: true });

const notificationSchema = new Schema({
  recipient: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  audience: { type: String, enum: ["all", "student", "coach", "parent", "admin"], default: "all" },
  title: { type: String, required: true, maxlength: 160 },
  body: { type: String, required: true, maxlength: 1000 },
  type: { type: String, enum: ["info", "fee", "payment", "attendance", "notice"], default: "info" },
  readBy: { type: [String], default: [] }
}, { timestamps: true });

const settingsSchema = new Schema({
  key: { type: String, unique: true, default: "academy" },
  academyName: { type: String, default: "Bolpur Sports Academy" },
  paymentQrUrl: { type: String, default: "" },
  upiId: { type: String, default: "" },
  monthlyGymFee: { type: Number, min: 0, default: 0 },
  feeDueDay: { type: Number, min: 1, max: 28, default: 10 },
  attendanceQrEnabled: { type: Boolean, default: true },
  updatedBy: { type: String, default: "" }
}, { timestamps: true });

const qrSessionSchema = new Schema({
  code: { type: String, unique: true, required: true },
  batch: { type: Schema.Types.ObjectId, ref: "Batch", default: null },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  createdBy: { type: String, required: true }
}, { timestamps: true });

module.exports = {
  Attendance: mongoose.models.Attendance || mongoose.model("Attendance", attendanceSchema),
  Batch: mongoose.models.Batch || mongoose.model("Batch", batchSchema),
  Fee: mongoose.models.Fee || mongoose.model("Fee", feeSchema),
  Payment: mongoose.models.Payment || mongoose.model("Payment", paymentSchema),
  Notice: mongoose.models.Notice || mongoose.model("Notice", noticeSchema),
  Event: mongoose.models.AcademyEvent || mongoose.model("AcademyEvent", eventSchema),
  Assessment: mongoose.models.Assessment || mongoose.model("Assessment", assessmentSchema),
  Result: mongoose.models.Result || mongoose.model("Result", resultSchema),
  Notification: mongoose.models.Notification || mongoose.model("Notification", notificationSchema),
  Settings: mongoose.models.AcademySettings || mongoose.model("AcademySettings", settingsSchema),
  QrSession: mongoose.models.QrSession || mongoose.model("QrSession", qrSessionSchema)
};
