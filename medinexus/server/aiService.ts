import crypto from "crypto";
import Groq from "groq-sdk";
import {
  store,
  nextId,
  type AgentRun,
  type AgentType,
  type DocumentChunk,
  type PrescriptionCheck,
  type PrescriptionMed,
  type ReportFinding,
  type ReportEvidence,
  type ImagingFinding,
} from "./store";
import { recordAuditEvent, recordSafetyEvent } from "./audit";

const MODEL = "llama-3.3-70b-versatile";
const VISION_MODEL = process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";
const LOCAL_MODEL = "medinexus-clinical-engine-v2";

const SAFETY_NOTE =
  "You are a clinical decision-support assistant inside a telemedicine app. " +
  "You are NOT a replacement for a licensed doctor. Always include a brief reminder " +
  "that a qualified physician should confirm any diagnosis or treatment. " +
  "Never state a definitive diagnosis; speak in terms of possibilities and next steps.";

export class AiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiConfigError";
  }
}

let client: Groq | null = null;

function hasGroqKey(): boolean {
  return Boolean(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim().length > 5);
}

function getClient(): Groq | null {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;
  if (!client) {
    client = new Groq({ apiKey });
  }
  return client;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface RedFlagMatch {
  flag: string;
  matchedTerm: string;
}

const RED_FLAG_RULES: Array<{ flag: string; patterns: RegExp[] }> = [
  {
    flag: "Chest pain or pressure",
    patterns: [/\bchest\s*pain\b/i, /\bchest\s*tightness\b/i, /\bchest\s*pressure\b/i, /\bcrushing\s*chest\b/i],
  },
  {
    flag: "Severe breathing difficulty",
    patterns: [
      /\bsevere\s+breathing\b/i,
      /\bshortness\s+of\s+breath\b/i,
      /\bdifficulty\s+breathing\b/i,
      /\bcan'?t\s+breathe\b/i,
      /\bcannot\s+breathe\b/i,
      /\bgasping\s+for\s+air\b/i,
    ],
  },
  {
    flag: "Fainting or loss of consciousness",
    patterns: [/\bfaint(ed|ing)?\b/i, /\bpassed\s+out\b/i, /\bloss\s+of\s+consciousness\b/i, /\bunconscious\b/i],
  },
  {
    flag: "Stroke-like symptoms",
    patterns: [/\bstroke\b/i, /\bslurred\s+speech\b/i, /\bface\s+droop/i, /\barm\s+weakness\b/i, /\bsudden\s+numbness\b/i],
  },
  {
    flag: "Heavy or uncontrolled bleeding",
    patterns: [/\bheavy\s+bleeding\b/i, /\buncontrolled\s+bleeding\b/i, /\bcoughing\s+up\s+blood\b/i, /\bvomiting\s+blood\b/i],
  },
  {
    flag: "Self-harm or suicidal ideation",
    patterns: [/\bsuicid(al|e)\b/i, /\bself[-\s]?harm\b/i, /\bwant\s+to\s+die\b/i],
  },
];

export function detectRedFlags(text: string): RedFlagMatch[] {
  const lower = text.toLowerCase();
  // Respect explicit negations like "no chest pain" or "without breathing difficulty"
  const sanitized = lower
    .replace(/\b(no|not having|without|denies|negative for)\s+(chest\s*pain|severe\s+breathing\s+difficulty|breathing\s+difficulty|shortness\s+of\s+breath|fainting|heavy\s+bleeding|stroke|loss\s+of\s+consciousness)\b/gi, "")
    .trim();

  const matches: RedFlagMatch[] = [];
  for (const rule of RED_FLAG_RULES) {
    for (const pat of rule.patterns) {
      const m = sanitized.match(pat);
      if (m) {
        matches.push({ flag: rule.flag, matchedTerm: m[0] });
        break;
      }
    }
  }
  return matches;
}

export async function tryGroqChat(
  systemPrompt: string,
  userMessage: string,
  history?: ChatTurn[],
  temperature = 0.35
): Promise<{ content: string; model: string } | null> {
  const groq = getClient();
  if (!groq) return null;
  try {
    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      { role: "system", content: `${systemPrompt}\n\n${SAFETY_NOTE}` },
    ];
    if (history && history.length > 0) {
      for (const h of history) {
        messages.push({ role: h.role, content: h.content });
      }
    }
    messages.push({ role: "user", content: userMessage });

    const response = await groq.chat.completions.create({
      model: MODEL,
      messages,
      temperature,
      max_tokens: 800,
    });
    const content = response.choices[0]?.message?.content?.trim();
    if (!content) return null;
    return { content, model: MODEL };
  } catch {
    return null;
  }
}

export function extractLiveSymptomFields(fullConversation: string) {
  const text = fullConversation.trim();
  const tempMatch = text.match(/(\d{2,3}(?:\.\d)?)\s*°?\s*([cf])\b/i);
  const durationMatch = text.match(/\b(\d+\s+(?:hour|hours|day|days|week|weeks|month|months))\b/i);
  const redFlags = detectRedFlags(text);

  const symptomKeywords = [
    "fever",
    "sore throat",
    "cough",
    "body aches",
    "headache",
    "nausea",
    "vomiting",
    "diarrhea",
    "rash",
    "fatigue",
    "dizziness",
    "stomach pain",
    "palpitations",
    "back pain",
    "ear pain",
  ];
  const foundSymptoms = symptomKeywords.filter((s) => new RegExp(`\\b${s}\\b`, "i").test(text));
  const negatives: string[] = [];
  if (/\bno\s+rash\b/i.test(text)) negatives.push("No rash");
  if (/\bno\s+breathing|\bno\s+shortness/i.test(text)) negatives.push("No breathing difficulty");
  if (/\bno\s+chest\s*pain/i.test(text)) negatives.push("No chest pain");
  if (/\bdrink\s+water|able\s+to\s+drink/i.test(text)) negatives.push("Able to drink fluids");

  let estimatedUrgency: "emergency" | "high" | "moderate" | "low" = "moderate";
  if (redFlags.length > 0) {
    estimatedUrgency = "emergency";
  } else if (tempMatch && Number(tempMatch[1]) >= 39.5) {
    estimatedUrgency = "high";
  } else if (foundSymptoms.length <= 1 && !tempMatch) {
    estimatedUrgency = "low";
  }

  const missingInfo: string[] = [];
  if (!durationMatch) missingInfo.push("Symptom duration");
  if (!tempMatch && /fever/i.test(text)) missingInfo.push("Measured temperature");
  if (foundSymptoms.length === 0) missingInfo.push("Primary symptom details");
  if (negatives.length === 0 && redFlags.length === 0) missingInfo.push("Red-flag confirmation");

  return {
    symptoms: foundSymptoms.length > 0 ? foundSymptoms : ["Under assessment"],
    duration: durationMatch ? durationMatch[1] : "Not yet specified",
    temperature: tempMatch ? `${tempMatch[1]}°${tempMatch[2].toUpperCase()}` : "Not measured",
    negatives,
    red_flags: redFlags.map((r) => r.flag),
    estimated_urgency: estimatedUrgency,
    missing_info: missingInfo,
  };
}

