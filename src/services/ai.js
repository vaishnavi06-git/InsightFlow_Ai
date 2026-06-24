const DOCUMENT_TYPES = [
  "Business Report",
  "Financial Report",
  "Academic Content",
  "Research Paper",
  "Resume",
  "Legal Contract",
  "Meeting Notes",
  "Invoice",
  "Medical Report",
  "Project Documentation",
  "General Text",
];

const TYPE_FIELDS = {
  "Business Report": ["kpis", "risks", "opportunities", "recommendations", "trends"],
  "Financial Report": ["kpis", "risks", "opportunities", "recommendations", "trends"],
  "Academic Content": ["topics", "keyThemes", "importantPoints", "questions", "recommendations"],
  "Research Paper": ["abstractSummary", "methodology", "keyFindings", "conclusions", "futureWork"],
  Resume: ["candidateSummary", "skills", "education", "projects", "experience", "certifications"],
  "Legal Contract": ["parties", "importantClauses", "obligations", "deadlines", "risks"],
  "Meeting Notes": ["keyDecisions", "actionItems", "assignedOwners", "deadlines"],
  Invoice: ["vendor", "amount", "invoiceDate", "dueDate", "paymentStatus"],
  "Medical Report": ["patientInformation", "findings", "diagnosis", "recommendations"],
  "Project Documentation": ["objectives", "scope", "requirements", "deliverables", "risks"],
  "General Text": ["keyPoints", "topics", "entities", "risks", "recommendations"],
};

const DEFAULT_ANALYSIS = {
  analysisVersion: 4,
  documentType: "General Text",
  executiveSummary: "",
  shortSummary: "",
  detailedSummary: "",
  keyFindings: [],
  typeAnalysis: {},
  entities: {
    names: [],
    organizations: [],
    dates: [],
    locations: [],
    amounts: [],
    emails: [],
    phoneNumbers: [],
    people: [],
    companies: [],
  },
  keywords: [],
  kpis: [],
  trends: [],
  anomalies: [],
  risks: [],
  opportunities: [],
  recommendations: [],
  suggestedQuestions: [],
  alertStatus: "Normal",
};

const STOP_WORDS = new Set([
  "about", "after", "again", "against", "also", "because", "before", "being",
  "between", "business", "company", "could", "dashboard", "during", "from",
  "generated", "however", "into", "more", "other", "quarter", "report",
  "showed", "that", "their", "there", "these", "this", "through", "with",
  "were", "which", "would", "your", "have", "has", "been", "shall", "will",
  "document", "section", "page", "within", "using", "based", "including",
]);

const COMMON_ORG_SUFFIXES = "(?:Inc\\.?|LLC|Ltd\\.?|Limited|Corporation|Corp\\.?|Company|Co\\.?|Pvt\\.?|Private|University|Institute|Hospital|Clinic|Bank|Technologies|Solutions|Systems|Services)";
const MONTHS = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

function cleanText(text) {
  return String(text || "")
    .replace(/Ã¢â€šÂ¹/g, "Rs.")
    .replace(/â‚¹/g, "Rs.")
    .replace(/Ã¢â€šÂ¬/g, "EUR")
    .replace(/Ã‚Â£/g, "GBP")
    .replace(/[ \t]+/g, " ")
    .replace(/\s+\n/g, "\n")
    .trim();
}

function sentenceList(text) {
  return lineList(text).flatMap((line) => (
    line
      .replace(/\bRs\./g, "Rs")
      .match(/[^.!?]+[.!?]+|[^.!?]+$/g) || []
  ));
}

function lineList(text) {
  return cleanText(text).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function unique(items) {
  return [...new Set(items.map((item) => String(item || "").trim()).filter(Boolean))];
}

function humanName(value) {
  return String(value || "")
    .replace(/\b\w/g, (character) => character.toUpperCase())
    .replace(/\s+/g, " ")
    .trim();
}

function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [String(value)];
}

function splitListValue(value) {
  return unique(String(value || "")
    .split(/[,;|]/)
    .map((item) => item.replace(/^[-*]\s*/, "").trim()));
}

function buildKeywords(text) {
  const normalized = cleanText(text).toLowerCase().replace(/\s+/g, " ");
  const counts = new Map();
  const phrases = normalized.match(/\b[a-z][a-z-]{3,}(?:\s+[a-z][a-z-]{3,}){1,2}\b/g) || [];
  phrases.forEach((phrase) => {
    const words = phrase.split(/\s+/);
    if (words.some((word) => STOP_WORDS.has(word))) return;
    counts.set(phrase, (counts.get(phrase) || 0) + 2);
  });

  const words = normalized.match(/\b[a-z][a-z-]{4,}\b/g) || [];
  words.forEach((word) => {
    if (!STOP_WORDS.has(word)) counts.set(word, (counts.get(word) || 0) + 1);
  });

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 14)
    .map(([word]) => word);
}

function makeKpi(name, value, explanation) {
  const cleanValue = String(value).replace(/\s+/g, " ").replace(/\s+([.,])/g, "$1").trim();
  return {
    name: humanName(name),
    value: cleanValue,
    explanation: explanation
      ? explanation.replace(/\s+([.,])/g, "$1")
      : `${humanName(name)} is reported as ${cleanValue}.`,
  };
}

