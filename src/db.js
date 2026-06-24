const path = require("path");
const Database = require("better-sqlite3");

const db = new Database(path.join(__dirname, "..", "storage", "app.db"));
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS uploads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    original_name TEXT NOT NULL,
    stored_path TEXT NOT NULL,
    mime_type TEXT,
    extracted_text TEXT,
    analysis_json TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS chats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    role TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

function parseUpload(row) {
  if (!row) return null;
  return {
    ...row,
    text: row.extracted_text,
    extractedText: row.extracted_text,
    extracted_text: row.extracted_text,
    analysis: row.analysis_json ? JSON.parse(row.analysis_json) : null,
  };
}

module.exports = {
  createUpload(data) {
    const result = db
      .prepare(
        `
      INSERT INTO uploads
      (session_id, kind, original_name, stored_path, mime_type, extracted_text, analysis_json)
      VALUES (@sessionId, @kind, @originalName, @storedPath, @mimeType, @extractedText, @analysisJson)
    `,
      )
      .run({
        ...data,
        extractedText: data.extractedText ?? data.text,
        analysisJson: JSON.stringify(data.analysis),
      });
    return result.lastInsertRowid;
  },

  getLatestUpload(sessionId, kind) {
    return parseUpload(
      db
        .prepare(
          `
      SELECT * FROM uploads WHERE session_id = ? AND kind = ?
      ORDER BY id DESC LIMIT 1
    `,
        )
        .get(sessionId, kind),
    );
  },

  getLatestUploads(sessionId) {
    const rows = db
      .prepare(
        `
      SELECT * FROM uploads
      WHERE session_id = ?
      ORDER BY id DESC
    `,
      )
      .all(sessionId);
    const uploads = { document: null, dashboard: null };
    rows.forEach((row) => {
      if (row.kind in uploads && !uploads[row.kind]) {
        uploads[row.kind] = parseUpload(row);
      }
    });
    return uploads;
  },

  getUpload(sessionId, id) {
    return parseUpload(
      db
        .prepare("SELECT * FROM uploads WHERE session_id = ? AND id = ?")
        .get(sessionId, id),
    );
  },

  updateUploadAnalysis(sessionId, id, analysis) {
    db.prepare(
      "UPDATE uploads SET analysis_json = ? WHERE session_id = ? AND id = ?",
    ).run(JSON.stringify(analysis), sessionId, id);
  },

  addChat(sessionId, role, message) {
    db.prepare(
      "INSERT INTO chats (session_id, role, message) VALUES (?, ?, ?)",
    ).run(sessionId, role, message);
  },

  getChats(sessionId) {
    return db
      .prepare(
        `
      SELECT role, message, created_at FROM chats
      WHERE session_id = ? ORDER BY id ASC
    `,
      )
      .all(sessionId);
  },
  clearChats(sessionId) {
    db.prepare("DELETE FROM chats WHERE session_id = ?").run(sessionId);
  },
  saveReport(sessionId, filePath) {
    const result = db
      .prepare("INSERT INTO reports (session_id, file_path) VALUES (?, ?)")
      .run(sessionId, filePath);
    return result.lastInsertRowid;
  },

  getReport(sessionId, id) {
    return db
      .prepare("SELECT * FROM reports WHERE session_id = ? AND id = ?")
      .get(sessionId, id);
  },
};