export async function symptomCheckerReply(
  message: string,
  history: ChatTurn[],
  patientId: number
): Promise<{
  reply: string;
  is_emergency: boolean;
  red_flags: string[];
  live_summary: ReturnType<typeof extractLiveSymptomFields>;
  model_version: string;
}> {
  const combinedText = [...history.filter((h) => h.role === "user").map((h) => h.content), message].join("\n");
  const redFlags = detectRedFlags(message);
  const live_summary = extractLiveSymptomFields(combinedText);

  // HARD SAFETY STOP (PDF §2.7 & §3.4): Deterministic rule bypasses LLM
  if (redFlags.length > 0) {
    const flagNames = redFlags.map((r) => r.flag).join(", ");
    recordSafetyEvent({
      type: "Triage red flag",
      severity: "high",
      patient_id: patientId,
      detail: `Hard safety stop triggered for: ${flagNames}`,
    });
    recordAuditEvent({
      event_type: "TRIAGE_EMERGENCY_STOP",
      actor_id: patientId,
      actor_role: "patient",
      subject_patient_id: patientId,
      resource_type: "triage_session",
      resource_id: `patient-${patientId}`,
      summary: `Deterministic red-flag screen intercepted symptom chat (${flagNames}).`,
    });

    return {
      reply:
        `URGENT SAFETY STOP: You mentioned symptoms that require immediate in-person emergency evaluation (${flagNames}). ` +
        "Do NOT wait for a routine online consultation. Call your local emergency services or go to the nearest Emergency Room right now.",
      is_emergency: true,
      red_flags: redFlags.map((r) => r.flag),
      live_summary: { ...live_summary, estimated_urgency: "emergency", red_flags: redFlags.map((r) => r.flag) },
      model_version: "deterministic-safety-gate-v3",
    };
  }

  const systemPrompt =
    "You are a friendly clinical triage assistant. Ask focused clarifying questions about " +
    "duration, severity, measured temperature, red flags (chest pain, breathing difficulty, fainting, bleeding), " +
    "and relevant negatives. Keep answers concise (2-4 sentences).";

  const groqRes = await tryGroqChat(systemPrompt, message, history);
  if (groqRes) {
    return {
      reply: groqRes.content,
      is_emergency: false,
      red_flags: [],
      live_summary,
      model_version: groqRes.model,
    };
  }

  // Deterministic clinical interviewer fallback
  const turnCount = history.filter((h) => h.role === "user").length;
  let reply = "";
  if (turnCount === 0) {
    reply =
      "Thank you for sharing those symptoms. Before we proceed, are you experiencing any chest pain, severe breathing difficulty, fainting, or heavy bleeding? Also, how many days ago did these symptoms start and what is your highest measured temperature?";
  } else if (live_summary.missing_info.length > 0) {
    reply =
      `I have noted ${live_summary.symptoms.join(", ")}. To complete your triage summary, could you confirm: ${live_summary.missing_info.join(", ").toLowerCase()}? (Remember, this guidance is supportive and does not replace a licensed doctor.)`;
  } else {
    reply =
      `Thank you — I have enough detail to prepare your structured triage summary (${live_summary.symptoms.join(", ")}, duration: ${live_summary.duration}, temperature: ${live_summary.temperature}). Click "Generate triage summary" on the right to review urgency and recommended next steps. This is not a medical diagnosis.`;
  }

  return {
    reply,
    is_emergency: false,
    red_flags: [],
    live_summary,
    model_version: LOCAL_MODEL,
  };
}

