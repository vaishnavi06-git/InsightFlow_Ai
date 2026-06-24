const fs = require("fs/promises");
const path = require("path");
const pdf = require("pdf-parse");
const mammoth = require("mammoth");
const { createWorker } = require("tesseract.js");

async function extractDocument(file) {
  const ext = path.extname(file.originalname).toLowerCase();

  if (ext === ".txt") return fs.readFile(file.path, "utf8");
  if (ext === ".pdf") {
    const data = await pdf(await fs.readFile(file.path));
    return data.text;
  }
  if (ext === ".docx") {
    const result = await mammoth.extractRawText({ path: file.path });
    return result.value;
  }
  throw new Error("Unsupported document format.");
}

async function extractImageText(file) {
  const worker = await createWorker("eng");
  try {
    const result = await worker.recognize(file.path);
    return result.data.text;
  } finally {
    await worker.terminate();
  }
}

module.exports = { extractDocument, extractImageText };
