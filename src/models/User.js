const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 60 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ["admin", "coach", "student"], required: true },
  phone: { type: String, trim: true, default: "" },
  batch: { type: String, trim: true, default: "" },
  active: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model("User", userSchema);