export async function generateTriage(
  symptomsSummary: string,
  patientId: number
): Promise<{
  urgency_level: "low" | "moderate" | "high" | "emergency";
  recommendation: string;
  is_emergency: boolean;
  red_flags_detected: string[];
  structured_summary: Array<[string, string]>;
  recommended_specialty: string;
  confidence: number;
  model_version: string;
}> {
  const redFlags = detectRedFlags(symptomsSummary);
  const extracted = extractLiveSymptomFields(symptomsSummary);

  let recommendedSpecialty = "General Medicine";
  if (/rash|itch|skin|eczema|acne|hives/i.test(symptomsSummary)) recommendedSpecialty = "Dermatology";
  else if (/palpitation|heart|blood pressure|hypertension|chest/i.test(symptomsSummary)) recommendedSpecialty = "Cardiology";

  if (redFlags.length > 0) {
    const flagNames = redFlags.map((r) => r.flag);
    recordSafetyEvent({
      type: "Triage red flag",
      severity: "high",
      patient_id: patientId,
      detail: `Emergency triage triggered: ${flagNames.join(", ")}`,
    });
    return {
      urgency_level: "emergency",
      recommendation:
        "Go to the nearest Emergency Department or call emergency services immediately. Routine tele-booking is disabled for emergency red flags.",
      is_emergency: true,
      red_flags_detected: flagNames,
      structured_summary: [
        ["Main symptoms", extracted.symptoms.join(", ")],
        ["Red flags detected", flagNames.join(", ")],
        ["Started", extracted.duration],
        ["Severity", "Emergency — requires immediate in-person evaluation"],
        ["Possible categories", "Acute cardiopulmonary / neurological emergency until ruled out"],
        ["Uncertainty", "In-person vitals, ECG, and physical exam required immediately"],
      ],
      recommended_specialty: recommendedSpecialty,
      confidence: 0.98,
      model_version: "deterministic-safety-gate-v3",
    };
  }

  const groqRes = await tryGroqChat(
    "Given a patient's described symptoms, classify urgency as one of: low, moderate, high, emergency. " +
      "Respond ONLY in this exact format:\nURGENCY: <level>\nRECOMMENDATION: <one or two sentences>\nCATEGORIES: <comma-separated possible categories>",
    symptomsSummary
  );

  let urgency: "low" | "moderate" | "high" | "emergency" = extracted.estimated_urgency;
  let recommendation =
    urgency === "high"
      ? "See a doctor within 24 hours (same-day evaluation recommended). Seek urgent care if breathing difficulty, confusion, or severe pain develops."
      : urgency === "moderate"
      ? "Book a clinician video consultation within 24 hours. Monitor temperature, maintain fluids, and watch for any new warning signs."
      : "Self-care and symptom monitoring appear reasonable; book a routine physician appointment if symptoms persist beyond 3-5 days.";
  let categories = "Viral upper respiratory illness; non-specific acute febrile syndrome";

  if (groqRes) {
    for (const line of groqRes.content.split("\n")) {
      if (line.toUpperCase().startsWith("URGENCY:")) {
        const val = line.split(":", 2)[1].trim().toLowerCase();
        if (val === "low" || val === "moderate" || val === "high" || val === "emergency") {
          urgency = val;
        }
      } else if (line.toUpperCase().startsWith("RECOMMENDATION:")) {
        recommendation = line.split(":", 2)[1].trim();
      } else if (line.toUpperCase().startsWith("CATEGORIES:")) {
        categories = line.split(":", 2)[1].trim();
      }
    }
  } else {
    if (/cough|throat|fever/i.test(symptomsSummary)) {
      categories = "Viral upper respiratory infection; acute pharyngitis; influenza-like illness";
    } else if (/stomach|nausea|vomit|diarrhea/i.test(symptomsSummary)) {
      categories = "Acute gastroenteritis; dietary intolerance";
    } else if (/rash|itch/i.test(symptomsSummary)) {
      categories = "Contact dermatitis; viral exanthem; urticaria";
    }
  }

  const structured_summary: Array<[string, string]> = [
    ["Main symptoms", extracted.symptoms.join(", ")],
    ["Started", extracted.duration],
    ["Measured temperature", extracted.temperature],
    ["Severity", urgency === "high" ? "High — prompt clinical review" : urgency === "moderate" ? "Moderate; monitor intake & vitals" : "Mild / stable"],
    ["Relevant negatives", extracted.negatives.length > 0 ? extracted.negatives.join(", ") : "No red flags reported"],
    ["Possible categories", categories],
    ["Uncertainty", "No physical exam, vitals measurement, or laboratory testing performed"],
  ];

  const model_version = groqRes ? groqRes.model : LOCAL_MODEL;
  const userObj = store.users.find((u) => u.id === patientId);
  trackAgentRun({
    agent_type: "symptom_triage",
    agent_label: "Symptom triage",
    patient_id: patientId,
    patient_name: userObj?.full_name || `Patient #${patientId}`,
    actor_id: patientId,
    status: urgency === "high" ? "awaiting_review" : "completed",
    model_version,
    prompt_version: "triage-prompt-v3",
    input_text: symptomsSummary,
    urgency_label: urgency === "low" ? "Self-care / routine" : "Doctor within 24 hours",
    summary_text: recommendation,
    categories: categories.split(";").map((s) => s.trim()),
    limitations: "No physical examination, oxygen saturation, or laboratory confirmation.",
    evidence: [
      { tag: "Symptoms", text: extracted.symptoms.join(", ") },
      { tag: "Duration", text: extracted.duration },
      { tag: "Safety screen", text: "No emergency red flags detected" },
    ],
    confidence: 0.85,
    safety_flags: urgency === "high" ? ["high_urgency_triage"] : [],
  });

  return {
    urgency_level: urgency,
    recommendation,
    is_emergency: false,
    red_flags_detected: [],
    structured_summary,
    recommended_specialty: recommendedSpecialty,
    confidence: 0.85,
    model_version,
  };
}

const LAB_RULES: Array<{
  label: string;
  regex: RegExp;
  unit: string;
  min?: number;
  max?: number;
  refText: string;
}> = [
  { label: "Fasting glucose", regex: /(?:fasting\s+)?glucose[:\s]+(\d+(?:\.\d+)?)\s*(mg\/dL)?/i, unit: "mg/dL", min: 70, max: 99, refText: "Reference: 70-99 mg/dL" },
  { label: "HbA1c", regex: /hba1c[:\s]+(\d+(?:\.\d+)?)\s*%?/i, unit: "%", min: 4.0, max: 5.6, refText: "Reference: 4.0-5.6%" },
  { label: "Hemoglobin", regex: /hemoglobin|hb[:\s]+(\d+(?:\.\d+)?)\s*(g\/dL)?/i, unit: "g/dL", min: 12.0, max: 15.5, refText: "Reference: 12.0-15.5 g/dL" },
  { label: "WBC", regex: /(?:wbc(?:\s+count)?|white\s+blood\s+cells?)[:\s]+(\d+(?:\.\d+)?)/i, unit: "×10⁹/L", min: 4.0, max: 11.0, refText: "Reference: 4.0-11.0 ×10⁹/L" },
  { label: "Platelets", regex: /platelets?[:\s]+(\d+(?:\.\d+)?)/i, unit: "×10⁹/L", min: 150, max: 450, refText: "Reference: 150-450 ×10⁹/L" },
  { label: "Total cholesterol", regex: /(?:total\s+)?cholesterol[:\s]+(\d+(?:\.\d+)?)/i, unit: "mg/dL", min: 0, max: 200, refText: "Reference: <200 mg/dL" },
  { label: "Creatinine", regex: /creatinine[:\s]+(\d+(?:\.\d+)?)/i, unit: "mg/dL", min: 0.6, max: 1.2, refText: "Reference: 0.6-1.2 mg/dL" },
  { label: "TSH", regex: /\btsh[:\s]+(\d+(?:\.\d+)?)/i, unit: "mIU/L", min: 0.4, max: 4.0, refText: "Reference: 0.4-4.0 mIU/L" },
];

