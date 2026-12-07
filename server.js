require("dotenv").config();

const express = require("express");
const session = require("express-session");
const SQLiteStoreFactory = require("connect-sqlite3");
const Database = require("better-sqlite3");
const helmet = require("helmet");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const SQLiteStore = SQLiteStoreFactory(session);

const PORT = Number(process.env.PORT || 3000);
const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;
const DATA_DIR = path.resolve(process.env.DATA_DIR || "./data");

if (!ADMIN_USERNAME || !ADMIN_PASSWORD || !SESSION_SECRET) {
  console.error("Missing ADMIN_USERNAME, ADMIN_PASSWORD, or SESSION_SECRET in .env");
  process.exit(1);
}
if (ADMIN_PASSWORD.length < 14) {
  console.error("ADMIN_PASSWORD must be at least 14 characters long.");
  process.exit(1);
}
if (SESSION_SECRET.length < 32) {
  console.error("SESSION_SECRET must be at least 32 characters long.");
  process.exit(1);
}

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, "questions.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY,
    question TEXT NOT NULL
  );
`);

app.disable("x-powered-by");
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === "production" ? [] : null
    }
  },
  referrerPolicy: { policy: "no-referrer" }
}));

// Intentionally do not install request logging or analytics middleware.
// The public submission route does not create a session or store sender metadata.
app.use(express.urlencoded({ extended: false, limit: "4kb" }));
app.use(express.json({ limit: "4kb" }));

const sessionStore = new SQLiteStore({
  db: "sessions.sqlite",
  dir: DATA_DIR,
  table: "sessions"
});

app.use("/api/admin", session({
  name: "aq_admin_session",
  secret: SESSION_SECRET,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 2 * 60 * 60 * 1000
  }
}));

const publicDir = path.join(__dirname, "public");

function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin === true) return next();
  return res.status(401).json({ error: "Please log in again." });
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function requireSameOrigin(req, res, next) {
  const origin = req.get("origin");
  if (!origin) return res.status(403).json({ error: "Request blocked." });
  try {
    const originHost = new URL(origin).host;
    if (originHost !== req.get("host")) {
      return res.status(403).json({ error: "Request blocked." });
    }
  } catch {
    return res.status(403).json({ error: "Request blocked." });
  }
  next();
}

app.get("/", (req, res) => res.sendFile(path.join(publicDir, "index.html")));
app.get("/styles.css", (req, res) => res.sendFile(path.join(publicDir, "styles.css")));
app.get("/app.js", (req, res) => res.sendFile(path.join(publicDir, "app.js")));

app.post("/api/questions", requireSameOrigin, (req, res) => {
  // Honeypot: normal visitors never see or fill this field.
  if (typeof req.body.website === "string" && req.body.website.trim()) {
    return res.json({ ok: true });
  }

  const question = typeof req.body.question === "string" ? req.body.question.trim() : "";
  if (!question) return res.status(400).json({ error: "Please type a question first." });
  if (question.length > 1000) {
    return res.status(400).json({ error: "Please keep your question under 1,000 characters." });
  }

  // Store only a random internal ID and the question. No name, email, IP, device,
  // location, user agent, or submission timestamp is saved in this table.
  db.prepare("INSERT INTO questions (id, question) VALUES (?, ?)")
    .run(crypto.randomUUID(), question);

  res.json({ ok: true });
});

app.get("/admin", (req, res) => res.sendFile(path.join(publicDir, "admin.html")));
app.get("/admin.css", (req, res) => res.sendFile(path.join(publicDir, "admin.css")));
app.get("/admin.js", (req, res) => res.sendFile(path.join(publicDir, "admin.js")));

app.get("/api/admin/status", (req, res) => {
  res.json({ loggedIn: !!(req.session && req.session.isAdmin) });
});

app.post("/api/admin/login", requireSameOrigin, (req, res) => {
  const username = typeof req.body.username === "string" ? req.body.username : "";
  const password = typeof req.body.password === "string" ? req.body.password : "";

  const usernameOk = safeEqual(username, ADMIN_USERNAME);
  const passwordOk = safeEqual(password, ADMIN_PASSWORD);
  if (!usernameOk || !passwordOk) {
    return res.status(401).json({ error: "Incorrect username or password." });
  }

  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: "Could not start a secure session." });
    req.session.isAdmin = true;
    req.session.save((saveErr) => {
      if (saveErr) return res.status(500).json({ error: "Could not save your session." });
      res.json({ ok: true });
    });
  });
});

app.post("/api/admin/logout", requireAdmin, requireSameOrigin, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("aq_admin_session", {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production"
    });
    res.json({ ok: true });
  });
});

app.get("/api/admin/questions", requireAdmin, (req, res) => {
  const rows = db.prepare("SELECT id, question FROM questions ORDER BY rowid DESC").all();
  res.json({ questions: rows });
});

app.delete("/api/admin/questions/:id", requireAdmin, requireSameOrigin, (req, res) => {
  const result = db.prepare("DELETE FROM questions WHERE id = ?").run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: "Question not found." });
  res.json({ ok: true });
});

app.use((req, res) => res.status(404).send("Page not found."));

app.listen(PORT, () => {
  console.log(`Anonymous question website running at http://localhost:${PORT}`);
  console.log(`Private admin dashboard: http://localhost:${PORT}/admin`);
});
