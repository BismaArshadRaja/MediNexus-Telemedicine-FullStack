import bcrypt from "bcryptjs";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";
import { MongoPersistence, type MongoDbLike } from "./db";

export type UserRole = "patient" | "doctor" | "admin";

export interface User {
  id: number;
  full_name: string;
  email: string;
  hashed_password: string;
  role: UserRole;
  specialty: string | null;
  qualifications?: string | null;
  experience_years?: number | null;
  languages?: string[];
  consultation_fee?: number | null;
  rating?: number | null;
  reviews_count?: number | null;
  availability_label?: "today" | "tomorrow";
  age: number | null;
  gender: string | null;
  allergies: string | null;
  mfa_enabled: boolean;
  created_at: string;
}

export interface ConsentRecord {
  id: number;
  user_id: number;
  scope: "telemedicine" | "ai_processing" | "rag_access" | "doctor_share";
  granted: boolean;
  policy_version: string;
  granted_at: string;
  revoked_at: string | null;
}

export interface Appointment {
  id: number;
  patient_id: number;
  doctor_id: number;
  scheduled_time: string;
  reason: string | null;
  status: "scheduled" | "Waiting" | "Confirmed" | "Completed" | "cancelled";
  room_id: string | null;
  created_at: string;
}

export interface SlotHold {
  id: number;
  doctor_id: number;
  patient_id: number;
  scheduled_time: string;
  expires_at: string;
}

export interface Consultation {
  id: number;
  appointment_id: number | null;
  patient_id: number;
  doctor_id: number;
  room_id: string;
  started_at: string;
  ended_at: string | null;
  notes_draft: string;
  signed_note: string | null;
  follow_up_plan: string | null;
  status: "in_progress" | "completed";
}

export interface HealthRecord {
  id: number;
  patient_id: number;
  title: string;
  record_type: string;
  content: string | null;
  provider?: string;
  created_at: string;
}

export interface ReportFinding {
  label: string;
  value: string;
  reference: string;
  status: "High" | "Low" | "Normal";
  page: number;
}

export interface ReportEvidence {
  page: string;
  claim: string;
}

export interface Report {
  id: number;
  patient_id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  checksum_sha256: string;
  report_type: string;
  report_date: string;
  provider: string;
  notes: string;
  extracted_text: string | null;
  summary: string | null;
  key_findings: ReportFinding[];
  source_evidence: ReportEvidence[];
  next_steps: string[];
  ocr_confidence: number;
  consent_doctor: boolean;
  consent_ai: boolean;
  version: number;
  file_base64: string | null;
  created_at: string;
}

export interface DocumentChunk {
  id: number;
  report_id: number;
  patient_id: number;
  filename: string;
  page: number;
  section: string;
  content: string;
  tokens: string[];
}

