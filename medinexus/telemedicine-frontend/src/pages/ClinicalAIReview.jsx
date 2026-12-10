import { useEffect, useState } from "react";
import api from "../services/api";
import { useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Clock,
  Users,
  Stethoscope,
  ShieldCheck,
  MessageSquare,
  BarChart3,
  Settings,
  Menu,
  X,
  Check,
} from "lucide-react";

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", route: "/doctor-dashboard" },
  { icon: Clock, label: "Schedule", route: "/doctor-dashboard" },
  { icon: Users, label: "Patients", route: "/patient-clinical-workspace" },
  { icon: Stethoscope, label: "Consultations", route: "/video-consultation" },
  { icon: ShieldCheck, label: "Clinical AI", active: true, route: "/clinical-ai-review" },
  { icon: MessageSquare, label: "Messages", route: "/messages" },
  { icon: BarChart3, label: "Reports", route: "/xray-analysis" },
  { icon: Settings, label: "Settings", route: "/settings" },
];

function SidebarContent() {
  const navigate = useNavigate();
  return (
    <>
      <div className="flex items-center gap-3 px-2 mb-8">
        <div className="h-10 w-10 shrink-0 rounded-xl bg-teal-500 flex items-center justify-center font-bold shadow-lg shadow-teal-500/20">
          M+
        </div>
        <div>
          <p className="font-bold leading-tight">MediNexus</p>
          <p className="text-xs text-slate-400 leading-tight">
            AI Telemedicine
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1">
        {navItems.map(({ icon: Icon, label, active, route }) => (
          <button
            key={label}
            onClick={() => route && navigate(route)}
            className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
              active
                ? "bg-white/10 text-white"
                : "text-slate-400 hover:text-white hover:bg-white/5"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                active ? "bg-teal-400" : "bg-slate-600"
              }`}
            />
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </nav>
    </>
  );
}

export default function ClinicalAIReview() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const [runs, setRuns] = useState([]);
  const [activeRunId, setActiveRunId] = useState(location.state?.runId || null);
  const [loadingRuns, setLoadingRuns] = useState(true);

  const [urgency, setUrgency] = useState("Doctor within 24 hours");
  const [summary, setSummary] = useState("");
  const [categories, setCategories] = useState([]);
  const [limitations, setLimitations] = useState("");
  const [evidence, setEvidence] = useState([]);

  const [editMode, setEditMode] = useState(false);
  const [editDraft, setEditDraft] = useState(null);

  const [reviewNote, setReviewNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [decision, setDecision] = useState(null);
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const [rawNote, setRawNote] = useState("");
  const [aiReviewText, setAiReviewText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");

  const applyRunToForm = (run) => {
    if (!run) return;
    setActiveRunId(run.run_id);
    setUrgency(run.urgency_label || "Routine");
    setSummary(run.summary_text || "");
    setCategories(Array.isArray(run.categories) ? run.categories : []);
    setLimitations(run.limitations || "AI output is decision support only.");
    setEvidence(Array.isArray(run.evidence) ? run.evidence : []);
    setEditMode(false);
    setNoteError("");
    if (run.review && run.review.status !== "pending") {
      setDecision({
        action:
          run.review.status === "approved"
            ? "Approved"
            : run.review.status === "edited"
            ? "Edited & approved"
            : "Rejected",
        note: run.review.reason || "",
        time: run.review.reviewed_at
          ? new Date(run.review.reviewed_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "",
      });
    } else {
      setDecision(null);
      setReviewNote("");
    }
  };

  const loadRuns = async (preferredRunId) => {
    setLoadingRuns(true);
    try {
      const { data } = await api.get("/api/agent-runs");
      const list = data || [];
      setRuns(list);
      if (list.length > 0) {
        const target =
          (preferredRunId && list.find((r) => r.run_id === preferredRunId)) ||
          list.find((r) => r.review?.status === "pending") ||
          list[0];
        applyRunToForm(target);
      }
    } finally {
      setLoadingRuns(false);
    }
  };

  useEffect(() => {
    loadRuns(location.state?.runId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeRun = runs.find((r) => r.run_id === activeRunId) || runs[0] || null;

  const runClinicalAiReview = async () => {
    if (!rawNote.trim()) {
      setAiError("Paste or type the patient's clinical note first.");
      return;
    }
    setAiLoading(true);
    setAiError("");
    try {
      const { data } = await api.post("/api/ai/clinical-review", {
        patient_id: activeRun?.patient_id || 4,
        note_text: rawNote,
      });
      setAiReviewText(data.ai_review);
      if (data.run) {
        setRuns((prev) => [data.run, ...prev]);
        applyRunToForm(data.run);
      }
    } catch (err) {
      setAiError(err?.response?.data?.detail || "AI review failed. Please try again.");
    } finally {
      setAiLoading(false);
    }
  };

  const startEdit = () => {
    setEditDraft({
      urgency,
      summary,
      categoriesText: categories.join(", "),
      limitations,
    });
    setEditMode(true);
  };

  const cancelEdit = () => {
    setEditMode(false);
    setEditDraft(null);
  };

  const submitReviewAction = async (action, editedOutput = null) => {
    if (!activeRun?.run_id) return;
    setSubmittingDecision(true);
    setNoteError("");
    try {
      const { data } = await api.post(`/api/agent-runs/${activeRun.run_id}/review`, {
        action,
        reason: reviewNote.trim() || null,
        edited_output: editedOutput,
      });
      setRuns((prev) => prev.map((r) => (r.run_id === data.run_id ? data : r)));
      applyRunToForm(data);
    } catch (err) {
      setNoteError(err?.response?.data?.detail || "Could not submit review decision.");
    } finally {
      setSubmittingDecision(false);
    }
  };

  const saveEdit = () => {
    const updatedCategories = editDraft.categoriesText
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);
    submitReviewAction("edited", {
      urgency_label: editDraft.urgency,
      summary_text: editDraft.summary,
      categories: updatedCategories,
      limitations: editDraft.limitations,
    });
  };

  const handleApprove = () => submitReviewAction("approved");

  const handleReject = () => {
    if (!reviewNote.trim()) {
      setNoteError("A reason is required to reject an AI recommendation.");
      return;
    }
    submitReviewAction("rejected");
  };

  const decisionStyles = {
    Approved: "bg-emerald-50 border-emerald-300 text-emerald-800",
    Rejected: "bg-red-50 border-red-300 text-red-800",
    "Edited & approved": "bg-blue-50 border-blue-300 text-blue-800",
  };

  const fieldClass =
    "w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition";

  return (
    <div className="min-h-screen w-full max-w-full flex bg-slate-50 font-sans overflow-x-hidden">
      {/* DESKTOP SIDEBAR */}
      <aside className="hidden lg:flex lg:w-64 xl:w-72 shrink-0 flex-col bg-[#0b1220] text-white px-4 py-6">
        <SidebarContent />
      </aside>

      {/* MOBILE / TABLET DRAWER SIDEBAR */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="absolute left-0 top-0 h-full w-72 max-w-[80%] bg-[#0b1220] text-white px-4 py-6 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs uppercase tracking-wide text-slate-400 px-2">
                Menu
              </span>
              <button
                onClick={() => setMenuOpen(false)}
                className="p-2 rounded-lg hover:bg-white/10"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* MAIN */}
      <div className="flex-1 min-w-0">
        {/* TOP BAR */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg sm:text-xl lg:text-2xl font-extrabold text-slate-900 truncate">
              Clinical AI Review
            </h1>
          </div>
          {runs.length > 0 && (
            <select
              value={activeRun?.run_id || ""}
              onChange={(e) => {
                const chosen = runs.find((r) => r.run_id === e.target.value);
                if (chosen) applyRunToForm(chosen);
              }}
              className="w-full sm:w-auto sm:max-w-xs truncate rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white"
            >
              {runs.map((r) => (
                <option key={r.run_id} value={r.run_id}>
                  {r.agent_label} • {r.patient_name || r.patient_code} ({r.review?.status || r.status})
                </option>
              ))}
            </select>
          )}
        </header>

        <main className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6">
          {/* REVIEW TASK HEADER */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Review task: {activeRun?.agent_label || "Clinical assessment"}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1 break-words tabular-nums">
                {loadingRuns
                  ? "Loading AI run details..."
                  : activeRun
                  ? `Patient: ${activeRun.patient_name || activeRun.patient_code} • Created ${new Date(
                      activeRun.created_at
                    ).toLocaleString()} • Model: ${activeRun.model_version} • Policy: ${
                      activeRun.policy_version
                    } • Confidence: ${Number(activeRun.confidence || 0).toFixed(2)}`
                  : "No pending AI runs."}
              </p>
            </div>
            <span
              className={`shrink-0 w-fit whitespace-nowrap rounded-full text-xs sm:text-sm font-bold px-3.5 py-1.5 ${
                decision
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-violet-50 text-violet-700"
              }`}
            >
              {decision ? decision.action : "Human approval required"}
            </span>
          </div>

          {/* LIVE AI CLINICAL REVIEW TOOL */}
          <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4 sm:p-6">
            <h2 className="text-base sm:text-lg font-bold text-teal-900">
              Run a live clinical note AI review
            </h2>
            <p className="text-xs sm:text-sm text-teal-700 mt-0.5">
              Paste a clinical note below to generate a new auditable AI review run
            </p>
            <textarea
              value={rawNote}
              onChange={(e) => setRawNote(e.target.value)}
              rows={3}
              placeholder="e.g. 34F, 2 days fever + sore throat, no red flags, mild dehydration risk..."
              className="mt-3 w-full rounded-lg border border-teal-300 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition"
            />
            <button
              onClick={runClinicalAiReview}
              disabled={aiLoading}
              className="mt-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold px-4 py-2 text-sm transition disabled:opacity-60"
            >
              {aiLoading ? "Reviewing..." : "Run AI review"}
            </button>
            {aiError && <p className="text-xs text-red-600 mt-2">{aiError}</p>}
            {aiReviewText && (
              <p className="mt-3 text-sm text-slate-800 whitespace-pre-line leading-relaxed bg-white rounded-lg border border-teal-100 p-3">
                {aiReviewText}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6 items-start">
            {/* AI OUTPUT */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                AI output
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Structured recommendation
              </p>

              {!editMode ? (
                <>
                  <h3 className="font-bold text-slate-500 text-sm mt-5 mb-2">
                    Urgency
                  </h3>
                  <span className="inline-block rounded-full bg-amber-50 text-amber-700 text-sm font-bold px-3.5 py-1.5">
                    {urgency}
                  </span>

                  <h3 className="font-bold text-slate-500 text-sm mt-6 mb-2">
                    Summary
                  </h3>
                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                    {summary}
                  </p>

                  <h3 className="font-bold text-slate-500 text-sm mt-6 mb-2">
                    Possible categories
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {categories.map((c) => (
                      <span
                        key={c}
                        className="rounded-full bg-blue-50 text-blue-700 text-xs sm:text-sm font-bold px-3 py-1.5"
                      >
                        {c}
                      </span>
                    ))}
                  </div>

                  <h3 className="font-bold text-slate-500 text-sm mt-6 mb-2">
                    Limitations
                  </h3>
                  <p className="text-sm text-slate-800 leading-relaxed">
                    {limitations}
                  </p>
                </>
              ) : (
                <div className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      Urgency
                    </label>
                    <select
                      value={editDraft.urgency}
                      onChange={(e) =>
                        setEditDraft((d) => ({ ...d, urgency: e.target.value }))
                      }
                      className={fieldClass}
                    >
                      <option>Routine</option>
                      <option>Doctor within 24 hours</option>
                      <option>Urgent - same day</option>
                      <option>Emergency</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      Summary
                    </label>
                    <textarea
                      value={editDraft.summary}
                      onChange={(e) =>
                        setEditDraft((d) => ({ ...d, summary: e.target.value }))
                      }
                      rows={3}
                      className={`${fieldClass} resize-none`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      Possible categories (comma separated)
                    </label>
                    <input
                      value={editDraft.categoriesText}
                      onChange={(e) =>
                        setEditDraft((d) => ({
                          ...d,
                          categoriesText: e.target.value,
                        }))
                      }
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1">
                      Limitations
                    </label>
                    <textarea
                      value={editDraft.limitations}
                      onChange={(e) =>
                        setEditDraft((d) => ({ ...d, limitations: e.target.value }))
                      }
                      rows={2}
                      className={`${fieldClass} resize-none`}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* EVIDENCE & REASONING */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Evidence &amp; reasoning
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Review source trace before approval
              </p>

              <div className="mt-5 space-y-4">
                {evidence.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No source evidence items attached to this run.
                  </p>
                ) : (
                  evidence.map((e, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4"
                    >
                      <span className="shrink-0 w-fit sm:w-40 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold px-3 py-1.5">
                        {e.tag}
                      </span>
                      <span className="text-sm text-slate-700 break-words min-w-0">{e.text}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* DECISION */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Decision
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Your action is permanently logged to the immutable audit trail
            </p>

            {decision && (
              <div
                className={`mt-4 rounded-xl border-2 p-4 flex items-start gap-3 ${
                  decisionStyles[decision.action] || decisionStyles.Approved
                }`}
              >
                <Check className="h-4 w-4 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold text-sm">
                    {decision.action} {decision.time ? `at ${decision.time}` : ""}
                  </p>
                  {decision.note && (
                    <p className="text-sm mt-1">Reason / Note: {decision.note}</p>
                  )}
                  <button
                    onClick={() => setDecision(null)}
                    className="mt-2 text-xs font-semibold underline underline-offset-2"
                  >
                    Re-open review decision
                  </button>
                </div>
              </div>
            )}

            {!decision && !editMode && (
              <div className="mt-4 flex flex-col sm:flex-row gap-3">
                <button
                  onClick={handleApprove}
                  disabled={submittingDecision || !activeRun}
                  className="flex-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 sm:py-3 text-sm transition disabled:opacity-60"
                >
                  Approve
                </button>
                <button
                  onClick={startEdit}
                  disabled={submittingDecision || !activeRun}
                  className="flex-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold py-2.5 sm:py-3 text-sm transition disabled:opacity-60"
                >
                  Edit
                </button>
                <button
                  onClick={handleReject}
                  disabled={submittingDecision || !activeRun}
                  className="flex-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold py-2.5 sm:py-3 text-sm transition disabled:opacity-60"
                >
                  Reject
                </button>
              </div>
            )}

            {!decision && editMode && (
              <div className="mt-4 flex flex-col sm:flex-row gap-3">
                <button
                  onClick={cancelEdit}
                  className="flex-1 rounded-lg border-2 border-slate-300 text-slate-700 font-bold py-2.5 sm:py-3 text-sm hover:bg-slate-50 transition"
                >
                  Cancel edit
                </button>
                <button
                  onClick={saveEdit}
                  disabled={submittingDecision}
                  className="flex-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 sm:py-3 text-sm transition"
                >
                  Save edited version
                </button>
              </div>
            )}

            {!decision && (
              <div className="mt-4">
                <textarea
                  value={reviewNote}
                  onChange={(e) => {
                    setReviewNote(e.target.value);
                    if (e.target.value.trim()) setNoteError("");
                  }}
                  rows={2}
                  placeholder="Review note (required if rejecting)..."
                  className={`${fieldClass} resize-none ${
                    noteError ? "border-red-400" : ""
                  }`}
                />
                {noteError && (
                  <p className="mt-1.5 text-xs font-semibold text-red-600">
                    {noteError}
                  </p>
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}