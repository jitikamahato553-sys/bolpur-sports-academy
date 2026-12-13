require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const path = require("path");
const connectDatabase = require("./src/config/database");
const authRoutes = require("./src/routes/auth");
const peopleRoutes = require("./src/routes/people");
const academyRoutes = require("./src/routes/academy");

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 10000;

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(",") : false, credentials: true }));
app.use(cookieParser());
app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && req.path.startsWith("/api/") && req.get("origin")) {
    const allowed = [`${req.protocol}://${req.get("host")}`, ...(process.env.CLIENT_ORIGIN || "").split(",").filter(Boolean)];
    if (!allowed.includes(req.get("origin"))) return res.status(403).json({ message: "Cross-origin request blocked" });
  }
  next();
});
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: "draft-7", legacyHeaders: false }));

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "Bolpur Sports Academy API" }));
app.use("/api/auth", authRoutes);
app.use("/api/people", peopleRoutes);
app.use("/api/academy", academyRoutes);
app.use(express.static(path.join(__dirname, "public")));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.use((error, _req, res, _next) => {
  if (error && error.name === "MulterError") return res.status(400).json({ message: "Image upload must be 5 MB or smaller" });
  console.error("Request error:", error?.message || error);
  res.status(500).json({ message: "Something went wrong. Please try again." });
});

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error("Missing MONGODB_URI. Add it to your private environment settings before starting the app.");
    process.exit(1);
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.error("JWT_SECRET must be set and at least 32 characters long.");
    process.exit(1);
  }
  await connectDatabase();
  app.listen(PORT, () => console.log(`Bolpur Sports Academy running on port ${PORT}`));
}
start().catch((error) => {
  console.error("Startup failed:", error.message);
  process.exit(1);
});
