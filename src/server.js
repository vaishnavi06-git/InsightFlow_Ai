require("dotenv").config();

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const session = require("express-session");
const multer = require("multer");
const db = require("./db");
const { extractDocument, extractImageText } = require("./services/extractors");
const {
  analyze,
  answerQuestion,
  combineInsights,
  getChatSuggestions,
  buildContextSummary,
} = require("./services/ai");
const { generateReport } = require("./services/report");

const app = express();
const root = path.join(__dirname, "..");
const uploadDir = path.join(root, "storage", "uploads");
const reportDir = path.join(root, "storage", "reports");
fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(reportDir, { recursive: true });

app.set("view engine", "ejs");
app.set("views", path.join(root, "views"));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(root, "public")));
app.use(
  session({
    secret:
      process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: true,
    cookie: { httpOnly: true, sameSite: "lax", maxAge: 24 * 60 * 60 * 1000 },
  }),
);

app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.message = req.session.message;
  res.locals.user = req.session.user || null;
  delete req.session.message;
  next();
});

function googleCallbackUrl(req) {
  return (
    process.env.GOOGLE_CALLBACK_URL ||
    `${req.protocol}://${req.get("host")}/auth/google/callback`
  );
}

app.get("/login", (req, res) => {
  res.render("login", {
    title: "Sign in",
    googleReady: Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
    ),
  });
});

app.get("/auth/google", (req, res) => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    req.session.message = {
      type: "warning",
      text: "Google sign-in needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your .env file.",
    };
    return res.redirect("/login");
  }

  const state = crypto.randomBytes(24).toString("hex");
  req.session.googleOAuthState = state;
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: googleCallbackUrl(req),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

app.get("/auth/google/callback", async (req, res) => {
  try {
    if (
      !req.query.code ||
      !req.query.state ||
      req.query.state !== req.session.googleOAuthState
    ) {
      throw new Error("Google sign-in could not be verified.");
    }
    delete req.session.googleOAuthState;

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: String(req.query.code),
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: googleCallbackUrl(req),
        grant_type: "authorization_code",
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!tokenResponse.ok) {
      throw new Error("Google did not accept the sign-in request.");
    }
    const tokens = await tokenResponse.json();
    const profileResponse = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
        signal: AbortSignal.timeout(20000),
      },
    );
    if (!profileResponse.ok) {
      throw new Error("Google profile could not be loaded.");
    }
    const profile = await profileResponse.json();
    req.session.user = {
      id: profile.sub,
      name: profile.name,
      email: profile.email,
      picture: profile.picture,
    };
    //no welcome message for now, just redirect to home
    res.redirect("/");
  } catch (error) {
    console.error("Google sign-in failed:", error.message);
    req.session.message = { type: "danger", text: error.message };
    res.redirect("/login");
  }
});

app.post("/logout", (req, res) => {
  delete req.session.user;
  res.redirect("/");
});

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (_req, file, callback) => {
    callback(
      null,
      `${Date.now()}-${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`,
    );
  },
});

function uploader(extensions) {
  return multer({
    storage,
    limits: {
      fileSize: Number(process.env.MAX_FILE_SIZE_MB || 10) * 1024 * 1024,
    },
    fileFilter: (_req, file, callback) => {
      const valid = extensions.includes(
        path.extname(file.originalname).toLowerCase(),
      );
      callback(
        valid
          ? null
          : new Error(`Allowed file types: ${extensions.join(", ")}`),
        valid,
      );
    },
  }).single("file");
}

function runUpload(handler) {
  return (req, res, next) => {
    handler(req, res, (error) => {
      if (error) {
        req.session.message = {
          type: "danger",
          text: error.message,
        };

        return res.redirect(
          req.path.includes("dashboard") ? "/dashboard" : "/documents",
        );
      }

      res.locals.uploadReady = true;

      next();
    });
  };
}

