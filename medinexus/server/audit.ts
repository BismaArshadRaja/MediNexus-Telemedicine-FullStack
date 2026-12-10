import crypto from "crypto";
import { store, nextId, type ConsentRecord } from "./store";

export function recordAuditEvent(params: {
  event_type: string;
  actor_id: number | null;
  actor_role: string;
  subject_patient_id?: number | null;
  resource_type: string;
  resource_id: string | number;
  summary: string;
  correlation_id?: string;
}) {
  const prev = store.auditEvents[0];
  const previous_hash = prev ? prev.event_hash : "GENESIS";
  const created_at = new Date().toISOString();
  const correlation_id = params.correlation_id || crypto.randomUUID().slice(0, 12);
  const payload = [
    previous_hash,
    params.event_type,
    params.actor_id ?? "system",
    params.resource_type,
    String(params.resource_id),
    params.summary,
    created_at,
  ].join("|");
  const event_hash = crypto.createHash("sha256").update(payload).digest("hex");

  const entry = {
    id: nextId(),
    event_type: params.event_type,
    actor_id: params.actor_id,
    actor_role: params.actor_role,
    subject_patient_id: params.subject_patient_id ?? null,
    resource_type: params.resource_type,
    resource_id: String(params.resource_id),
    summary: params.summary,
    correlation_id,
    previous_hash,
    event_hash,
    created_at,
  };
  store.auditEvents.unshift(entry);
  return entry;
}

export function recordSafetyEvent(params: {
  type: string;
  severity: "high" | "medium" | "low";
  patient_id: number;
  detail: string;
}) {
  const event = {
    id: nextId(),
    type: params.type,
    severity: params.severity,
    patient_id: params.patient_id,
    patient_code: `P-${String(params.patient_id).padStart(4, "0")}`,
    detail: params.detail,
    status: "Open" as const,
    created_at: new Date().toISOString(),
  };
  store.safetyEvents.unshift(event);
  return event;
}

export function hasConsent(userId: number, scope: ConsentRecord["scope"]): boolean {
  const records = store.consents
    .filter((c) => c.user_id === userId && c.scope === scope)
    .sort((a, b) => new Date(b.granted_at).getTime() - new Date(a.granted_at).getTime());
  if (records.length === 0) {
    // Consent must be explicit (PDF §7): no record means no consent.
    return false;
  }
  const latest = records[0];
  return latest.granted && !latest.revoked_at;
}

export function setConsent(
  userId: number,
  scope: ConsentRecord["scope"],
  granted: boolean
): ConsentRecord {
  const now = new Date().toISOString();
  const record: ConsentRecord = {
    id: nextId(),
    user_id: userId,
    scope,
    granted,
    policy_version: store.safetyPolicy.version,
    granted_at: now,
    revoked_at: granted ? null : now,
  };
  store.consents.push(record);
  recordAuditEvent({
    event_type: granted ? "CONSENT_GRANTED" : "CONSENT_REVOKED",
    actor_id: userId,
    actor_role: "patient",
    subject_patient_id: userId,
    resource_type: "consent",
    resource_id: scope,
    summary: `Consent '${scope}' ${granted ? "granted" : "revoked"} under policy ${store.safetyPolicy.version}.`,
  });
  if (!granted) {
    recordSafetyEvent({
      type: "Consent revoked",
      severity: "low",
      patient_id: userId,
      detail: `${scope} access revoked by user`,
    });
  }
  return record;
}