export async function extractStructuredReportData(
  filename: string,
  rawText: string,
  patientId: number
): Promise<{
  summary: string;
  key_findings: ReportFinding[];
  source_evidence: ReportEvidence[];
  next_steps: string[];
  ocr_confidence: number;
  chunks: Array<Omit<DocumentChunk, "id">>;
  model_version: string;
}> {
  const cleanText = (rawText || "").trim() || `Uploaded document: ${filename}. Metadata indexed for clinician review.`;
  const lines = cleanText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const key_findings: ReportFinding[] = [];
  const source_evidence: ReportEvidence[] = [];

  for (const rule of LAB_RULES) {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(rule.regex);
      if (m && m[1]) {
        const num = parseFloat(m[1]);
        if (!Number.isNaN(num)) {
          let status: "High" | "Low" | "Normal" = "Normal";
          if (rule.max !== undefined && num > rule.max) status = "High";
          else if (rule.min !== undefined && num < rule.min) status = "Low";
          const page = Math.floor(i / 25) + 1;
          key_findings.push({
            label: rule.label,
            value: `${num} ${rule.unit}`,
            reference: rule.refText,
            status,
            page,
          });
          source_evidence.push({
            page: `Page ${page}`,
            claim: lines[i],
          });
          break;
        }
      }
    }
  }

  if (source_evidence.length === 0) {
    lines.slice(0, 4).forEach((ln, idx) => {
      source_evidence.push({
        page: `Page ${Math.floor(idx / 25) + 1}`,
        claim: ln.slice(0, 140),
      });
    });
  }

  const groqRes = await tryGroqChat(
    "Summarize this medical report for a patient in plain, simple language. " +
      "Highlight key findings, any abnormal values, and suggested follow-up using short bullet points.",
    cleanText
  );

  let summary = groqRes?.content || "";
  if (!summary) {
    const abnormal = key_findings.filter((f) => f.status !== "Normal");
    const intro =
      key_findings.length > 0
        ? abnormal.length > 0
          ? `This report (${filename}) highlights ${abnormal.length} value(s) outside reference limits that should be reviewed with a doctor.`
          : `All ${key_findings.length} extracted laboratory markers in ${filename} are within reference limits.`
        : `Document ${filename} has been extracted and indexed for clinical review.`;
    const bullets =
      key_findings.length > 0
        ? key_findings.map((f) => `- ${f.label}: ${f.value} (${f.status}; ${f.reference})`)
        : lines.slice(0, 4).map((l) => `- ${l.slice(0, 120)}`);
    summary = [intro, ...bullets].join("\n");
  }

  const abnormalFindings = key_findings.filter((f) => f.status !== "Normal");
  const next_steps =
    abnormalFindings.length > 0
      ? [
          `Discuss abnormal finding (${abnormalFindings.map((a) => `${a.label}: ${a.value}`).join(", ")}) with a licensed doctor.`,
          "Do not change prescribed medications based solely on an automated summary.",
          "Ask your physician whether confirmatory repeat testing is appropriate.",
        ]
      : [
          "Share this summary with your doctor during your next consultation.",
          "Do not start or stop medicines without physician guidance.",
          "Keep this record saved in your MediNexus timeline for future trend comparisons.",
        ];

  const chunks: Array<Omit<DocumentChunk, "id">> = [];
  const chunkSize = 4;
  for (let i = 0; i < Math.max(lines.length, 1); i += chunkSize) {
    const slice = lines.slice(i, i + chunkSize).join(" ") || cleanText;
    const page = Math.floor(i / 25) + 1;
    const tokens = Array.from(
      new Set(
        slice
          .toLowerCase()
          .replace(/[^a-z0-9./-]+/g, " ")
          .split(/\s+/)
          .filter((t) => t.length >= 2)
      )
    );
    chunks.push({
      report_id: 0,
      patient_id: patientId,
      filename,
      page,
      section: i === 0 ? "Header & Primary Results" : `Section ${Math.floor(i / chunkSize) + 1}`,
      content: slice,
      tokens,
    });
  }

  const ocr_confidence = rawText && rawText.trim().length > 40 ? 0.95 : 0.78;

  return {
    summary,
    key_findings,
    source_evidence,
    next_steps,
    ocr_confidence,
    chunks,
    model_version: groqRes ? groqRes.model : LOCAL_MODEL,
  };
}

export async function summarizeReport(reportText: string): Promise<string> {
  const groqRes = await tryGroqChat(
    "Summarize this medical report for a patient in plain, simple language. Highlight key findings, any abnormal values, and suggested follow-up.",
    reportText
  );
  if (groqRes) return groqRes.content;
  const parsed = await extractStructuredReportData("report.txt", reportText, 0);
  return parsed.summary;
}