app.get("/", (_req, res) => res.render("home", { title: "InsightFlow AI" }));
app.get("/documents", (_req, res) =>
  res.render("upload", {
    title: "Document Intelligence",
    kind: "document",
    accept: ".pdf,.docx,.txt",
  }),
);
app.get("/dashboard", (_req, res) =>
  res.render("upload", {
    title: "Dashboard Intelligence",
    kind: "dashboard",
    accept: ".png,.jpg,.jpeg",
  }),
);

app.post(
  "/documents",
  runUpload(uploader([".pdf", ".docx", ".txt"])),
  async (req, res, next) => {
    if (!res.locals.uploadReady) return;
    try {
      const text = await extractDocument(req.file);

      if (!text.trim()) {
        throw new Error("No readable text was found in the document.");
      }

      const analysis = await analyze(text, "document");

      const id = db.createUpload({
        sessionId: req.sessionID,
        kind: "document",
        originalName: req.file.originalname,
        storedPath: req.file.path,
        mimeType: req.file.mimetype,
        extractedText: text,
        analysis,
      });

      res.redirect(`/results/${id}`);
    } catch (error) {
      console.error(error);
      next(error);
    }
  },
);

app.post(
  "/dashboard",
  runUpload(uploader([".png", ".jpg", ".jpeg"])),
  async (req, res, next) => {
    if (!res.locals.uploadReady) return;
    try {
      const text = await extractImageText(req.file);
      if (!text.trim())
        throw new Error("OCR could not find readable text in the image.");
      const analysis = await analyze(text, "dashboard");
      const id = db.createUpload({
        sessionId: req.sessionID,
        kind: "dashboard",
        originalName: req.file.originalname,
        storedPath: req.file.path,
        mimeType: req.file.mimetype,
        extractedText: text,
        analysis,
      });
      res.redirect(`/results/${id}`);
    } catch (error) {
      next(error);
    }
  },
);

function getUploadText(upload) {
  return upload?.text || upload?.extractedText || upload?.extracted_text || "";
}

async function refreshAnalysis(upload) {
  if (!upload || upload.analysis?.analysisVersion === 4) return upload;
  const analysis = await analyze(getUploadText(upload), upload.kind);
  db.updateUploadAnalysis(upload.session_id, upload.id, analysis);
  return { ...upload, analysis };
}

app.get("/results/:id", async (req, res, next) => {
  let upload = db.getUpload(req.sessionID, req.params.id);
  if (!upload)
    return res
      .status(404)
      .render("error", { title: "Not found", error: "Analysis not found." });
  try {
    upload = await refreshAnalysis(upload);
    res.render("results", { title: "Analysis Results", upload });
  } catch (error) {
    next(error);
  }
});

app.get("/chat", async (req, res, next) => {
  let { document: documentUpload, dashboard: dashboardUpload } =
    db.getLatestUploads(req.sessionID);
  const chats = db.getChats(req.sessionID);
  try {
    [documentUpload, dashboardUpload] = await Promise.all([
      refreshAnalysis(documentUpload),
      refreshAnalysis(dashboardUpload),
    ]);
    res.render("chat", {
      title: "Ask Your Data",
      chats,
      hasContext: !!(documentUpload || dashboardUpload),
      contextSummary: buildContextSummary(documentUpload, dashboardUpload),
      suggestedQuestions: getChatSuggestions(documentUpload, dashboardUpload),
    });
  } catch (error) {
    next(error);
  }
});

