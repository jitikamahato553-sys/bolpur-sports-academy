const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 60 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["admin", "coach", "student", "parent"], required: true },
  phone: { type: String, trim: true, default: "" },
  batch: { type: String, trim: true, default: "" },
  studentId: { type: String, trim: true, default: "", index: true },
  guardianName: { type: String, trim: true, default: "" },
  fatherName: { type: String, trim: true, default: "" },
  motherName: { type: String, trim: true, default: "" },
  guardianWhatsApp: { type: String, trim: true, default: "" },
  gender: { type: String, enum: ["", "male", "female", "other"], default: "" },
  parentStudentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  dateOfBirth: { type: String, default: "" },
  address: { type: String, trim: true, default: "" },
  active: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