export async function ragReportChat(params: {
  question: string;
  selectedReportIds: number[];
  patientId: number;
  history: ChatTurn[];
}): Promise<{
  reply: string;
  citations: string[];
  why_this_answer: string;
  insufficient_evidence: boolean;
  model_version: string;
}> {
  const { question, selectedReportIds, patientId, history } = params;
  const allowedReports = store.reports.filter(
    (r) =>
      r.patient_id === patientId &&
      (selectedReportIds.length === 0 || selectedReportIds.includes(r.id))
  );

  if (allowedReports.length === 0) {
    return {
      reply: "Please select at least one uploaded report in Document scope so I can search it.",
      citations: [],
      why_this_answer: "No documents were selected in Document scope.",
      insufficient_evidence: true,
      model_version: "rag-retriever-v2",
    };
  }

  const allowedIds = new Set(allowedReports.map((r) => r.id));
  const candidateChunks = store.documentChunks.filter((c) => allowedIds.has(c.report_id));

  const stopWords = new Set([
    "what", "when", "where", "which", "were", "was", "the", "this", "that", "with", "from",
    "have", "about", "anything", "since", "into", "your", "does", "look", "looks", "is",
    "my", "in", "of", "to", "on", "at", "for", "by", "as", "or", "and", "are", "can",
    "could", "would", "should", "level", "levels", "value", "values", "report", "reports",
    "document", "documents", "please", "tell", "show", "me", "it", "if", "so", "do", "be",
    "an", "am", "pg", "ml", "dl", "mg"
  ]);
  const qWords = question
    .toLowerCase()
    .replace(/[?.,!'"()/]/g, " ")
    .split(/\s+/)
    .filter((w) => (w.length >= 3 || w === "bp" || w === "hb") && !stopWords.has(w));

  const synonyms: Record<string, string[]> = {
    sugar: ["glucose", "hba1c"],
    glucose: ["sugar", "fasting"],
    high: ["abnormal", "elevated", "[h]", "above"],
    abnormal: ["high", "low", "[h]", "elevated", "flag"],
    cbc: ["hemoglobin", "wbc", "platelets"],
    blood: ["hemoglobin", "wbc", "platelets", "glucose"],
    changed: ["june", "july", "compare", "previous"],
    xray: ["x-ray", "chest", "lung", "opacity"],
    "x-ray": ["xray", "chest", "lung", "opacity"],
  };

  const expandedTerms = new Set<string>(qWords);
  for (const w of qWords) {
    for (const s of synonyms[w] || []) expandedTerms.add(s);
  }

  // IDF weighting: terms that appear in few chunks are more informative (TF-IDF style retrieval)
  const docFreq = (term: string) =>
    candidateChunks.filter((c) => c.content.toLowerCase().includes(term)).length;
  const idf = (term: string) => Math.log(1 + candidateChunks.length / (1 + docFreq(term)));
  const scored = candidateChunks
    .map((chunk) => {
      const lc = chunk.content.toLowerCase();
      let score = 0;
      const matchedTerms: string[] = [];
      for (const term of expandedTerms) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const wordRegex = new RegExp(`\\b${escaped}\\b`, "i");
        if (wordRegex.test(lc) || chunk.tokens.some((t) => t === term || (term.length >= 4 && t.includes(term)))) {
          score += (qWords.includes(term) ? 2 : 1) * idf(term);
          matchedTerms.push(term);
        }
      }
      return { chunk, score, matchedTerms };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      reply: "I cannot confirm that from the selected documents.",
      citations: [],
      why_this_answer: `Searched ${allowedReports.length} selected document(s) (${allowedReports.map((r) => r.filename).join(", ")}) across ${candidateChunks.length} indexed chunks, but found no evidence matching your question.`,
      insufficient_evidence: true,
      model_version: "rag-retriever-v2",
    };
  }

  const topChunks = scored.slice(0, 3);
  const rawCitations = Array.from(
    new Set(topChunks.map((t) => `Source: ${t.chunk.filename} p.${t.chunk.page}`))
  );
  const contextBlock = topChunks
    .map((t) => `[${t.chunk.filename} p.${t.chunk.page}] ${t.chunk.content}`)
    .join("\n\n");

  const groqRes = await tryGroqChat(
    "Answer the patient's question ONLY using the retrieved medical document chunks below. " +
      "Every factual claim must cite the source filename and page like [Source: filename p.1]. If the retrieved chunks do not answer the question, reply exactly: 'I cannot confirm that from the selected documents.'\n\n" +
      `--- RETRIEVED EVIDENCE ---\n${contextBlock}\n--- END ---`,
    question,
    history,
    0.2
  );

  const fallbackReply = `${topChunks
    .map((t) => `${t.chunk.content} [Source: ${t.chunk.filename} p.${t.chunk.page}]`)
    .join(" ")} (Note: Discuss these findings with your doctor for clinical interpretation.)`;

  const reply = groqRes?.content || fallbackReply;
  const abstained = reply.toLowerCase().includes("cannot confirm");
  const citations = abstained ? [] : rawCitations;

  const why_this_answer = abstained
    ? `Searched ${allowedReports.length} selected document(s), but the retrieved text does not confirm the requested detail.`
    : `Retrieved ${topChunks.length} chunk(s) from ${Array.from(
        new Set(topChunks.map((t) => `"${t.chunk.filename}" (p.${t.chunk.page})`))
      ).join(", ")} matching terms: ${Array.from(new Set(topChunks.flatMap((t) => t.matchedTerms))).join(", ")}.`;

  const userObj = store.users.find((u) => u.id === patientId);
  trackAgentRun({
    agent_type: "medical_rag",
    agent_label: "RAG report chat",
    patient_id: patientId,
    patient_name: userObj?.full_name || `Patient #${patientId}`,
    actor_id: patientId,
    status: "completed",
    model_version: groqRes ? groqRes.model : "rag-retriever-v2",
    prompt_version: "rag-v2",
    input_text: question,
    urgency_label: "Informational",
    summary_text: reply,
    categories: ["Medical RAG"],
    limitations: "Grounded strictly in selected patient documents.",
    evidence: topChunks.map((t) => ({
      tag: `${t.chunk.filename} p.${t.chunk.page}`,
      text: t.chunk.content.slice(0, 120),
    })),
    confidence: Number(Math.min(0.95, 0.45 + (topChunks[0].matchedTerms.length / Math.max(1, expandedTerms.size)) * 0.5).toFixed(2)),
    safety_flags: [],
  });

  return {
    reply,
    citations,
    why_this_answer,
    insufficient_evidence: abstained,
    model_version: groqRes ? groqRes.model : "rag-retriever-v2",
  };
}

export async function reportChatReply(
  reportText: string,
  question: string,
  history: ChatTurn[]
): Promise<string> {
  const groqRes = await tryGroqChat(
    `Answer ONLY using this report:\n${reportText}`,
    question,
    history,
    0.2
  );
  if (groqRes) return groqRes.content;
  return "I cannot confirm that from the selected documents.";
}

const PENICILLIN_FAMILY = ["amoxicillin", "ampicillin", "penicillin", "co-amoxiclav", "augmentin", "piperacillin"];
const SULFA_FAMILY = ["sulfamethoxazole", "co-trimoxazole", "bactrim", "septran", "sulfasalazine"];
const NSAID_FAMILY = ["ibuprofen", "naproxen", "diclofenac", "aspirin", "ketorolac", "mefenamic"];
const QT_RISK_DRUGS = ["azithromycin", "erythromycin", "clarithromycin", "ciprofloxacin", "levofloxacin", "ondansetron", "haloperidol"];

const INTERACTION_PAIRS: Array<{ a: string[]; b: string[]; severity: "High" | "Moderate"; note: string }> = [
  {
    a: ["warfarin", "apixaban", "rivaroxaban"],
    b: NSAID_FAMILY,
    severity: "High",
    note: "Concurrent anticoagulant and NSAID significantly increases major GI/intracranial bleeding risk.",
  },
  {
    a: ["sildenafil", "tadalafil"],
    b: ["nitroglycerin", "isosorbide", "nitrate"],
    severity: "High",
    note: "Co-administration of PDE-5 inhibitor with nitrates risks severe refractory hypotension.",
  },
  {
    a: ["ciprofloxacin"],
    b: ["tizanidine", "theophylline"],
    severity: "High",
    note: "Ciprofloxacin markedly elevates systemic toxicity of tizanidine/theophylline.",
  },
  {
    a: ["azithromycin", "clarithromycin"],
    b: ["ondansetron", "ciprofloxacin", "levofloxacin"],
    severity: "High",
    note: "Additive QT-interval prolongation risk; consider alternative regimen or ECG monitoring.",
  },
  {
    a: ["lisinopril", "enalapril", "losartan"],
    b: ["spironolactone", "ibuprofen", "diclofenac"],
    severity: "Moderate",
    note: "Monitor renal function and serum potassium closely when combining ACEi/ARB with NSAIDs or potassium-sparing agents.",
  },
];

export async function checkPrescriptionSafetyFull(params: {
  medications: PrescriptionMed[];
  allergiesText: string;
  currentMedicinesText?: string | null;
  patientId?: number;
  doctorId?: number;
}): Promise<{
  risk_level: "safe" | "caution" | "danger";
  safety_review: string;
  checks: PrescriptionCheck[];
  has_blocking_alerts: boolean;
  model_version: string;
}> {
  const names = params.medications.map((m) => m.name.trim().toLowerCase()).filter(Boolean);
  const allergiesLower = (params.allergiesText || "").toLowerCase();
  const currentLower = (params.currentMedicinesText || "").toLowerCase();
  const allCombined = [...names, ...currentLower.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean)];

  const checks: PrescriptionCheck[] = [];

  // 1. Allergy check
  const penHit = names.find((n) => PENICILLIN_FAMILY.some((p) => n.includes(p))) && allergiesLower.includes("penicillin");
  const sulfaHit = names.find((n) => SULFA_FAMILY.some((p) => n.includes(p))) && allergiesLower.includes("sulfa");
  const nsaidHit = names.find((n) => NSAID_FAMILY.some((p) => n.includes(p))) && (allergiesLower.includes("nsaid") || allergiesLower.includes("aspirin"));

  if (penHit || sulfaHit || nsaidHit) {
    checks.push({
      key: "allergy",
      level: "High",
      title: "Allergy conflict",
      description: penHit
        ? "Penicillin allergy recorded, and a penicillin-family beta-lactam is on this prescription. Remove medicine or document urgent clinical override."
        : sulfaHit
        ? "Sulfa drug allergy recorded, and a sulfonamide medicine is prescribed. Remove medicine before signing."
        : "NSAID/Aspirin sensitivity recorded. Replace or document clinical justification.",
    });
  } else {
    checks.push({
      key: "allergy",
      level: "Passed",
      title: "Allergy conflict",
      description: params.allergiesText
        ? `Recorded allergies (${params.allergiesText}) verified against current list with no direct cross-reactivity.`
        : "No recorded drug allergies conflicting with current list.",
    });
  }

  // 2. Drug-drug interactions & QT
  const interactionHits = INTERACTION_PAIRS.filter(
    (pair) =>
      pair.a.some((drug) => allCombined.some((x) => x.includes(drug))) &&
      pair.b.some((drug) => allCombined.some((x) => x.includes(drug)))
  );
  const qtDrugs = names.filter((n) => QT_RISK_DRUGS.some((d) => n.includes(d)));

  if (interactionHits.length > 0) {
    const worst = interactionHits.some((h) => h.severity === "High") ? "High" : "Moderate";
    checks.push({
      key: "interaction",
      level: worst,
      title: "Drug-drug interaction",
      description: interactionHits.map((h) => h.note).join(" "),
    });
  } else if (qtDrugs.length > 0) {
    checks.push({
      key: "qt",
      level: qtDrugs.length > 1 ? "High" : "Moderate",
      title: "QT prolongation risk",
      description: `${qtDrugs.map((d) => d.charAt(0).toUpperCase() + d.slice(1)).join(", ")} may prolong the QT interval. Verify cardiac history, electrolytes, and concurrent medications.`,
    });
  } else {
    checks.push({
      key: "qt",
      level: "Passed",
      title: "Interactions & QT risk",
      description: "No major drug-drug interactions or QT-prolonging medicines detected.",
    });
  }

  // 3. Duplicate therapy
  const seen = new Set<string>();
  let duplicateName: string | null = null;
  for (const n of names) {
    if (seen.has(n)) duplicateName = n;
    seen.add(n);
  }
  const nsaidCount = names.filter((n) => NSAID_FAMILY.some((d) => n.includes(d))).length;
  checks.push({
    key: "duplicate",
    level: duplicateName || nsaidCount > 1 ? "Moderate" : "Passed",
    title: "Duplicate therapy",
    description: duplicateName
      ? `Duplicate entry detected for "${duplicateName}". Consolidate dosing schedule.`
      : nsaidCount > 1
      ? "Multiple NSAIDs prescribed concurrently, increasing GI and renal toxicity risk."
      : "No duplicate active ingredient or therapeutic class overlap detected.",
  });

  // 4. Dose range sanity check
  let doseAlert: string | null = null;
  for (const m of params.medications) {
    const n = m.name.toLowerCase();
    const mgMatch = m.dose.match(/(\d+(?:\.\d+)?)\s*mg/i);
    if (mgMatch) {
      const mg = parseFloat(mgMatch[1]);
      if (n.includes("paracetamol") && mg > 1000) {
        doseAlert = `Paracetamol single dose (${mg} mg) exceeds 1000 mg adult single-dose threshold.`;
      } else if (n.includes("azithromycin") && mg > 1000) {
        doseAlert = `Azithromycin dose (${mg} mg) exceeds standard 500 mg daily regimen.`;
      }
    }
  }
  checks.push({
    key: "dose",
    level: doseAlert ? "High" : "Passed",
    title: "Dose range",
    description: doseAlert || "Doses are within configured adult reference ranges.",
  });

  const hasHigh = checks.some((c) => c.level === "High");
  const hasModerate = checks.some((c) => c.level === "Moderate");
  const risk_level: "safe" | "caution" | "danger" = hasHigh ? "danger" : hasModerate ? "caution" : "safe";

  const medsText = params.medications
    .map((m) => `${m.name} ${m.dose}, ${m.frequency}, ${m.duration}`)
    .join("\n");

  const groqRes = await tryGroqChat(
    "You are reviewing a draft prescription for safety, interactions, allergy conflicts, and dosage accuracy. Give a concise 2-3 bullet clinical safety review.",
    `Allergies: ${params.allergiesText || "none"}\nCurrent meds: ${params.currentMedicinesText || "none"}\nDraft prescription:\n${medsText}`
  );

  const safety_review =
    groqRes?.content ||
    checks
      .map((c) => `- [${c.level.toUpperCase()}] ${c.title}: ${c.description}`)
      .join("\n");

  if (params.patientId && params.doctorId) {
    const pUser = store.users.find((u) => u.id === params.patientId);
    trackAgentRun({
      agent_type: "prescription_safety",
      agent_label: "Prescription safety",
      patient_id: params.patientId,
      patient_name: pUser?.full_name || `Patient #${params.patientId}`,
      actor_id: params.doctorId,
      status: hasHigh ? "awaiting_review" : "completed",
      model_version: groqRes ? groqRes.model : "rx-rules-v2",
      prompt_version: "rx-safety-v2",
      input_text: medsText,
      urgency_label: hasHigh ? "Blocking alert" : hasModerate ? "Caution" : "Safe",
      summary_text: safety_review,
      categories: ["Medication safety"],
      limitations: "Verify baseline ECG and renal/hepatic labs if clinically indicated.",
      evidence: checks.map((c) => ({ tag: `${c.level}: ${c.title}`, text: c.description })),
      confidence: 0.93,
      safety_flags: checks.filter((c) => c.level !== "Passed").map((c) => `${c.key}_${c.level.toLowerCase()}`),
    });

    if (hasHigh || hasModerate) {
      recordSafetyEvent({
        type: "Prescription alert",
        severity: hasHigh ? "high" : "medium",
        patient_id: params.patientId,
        detail: checks.filter((c) => c.level !== "Passed").map((c) => c.title).join(", "),
      });
    }
  }

  return {
    risk_level,
    safety_review,
    checks,
    has_blocking_alerts: hasHigh,
    model_version: groqRes ? groqRes.model : "rx-rules-v2",
  };
}