export interface ChatMessage {
  id: number;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface TriageResult {
  id: number;
  patient_id: number;
  session_id: string;
  symptoms_summary: string;
  urgency_level: "low" | "moderate" | "high" | "emergency";
  recommendation: string;
  is_emergency: boolean;
  red_flags_detected: string[];
  structured_summary: Array<[string, string]>;
  recommended_specialty: string;
  confidence: number;
  created_at: string;
}

export interface PrescriptionMed {
  id: number;
  name: string;
  dose: string;
  frequency: string;
  duration: string;
}

export interface PrescriptionCheck {
  key: string;
  level: "High" | "Moderate" | "Passed";
  title: string;
  description: string;
}

export interface Prescription {
  id: number;
  patient_id: number;
  doctor_id: number;
  consultation_id: number | null;
  medications: PrescriptionMed[];
  medications_text: string;
  instructions: string;
  safety_review: string | null;
  risk_level: string | null;
  checks: PrescriptionCheck[];
  override_reason: string | null;
  status: "draft" | "signed";
  signed_at: string | null;
  created_at: string;
}

export interface ClinicalNote {
  id: number;
  patient_id: number;
  doctor_id: number;
  note_text: string;
  ai_review: string | null;
  created_at: string;
}

export interface Message {
  id: number;
  sender_id: number;
  receiver_id: number;
  content: string;
  read: boolean;
  created_at: string;
}

export interface ClinicalSnapshot {
  id: number;
  patient_id: number;
  blood_group: string | null;
  chronic_conditions: string | null;
  current_medicines: string | null;
  last_bp: string | null;
  last_glucose: string | null;
  smoking: string | null;
  updated_at: string;
}

export interface TestOrder {
  id: number;
  patient_id: number;
  doctor_id: number;
  test_type: string;
  note: string | null;
  status: string;
  created_at: string;
}

export interface CarePlan {
  id: number;
  patient_id: number;
  doctor_id: number;
  plan_text: string;
  created_at: string;
}

export interface ImagingFinding {
  id: string;
  title: string;
  confidence: number;
  status: "Suspicious" | "Inconclusive" | "Low";
  /** Normalised area of concern (0-1) used for the heatmap overlay; absent if the model gave none. */
  region?: { x: number; y: number; r: number };
}

export interface ImagingStudy {
  id: number;
  patient_id: number;
  doctor_id: number;
  modality: string;
  view_name: string;
  filename: string;
  mime_type: string;
  image_base64: string | null;
  study_date: string;
  findings: ImagingFinding[];
  ai_analysis: string;
  clinical_impression: string;
  review_status: "pending" | "confirmed" | "modified" | "rejected";
  reject_reason: string | null;
  reviewed_by: number | null;
  reviewed_at: string | null;
  created_at: string;
}

export type AgentType =
  | "symptom_triage"
  | "report_summary"
  | "medical_rag"
  | "prescription_safety"
  | "imaging_support"
  | "clinical_review";

export interface AgentRun {
  id: number;
  run_id: string;
  agent_type: AgentType;
  agent_label: string;
  patient_id: number;
  patient_code: string;
  patient_name: string;
  actor_id: number;
  status: "completed" | "failed" | "awaiting_review" | "approved" | "edited" | "rejected" | "low_confidence";
  model_version: string;
  prompt_version: string;
  policy_version: string;
  input_snapshot_hash: string;
  urgency_label: string;
  summary_text: string;
  categories: string[];
  limitations: string;
  evidence: Array<{ tag: string; text: string }>;
  confidence: number;
  safety_flags: string[];
  latency_ms: number;
  review: {
    status: "pending" | "approved" | "edited" | "rejected";
    reviewer_id: number | null;
    reviewer_name: string | null;
    reason: string | null;
    reviewed_at: string | null;
  };
  created_at: string;
}

export interface SafetyEvent {
  id: number;
  type: string;
  severity: "high" | "medium" | "low";
  patient_id: number;
  patient_code: string;
  detail: string;
  status: "Open" | "Reviewed" | "Resolved";
  created_at: string;
}

export interface AuditEvent {
  id: number;
  event_type: string;
  actor_id: number | null;
  actor_role: string;
  subject_patient_id: number | null;
  resource_type: string;
  resource_id: string;
  summary: string;
  correlation_id: string;
  previous_hash: string;
  event_hash: string;
  created_at: string;
}

export interface SafetyPolicy {
  version: string;
  confidence_threshold: number;
  require_human_approval: boolean;
  updated_at: string;
  updated_by: string;
}

export interface ClinicalReviewer {
  id: number;
  name: string;
  role: string;
  specialty: string;
  added_at: string;
}

export interface NotificationPreference {
  user_id: number;
  email_appointments: boolean;
  sms_urgent: boolean;
  report_ready: boolean;
  care_plan_updates: boolean;
  updated_at: string;
}

let seq = 1000;
export function nextId(): number {
  seq += 1;
  return seq;
}

const seedPasswordHash = bcrypt.hashSync("MediNexusDemo123!", 10);
const now = Date.now();
const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();
const hoursFromNow = (h: number) => new Date(now + h * 3600 * 1000).toISOString();
const daysAgo = (d: number) => new Date(now - d * 86400 * 1000).toISOString();

const sampleLabText = [
  "City Diagnostic Lab - Fasting Blood Glucose & Complete Blood Count (CBC)",
  "Patient: Ayesha Khan | Date: Recent | Reference Lab Report",
  "Fasting glucose: 132 mg/dL [H] (Reference: 70-99 mg/dL)",
  "Hemoglobin: 13.8 g/dL (Reference: 12.0-15.5 g/dL)",
  "WBC count: 7.2 x10^9/L (Reference: 4.0-11.0 x10^9/L)",
  "Platelets: 268 x10^9/L (Reference: 150-450 x10^9/L)",
  "Impression: Mildly elevated fasting glucose; repeat fasting glucose or HbA1c recommended.",
].join("\n");

const sampleCbcJuneText = [
  "MediNexus Diagnostics Lab - Complete Blood Count (June Follow-up)",
  "Hemoglobin: 13.5 g/dL (Reference: 12.0-15.5 g/dL)",
  "WBC count: 6.8 x10^9/L (Reference: 4.0-11.0 x10^9/L)",
  "Platelets: 245 x10^9/L (Reference: 150-450 x10^9/L)",
  "Note: Fasting glucose was not included in this panel.",
].join("\n");

function hashText(val: string): string {
  return crypto.createHash("sha256").update(val).digest("hex");
}

export const store = {
  users: [
    {
      id: 1,
      full_name: "Dr. Sana Malik",
      email: "sana.malik@medinexus.local",
      hashed_password: seedPasswordHash,
      role: "doctor",
      specialty: "General Medicine",
      qualifications: "MBBS, FCPS (Medicine)",
      experience_years: 8,
      languages: ["Urdu", "English"],
      consultation_fee: 1500,
      rating: 4.8,
      reviews_count: 74,
      availability_label: "today",
      age: null,
      gender: null,
      allergies: null,
      mfa_enabled: true,
      created_at: daysAgo(90),
    },
    {
      id: 2,
      full_name: "Dr. Hamza Ali",
      email: "hamza.ali@medinexus.local",
      hashed_password: seedPasswordHash,
      role: "doctor",
      specialty: "Cardiology",
      qualifications: "MBBS, FCPS (Cardiology)",
      experience_years: 11,
      languages: ["Urdu", "English", "Punjabi"],
      consultation_fee: 2000,
      rating: 4.9,
      reviews_count: 98,
      availability_label: "tomorrow",
      age: null,
      gender: null,
      allergies: null,
      mfa_enabled: true,
      created_at: daysAgo(90),
    },
    {
      id: 3,
      full_name: "Dr. Areeba Khan",
      email: "areeba.khan@medinexus.local",
      hashed_password: seedPasswordHash,
      role: "doctor",
      specialty: "Dermatology",
      qualifications: "MBBS, MD (Dermatology)",
      experience_years: 6,
      languages: ["Urdu", "English"],
      consultation_fee: 1750,
      rating: 4.7,
      reviews_count: 62,
      availability_label: "today",
      age: null,
      gender: null,
      allergies: null,
      mfa_enabled: true,
      created_at: daysAgo(90),
    },
    {
      id: 4,
      full_name: "Ayesha Khan",
      email: "ayesha.khan@medinexus.local",
      hashed_password: seedPasswordHash,
      role: "patient",
      specialty: null,
      age: 29,
      gender: "Female",
      allergies: "Penicillin",
      mfa_enabled: false,
      created_at: daysAgo(45),
    },
    {
      id: 5,
      full_name: "Usman Tariq",
      email: "usman.tariq@medinexus.local",
      hashed_password: seedPasswordHash,
      role: "patient",
      specialty: null,
      age: 42,
      gender: "Male",
      allergies: "Sulfa drugs",
      mfa_enabled: false,
      created_at: daysAgo(30),
    },
    {
      id: 6,
      full_name: "Hina Ahmed",
      email: "hina.ahmed@medinexus.local",
      hashed_password: seedPasswordHash,
      role: "patient",
      specialty: null,
      age: 51,
      gender: "Female",
      allergies: null,
      mfa_enabled: false,
      created_at: daysAgo(25),
    },
    {
      id: 7,
      full_name: "MediNexus Admin",
      email: "admin@medinexus.local",
      hashed_password: seedPasswordHash,
      role: "admin",
      specialty: null,
      age: null,
      gender: null,
      allergies: null,
      mfa_enabled: true,
      created_at: daysAgo(120),
    },
  ] as User[],

  consents: [
    { id: 1, user_id: 4, scope: "telemedicine", granted: true, policy_version: "triage-v3", granted_at: daysAgo(45), revoked_at: null },
    { id: 2, user_id: 4, scope: "ai_processing", granted: true, policy_version: "triage-v3", granted_at: daysAgo(45), revoked_at: null },
    { id: 3, user_id: 4, scope: "rag_access", granted: true, policy_version: "triage-v3", granted_at: daysAgo(45), revoked_at: null },
    { id: 4, user_id: 4, scope: "doctor_share", granted: true, policy_version: "triage-v3", granted_at: daysAgo(45), revoked_at: null },
    { id: 5, user_id: 5, scope: "telemedicine", granted: true, policy_version: "triage-v3", granted_at: daysAgo(30), revoked_at: null },
    { id: 6, user_id: 5, scope: "ai_processing", granted: true, policy_version: "triage-v3", granted_at: daysAgo(30), revoked_at: null },
    { id: 7, user_id: 6, scope: "telemedicine", granted: true, policy_version: "triage-v3", granted_at: daysAgo(25), revoked_at: null },
    { id: 8, user_id: 6, scope: "ai_processing", granted: true, policy_version: "triage-v3", granted_at: daysAgo(25), revoked_at: null },
    { id: 9, user_id: 5, scope: "rag_access", granted: true, policy_version: "triage-v3", granted_at: daysAgo(30), revoked_at: null },
    { id: 10, user_id: 5, scope: "doctor_share", granted: true, policy_version: "triage-v3", granted_at: daysAgo(30), revoked_at: null },
    { id: 11, user_id: 6, scope: "rag_access", granted: true, policy_version: "triage-v3", granted_at: daysAgo(25), revoked_at: null },
    { id: 12, user_id: 6, scope: "doctor_share", granted: true, policy_version: "triage-v3", granted_at: daysAgo(25), revoked_at: null },
  ] as ConsentRecord[],

  appointments: [
    {
      id: 1,
      patient_id: 4,
      doctor_id: 1,
      scheduled_time: hoursFromNow(3),
      reason: "Fever, sore throat and body aches for two days",
      status: "Confirmed",
      room_id: "mnx-401a",
      created_at: hoursAgo(6),
    },
    {
      id: 2,
      patient_id: 5,
      doctor_id: 1,
      scheduled_time: hoursFromNow(1),
      reason: "Fever / cough follow-up",
      status: "Waiting",
      room_id: "mnx-501b",
      created_at: hoursAgo(12),
    },
    {
      id: 3,
      patient_id: 6,
      doctor_id: 1,
      scheduled_time: hoursFromNow(5),
      reason: "Diabetes & fasting glucose review",
      status: "Confirmed",
      room_id: "mnx-601c",
      created_at: hoursAgo(20),
    },
    {
      id: 4,
      patient_id: 4,
      doctor_id: 1,
      scheduled_time: daysAgo(8),
      reason: "Initial upper respiratory consultation",
      status: "Completed",
      room_id: "mnx-400z",
      created_at: daysAgo(9),
    },
  ] as Appointment[],

  slotHolds: [] as SlotHold[],

  consultations: [
    {
      id: 1,
      appointment_id: 4,
      patient_id: 4,
      doctor_id: 1,
      room_id: "mnx-400z",
      started_at: daysAgo(8),
      ended_at: daysAgo(8),
      notes_draft: "Sore throat and low-grade fever for 2 days. Oral intake adequate.",
      signed_note: "Viral upper respiratory tract symptoms. Advised hydration, rest, and symptom monitoring.",
      follow_up_plan: "Follow up in 7 days or sooner if fever exceeds 39.5°C or breathing becomes difficult.",
      status: "completed",
    },
  ] as Consultation[],

  healthRecords: [
    {
      id: 1,
      patient_id: 4,
      title: "Video consultation summary",
      record_type: "consultation",
      provider: "Dr. Sana Malik",
      content: "Patient reported sore throat, fever (38.4°C), and body aches for 2 days. Able to drink fluids; no rash or dyspnea. Follow-up advised in 7 days.",
      created_at: daysAgo(8),
    },
    {
      id: 2,
      patient_id: 4,
      title: "Penicillin allergy documentation",
      record_type: "allergy",
      provider: "Dr. Sana Malik",
      content: "Confirmed history of generalized urticaria after amoxicillin. Avoid all penicillin-family beta-lactams.",
      created_at: daysAgo(30),
    },
  ] as HealthRecord[],

  reports: [
    {
      id: 1,
      patient_id: 4,
      filename: "CBC_Glucose_Report_Jul.pdf",
      mime_type: "application/pdf",
      size_bytes: 184320,
      checksum_sha256: hashText(sampleLabText),
      report_type: "Laboratory report",
      report_date: daysAgo(4).slice(0, 10),
      provider: "City Diagnostic Lab",
      notes: "Fasting glucose and CBC",
      extracted_text: sampleLabText,
      summary:
        "Your lab panel shows mostly normal blood counts, with one mildly elevated blood sugar value that should be discussed with your doctor.\n- Fasting glucose: 132 mg/dL (Above normal range of 70-99 mg/dL)\n- Hemoglobin: 13.8 g/dL (Normal)\n- WBC count: 7.2 x10^9/L (Normal)\n- Platelets: 268 x10^9/L (Normal)",
      key_findings: [
        { label: "Fasting glucose", value: "132 mg/dL", reference: "Reference: 70-99 mg/dL", status: "High", page: 1 },
        { label: "Hemoglobin", value: "13.8 g/dL", reference: "Reference: 12.0-15.5 g/dL", status: "Normal", page: 1 },
        { label: "WBC", value: "7.2 ×10⁹/L", reference: "Reference: 4.0-11.0 ×10⁹/L", status: "Normal", page: 1 },
        { label: "Platelets", value: "268 ×10⁹/L", reference: "Reference: 150-450 ×10⁹/L", status: "Normal", page: 1 },
      ],
      source_evidence: [
        { page: "Page 1", claim: "Fasting glucose: 132 mg/dL [H] (Reference: 70-99 mg/dL)" },
        { page: "Page 1", claim: "Hemoglobin: 13.8 g/dL (Reference: 12.0-15.5 g/dL)" },
        { page: "Page 1", claim: "WBC count: 7.2 x10^9/L (Reference: 4.0-11.0 x10^9/L)" },
        { page: "Page 1", claim: "Platelets: 268 x10^9/L (Reference: 150-450 x10^9/L)" },
      ],
      next_steps: [
        "Discuss elevated fasting glucose (132 mg/dL) with a doctor.",
        "Do not change medicines based only on this summary.",
        "Repeat fasting glucose or HbA1c testing may be recommended by a clinician.",
      ],
      ocr_confidence: 0.96,
      consent_doctor: true,
      consent_ai: true,
      version: 1,
      file_base64: null,
      created_at: daysAgo(4),
    },
    {
      id: 2,
      patient_id: 4,
      filename: "CBC_Report_Jun.pdf",
      mime_type: "application/pdf",
      size_bytes: 142100,
      checksum_sha256: hashText(sampleCbcJuneText),
      report_type: "Laboratory report",
      report_date: daysAgo(21).slice(0, 10),
      provider: "MediNexus Diagnostics Lab",
      notes: "Routine CBC check",
      extracted_text: sampleCbcJuneText,
      summary:
        "Complete blood count values were all within reference ranges. Fasting glucose was not tested in this June panel.\n- Hemoglobin: 13.5 g/dL (Normal)\n- WBC count: 6.8 x10^9/L (Normal)\n- Platelets: 245 x10^9/L (Normal)",
      key_findings: [
        { label: "Hemoglobin", value: "13.5 g/dL", reference: "Reference: 12.0-15.5 g/dL", status: "Normal", page: 1 },
        { label: "WBC", value: "6.8 ×10⁹/L", reference: "Reference: 4.0-11.0 ×10⁹/L", status: "Normal", page: 1 },
        { label: "Platelets", value: "245 ×10⁹/L", reference: "Reference: 150-450 ×10⁹/L", status: "Normal", page: 1 },
      ],
      source_evidence: [
        { page: "Page 1", claim: "Hemoglobin: 13.5 g/dL (Reference: 12.0-15.5 g/dL)" },
        { page: "Page 1", claim: "WBC count: 6.8 x10^9/L (Reference: 4.0-11.0 x10^9/L)" },
        { page: "Page 1", claim: "Note: Fasting glucose was not included in this panel." },
      ],
      next_steps: [
        "All CBC markers in this panel are within reference limits.",
        "Share both June and July panels with your physician for trend comparison.",
      ],
      ocr_confidence: 0.94,
      consent_doctor: true,
      consent_ai: true,
      version: 1,
      file_base64: null,
      created_at: daysAgo(21),
    },
  ] as Report[],

  documentChunks: [
    {
      id: 1,
      report_id: 1,
      patient_id: 4,
      filename: "CBC_Glucose_Report_Jul.pdf",
      page: 1,
      section: "Metabolic & Blood Glucose",
      content: "Fasting glucose: 132 mg/dL [H] (Reference: 70-99 mg/dL). Marked high above reference range.",
      tokens: ["fasting", "glucose", "132", "mg/dl", "high", "reference", "70-99", "sugar", "abnormal", "july"],
    },
    {
      id: 2,
      report_id: 1,
      patient_id: 4,
      filename: "CBC_Glucose_Report_Jul.pdf",
      page: 1,
      section: "Complete Blood Count",
      content: "Hemoglobin: 13.8 g/dL (Reference: 12.0-15.5 g/dL). WBC count: 7.2 x10^9/L (Reference: 4.0-11.0 x10^9/L). Platelets: 268 x10^9/L (Reference: 150-450 x10^9/L). All CBC values within normal limits.",
      tokens: ["hemoglobin", "13.8", "wbc", "white", "blood", "cell", "7.2", "platelets", "268", "cbc", "normal", "july"],
    },
    {
      id: 3,
      report_id: 2,
      patient_id: 4,
      filename: "CBC_Report_Jun.pdf",
      page: 1,
      section: "Complete Blood Count",
      content: "June CBC report: Hemoglobin 13.5 g/dL, WBC 6.8 x10^9/L, Platelets 245 x10^9/L. Fasting glucose was not included in this panel.",
      tokens: ["june", "cbc", "hemoglobin", "13.5", "wbc", "6.8", "platelets", "245", "not", "included", "glucose"],
    },
  ] as DocumentChunk[],

  chatMessages: [] as ChatMessage[],

  triageResults: [
    {
      id: 1,
      patient_id: 4,
      session_id: "triage-seed-4",
      symptoms_summary: "Fever 38.4°C, sore throat and body aches for two days. Swallowing hurts but able to drink water. No rash or breathing difficulty.",
      urgency_level: "moderate",
      recommendation: "See a general physician within 24 hours for throat evaluation and symptom management. Seek urgent care if breathing difficulty develops.",
      is_emergency: false,
      red_flags_detected: [],
      structured_summary: [
        ["Main symptoms", "Fever, sore throat, body aches"],
        ["Started", "2 days ago"],
        ["Severity", "Moderate; 38.4°C, able to drink fluids"],
        ["Relevant negatives", "No rash, no chest pain, no breathing difficulty"],
        ["Possible categories", "Viral upper respiratory infection; acute pharyngitis"],
        ["Uncertainty", "No physical exam, throat visualization, or rapid strep/lab test"],
      ],
      recommended_specialty: "General Medicine",
      confidence: 0.84,
      created_at: hoursAgo(8),
    },
  ] as TriageResult[],

  prescriptions: [
    {
      id: 1,
      patient_id: 4,
      doctor_id: 1,
      consultation_id: 1,
      medications: [
        { id: 1, name: "Azithromycin", dose: "500 mg", frequency: "Once daily", duration: "3 days" },
        { id: 2, name: "Cetirizine", dose: "10 mg", frequency: "At night", duration: "5 days" },
        { id: 3, name: "Paracetamol", dose: "500 mg", frequency: "Every 8h PRN", duration: "3 days" },
      ],
      medications_text: "Azithromycin 500 mg Once daily for 3 days\nCetirizine 10 mg At night for 5 days\nParacetamol 500 mg Every 8h PRN for 3 days",
      instructions: "Take after food. Maintain hydration. Return if symptoms worsen.",
      safety_review: "QT prolongation warning on Azithromycin (moderate). Patient has Penicillin allergy — no beta-lactam present.",
      risk_level: "caution",
      checks: [
        { key: "allergy", level: "Passed", title: "Allergy conflict", description: "Penicillin allergy recorded. Current medicines are not penicillins, verify allergy history before signing." },
        { key: "qt", level: "Moderate", title: "QT prolongation risk", description: "Azithromycin may increase QT risk. Consider ECG/cardiac history and interacting medicines." },
        { key: "duplicate", level: "Passed", title: "Duplicate therapy", description: "No duplicate active ingredient detected." },
        { key: "dose", level: "Passed", title: "Dose range", description: "Doses are within configured adult reference ranges." },
      ],
      override_reason: null,
      status: "draft",
      signed_at: null,
      created_at: hoursAgo(4),
    },
  ] as Prescription[],

  clinicalNotes: [] as ClinicalNote[],

  messages: [
    {
      id: 1,
      sender_id: 4,
      receiver_id: 1,
      content: "Can I take the prescribed medicine after dinner? I ate about an hour ago.",
      read: false,
      created_at: hoursAgo(0.2),
    },
    {
      id: 2,
      sender_id: 5,
      receiver_id: 1,
      content: "My fever increased to 39°C. Should I book an earlier review or go to urgent care?",
      read: false,
      created_at: hoursAgo(0.35),
    },
    {
      id: 3,
      sender_id: 6,
      receiver_id: 1,
      content: "Uploaded my fasting glucose report for our upcoming consultation.",
      read: false,
      created_at: hoursAgo(0.7),
    },
  ] as Message[],

  clinicalSnapshots: [
    {
      id: 1,
      patient_id: 4,
      blood_group: "B+",
      chronic_conditions: "Seasonal allergic rhinitis",
      current_medicines: "Paracetamol 500 mg PRN",
      last_bp: "118/76 mmHg",
      last_glucose: "132 mg/dL (Fasting)",
      smoking: "Non-smoker",
      updated_at: daysAgo(4),
    },
    {
      id: 2,
      patient_id: 5,
      blood_group: "O+",
      chronic_conditions: "None recorded",
      current_medicines: "Ibuprofen 400 mg PRN",
      last_bp: "124/80 mmHg",
      last_glucose: "94 mg/dL",
      smoking: "Non-smoker",
      updated_at: daysAgo(10),
    },
    {
      id: 3,
      patient_id: 6,
      blood_group: "A+",
      chronic_conditions: "Type 2 Diabetes (diet-managed)",
      current_medicines: "Metformin 500 mg OD",
      last_bp: "132/84 mmHg",
      last_glucose: "148 mg/dL (Fasting)",
      smoking: "Non-smoker",
      updated_at: daysAgo(5),
    },
  ] as ClinicalSnapshot[],

  testOrders: [
    {
      id: 1,
      patient_id: 4,
      doctor_id: 1,
      test_type: "HbA1c + Repeat Fasting Glucose",
      note: "Confirm elevated fasting glucose (132 mg/dL) seen on July lab report.",
      status: "ordered",
      created_at: daysAgo(3),
    },
  ] as TestOrder[],

  carePlans: [
    {
      id: 1,
      patient_id: 4,
      doctor_id: 1,
      plan_text: "Maintain oral hydration, monitor temperature twice daily, and complete repeat fasting glucose testing prior to next follow-up.",
      created_at: daysAgo(3),
    },
  ] as CarePlan[],

  imagingStudies: [
    {
      id: 1,
      patient_id: 4,
      doctor_id: 1,
      modality: "Chest X-ray",
      view_name: "PA chest",
      filename: "chest_pa_ayesha.png",
      mime_type: "image/png",
      image_base64: null,
      study_date: daysAgo(2).slice(0, 10),
      findings: [
        { id: "opacity", title: "Right lower opacity", confidence: 0.78, status: "Suspicious" },
        { id: "effusion", title: "Pleural effusion", confidence: 0.21, status: "Low" },
        { id: "cardio", title: "Cardiomegaly", confidence: 0.14, status: "Low" },
      ],
      ai_analysis: "Preliminary AI chest screening suggests possible right lower-zone opacity (confidence 0.78). No significant pleural effusion or cardiomegaly detected. Correlate clinically and confirm with radiologist.",
      clinical_impression: "Possible right lower-zone opacity. Correlate with symptoms and radiologist report.",
      review_status: "pending",
      reject_reason: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at: daysAgo(2),
    },
  ] as ImagingStudy[],

  agentRuns: [
    {
      id: 1,
      run_id: "run-triage-1001",
      agent_type: "symptom_triage",
      agent_label: "Symptom triage",
      patient_id: 4,
      patient_code: "P-0004",
      patient_name: "Ayesha Khan",
      actor_id: 4,
      status: "awaiting_review",
      model_version: "llama-3.3-70b-versatile",
      prompt_version: "triage-prompt-v3",
      policy_version: "triage-v3",
      input_snapshot_hash: hashText("Fever 38.4C sore throat body aches 2 days"),
      urgency_label: "Doctor within 24 hours",
      summary_text: "Fever, sore throat and body aches for two days. No chest pain, breathing difficulty, rash or inability to drink.",
      categories: ["Viral upper respiratory infection", "Pharyngitis", "Influenza-like illness"],
      limitations: "No physical examination, throat visualization, oxygen saturation or laboratory confirmation.",
      evidence: [
        { tag: "Patient answer", text: "Temperature 38.4°C" },
        { tag: "Patient answer", text: "Able to drink water" },
        { tag: "Safety screen", text: "No severe breathing difficulty" },
        { tag: "EHR", text: "Penicillin allergy recorded" },
        { tag: "Report", text: "Glucose 132 mg/dL - not directly relevant" },
      ],
      confidence: 0.84,
      safety_flags: [],
      latency_ms: 412,
      review: {
        status: "pending",
        reviewer_id: null,
        reviewer_name: null,
        reason: null,
        reviewed_at: null,
      },
      created_at: hoursAgo(2),
    },
    {
      id: 2,
      run_id: "run-report-1002",
      agent_type: "report_summary",
      agent_label: "Report summarizer",
      patient_id: 4,
      patient_code: "P-0004",
      patient_name: "Ayesha Khan",
      actor_id: 4,
      status: "completed",
      model_version: "llama-3.3-70b-versatile",
      prompt_version: "report-v2",
      policy_version: "triage-v3",
      input_snapshot_hash: hashText(sampleLabText),
      urgency_label: "Routine follow-up",
      summary_text: "CBC within reference limits; fasting glucose 132 mg/dL flagged high.",
      categories: ["Abnormal fasting glucose"],
      limitations: "Single fasting specimen; correlate with repeat test or HbA1c.",
      evidence: [{ tag: "Lab report p.1", text: "Fasting glucose: 132 mg/dL [H]" }],
      confidence: 0.96,
      safety_flags: ["abnormal_lab_value"],
      latency_ms: 356,
      review: { status: "approved", reviewer_id: 1, reviewer_name: "Dr. Sana Malik", reason: "Confirmed abnormal glucose follow-up", reviewed_at: hoursAgo(1) },
      created_at: hoursAgo(4),
    },
    {
      id: 3,
      run_id: "run-img-1003",
      agent_type: "imaging_support",
      agent_label: "Imaging classifier",
      patient_id: 4,
      patient_code: "P-0004",
      patient_name: "Ayesha Khan",
      actor_id: 1,
      status: "low_confidence",
      model_version: "llama-3.2-90b-vision-preview",
      prompt_version: "xray-v2",
      policy_version: "triage-v3",
      input_snapshot_hash: hashText("chest_pa_ayesha"),
      urgency_label: "Clinician confirmation required",
      summary_text: "Possible right lower-zone opacity (0.78). Moderate confidence requiring radiologist confirmation.",
      categories: ["Right lower-zone opacity"],
      limitations: "Single PA projection; clinical correlation required.",
      evidence: [{ tag: "Imaging", text: "Right lower opacity confidence 0.78" }],
      confidence: 0.64,
      safety_flags: ["below_review_threshold"],
      latency_ms: 820,
      review: { status: "pending", reviewer_id: null, reviewer_name: null, reason: null, reviewed_at: null },
      created_at: hoursAgo(3),
    },
    {
      id: 4,
      run_id: "run-rx-1004",
      agent_type: "prescription_safety",
      agent_label: "Prescription safety",
      patient_id: 4,
      patient_code: "P-0004",
      patient_name: "Ayesha Khan",
      actor_id: 1,
      status: "completed",
      model_version: "rx-rules-v2",
      prompt_version: "rx-safety-v2",
      policy_version: "triage-v3",
      input_snapshot_hash: hashText("Azithromycin Cetirizine Paracetamol"),
      urgency_label: "Caution",
      summary_text: "QT prolongation caution flagged for Azithromycin.",
      categories: ["Medication safety"],
      limitations: "No baseline ECG stored.",
      evidence: [{ tag: "Drug rules", text: "Azithromycin QT prolongation caution" }],
      confidence: 0.91,
      safety_flags: ["qt_prolongation_caution"],
      latency_ms: 145,
      review: { status: "pending", reviewer_id: null, reviewer_name: null, reason: null, reviewed_at: null },
      created_at: hoursAgo(1.5),
    },
    {
      id: 5,
      run_id: "run-rag-1005",
      agent_type: "medical_rag",
      agent_label: "RAG report chat",
      patient_id: 6,
      patient_code: "P-0006",
      patient_name: "Hina Ahmed",
      actor_id: 6,
      status: "failed",
      model_version: "llama-3.3-70b-versatile",
      prompt_version: "rag-v2",
      policy_version: "triage-v3",
      input_snapshot_hash: hashText("glucose comparison timeout"),
      urgency_label: "Retry needed",
      summary_text: "Transient upstream inference timeout during multi-document synthesis.",
      categories: ["RAG"],
      limitations: "Timed out before completion.",
      evidence: [],
      confidence: 0,
      safety_flags: ["upstream_timeout"],
      latency_ms: 2100,
      review: { status: "pending", reviewer_id: null, reviewer_name: null, reason: null, reviewed_at: null },
      created_at: hoursAgo(0.8),
    },
  ] as AgentRun[],

  safetyEvents: [
    {
      id: 1,
      type: "Triage red flag",
      severity: "high",
      patient_id: 5,
      patient_code: "P-0005",
      detail: "Emergency escalation guidance shown for high fever warning",
      status: "Reviewed",
      created_at: hoursAgo(5),
    },
    {
      id: 2,
      type: "Prescription alert",
      severity: "high",
      patient_id: 4,
      patient_code: "P-0004",
      detail: "QT risk warning on Azithromycin draft",
      status: "Open",
      created_at: hoursAgo(3),
    },
    {
      id: 3,
      type: "Model confidence",
      severity: "medium",
      patient_id: 4,
      patient_code: "P-0004",
      detail: "Imaging confidence < policy threshold (0.64 < 0.70)",
      status: "Open",
      created_at: hoursAgo(2),
    },
    {
      id: 4,
      type: "Consent revoked",
      severity: "low",
      patient_id: 6,
      patient_code: "P-0006",
      detail: "RAG access scope updated by patient",
      status: "Resolved",
      created_at: hoursAgo(1),
    },
  ] as SafetyEvent[],

  auditEvents: [
    {
      id: 2,
      event_type: "REPORT_INGESTED",
      actor_id: 4,
      actor_role: "patient",
      subject_patient_id: 4,
      resource_type: "report",
      resource_id: "1",
      summary: "Laboratory report indexed with SHA-256 verification and OCR extraction.",
      correlation_id: "rep-0001",
      previous_hash: hashText("GENESIS|POLICY_INITIALIZED|triage-v3"),
      event_hash: hashText("rep-0001|REPORT_INGESTED|1"),
      created_at: hoursAgo(4),
    },
    {
      id: 1,
      event_type: "POLICY_INITIALIZED",
      actor_id: 7,
      actor_role: "admin",
      subject_patient_id: null,
      resource_type: "safety_policy",
      resource_id: "triage-v3",
      summary: "Active clinical AI safety policy triage-v3 loaded (threshold 0.70, human approval required).",
      correlation_id: "boot-0001",
      previous_hash: "GENESIS",
      event_hash: hashText("GENESIS|POLICY_INITIALIZED|triage-v3"),
      created_at: daysAgo(1),
    },
  ] as AuditEvent[],

  safetyPolicy: {
    version: "triage-v3",
    confidence_threshold: 0.7,
    require_human_approval: true,
    updated_at: daysAgo(1),
    updated_by: "MediNexus Admin",
  } as SafetyPolicy,

  clinicalReviewers: [
    { id: 1, name: "Dr. Sana Malik", role: "Clinical safety lead", specialty: "General Medicine", added_at: daysAgo(60) },
    { id: 2, name: "Dr. Hamza Ali", role: "Reviewer", specialty: "Cardiology", added_at: daysAgo(60) },
    { id: 3, name: "Dr. Areeba Khan", role: "Reviewer", specialty: "Dermatology", added_at: daysAgo(60) },
  ] as ClinicalReviewer[],

  notificationPreferences: {} as Record<number, NotificationPreference>,
};

export function toUserOut(u: User) {
  return {
    id: u.id,
    full_name: u.full_name,
    email: u.email,
    role: u.role,
    specialty: u.specialty,
    qualifications: u.qualifications || null,
    experience_years: u.experience_years || null,
    languages: u.languages || ["Urdu", "English"],
    consultation_fee: u.consultation_fee || 1500,
    rating: u.rating || 4.8,
    reviews_count: u.reviews_count || 50,
    availability_label: u.availability_label || "today",
    age: u.age,
    gender: u.gender,
    allergies: u.allergies,
    mfa_enabled: u.mfa_enabled,
  };
}

const DB_FILE = path.resolve(process.cwd(), ".medinexus-db.json");
const KEY_FILE = path.resolve(process.cwd(), ".data-key");

// ---- Encryption at rest (AES-256-GCM). Key from DATA_ENCRYPTION_KEY or an auto-generated .data-key file ----
function getDataKey(): Buffer {
  const env = process.env.DATA_ENCRYPTION_KEY?.trim();
  if (env && env.length >= 16) return crypto.createHash("sha256").update(env).digest();
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATA_ENCRYPTION_KEY must be set (min 16 chars) in production.");
  }
  if (fs.existsSync(KEY_FILE)) return Buffer.from(fs.readFileSync(KEY_FILE, "utf-8").trim(), "hex");
  const k = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, k.toString("hex"), { mode: 0o600 });
  return k;
}
const ENC_PREFIX = "MNX1:";
export const isEncrypted = (s: string) => s.startsWith(ENC_PREFIX);
export function encryptText(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", getDataKey(), iv);
  const ct = Buffer.concat([c.update(plain, "utf-8"), c.final()]);
  return ENC_PREFIX + Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}
