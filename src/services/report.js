const fs = require("fs");
const PDFDocument = require("pdfkit");

function list(doc, title, items) {
  doc.fontSize(15).fillColor("#172554").text(title);
  doc.moveDown(0.35).fontSize(10).fillColor("#263449");
  if (!items?.length) doc.text("No items identified.");
  else items.forEach((item) => doc.text(`• ${typeof item === "string" ? item : `${item.name}: ${item.value}`}`, { indent: 12 }));
  doc.moveDown();
}

function generateReport(filePath, documentUpload, dashboardUpload, combined) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: "A4" });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    doc.fontSize(22).fillColor("#102a43").text("Context-Aware AI Insight Report");
    doc.moveDown(0.3).fontSize(9).fillColor("#627d98").text(`Generated ${new Date().toLocaleString()}`);
    doc.moveDown();

    const d = documentUpload?.analysis;
    const b = dashboardUpload?.analysis;
    doc.fontSize(15).fillColor("#172554").text("Executive Summary");
    doc.moveDown(0.35).fontSize(10).fillColor("#263449")
      .text(d?.detailedSummary || b?.detailedSummary || d?.executiveSummary || b?.executiveSummary || "No analysis is available.");
    doc.moveDown();

    list(doc, "Key Findings", [...(d?.keyFindings || []), ...(b?.keyFindings || [])]);
    list(doc, "Dashboard KPIs", b?.kpis || []);
    list(doc, "Trends & Anomalies", [...(b?.trends || []), ...(b?.anomalies || [])]);
    list(doc, "Risks", combined?.combined?.risks || [...(d?.risks || []), ...(b?.risks || [])]);
    list(doc, "Opportunities", combined?.combined?.opportunities || [...(d?.opportunities || []), ...(b?.opportunities || [])]);
    list(doc, "Recommendations", combined?.combined?.recommendations || [...(d?.recommendations || []), ...(b?.recommendations || [])]);
    list(doc, "Cross-Source Connections", combined?.combined?.connections || []);

    doc.end();
    stream.on("finish", resolve);
    stream.on("error", reject);
  });
}

module.exports = { generateReport };