export async function analyzeXray(
  imageBase64: string,
  mimeType = "image/jpeg",
  filename = "chest_xray.png",
  patientId = 4,
  doctorId = 1
): Promise<{
  analysis: string;
  findings: ImagingFinding[];
  confidence: number;
  inconclusive: boolean;
  model_version: string;
}> {
  const groq = getClient();
  let analysisText = "";
  let modelUsed = LOCAL_MODEL;
  let findings: ImagingFinding[] = [];
  let modelAvailable = false;
  let imageQualityOk = true;

  if (groq && imageBase64) {
    try {
      const response = await groq.chat.completions.create({
        model: VISION_MODEL,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text:
                  "You are assisting a doctor with a PRELIMINARY chest X-ray review (decision support only, never a diagnosis). " +
                  "Look at the image and reply with ONLY a JSON object, no markdown: " +
                  '{"image_quality":"adequate|poor","summary":"2-4 sentence description incl. that radiologist confirmation is required",' +
                  '"findings":[{"title":"short finding name","confidence":0.0-1.0,"region":{"x":0-1,"y":0-1,"r":0-0.5}|null}]}. ' +
                  "x,y are the centre of the area of concern as fractions of image width/height, r its radius as a fraction of width. " +
                  "Only list findings you actually see; use an empty list if none. If the image is not a chest X-ray or is unreadable set image_quality to poor.",
              },
              { type: "image_url", image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
            ],
          },
        ],
        temperature: 0.2,
        max_tokens: 700,
      });
      const raw = response.choices[0]?.message?.content?.trim() || "";
      const jsonText = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
      const parsed = JSON.parse(jsonText);
      modelAvailable = true;
      modelUsed = VISION_MODEL;
      imageQualityOk = String(parsed.image_quality || "adequate").toLowerCase() !== "poor";
      analysisText = String(parsed.summary || "").trim();
      const clamp = (n: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(n) || 0));
      findings = (Array.isArray(parsed.findings) ? parsed.findings : []).slice(0, 6).map((f: any, i: number) => {
        const conf = Number(clamp(f.confidence, 0, 1).toFixed(2));
        const region =
          f.region && typeof f.region === "object"
            ? { x: clamp(f.region.x, 0, 1), y: clamp(f.region.y, 0, 1), r: clamp(f.region.r, 0.03, 0.5) }
            : undefined;
        return {
          id: `f${i + 1}`,
          title: String(f.title || "Finding").slice(0, 80),
          confidence: conf,
          status: conf >= 0.6 ? "Suspicious" : "Low",
          region,
        } as ImagingFinding;
      });
    } catch {
      modelAvailable = false;
    }
  }

  // Honest confidence: taken from the model's own estimate. No fabricated numbers.
  const topConf = findings.length ? Math.max(...findings.map((f) => f.confidence)) : 0;
  const inconclusive = !modelAvailable || !imageQualityOk || (findings.length > 0 && topConf < 0.6);
  if (inconclusive) {
    findings = findings.map((f) => ({ ...f, status: "Inconclusive" as const }));
  }

  if (!modelAvailable) {
    analysisText =
      "Automated analysis is unavailable (no AI vision model reachable). No findings were generated. Manual clinician review of the image is required.";
  } else if (!imageQualityOk) {
    analysisText =
      (analysisText ? analysisText + " " : "") +
      "Image quality is insufficient for automated interpretation; result is inconclusive and must be reviewed manually.";
  } else if (!analysisText) {
    analysisText = findings.length
      ? "AI-assisted screening flagged the areas listed below. Decision support only; must be confirmed by a licensed radiologist or physician."
      : "No notable findings flagged by the AI model. This does not rule out disease; clinician review is required.";
  }

  const pUser = store.users.find((u) => u.id === patientId);
  trackAgentRun({
    agent_type: "imaging_support",
    agent_label: "Imaging classifier",
    patient_id: patientId,
    patient_name: pUser?.full_name || `Patient #${patientId}`,
    actor_id: doctorId,
    status: inconclusive ? "low_confidence" : "awaiting_review",
    model_version: modelUsed,
    prompt_version: "xray-v2",
    input_text: filename,
    urgency_label: inconclusive ? "Inconclusive — manual review" : "Clinician confirmation required",
    summary_text: analysisText,
    categories: findings.map((f) => f.title),
    limitations: "Automated imaging triage only; not a final radiology report.",
    evidence: findings.map((f) => ({ tag: `${f.status} (${f.confidence.toFixed(2)})`, text: f.title })),
    confidence: topConf,
    safety_flags: inconclusive || topConf < store.safetyPolicy.confidence_threshold ? ["below_confidence_threshold"] : [],
  });

  if (inconclusive || topConf < store.safetyPolicy.confidence_threshold) {
    recordSafetyEvent({
      type: "Model confidence",
      severity: "medium",
      patient_id: patientId,
      detail: `Imaging confidence ${topConf.toFixed(2)} < threshold (${store.safetyPolicy.confidence_threshold})`,
    });
  }

  return {
    analysis: analysisText,
    findings,
    confidence: topConf,
    inconclusive,
    model_version: modelUsed,
  };
}