function dedupeKpis(kpis) {
  const seen = new Set();
  return kpis.filter((kpi) => {
    const key = `${kpi.name.toLowerCase()}|${String(kpi.value).toLowerCase()}`;
    if (!kpi.value || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function labelValue(text, labels, maxDistance = 70) {
  const values = {};
  const lines = lineList(text);
  labels.forEach((label) => {
    const line = lines.find((item) => new RegExp(`^${label.replace(/\s+/g, "\\s+")}\\b\\s*[:=-]`, "i").test(item));
    if (line) {
      values[label] = line.replace(new RegExp(`^${label.replace(/\s+/g, "\\s+")}\\b\\s*[:=-]\\s*`, "i"), "").trim();
      return;
    }
    const pattern = new RegExp(`\\b${label.replace(/\s+/g, "\\s+")}\\b\\s*[:=-]?\\s*([^\\n.;]{1,${maxDistance}})`, "i");
    const match = text.match(pattern);
    if (match) values[label] = match[1].trim();
  });
  return values;
}

function sentencesMatching(sentences, pattern, limit = 6) {
  return unique(sentences.filter((sentence) => pattern.test(sentence))).slice(0, limit);
}

function firstSentences(text, count) {
  return sentenceList(text).map((sentence) => sentence.trim()).filter(Boolean).slice(0, count);
}

function extractDashboardKpis(text) {
  const normalized = cleanText(text);
  const kpis = [];
  const labels = [
    "Revenue", "Profit", "Customers", "Growth Rate", "Customer Churn",
    "Orders Delayed", "Conversion Rate", "Sales", "Users", "Margin",
    "Students", "Enrollment", "Attendance", "Pass Rate", "Graduation Rate",
    "Average Grade", "Completion Rate", "Patient Count", "Bed Occupancy",
    "Readmission Rate", "Mortality Rate", "Lab Results", "Heart Rate",
  ];
  const lines = lineList(normalized);

  for (let index = 0; index < lines.length - 1; index += 1) {
    const header = lines[index];
    const foundLabels = labels.filter((label) =>
      new RegExp(`\\b${label.replace(/\s+/g, "\\s+")}\\b`, "i").test(header),
    );
    if (foundLabels.length < 2) continue;

    const values = lines[index + 1].match(
      /(?:Rs\.?|\$|EUR|GBP)\s*[\d,.]+\s*(?:lakh|crore|million|billion|k|m|b)?|[+-]?\d[\d,.]*\s*%?/gi,
    ) || [];
    if (values.length >= foundLabels.length) {
      foundLabels.forEach((label, valueIndex) => {
        const value = values[valueIndex];
        const explanations = {
          Revenue: `The dashboard reports revenue of ${value}.`,
          Profit: `The dashboard reports profit of ${value}.`,
          Customers: `The dashboard shows a customer base of ${value}.`,
          "Growth Rate": `Overall growth is ${value}.`,
          "Customer Churn": `Customer churn is ${value}; lower is generally better.`,
          "Orders Delayed": `${value} of orders are shown as delayed.`,
        };
        kpis.push(makeKpi(label, value, explanations[label]));
      });
    }
  }

  const directPattern =
    /\b(revenue|profit|customers?|users?|sales|growth rate|customer churn|conversion rate|orders delayed|margin|total|amount due|net income|cash flow|students?|enrollment|attendance|pass rate|graduation rate|average grade|completion rate|patients?|bed occupancy|readmission|mortality|heart rate|blood pressure)\b\s*[:=-]?\s*((?:Rs\.?|\$|EUR|GBP)?\s*[+-]?[\d,.]+\s*%?\s*(?:k|m|b|l|cr|crore|lakh|million|billion)?)/gi;
  let match;
  while ((match = directPattern.exec(normalized))) {
    kpis.push(makeKpi(match[1], match[2]));
  }
  return dedupeKpis(kpis).slice(0, 12);
}

function extractDocumentKpis(text) {
  const kpis = [];
  const sentences = sentenceList(text);
  const names = "customer acquisition|customer churn|marketing expenditure|revenue|profit|sales|customers?|growth|margin|orders?|inventory|net income|cash flow|expenses|assets|liabilities|amount due|subtotal|tax";
  const changePattern = new RegExp(
    `\\b(${names})\\b[^.!?]{0,55}?\\b(increased|improved|grew|decreased|declined|dropped|rose|fell)\\b[^.!?]{0,30}?([+-]?\\d+(?:\\.\\d+)?\\s*%)`,
    "i",
  );
  const valuePattern = new RegExp(
    `\\b(${names})\\b\\s*[:=-]?\\s*((?:(?:Rs\\.?|\\$|EUR|GBP)\\s*)?[\\d,.]+\\s*%?\\s*(?:lakh|crore|million|billion|k|m|b)?)`,
    "i",
  );
  const fromToPattern = new RegExp(
    `\\b(${names})\\b[^.!?]{0,35}?from\\s+((?:Rs\\.?|\\$|EUR|GBP)?\\s*[\\d,.]+\\s*(?:lakh|crore|million|billion|k|m|b)?)\\s+to\\s+((?:Rs\\.?|\\$|EUR|GBP)?\\s*[\\d,.]+\\s*(?:lakh|crore|million|billion|k|m|b)?)`,
    "i",
  );

  sentences.forEach((sentence) => {
    let match = sentence.match(fromToPattern);
    if (match) {
      kpis.push(makeKpi(match[1], match[3], `${humanName(match[1])} moved from ${match[2]} to ${match[3]}.`));
      return;
    }
    match = sentence.match(changePattern);
    if (match) {
      kpis.push(makeKpi(match[1], match[3], sentence.trim()));
      return;
    }
    match = sentence.match(valuePattern);
    if (match) kpis.push(makeKpi(match[1], match[2], sentence.trim()));
  });
  return dedupeKpis(kpis).slice(0, 10);
}

function extractRegionTrends(text) {
  const matches = [];
  const pattern = /\b([A-Z][a-z]{2,}(?:[ \t]+[A-Z][a-z]{2,})?)[ \t]+([+-]\d+(?:\.\d+)?%)/g;
  let match;
  while ((match = pattern.exec(text))) {
    if (!/^(Revenue|Profit|Customers|Growth|Rate|Churn|Orders|Stock)$/i.test(match[1])) {
      matches.push(`${match[1]} shows ${match[2]} ${match[2].startsWith("-") ? "decline" : "growth"}.`);
    }
  }
  return unique(matches);
}

function extractEntities(text) {
  const normalized = cleanText(text);
  const amounts = normalized.match(
    /(?:(?:Rs\.?|\$|EUR|GBP)\s*[\d,.]+(?:\s*(?:crore|lakh|million|billion|m|k))?|\b[+-]?\d+(?:\.\d+)?\s*%)/gi,
  ) || [];
  const dates = normalized.match(
    new RegExp(`\\b(?:Q[1-4]\\s+\\d{4}|${MONTHS}\\s+\\d{1,2}(?:,\\s*\\d{4})?|\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}|\\d{4}-\\d{2}-\\d{2})\\b`, "gi"),
  ) || [];
  const emails = normalized.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi) || [];
  const phoneNumbers = normalized.match(/(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3,5}\)?[-.\s]?)?\d{3,4}[-.\s]?\d{4}\b/g) || [];
  const organizations = normalized.match(new RegExp(`\\b[A-Z][A-Za-z&.'-]*(?:[ \\t]+[A-Z][A-Za-z&.'-]*){0,4}[ \\t]+${COMMON_ORG_SUFFIXES}\\b`, "g")) || [];
  const names = normalized.match(/\b[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+){1,2}\b/g) || [];
  const locations = normalized.match(/\b(?:in|at|from|near|across|within)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/g) || [];
  const cleanLocations = locations.map((item) => item.replace(/^(in|at|from|near|across|within)\s+/i, ""));

  const orgSet = new Set(organizations.map((item) => item.toLowerCase()));
  const filteredNames = names.filter((name) => {
    if (orgSet.has(name.toLowerCase())) return false;
    return !/^(Executive Summary|Key Findings|Action Items|Due Date|Invoice Date|Payment Status|Project Documentation|Medical Report|Business Report|Financial Report)$/i.test(name);
  });

  return {
    names: unique(filteredNames).slice(0, 12),
    organizations: unique(organizations).slice(0, 12),
    dates: unique(dates).slice(0, 12),
    locations: unique(cleanLocations).slice(0, 12),
    amounts: unique(amounts).slice(0, 12),
    emails: unique(emails).slice(0, 8),
    phoneNumbers: unique(phoneNumbers).slice(0, 8),
    people: unique(filteredNames).slice(0, 12),
    companies: unique(organizations).slice(0, 12),
  };
}

function scoreType(text, patterns) {
  return patterns.reduce((score, pattern) => score + (pattern.test(text) ? 1 : 0), 0);
}

function detectDocumentType(text, kind) {
  if (kind === "dashboard") return detectDashboardDomain(text);
  const normalized = cleanText(text);
  const lower = normalized.toLowerCase();
  if (/business report|quarterly business report|management report/.test(lower)) return "Business Report";
  if (/financial report|balance sheet|income statement|cash flow statement/.test(lower)) return "Financial Report";
  const scores = {
    Invoice: scoreType(lower, [/invoice\s*(no|number|#)/, /amount due/, /bill to/, /ship to/, /payment status/, /subtotal/, /due date/]),
    Resume: scoreType(lower, [/\bresume\b|\bcurriculum vitae\b|\bcv\b/, /\bskills\b/, /\beducation\b/, /\bexperience\b/, /\bprojects\b/, /\bcertifications?\b/, /linkedin|github/]),
    "Legal Contract": scoreType(lower, [/\bagreement\b|\bcontract\b/, /\bparty\b|\bparties\b/, /\bclause\b/, /\bobligations?\b/, /\btermination\b/, /\bgoverning law\b/, /\bhereby\b|\bwhereas\b/]),
    "Meeting Notes": scoreType(lower, [/meeting notes|minutes of meeting/, /\battendees?\b/, /\bagenda\b/, /\baction items?\b/, /\bdecisions?\b/, /\bowner\b/, /\bfollow[- ]?up\b/]),
    "Medical Report": scoreType(lower, [/patient/, /diagnosis/, /findings/, /symptoms?/, /treatment/, /doctor|physician|clinical|laboratory|medical|prescription|blood pressure|heart rate/]),
    "Academic Content": scoreType(lower, [/\blecture\b|\bclass\b|\bcourse\b|\bsyllabus\b|\bassignment\b|\bhomework\b|\bexam\b|\bstudy guide\b|\bworksheet\b/, /\bchapter\b|\btopic\b|\bmodule\b|\blesson\b/, /university|college|school|education|student|professor|curriculum/]),
    "Research Paper": scoreType(lower, [/\babstract\b/, /\bmethodology\b|\bmethods\b/, /\bresults\b/, /\bconclusion\b/, /\breferences\b/, /\bliterature review\b/, /\bdoi\b/, /\bhypothesis\b/]),
    "Project Documentation": scoreType(lower, [/project documentation|project plan|technical specification|product requirements/, /\bobjectives?\b/, /\bscope\b/, /\brequirements?\b/, /\bdeliverables?\b/, /\bmilestones?\b/, /\barchitecture\b/]),
    "Financial Report": scoreType(lower, [/financial report|balance sheet|income statement/, /\brevenue\b/, /\bprofit\b|\bloss\b/, /\bassets\b/, /\bliabilities\b/, /\bcash flow\b/, /\bebitda\b/, /\bnet income\b/]),
    "Business Report": scoreType(lower, [/business report|quarterly report|management report/, /\bkpi\b|\bmetrics?\b/, /\brisks?\b/, /\bopportunit/, /\brecommendations?\b/, /\btrends?\b/, /\bgrowth\b/]),
  };

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (ranked[0][1] >= 2) return ranked[0][0];
  if (ranked[0][1] === 1 && ranked[1][1] === 0) return ranked[0][0];
  if (/\b(course|lesson|lecture|assignment|syllabus|class|study guide|exam|chapter|module)\b/.test(lower)) return "Academic Content";
  if (/\b(patient|diagnosis|symptoms|treatment|clinical|medical)\b/.test(lower)) return "Medical Report";
  if (/\b(revenue|profit|customers|churn|sales|growth|kpi)\b/.test(lower)) return "Business Report";
  if (/\b(contract|agreement|clause|party|parties)\b/.test(lower)) return "Legal Contract";
  return "General Text";
}

function buildSummaries(text, keyPoints, documentType) {
  const sentences = firstSentences(text, 10);
  const points = unique([...keyPoints, ...sentences]).filter(Boolean);
  const intro = {
    "Business Report": "This business report covers",
    "Financial Report": "This financial document reports on",
    "Academic Content": "This academic material focuses on",
    "Research Paper": "This research paper presents",
    Resume: "This resume highlights",
    "Legal Contract": "This legal document outlines",
    "Meeting Notes": "These meeting notes capture",
    Invoice: "This invoice records",
    "Medical Report": "This medical report describes",
    "Project Documentation": "This project documentation defines",
    "General Text": "This document contains",
    "Business Dashboard": "This business dashboard shows",
    "Medical Dashboard": "This health dashboard displays",
    "Education Dashboard": "This education dashboard tracks",
    "General Dashboard": "This dashboard presents",
  };
  const lead = intro[documentType] || intro["General Text"];
  const topPoints = points.slice(0, 3);
  const shortSummary = topPoints.length
    ? `${lead} ${topPoints[0].replace(/^[A-Z]/, (c) => c.toLowerCase())}`
    : `${documentType} uploaded for analysis.`;
  const executiveSummary = topPoints.length
    ? `${lead} the following: ${topPoints.map((p, i) => (i === 0 ? p : p.charAt(0).toLowerCase() + p.slice(1))).join(". ")}.`
    : shortSummary;
  const detailedSummary = points.length
    ? `${lead} several important points. ${points.slice(0, 6).join(" ")}`
    : executiveSummary;
  return { shortSummary, executiveSummary, detailedSummary };
}

function extractSectionLines(text, headings) {
  const lines = lineList(text);
  const start = lines.findIndex((line) => headings.some((heading) => new RegExp(`^${heading}\\b`, "i").test(line)));
  if (start < 0) return [];
  const inlineHeading = headings.find((heading) => new RegExp(`^${heading}\\b\\s*[:=-]\\s*\\S`, "i").test(lines[start]));
  if (inlineHeading) {
    return splitListValue(lines[start].replace(new RegExp(`^${inlineHeading}\\b\\s*[:=-]\\s*`, "i"), ""));
  }
  const collected = [];
  const knownHeading = /^(abstract|summary|skills|technical skills|education|projects|experience|work experience|professional experience|certifications|certificates|objectives|goals|scope|requirements|functional requirements|deliverables|risks|agenda|attendees|decisions|action items)\b\s*:?\s*$/i;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (knownHeading.test(lines[index])) break;
    if (/^[A-Z][A-Za-z ]{2,30}:?$/.test(lines[index]) && collected.length) break;
    collected.push(lines[index].replace(/^[-*]\s*/, ""));
    if (collected.length >= 8) break;
  }
  return unique(collected);
}

function analyzeBusinessLike(text, documentType) {
  const sentences = sentenceList(text).map((sentence) => sentence.trim());
  const trendPattern = /(increase|improve|grew|growth|decrease|decline|drop|stable|unchanged|rose|fell)/i;
  const riskPattern = /(risk|churn|shortage|delay|loss|decline|decrease|drop|depend|threat|concern|issue|bottleneck|liabilit)/i;
  const opportunityPattern = /(opportunity|expand|growth|improve|strong|potential|new market|plans? to|upside)/i;
  const recommendationPattern = /(recommend|should|need to|must|action|priority|next step)/i;
  const meaningful = sentences.filter((sentence) => /\d|increase|improve|growth|risk|shortage|recommend|expand|profit|revenue|customer/i.test(sentence));
  const risks = sentencesMatching(sentences, riskPattern);
  const opportunities = unique(sentences.filter((sentence) => opportunityPattern.test(sentence) && !riskPattern.test(sentence))).slice(0, 6);
  const sourceRecommendations = sentencesMatching(sentences, recommendationPattern);
  const kpis = extractDocumentKpis(text);
  const trends = sentencesMatching(sentences, trendPattern);
  const summaries = buildSummaries(text, meaningful.length ? meaningful : sentences, documentType);

  return {
    ...summaries,
    keyFindings: unique(meaningful.length ? meaningful : sentences).slice(0, 7),
    kpis,
    trends,
    anomalies: sentencesMatching(sentences, /(sharp|sudden|unusual|unexpected|spike|plunge|anomaly|outlier)/i, 4),
    risks,
    opportunities,
    recommendations: unique([
      ...sourceRecommendations,
      risks.some((risk) => /churn/i.test(risk)) ? "Analyze churn drivers and launch a targeted retention plan." : "",
      risks.some((risk) => /inventory|delay/i.test(risk)) ? "Increase safety stock and clear fulfillment bottlenecks." : "",
      opportunities.some((item) => /expand|city|region|market/i.test(item)) ? "Prioritize expansion markets using demand, capacity, and profitability data." : "",
    ]).slice(0, 6),
  };
}

function detectDashboardDomain(text) {
  const lower = cleanText(text).toLowerCase();
  if (/patient|diagnosis|health|hospital|clinical|medical|treatment|lab|physician|symptoms/.test(lower)) {
    return "Medical Dashboard";
  }
  if (/student|grade|course|class|education|school|university|assignment|attendance|enrollment|learning/.test(lower)) {
    return "Education Dashboard";
  }
  if (/revenue|profit|sales|kpi|churn|customer|orders|inventory|growth|margin|conversion/.test(lower)) {
    return "Business Dashboard";
  }
  return "General Dashboard";
}

function dashboardQuestionsFor(domain) {
  const questions = {
    "Medical Dashboard": [
      "What health metrics or findings are shown?",
      "Are there any abnormal or critical values?",
      "What recommendations or follow-ups are mentioned?",
    ],
    "Education Dashboard": [
      "What are the key performance metrics?",
      "Which areas show improvement or decline?",
      "What actions should educators or administrators take?",
    ],
    "Business Dashboard": [
      "Which KPIs need immediate attention?",
      "Which region or segment is performing best?",
      "What should management do about risks and delays?",
    ],
    "General Dashboard": [
      "What are the main metrics shown?",
      "What trends or patterns stand out?",
      "What actions would you recommend based on this data?",
    ],
  };
  return questions[domain] || questions["General Dashboard"];
}

function analyzeDashboard(text) {
  const normalized = cleanText(text);
  const dashboardDomain = detectDashboardDomain(normalized);
  const base = analyzeBusinessLike(normalized, dashboardDomain.replace(" Dashboard", " Report"));
  const kpis = extractDashboardKpis(normalized);
  const regionTrends = extractRegionTrends(normalized);
  const risks = [...base.risks];
  const opportunities = [...base.opportunities];
  const anomalies = [...base.anomalies];

  if (/churn[^\n.]{0,45}(increas|high|rise)/i.test(normalized) || /customer churn increasing/i.test(normalized)) {
    const regionMatch = normalized.match(/(?:north|south|east|west|[A-Z][a-z]+)\s+region[^.]{0,40}churn|churn[^.]{0,60}(?:north|south|east|west|[A-Z][a-z]+)\s+region/i);
    risks.push(
      regionMatch
        ? `Customer churn is increasing, particularly in the ${regionMatch[0].match(/north|south|east|west|[A-Z][a-z]+/i)?.[0] || "highlighted"} region.`
        : "Customer churn appears to be increasing based on the dashboard data.",
    );
  }
  if (/inventory shortage|low stock|shortage.*deliver/i.test(normalized)) {
    risks.push("Inventory shortages are affecting deliveries and may reduce customer satisfaction.");
  }
  const delayed = kpis.find((kpi) => /orders delayed/i.test(kpi.name));
  if (delayed) risks.push(`${delayed.value} of orders are delayed, indicating an operational bottleneck.`);

  regionTrends.filter((trend) => !trend.includes("-")).slice(0, 3).forEach((trend) => {
    opportunities.push(`${trend.replace(/\.$/, "")}; consider prioritizing this market.`);
  });

  const churn = kpis.find((kpi) => /churn/i.test(kpi.name));
  const growth = kpis.find((kpi) => /growth/i.test(kpi.name));
  if (churn && growth) {
    anomalies.push(`Growth is ${growth.value}, but churn is also ${churn.value}; acquisition gains may be partly offset by customer loss.`);
  }

  const findings = unique([
    ...kpis.slice(0, 6).map((kpi) => kpi.explanation),
    ...regionTrends.slice(0, 3),
    ...base.keyFindings,
  ]);
  const headline = kpis.slice(0, 4).map((kpi) => `${kpi.name.toLowerCase()} ${kpi.value}`).join(", ");
  const domainLabel = dashboardDomain.replace(" Dashboard", "");
  const riskSummary = risks.length ? `Some metrics need attention based on the ${domainLabel.toLowerCase()} dashboard.` : "";
  const summaries = buildSummaries(
    normalized,
    headline ? [`The dashboard shows ${headline}. ${regionTrends[0] || ""} ${riskSummary}`.trim()] : findings,
    dashboardDomain,
  );

  const domainRecommendations = {
    "Medical Dashboard": [
      "Review any abnormal or critical values with a qualified healthcare professional.",
      "Track follow-up appointments and recommended treatments.",
    ],
    "Education Dashboard": [
      "Focus support on subjects or cohorts showing declining performance.",
      "Share best practices from high-performing areas with underperforming groups.",
    ],
    "Business Dashboard": [
      risks.some((risk) => /churn/i.test(risk)) ? "Investigate churn by customer segment and contact recently lost customers." : "",
      risks.some((risk) => /inventory|order|delay/i.test(risk)) ? "Replenish low-stock products and increase warehouse capacity for high-demand items." : "",
      regionTrends[0] ? "Protect momentum in the strongest regions and identify tactics that can be repeated elsewhere." : "",
    ],
    "General Dashboard": [
      "Validate OCR-extracted values against the original image before making decisions.",
      "Focus on the metrics showing the largest change or highest risk.",
    ],
  };

  return {
    ...DEFAULT_ANALYSIS,
    documentType: dashboardDomain,
    dashboardDomain,
    ...summaries,
    keyFindings: findings.slice(0, 8),
    entities: extractEntities(normalized),
    keywords: buildKeywords(normalized),
    kpis,
    trends: unique([...regionTrends, ...base.trends]).slice(0, 6),
    anomalies: unique(anomalies).slice(0, 4),
    risks: unique(risks).slice(0, 6),
    opportunities: unique(opportunities).slice(0, 6),
    recommendations: unique([
      ...base.recommendations,
      ...(domainRecommendations[dashboardDomain] || domainRecommendations["General Dashboard"]),
    ]).slice(0, 6),
    typeAnalysis: {
      dashboardDomain,
      kpis,
      risks: unique(risks).slice(0, 6),
      opportunities: unique(opportunities).slice(0, 6),
      recommendations: unique(base.recommendations).slice(0, 6),
      trends: unique([...regionTrends, ...base.trends]).slice(0, 6),
    },
    suggestedQuestions: dashboardQuestionsFor(dashboardDomain),
    alertStatus: risks.length >= 2 ? "Warning" : "Normal",
  };
}

function analyzeResearchPaper(text) {
  const sentences = sentenceList(text).map((sentence) => sentence.trim());
  const methodology = sentencesMatching(sentences, /(method|methodology|approach|experiment|dataset|participants|model|survey|analysis)/i, 5);
  const keyFindings = sentencesMatching(sentences, /(find|found|result|shows?|demonstrat|indicat|significant|improved|reduced)/i, 7);
  const conclusions = sentencesMatching(sentences, /(conclud|therefore|overall|in summary|suggests?|confirms?)/i, 5);
  const futureWork = sentencesMatching(sentences, /(future work|further research|future studies|limitation|could be extended|next)/i, 5);
  const abstractSummary = extractSectionLines(text, ["abstract"])[0] || firstSentences(text, 2).join(" ");
  const summaries = buildSummaries(text, keyFindings.length ? keyFindings : sentences, "Research Paper");
  return {
    ...summaries,
    keyFindings: keyFindings.length ? keyFindings : firstSentences(text, 5),
    typeAnalysis: { abstractSummary, methodology, keyFindings, conclusions, futureWork },
    recommendations: futureWork,
  };
}

function analyzeResume(text) {
  const labels = labelValue(text, ["Name", "Email", "Phone", "Location", "Summary"]);
  const entities = extractEntities(text);
  const skills = unique([
    ...splitListValue(labelValue(text, ["Skills"], 160).Skills),
    ...extractSectionLines(text, ["skills", "technical skills"]),
  ]).slice(0, 16);
  const education = extractSectionLines(text, ["education"]);
  const projects = extractSectionLines(text, ["projects"]);
  const experience = extractSectionLines(text, ["experience", "work experience", "professional experience"]);
  const certifications = extractSectionLines(text, ["certifications", "certificates"]);
  const candidateName = labels.Name || entities.names[0] || "";
  const candidateSummary = labels.Summary
    || unique([
      candidateName ? `${candidateName} is the candidate identified in the resume.` : "",
      skills.length ? `Key skills include ${skills.slice(0, 5).join(", ")}.` : "",
      experience[0] || "",
    ]).join(" ");
  const findings = unique([candidateSummary, ...skills.slice(0, 6), ...experience.slice(0, 4)]);
  const summaries = buildSummaries(text, findings, "Resume");
  return {
    ...summaries,
    keyFindings: findings.slice(0, 7),
    typeAnalysis: { candidateSummary, skills, education, projects, experience, certifications },
    recommendations: unique([
      skills.length ? "Match the candidate's strongest skills against the role requirements." : "",
      experience.length ? "Review recent experience for measurable impact and domain fit." : "",
    ]),
  };
}

function analyzeLegalContract(text) {
  const sentences = sentenceList(text).map((sentence) => sentence.trim());
  const parties = unique([
    ...sentencesMatching(sentences, /(between|party|parties|client|vendor|lessor|lessee|employer|contractor)/i, 5),
    ...extractEntities(text).organizations,
  ]).slice(0, 8);
  const importantClauses = sentencesMatching(sentences, /(clause|term|termination|confidential|indemn|warranty|liability|governing law|payment|renewal)/i, 8);
  const obligations = sentencesMatching(sentences, /(shall|must|required to|obligat|responsib|agree to)/i, 8);
  const deadlines = sentencesMatching(sentences, /(within|before|no later than|by\s+\w+|\bdue\b|effective date|expiry|expiration|renewal)/i, 8);
  const risks = sentencesMatching(sentences, /(penalty|liability|breach|terminate|default|risk|indemn|damages|non-compliance)/i, 6);
  const summaries = buildSummaries(text, unique([...importantClauses, ...obligations]), "Legal Contract");
  return {
    ...summaries,
    keyFindings: unique([...importantClauses, ...obligations, ...deadlines]).slice(0, 7),
    typeAnalysis: { parties, importantClauses, obligations, deadlines, risks },
    risks,
    recommendations: unique([
      deadlines.length ? "Track contract dates and notice periods in a shared reminder system." : "",
      risks.length ? "Review risk-bearing clauses with legal counsel before signing or renewal." : "",
    ]),
  };
}

function analyzeMeetingNotes(text) {
  const sentences = sentenceList(text).map((sentence) => sentence.trim());
  const keyDecisions = sentencesMatching(sentences, /(decided|approved|agreed|resolved|decision|selected|confirmed)/i, 8);
  const actionItems = sentencesMatching(sentences, /(action|todo|follow up|will|should|must|assigned|owner|next step)/i, 8);
  const assignedOwners = sentencesMatching(sentences, /(owner|assigned to|responsible|by [A-Z][a-z]+)/i, 8);
  const deadlines = sentencesMatching(sentences, /(deadline|due|by\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|next|tomorrow|eod|[A-Z][a-z]+ \d{1,2}|\d{1,2}[/-]\d{1,2}))/i, 8);
  const summaries = buildSummaries(text, unique([...keyDecisions, ...actionItems]), "Meeting Notes");
  return {
    ...summaries,
    keyFindings: unique([...keyDecisions, ...actionItems]).slice(0, 7),
    typeAnalysis: { keyDecisions, actionItems, assignedOwners, deadlines },
    recommendations: actionItems,
  };
}

function analyzeAcademicContent(text) {
  const sentences = sentenceList(text).map((sentence) => sentence.trim());
  const keyThemes = unique([
    ...sentencesMatching(sentences, /(topic|theme|concept|chapter|lesson|module|unit|subject)/i, 8),
    ...buildKeywords(text).slice(0, 6).map((item) => humanName(item)),
  ]).slice(0, 8);
  const importantPoints = unique([
    ...sentencesMatching(sentences, /(important|key|main|focus|learn|understand|review|practice|study|exam|assignment)/i, 8),
    ...firstSentences(text, 4),
  ]).slice(0, 8);
  const questions = unique([
    ...sentencesMatching(sentences, /(question|exercise|problem|task|activity|quiz|assignment|homework)/i, 6),
    "What is the main topic or concept?",
    "What should the reader study or remember?",
  ]).slice(0, 6);
  const summaries = buildSummaries(text, unique([...keyThemes, ...importantPoints]), "Academic Content");
  return {
    ...summaries,
    keyFindings: unique([...keyThemes, ...importantPoints]).slice(0, 7),
    typeAnalysis: { topics: keyThemes, keyThemes, importantPoints, questions },
    recommendations: [
      "Turn the key topics into short revision notes.",
      "Focus on definitions, examples, and exam-style prompts first.",
    ],
  };
}

function analyzeProjectDocumentation(text) {
  const sentences = sentenceList(text).map((sentence) => sentence.trim());
  const objectives = unique([...extractSectionLines(text, ["objectives", "goals"]), ...sentencesMatching(sentences, /(objective|goal|aim|purpose)/i, 5)]).slice(0, 8);
  const scope = unique([...extractSectionLines(text, ["scope"]), ...sentencesMatching(sentences, /(scope|in scope|out of scope|covers|includes)/i, 5)]).slice(0, 8);
  const requirements = unique([...extractSectionLines(text, ["requirements", "functional requirements"]), ...sentencesMatching(sentences, /(requirement|must|shall|user can|system should)/i, 8)]).slice(0, 10);
  const deliverables = unique([...extractSectionLines(text, ["deliverables"]), ...sentencesMatching(sentences, /(deliverable|milestone|release|handover|output)/i, 8)]).slice(0, 8);
  const risks = sentencesMatching(sentences, /(risk|dependency|constraint|blocker|delay|issue|assumption)/i, 6);
  const summaries = buildSummaries(text, unique([...objectives, ...requirements, ...deliverables]), "Project Documentation");
  return {
    ...summaries,
    keyFindings: unique([...objectives, ...requirements, ...deliverables, ...risks]).slice(0, 7),
    typeAnalysis: { objectives, scope, requirements, deliverables, risks },
    risks,
    recommendations: unique([
      risks.length ? "Convert project risks into owners, mitigation steps, and review dates." : "",
      deliverables.length ? "Validate deliverables against scope before execution begins." : "",
    ]),
  };
}

function analyzeInvoice(text) {
  const values = labelValue(text, ["Vendor", "Amount Due", "Total", "Invoice Date", "Due Date", "Payment Status"], 90);
  const entities = extractEntities(text);
  const vendor = values.Vendor || entities.organizations[0] || "";
  const amount = values["Amount Due"] || values.Total || entities.amounts[0] || "";
  const invoiceDate = values["Invoice Date"] || entities.dates[0] || "";
  const dueDate = values["Due Date"] || entities.dates[1] || "";
  const paymentStatus = values["Payment Status"] || (/paid/i.test(text) ? "Paid" : /overdue/i.test(text) ? "Overdue" : "");
  const findings = unique([
    vendor ? `Vendor: ${vendor}` : "",
    amount ? `Amount: ${amount}` : "",
    invoiceDate ? `Invoice date: ${invoiceDate}` : "",
    dueDate ? `Due date: ${dueDate}` : "",
    paymentStatus ? `Payment status: ${paymentStatus}` : "",
  ]);
  const summaries = buildSummaries(text, findings, "Invoice");
  return {
    ...summaries,
    keyFindings: findings,
    typeAnalysis: { vendor, amount, invoiceDate, dueDate, paymentStatus },
    kpis: amount ? [makeKpi("Amount", amount, "The invoice amount was extracted from the document.")] : [],
    risks: /overdue|past due|late fee/i.test(text) ? ["The invoice appears to mention overdue payment or late fees."] : [],
    recommendations: dueDate ? [`Pay or reconcile the invoice by ${dueDate}.`] : [],
  };
}

function analyzeMedicalReport(text) {
  const sentences = sentenceList(text).map((sentence) => sentence.trim());
  const patientInformation = unique([
    ...sentencesMatching(sentences, /(patient|age|gender|dob|mrn|id)/i, 5),
    ...extractEntities(text).names.slice(0, 2),
  ]).slice(0, 8);
  const findings = sentencesMatching(sentences, /(finding|observed|shows?|reveals?|normal|abnormal|elevated|reduced|positive|negative)/i, 8);
  const diagnosis = sentencesMatching(sentences, /(diagnosis|impression|assessment|consistent with|suggestive of)/i, 6);
  const recommendations = sentencesMatching(sentences, /(recommend|follow up|treatment|medication|consult|repeat|monitor|advised)/i, 6);
  const summaries = buildSummaries(text, unique([...findings, ...diagnosis, ...recommendations]), "Medical Report");
  return {
    ...summaries,
    keyFindings: unique([...findings, ...diagnosis]).slice(0, 7),
    typeAnalysis: { patientInformation, findings, diagnosis, recommendations },
    risks: sentencesMatching(sentences, /(critical|urgent|severe|abnormal|risk|positive|elevated)/i, 6),
    recommendations,
  };
}

function analyzeGeneral(text) {
  const sentences = firstSentences(text, 8);
  const risks = sentencesMatching(sentences, /(risk|issue|problem|concern|delay|urgent|critical)/i, 6);
  const recommendations = sentencesMatching(sentences, /(recommend|should|must|next|action|follow up)/i, 6);
  const summaries = buildSummaries(text, sentences, "General Text");
  return {
    ...summaries,
    keyFindings: sentences.slice(0, 7),
    typeAnalysis: {
      keyPoints: sentences.slice(0, 7),
      topics: buildKeywords(text).slice(0, 8),
      entities: extractEntities(text),
      risks,
      recommendations,
    },
    risks,
    recommendations,
  };
}

function typeSpecificAnalysis(text, documentType) {
  if (documentType === "Research Paper") return analyzeResearchPaper(text);
  if (documentType === "Resume") return analyzeResume(text);
  if (documentType === "Legal Contract") return analyzeLegalContract(text);
  if (documentType === "Meeting Notes") return analyzeMeetingNotes(text);
  if (documentType === "Academic Content") return analyzeAcademicContent(text);
  if (documentType === "Project Documentation") return analyzeProjectDocumentation(text);
  if (documentType === "Invoice") return analyzeInvoice(text);
  if (documentType === "Medical Report") return analyzeMedicalReport(text);
  if (documentType === "Business Report" || documentType === "Financial Report") return analyzeBusinessLike(text, documentType);
  return analyzeGeneral(text);
}

function normalizeTypeAnalysis(documentType, typeAnalysis) {
  const normalized = {};
  (TYPE_FIELDS[documentType] || TYPE_FIELDS["General Text"]).forEach((field) => {
    const value = typeAnalysis?.[field];
    normalized[field] = value === undefined ? [] : value;
  });
  return { ...typeAnalysis, ...normalized };
}

function analyzeDocument(text, kind = "document") {
  const normalized = cleanText(text);
  const documentType = detectDocumentType(normalized, kind);
  const specific = typeSpecificAnalysis(normalized, documentType);
  const entities = extractEntities(normalized);
  const isBusinessLike = documentType === "Business Report" || documentType === "Financial Report";
  const businessFallback = isBusinessLike
    ? specific
    : {};
  const kpis = specific.kpis?.length ? specific.kpis : businessFallback.kpis || [];
  const risks = unique([...(specific.risks || []), ...(businessFallback.risks || [])]).slice(0, 6);
  const recommendations = unique([...(specific.recommendations || []), ...(businessFallback.recommendations || [])]).slice(0, 6);
  const opportunities = unique([...(specific.opportunities || []), ...(businessFallback.opportunities || [])]).slice(0, 6);
  const trends = unique([...(specific.trends || []), ...(businessFallback.trends || [])]).slice(0, 6);
  const keyFindings = unique(specific.keyFindings?.length ? specific.keyFindings : businessFallback.keyFindings || []).slice(0, 8);
  const typeAnalysis = isBusinessLike
    ? { kpis, risks, opportunities, recommendations, trends }
    : specific.typeAnalysis || {};

  return {
    ...DEFAULT_ANALYSIS,
    documentType,
    executiveSummary: specific.executiveSummary,
    shortSummary: specific.shortSummary,
    detailedSummary: specific.detailedSummary,
    keyFindings,
    typeAnalysis: normalizeTypeAnalysis(documentType, typeAnalysis),
    entities,
    keywords: buildKeywords(normalized),
    kpis,
    trends,
    anomalies: unique([...(specific.anomalies || []), ...(businessFallback.anomalies || [])]).slice(0, 4),
    risks,
    opportunities,
    recommendations,
    suggestedQuestions: suggestedQuestionsFor(documentType),
    alertStatus: risks.length ? "Warning" : "Normal",
  };
}

function suggestedQuestionsFor(documentType) {
  const questions = {
    "Business Report": ["Which KPIs need immediate attention?", "What risks are mentioned?", "What actions should be taken?"],
    "Financial Report": ["What are the important financial metrics?", "What risks are mentioned?", "What trends are visible?"],
    "Academic Content": ["What are the main topics?", "What should I study first?", "What questions or exercises are included?"],
    "Research Paper": ["What are the key findings?", "What methodology was used?", "What future work is suggested?"],
    Resume: ["What are the important skills?", "What experience stands out?", "What education is listed?"],
    "Legal Contract": ["What deadlines exist?", "What obligations are listed?", "What risks are mentioned?"],
    "Meeting Notes": ["What actions should be taken?", "Who owns each action?", "What decisions were made?"],
    Invoice: ["What amount is due?", "What is the due date?", "Who is the vendor?"],
    "Medical Report": ["What are the findings?", "What diagnosis is mentioned?", "What recommendations are listed?"],
    "Project Documentation": ["What are the requirements?", "What deliverables are listed?", "What risks are mentioned?"],
    "General Text": ["What are the key points?", "What entities are mentioned?", "What actions should be taken?"],
  };
  return questions[documentType] || questions["General Text"];
}

function localAnalysis(text, kind) {
  return kind === "dashboard" ? analyzeDashboard(text) : analyzeDocument(text, kind);
}

function extractJson(raw) {
  const cleaned = String(raw || "").replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("AI returned invalid JSON.");
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function gemini(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.15, responseMimeType: "application/json" },
      }),
      signal: AbortSignal.timeout(45000),
    },
  );
  if (!response.ok) throw new Error(`Gemini API error (${response.status})`);
  const body = await response.json();
  return body.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
}