app.post("/chat", async (req, res, next) => {
  const question = String(req.body.question || "").trim();
  if (!question) return res.redirect("/chat");
  db.addChat(req.sessionID, "user", question);
  try {
    let { document: documentUpload, dashboard: dashboardUpload } =
      db.getLatestUploads(req.sessionID);
    [documentUpload, dashboardUpload] = await Promise.all([
      refreshAnalysis(documentUpload),
      refreshAnalysis(dashboardUpload),
    ]);
    const rawContext = [
      getUploadText(documentUpload),
      getUploadText(dashboardUpload),
    ]
      .filter((value) => typeof value === "string" && value.trim())
      .join("\n\n");
    const structured = {
      document: documentUpload?.analysis || null,
      dashboard: dashboardUpload?.analysis || null,
    };
    const context = `${rawContext}\n\nSTRUCTURED ANALYSIS:${JSON.stringify(structured)}`;
    const chatHistory = db.getChats(req.sessionID);
    const answer = rawContext
      ? await answerQuestion(question, context, chatHistory)
      : "Upload a document or dashboard first, then ask questions about its content.";
    db.addChat(req.sessionID, "assistant", answer);
    res.redirect("/chat");
  } catch (error) {
    console.error("Chat response failed:", error);
    db.addChat(
      req.sessionID,
      "assistant",
      "I could not complete that response. Please try again with a more specific question — for example, ask about key findings, risks, deadlines, skills, or recommendations.",
    );
    res.redirect("/chat");
  }
});

app.post("/chat/clear", (req, res) => {
  db.clearChats(req.sessionID);
  res.redirect("/chat");
});

app.get("/report", async (req, res, next) => {
  try {
    let documentUpload = db.getLatestUpload(req.sessionID, "document");
    let dashboardUpload = db.getLatestUpload(req.sessionID, "dashboard");
    if (!documentUpload && !dashboardUpload) {
      return res.render("report", {
        title: "Final Report",
        report: null,
        documentUpload,
        dashboardUpload,
        combined: null,
      });
    }
    [documentUpload, dashboardUpload] = await Promise.all([
      refreshAnalysis(documentUpload),
      refreshAnalysis(dashboardUpload),
    ]);
    const combined = await combineInsights(documentUpload, dashboardUpload);
    res.render("report", {
      title: "Final Report",
      report: true,
      documentUpload,
      dashboardUpload,
      combined,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/report/generate", async (req, res, next) => {
  try {
    let documentUpload = db.getLatestUpload(req.sessionID, "document");
    let dashboardUpload = db.getLatestUpload(req.sessionID, "dashboard");
    if (!documentUpload && !dashboardUpload)
      throw new Error("Upload content before generating a report.");
    [documentUpload, dashboardUpload] = await Promise.all([
      refreshAnalysis(documentUpload),
      refreshAnalysis(dashboardUpload),
    ]);
    const combined = await combineInsights(documentUpload, dashboardUpload);
    const filePath = path.join(reportDir, `insight-report-${Date.now()}.pdf`);
    await generateReport(filePath, documentUpload, dashboardUpload, combined);
    const id = db.saveReport(req.sessionID, filePath);
    res.redirect(`/report/download/${id}`);
  } catch (error) {
    next(error);
  }
});

app.get("/report/download/:id", (req, res) => {
  const report = db.getReport(req.sessionID, req.params.id);
  if (!report || !fs.existsSync(report.file_path)) {
    return res
      .status(404)
      .render("error", { title: "Not found", error: "Report not found." });
  }
  res.download(report.file_path, "context-aware-insight-report.pdf");
});

app.use((error, req, res, _next) => {
  console.error(error);
  res.status(500).render("error", {
    title: "Something went wrong",
    error: error.message || "Unexpected error.",
  });
});

function startServer() {
  const port = Number(process.env.PORT || 3000);
  const tryListen = (targetPort) => {
    const server = app.listen(targetPort, () => {
      const address = server.address();
      const actualPort =
        typeof address === "object" && address ? address.port : targetPort;
      console.log(`InsightFlow AI running at http://localhost:${actualPort}`);
    });

    server.on("error", (error) => {
      if (error.code === "EADDRINUSE" && targetPort !== 0) {
        console.warn(
          `Port ${targetPort} is busy; trying an available port instead.`,
        );
        server.close(() => tryListen(0));
      } else {
        console.error(error);
        process.exit(1);
      }
    });
  };

  tryListen(port);
}

if (require.main === module) {
  startServer();
}

module.exports = app;