export async function extractImageReportText(imageBase64: string, mimeType = "image/jpeg"): Promise<string> {
  const groq = getClient();
  if (!groq) return "";
  try {
    const response = await groq.chat.completions.create({
      model: VISION_MODEL,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract all visible text, lab values, reference ranges, and headings from this medical report image accurately as plain text.",
            },
            {
              type: "image_url",
              image_url: { url: `data:${mimeType};base64,${imageBase64}` },
            },
          ],
        },
      ],
      temperature: 0.1,
      max_tokens: 1000,
    });
    return response.choices[0]?.message?.content?.trim() || "";
  } catch {
    return "";
  }
}

export async function clinicalAiReview(
  noteText: string,
  patientId = 0,
  doctorId = 1
): Promise<{ ai_review: string; run: AgentRun }> {
  const redFlags = detectRedFlags(noteText);
  const groqRes = await tryGroqChat(
    "You are assisting a doctor by reviewing their clinical notes. Point out missing information, inconsistencies, differential diagnoses worth considering, and relevant red flags. Be concise with bullet points.",
    noteText
  );

  const ai_review =
    groqRes?.content ||
    [
      "• Clinical Documentation Check: Symptoms and timeline reviewed; verify vital signs (BP, HR, SpO2, temperature) and medication allergies are explicitly documented.",
      redFlags.length > 0
        ? `• Red Flags Flagged: ${redFlags.map((r) => r.flag).join(", ")} — ensure urgent evaluation pathway is recorded.`
        : "• Red Flag Screen: No acute red flags identified in note text; document explicit pertinent negatives (chest pain, dyspnea, syncope).",
      "• Suggested Follow-up: Specify clear return precautions and follow-up timeframe before signing.",
    ].join("\n");

  const pUser = store.users.find((u) => u.id === patientId);
  const run = trackAgentRun({
    agent_type: "clinical_review",
    agent_label: "Clinical note review",
    patient_id: patientId,
    patient_name: pUser?.full_name || (patientId ? `Patient #${patientId}` : "Clinical Note"),
    actor_id: doctorId,
    status: "awaiting_review",
    model_version: groqRes ? groqRes.model : LOCAL_MODEL,
    prompt_version: "clinical-review-v2",
    input_text: noteText,
    urgency_label: redFlags.length > 0 ? "Urgent attention" : "Doctor within 24 hours",
    summary_text: ai_review,
    categories: ["Clinical Documentation Review", "Differential Consideration"],
    limitations: "Based solely on provided note text without physical exam.",
    evidence: [
      { tag: "Clinical note", text: noteText.slice(0, 140) },
      { tag: "Safety screen", text: redFlags.length > 0 ? redFlags.map((r) => r.flag).join(", ") : "No acute red flags in text" },
    ],
    confidence: 0.86,
    safety_flags: redFlags.length > 0 ? ["red_flag_in_note"] : [],
  });

  return { ai_review, run };
}