function mergeAnalysis(fallback, aiResult) {
  const validTypes = [
    ...DOCUMENT_TYPES,
    "Business Dashboard", "Education Dashboard", "Medical Dashboard", "General Dashboard",
  ];
  const documentType = validTypes.includes(aiResult.documentType) ? aiResult.documentType : fallback.documentType;
  return {
    ...fallback,
    ...aiResult,
    analysisVersion: 4,
    documentType,
    entities: { ...fallback.entities, ...(aiResult.entities || {}) },
    typeAnalysis: normalizeTypeAnalysis(documentType, { ...fallback.typeAnalysis, ...(aiResult.typeAnalysis || {}) }),
    keywords: aiResult.keywords?.length ? aiResult.keywords : fallback.keywords,
    shortSummary: aiResult.shortSummary || fallback.shortSummary,
    executiveSummary: aiResult.executiveSummary || fallback.executiveSummary,
    detailedSummary: aiResult.detailedSummary || fallback.detailedSummary,
  };
}

async function analyze(text, kind) {
  const fallback = localAnalysis(text, kind);
  if (!process.env.GEMINI_API_KEY) return fallback;
  const typeList = kind === "dashboard"
    ? ["Business Dashboard", "Education Dashboard", "Medical Dashboard", "General Dashboard"]
    : DOCUMENT_TYPES;
  const schema = {
    ...DEFAULT_ANALYSIS,
    documentType: typeList.join(" | "),
    typeAnalysis: "Object with fields matching the detected document type",
  };
  const prompt = `You are a universal document intelligence analyst. First classify the content as exactly one of: ${typeList.join(", ")}.
Then analyze it using fields appropriate to that type:
${JSON.stringify(kind === "dashboard" ? { "Business Dashboard": TYPE_FIELDS["Business Report"], "Education Dashboard": ["metrics", "trends", "risks", "recommendations"], "Medical Dashboard": ["metrics", "findings", "risks", "recommendations"], "General Dashboard": ["metrics", "trends", "keyPoints", "recommendations"] } : TYPE_FIELDS)}
Return only valid JSON matching this schema: ${JSON.stringify(schema)}.
Always include documentType, shortSummary, executiveSummary, detailedSummary, keywords, entities, keyFindings, typeAnalysis, and any legacy business fields that apply.
Write summaries in clear, human-readable plain language. KPI objects require name, value, and a one-sentence explanation. Do not invent missing facts.
TEXT:
${cleanText(text).slice(0, 45000)}`;
  try {
    const aiResult = extractJson(await gemini(prompt));
    return mergeAnalysis(fallback, aiResult);
  } catch (error) {
    console.error("Gemini analysis failed; using local analysis:", error.message);
    return fallback;
  }
}