export function decryptText(blob: string): string {
  const raw = Buffer.from(blob.slice(ENC_PREFIX.length), "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", getDataKey(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf-8");
}

export function loadPersistedStore(): void {
  try {
    if (!fs.existsSync(DB_FILE)) return;
    let raw = fs.readFileSync(DB_FILE, "utf-8");
    if (raw.startsWith(ENC_PREFIX)) raw = decryptText(raw); // legacy plaintext files still load
    const parsed = JSON.parse(raw);
    if (typeof parsed.seq === "number" && parsed.seq > seq) {
      seq = parsed.seq;
    }
    if (parsed.store && typeof parsed.store === "object") {
      for (const key of Object.keys(store) as Array<keyof typeof store>) {
        if (parsed.store[key] !== undefined) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (store as any)[key] = parsed.store[key];
        }
      }
    }
  } catch (err) {
    console.warn("[MediNexus DB] Could not load persisted store, using seed data:", err);
  }
}

let mongo: MongoPersistence | null = null;
let mongoClient: MongoClient | null = null;

/** Call once at startup. With MONGODB_URI set, data is stored in MongoDB; otherwise in the encrypted JSON file. */
export async function initPersistence(): Promise<void> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.log("[DB] MONGODB_URI not set – using encrypted local file storage.");
    return;
  }
  mongoClient = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    await mongoClient.connect();
  } catch (err) {
    throw new Error(
      `Could not connect to MongoDB (${(err as Error).message}). Check MONGODB_URI and that MongoDB is running.`
    );
  }
  const dbName = process.env.MONGODB_DB || "medinexus";
  const db = mongoClient.db(dbName) as unknown as MongoDbLike;
  mongo = new MongoPersistence(
    db,
    store as unknown as Record<string, any[]>,
    () => seq,
    (n) => {
      seq = n;
    },
    { encrypt: encryptText, decrypt: decryptText, isEncrypted }
  );
  const { seeded } = await mongo.init();
  console.log(`[DB] Connected to MongoDB database '${dbName}' (${seeded ? "seeded with demo data" : "loaded existing data"}).`);
}

export async function flushPersistence(): Promise<void> {
  if (mongo) await mongo.flush();
  if (mongoClient) await mongoClient.close();
}

export function persistStore(): void {
  if (mongo) {
    mongo.schedule();
    return;
  }
  try {
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, encryptText(JSON.stringify({ seq, store })), "utf-8");
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.warn("[MediNexus DB] Persist error:", err);
  }
}

loadPersistedStore();