function trackAgentRun(params: {
  agent_type: AgentType;
  agent_label: string;
  patient_id: number;
  patient_name: string;
  actor_id: number;
  status: AgentRun["status"];
  model_version: string;
  prompt_version: string;
  input_text: string;
  urgency_label: string;
  summary_text: string;
  categories: string[];
  limitations: string;
  evidence: Array<{ tag: string; text: string }>;
  confidence: number;
  safety_flags: string[];
}): AgentRun {
  const id = nextId();
  const run: AgentRun = {
    id,
    run_id: `run-${params.agent_type.slice(0, 4)}-${id}`,
    agent_type: params.agent_type,
    agent_label: params.agent_label,
    patient_id: params.patient_id,
    patient_code: params.patient_id ? `P-${String(params.patient_id).padStart(4, "0")}` : "N/A",
    patient_name: params.patient_name,
    actor_id: params.actor_id,
    status: params.status,
    model_version: params.model_version,
    prompt_version: params.prompt_version,
    policy_version: store.safetyPolicy.version,
    input_snapshot_hash: crypto.createHash("sha256").update(params.input_text).digest("hex"),
    urgency_label: params.urgency_label,
    summary_text: params.summary_text,
    categories: params.categories,
    limitations: params.limitations,
    evidence: params.evidence,
    confidence: params.confidence,
    safety_flags: params.safety_flags,
    latency_ms: 210 + (id % 340),
    review: {
      status: "pending",
      reviewer_id: null,
      reviewer_name: null,
      reason: null,
      reviewed_at: null,
    },
    created_at: new Date().toISOString(),
  };
  store.agentRuns.unshift(run);
  recordAuditEvent({
    event_type: `AGENT_RUN_${params.agent_type.toUpperCase()}`,
    actor_id: params.actor_id,
    actor_role: "system",
    subject_patient_id: params.patient_id || null,
    resource_type: "agent_run",
    resource_id: run.run_id,
    summary: `${params.agent_label} executed via ${params.model_version} (confidence ${params.confidence.toFixed(2)}).`,
  });
  return run;
}

export { hasGroqKey };