function parseStructuredContext(context) {
  const marker = "STRUCTURED ANALYSIS:";
  const index = context.indexOf(marker);
  if (index < 0) return null;
  try {
    return JSON.parse(context.slice(index + marker.length).trim());
  } catch {
    return null;
  }
}

function formatAnswer(title, items, intro) {
  const cleanItems = unique(items).slice(0, 8);
  if (!cleanItems.length) return `I could not find clear ${title.toLowerCase()} in the uploaded content. Try asking about a specific section, metric, or topic mentioned in the document.`;
  const lead = intro || `Here is what the uploaded content says about ${title.toLowerCase()}:`;
  const bullets = cleanItems.map((item) => {
    const text = typeof item === "string" ? item : JSON.stringify(item);
    return `• ${text}`;
  }).join("\n");
  return `${lead}\n\n${bullets}\n\nTakeaway: Review these points against the source document to confirm accuracy before acting on them.`;
}

function flattenTypeField(analysis, fields) {
  return fields.flatMap((field) => {
    const value = analysis.typeAnalysis?.[field];
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") {
      return Object.entries(value).map(([key, item]) => `${humanName(key)}: ${Array.isArray(item) ? item.join(", ") : item}`);
    }
    return value ? [String(value)] : [];
  });
}

function answerFromStructured(question, structured) {
  if (!structured) return null;
  const analyses = [structured.document, structured.dashboard].filter(Boolean);
  const collect = (field) => analyses.flatMap((analysis) => analysis[field] || []);
  const collectType = (...fields) => analyses.flatMap((analysis) => flattenTypeField(analysis, fields));
  const lower = question.toLowerCase();

  const wantsFindings = /findings?|highlights?|important points?/.test(lower);
  const wantsRecommendations = /recommend|action|next step|should (?:we|i|be)|todo|follow up/.test(lower);
  const wantsRisks = /risk|concern|issue|threat|problem|watch/.test(lower);
  const compoundCount = [wantsFindings, wantsRecommendations, wantsRisks].filter(Boolean).length;
  if (compoundCount >= 2) {
    const sections = [];
    if (wantsFindings) {
      const items = [...collect("keyFindings"), ...collectType("keyFindings", "findings", "importantPoints")];
      if (items.length) sections.push(`Key findings:\n${items.slice(0, 6).map((i) => `• ${i}`).join("\n")}`);
    }
    if (wantsRisks) {
      const items = [...collect("risks"), ...collectType("risks")];
      if (items.length) sections.push(`Risks:\n${items.slice(0, 5).map((i) => `• ${i}`).join("\n")}`);
    }
    if (wantsRecommendations) {
      const items = [...collect("recommendations"), ...collectType("actionItems")];
      if (items.length) sections.push(`Recommendations:\n${items.slice(0, 5).map((i) => `• ${i}`).join("\n")}`);
    }
    if (sections.length) {
      return `${sections.join("\n\n")}\n\nTakeaway: Review these points against the source document before acting on them.`;
    }
  }

  if (/document type|type of document|classification|classify/.test(lower)) {
    return formatAnswer("Detected document type", analyses.map((analysis) => analysis.documentType), "I identified the uploaded content as:");
  }
  if (/summary|summarize|executive|overview|explain/.test(lower)) {
    const parts = analyses.map((analysis) => {
      const lines = [`${analysis.documentType}:`];
      if (analysis.executiveSummary) lines.push(analysis.executiveSummary);
      if (analysis.keyFindings?.length) {
        lines.push("");
        lines.push("Key findings:");
        analysis.keyFindings.slice(0, 4).forEach((f) => lines.push(`• ${f}`));
      }
      if (analysis.recommendations?.length) {
        lines.push("");
        lines.push("Top recommendation:");
        lines.push(`• ${analysis.recommendations[0]}`);
      }
      return lines.join("\n");
    });
    return parts.join("\n\n") || "I could not build a summary from the uploaded content.";
  }
  if (/key findings?|important findings?|highlights?/.test(lower)) return formatAnswer("Key findings", [...collect("keyFindings"), ...collectType("keyFindings")], "The main takeaways are:");
  if (/skill|technology|tools?/.test(lower)) return formatAnswer("Skills", collectType("skills"), "The strongest skill signals I found are:");
  if (/method|methodology|approach/.test(lower)) return formatAnswer("Methodology", collectType("methodology"), "The document describes the method like this:");
  if (/future work|future research|next research/.test(lower)) return formatAnswer("Future work", collectType("futureWork"), "The future directions mentioned are:");
  if (/conclusion/.test(lower)) return formatAnswer("Conclusions", collectType("conclusions"), "The concluding points are:");
  if (/deadline|due date|date exist|expiry|expiration|renewal/.test(lower)) return formatAnswer("Deadlines", collectType("deadlines", "dueDate", "invoiceDate"), "Important dates and deadlines:");
  if (/action|next step|what should|follow up|todo/.test(lower)) return formatAnswer("Actions", [...collectType("actionItems"), ...collect("recommendations")], "Useful next steps are:");
  if (/owner|assigned|responsible/.test(lower)) return formatAnswer("Assigned owners", collectType("assignedOwners"), "The responsible people or owners are:");
  if (/parties|party|clause|obligation|contract/.test(lower)) return formatAnswer("Legal details", collectType("parties", "importantClauses", "obligations"), "The contract details I could extract are:");
  if (/vendor|amount|invoice|payment/.test(lower)) return formatAnswer("Invoice details", collectType("vendor", "amount", "invoiceDate", "dueDate", "paymentStatus"), "The invoice details are:");
  if (/patient|diagnosis|medical|treatment|health|clinical/.test(lower)) return formatAnswer("Medical details", collectType("patientInformation", "findings", "diagnosis", "recommendations"), "The health-related details I found are:");
  if (/requirement|deliverable|scope|objective|project/.test(lower)) return formatAnswer("Project details", collectType("objectives", "scope", "requirements", "deliverables"), "The project details are:");
  if (/education|experience|project|certification|course|lesson|assignment|class|syllabus/.test(lower)) return formatAnswer("Education details", collectType("topics", "keyThemes", "importantPoints", "education", "experience", "projects", "certifications"), "The education-related details are:");
  if (/name|organization|date|location|email|phone|entity|entities/.test(lower)) {
    const entityLines = analyses.flatMap((analysis) => {
      const entities = analysis.entities || {};
      return Object.entries(entities)
        .filter(([key, values]) => !["people", "companies"].includes(key) && values?.length)
        .map(([key, values]) => `${humanName(key)}: ${values.join(", ")}`);
    });
    return formatAnswer("Entities", entityLines, "The people, organizations, dates, and contact details I found are:");
  }
  if (/important/.test(lower)) return formatAnswer("Key findings", [...collect("keyFindings"), ...collectType("keyFindings")], "The most important findings are:");
  if (/risk|issue|concern|threat|problem/.test(lower)) return formatAnswer("Main risks", [...collect("risks"), ...collectType("risks")], "The main risks and watch-outs are:");
  if (/opportunit|potential|where.*grow/.test(lower)) return formatAnswer("Opportunities", collect("opportunities"), "The main opportunities are:");
  if (/recommend|improve/.test(lower)) return formatAnswer("Recommended actions", collect("recommendations"), "The recommended actions are:");
  if (/trend|increase|decrease|growth|decline/.test(lower)) return formatAnswer("Trends", collect("trends"), "The notable trends are:");
  if (/anomal|unusual|unexpected|spike|outlier/.test(lower)) return formatAnswer("Anomalies", collect("anomalies"), "The unusual movements I found are:");
  if (/kpi|metric|revenue|profit|sales|customer|churn|delay|margin|conversion/.test(lower)) {
    const kpis = collect("kpis").map((kpi) => `${kpi.name}: ${kpi.value}. ${kpi.explanation}`);
    const terms = lower.match(/revenue|profit|sales|customers?|churn|delay|margin|conversion|growth/g) || [];
    const filtered = terms.length ? kpis.filter((kpi) => terms.some((term) => kpi.toLowerCase().includes(term))) : kpis;
    return formatAnswer("KPI details", filtered.length ? filtered : kpis, "Here is the KPI breakdown:");
  }
  return null;
}

function buildGeneralStructuredAnswer(question, structured) {
  if (!structured) return null;
  const analyses = [structured.document, structured.dashboard].filter(Boolean);
  if (!analyses.length) return null;

  const lower = question.toLowerCase();
  const terms = unique((lower.match(/[a-z]{4,}/g) || []).filter((word) => !STOP_WORDS.has(word)));
  const parts = [];

  const types = analyses.map((a) => a.documentType).join(" and ");
  parts.push(`Based on your uploaded ${types}, here is a detailed answer to your question:`);
  parts.push("");

  analyses.forEach((analysis) => {
    const label = analysis.documentType;
    if (analysis.executiveSummary) {
      parts.push(`Summary (${label}):`);
      parts.push(analysis.executiveSummary);
      parts.push("");
    }
  });

  const allFindings = analyses.flatMap((a) => a.keyFindings || []);
  const matchedFindings = terms.length
    ? allFindings.filter((finding) => terms.some((term) => finding.toLowerCase().includes(term)))
    : allFindings;
  const findingsToShow = (matchedFindings.length ? matchedFindings : allFindings).slice(0, 5);
  if (findingsToShow.length) {
    parts.push("Key points:");
    findingsToShow.forEach((item) => parts.push(`• ${item}`));
    parts.push("");
  }

  const recommendations = analyses.flatMap((a) => a.recommendations || []).slice(0, 4);
  if (recommendations.length && /what|how|should|recommend|next|action|do/.test(lower)) {
    parts.push("Suggested next steps:");
    recommendations.forEach((item) => parts.push(`• ${item}`));
    parts.push("");
  }

  const risks = analyses.flatMap((a) => a.risks || []).slice(0, 3);
  if (risks.length && /risk|concern|issue|problem|watch|attention/.test(lower)) {
    parts.push("Risks to watch:");
    risks.forEach((item) => parts.push(`• ${item}`));
    parts.push("");
  }

  if (parts.length <= 3) return null;
  parts.push("You can ask a follow-up about any specific finding, metric, deadline, or recommendation.");
  return parts.join("\n");
}

function formatChatHistory(history) {
  if (!history?.length) return "";
  return history
    .slice(-10)
    .map((entry) => `${entry.role === "user" ? "User" : "Assistant"}: ${entry.message}`)
    .join("\n");
}

async function answerQuestion(question, context, chatHistory = []) {
  const structured = parseStructuredContext(context);
  const historyBlock = formatChatHistory(chatHistory);

  if (process.env.GEMINI_API_KEY) {
    try {
      const raw = await gemini(`You are InsightFlow AI, a helpful document intelligence assistant. Answer the user's question using ONLY the provided context (extracted text and structured analysis). Be specific, detailed, and grounded in the data.

Rules:
- Give a clear direct answer in 1-2 sentences first
- Then provide 3-5 bullet points with specific evidence from the context
- End with a brief actionable takeaway when relevant
- If the question refers to prior conversation, use the chat history
- Do not invent facts not present in the context
- Use plain language a non-expert can understand
- For medical content, remind the user this is informational only, not medical advice

Return JSON: {"answer":"..."}

${historyBlock ? `CONVERSATION HISTORY:\n${historyBlock}\n\n` : ""}QUESTION: ${question}
CONTEXT: ${context.slice(0, 45000)}`);
      const answer = extractJson(raw).answer;
      if (answer) return answer;
    } catch (error) {
      console.error("Gemini chat failed; using local answer:", error.message);
    }
  }

  const structuredAnswer = answerFromStructured(question, structured);
  if (structuredAnswer) return structuredAnswer;

  const generalAnswer = buildGeneralStructuredAnswer(question, structured);
  if (generalAnswer) return generalAnswer;

  const rawText = context.split("STRUCTURED ANALYSIS:")[0].trim();
  const terms = unique((question.toLowerCase().match(/[a-z]{4,}/g) || []).filter((word) => !STOP_WORDS.has(word)));
  const ranked = sentenceList(rawText)
    .map((sentence) => ({
      sentence: sentence.trim(),
      score: terms.filter((term) => sentence.toLowerCase().includes(term)).length,
    }))
    .filter((item) => item.score > 0 && item.sentence.length > 20)
    .sort((a, b) => b.score - a.score);

  if (ranked.length) {
    const topMatches = ranked.slice(0, 4);
    return `Based on the uploaded content, here is what I found related to your question:\n\n${topMatches.map((item) => `• ${item.sentence}`).join("\n")}\n\nFor more detail, try asking about specific topics like key findings, risks, deadlines, skills, KPIs, or recommendations.`;
  }

  const analyses = structured ? [structured.document, structured.dashboard].filter(Boolean) : [];
  if (analyses.length) {
    const fallbackParts = [`I searched the uploaded content but could not find a direct match for "${question}".`, "", "Here is an overview of what is available:"];
    analyses.forEach((analysis) => {
      fallbackParts.push(`• ${analysis.documentType}: ${analysis.executiveSummary || analysis.shortSummary || "Analysis available."}`);
    });
    fallbackParts.push("", "Try asking: What are the key findings? What risks are mentioned? What actions are recommended?");
    return fallbackParts.join("\n");
  }

  return "I could not find that information in the uploaded content. Try asking about findings, risks, skills, deadlines, actions, KPIs, trends, or recommendations.";
}

async function combineInsights(documentUpload, dashboardUpload) {
  const base = { document: documentUpload?.analysis || null, dashboard: dashboardUpload?.analysis || null };
  if (!documentUpload || !dashboardUpload || !process.env.GEMINI_API_KEY) return base;
  try {
    const raw = await gemini(`Connect these analyses without inventing causation. Return JSON:
{"connections":[],"risks":[],"opportunities":[],"recommendations":[]}
Each item should be a clear, human-readable sentence explaining how the document and dashboard relate.
DATA: ${JSON.stringify(base).slice(0, 45000)}`);
    return { ...base, combined: extractJson(raw) };
  } catch {
    return base;
  }
}

function getChatSuggestions(documentUpload, dashboardUpload) {
  const suggestions = [];
  if (documentUpload?.analysis?.suggestedQuestions) {
    suggestions.push(...documentUpload.analysis.suggestedQuestions);
  }
  if (dashboardUpload?.analysis?.suggestedQuestions) {
    suggestions.push(...dashboardUpload.analysis.suggestedQuestions);
  }
  const defaults = [
    "What are the key findings?",
    "What risks need attention?",
    "What actions should be taken next?",
  ];
  return unique([...suggestions, ...defaults]).slice(0, 6);
}

function buildContextSummary(documentUpload, dashboardUpload) {
  const parts = [];
  if (documentUpload) {
    const type = documentUpload.analysis?.documentType || "Document";
    parts.push(`Document: ${documentUpload.original_name} (${type})`);
  }
  if (dashboardUpload) {
    const type = dashboardUpload.analysis?.documentType || dashboardUpload.analysis?.dashboardDomain || "Dashboard";
    parts.push(`Dashboard: ${dashboardUpload.original_name} (${type})`);
  }
  return parts.join(" · ");
}

module.exports = {
  analyze,
  answerQuestion,
  combineInsights,
  localAnalysis,
  getChatSuggestions,
  buildContextSummary,
};
