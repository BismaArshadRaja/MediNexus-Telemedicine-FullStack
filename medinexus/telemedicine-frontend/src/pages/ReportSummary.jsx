import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { InlineLoader } from "../components/Loader";
import {
  LayoutDashboard,
  CalendarDays,
  FileText,
  Bot,
  MessageSquare,
  Bell,
  Settings,
  Menu,
  X,
} from "lucide-react";

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", route: "/dashboard" },
  { icon: CalendarDays, label: "Appointments", route: "/find-doctor" },
  { icon: FileText, label: "Health Records", active: true, route: "/health-records" },
  { icon: Bot, label: "AI Assistant", route: "/symptom-checker" },
  { icon: MessageSquare, label: "Messages", route: "/messages" },
  { icon: Bell, label: "Notifications", route: "/notifications" },
  { icon: Settings, label: "Settings", route: "/settings" },
];

const defaultNextSteps = [
  "Discuss any abnormal findings with a qualified doctor.",
  "Do not change prescribed medicines based only on an AI summary.",
  "Repeat testing may be recommended by your clinician.",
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
            disabled={!route}
            className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
              active
                ? "bg-white/10 text-white"
                : route
                ? "text-slate-400 hover:text-white hover:bg-white/5"
                : "text-slate-600 cursor-not-allowed"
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

export default function ReportSummary() {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reports, setReports] = useState([]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [summarizing, setSummarizing] = useState(false);
  const [loadError, setLoadError] = useState("");

  // Source viewer & OCR correction modal
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [sourceContent, setSourceContent] = useState(null);
  const [loadingSource, setLoadingSource] = useState(false);
  const [editingOcr, setEditingOcr] = useState(false);
  const [ocrDraft, setOcrDraft] = useState("");
  const [savingOcr, setSavingOcr] = useState(false);

  const loadReports = async (preferredId) => {
    try {
      const { data } = await api.get("/api/reports/");
      setReports(data || []);
      if (!data || data.length === 0) {
        setLoadError("No uploaded medical reports found yet. Upload a report first to generate an AI summary.");
        setReport(null);
        return;
      }
      setLoadError("");
      const targetId = preferredId || sessionStorage.getItem("medinexus_last_report_id");
      const found = (targetId && data.find((r) => String(r.id) === String(targetId))) || data[0];
      setReport(found);
      sessionStorage.setItem("medinexus_last_report_id", String(found.id));
    } catch {
      setLoadError("Couldn't load the report summary.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  const handleSelectReport = (id) => {
    const found = reports.find((r) => String(r.id) === String(id));
    if (found) {
      setReport(found);
      sessionStorage.setItem("medinexus_last_report_id", String(found.id));
    }
  };

  const handleSummarize = async () => {
    if (!report || summarizing) return;
    setSummarizing(true);
    try {
      await api.post(`/api/reports/${report.id}/summarize`);
      await loadReports(report.id);
    } catch (err) {
      setLoadError(err?.response?.data?.detail || "Couldn't generate AI summary.");
    } finally {
      setSummarizing(false);
    }
  };

  const openOriginalSource = async () => {
    if (!report) return;
    setSourceModalOpen(true);
    setLoadingSource(true);
    setEditingOcr(false);
    try {
      const { data } = await api.get(`/api/reports/${report.id}/content`);
      setSourceContent(data);
      setOcrDraft(data.extracted_text || "");
    } catch {
      setSourceContent({
        filename: report.filename,
        extracted_text: "Could not load extracted text for this report.",
      });
    } finally {
      setLoadingSource(false);
    }
  };

  const saveOcrCorrection = async () => {
    if (!report || !ocrDraft.trim() || savingOcr) return;
    setSavingOcr(true);
    try {
      const { data } = await api.post(`/api/reports/${report.id}/correct`, {
        corrected_text: ocrDraft.trim(),
      });
      setSourceContent((prev) => ({
        ...prev,
        extracted_text: data.extracted_text,
        source_evidence: data.source_evidence,
        version: data.version,
        ocr_confidence: data.ocr_confidence,
      }));
      setEditingOcr(false);
      await loadReports(report.id);
    } finally {
      setSavingOcr(false);
    }
  };

  const summaryLines = (report?.summary || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const bulletLines = summaryLines.filter((l) => /^[-•\d]/.test(l));
  const paragraphLines = summaryLines.filter((l) => !/^[-•\d]/.test(l));

  const keyFindings = Array.isArray(report?.key_findings) ? report.key_findings : [];
  const sourceEvidence = Array.isArray(report?.source_evidence) ? report.source_evidence : [];
  const nextSteps =
    Array.isArray(report?.next_steps) && report.next_steps.length > 0
      ? report.next_steps
      : defaultNextSteps;
  const hasAbnormal = keyFindings.some((k) => k.status === "High" || k.status === "Low");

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
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg sm:text-xl lg:text-2xl font-extrabold text-slate-900 truncate">
              Report Summary
            </h1>
          </div>
          <div className="hidden sm:flex items-center gap-3 rounded-xl bg-slate-100 pl-3 pr-4 py-2 shrink-0">
            <div className="h-9 w-9 rounded-full bg-teal-500 flex items-center justify-center text-white text-xs font-bold">
              PA
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800 leading-tight">
                Patient Account
              </p>
              <p className="text-xs text-emerald-600 font-medium leading-tight">
                Verified
              </p>
            </div>
          </div>
          <div className="flex sm:hidden h-9 w-9 shrink-0 rounded-full bg-teal-500 items-center justify-center text-white text-xs font-bold">
            PA
          </div>
        </header>

        <main className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6">
          {/* REPORT HEADER */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {loading ? "Loading..." : report?.filename || "Report"}
                </h2>
                {report?.version && (
                  <span className="rounded-full bg-slate-100 text-slate-600 text-xs font-semibold px-2.5 py-0.5">
                    v{report.version}
                  </span>
                )}
                {typeof report?.ocr_confidence === "number" && (
                  <span className="rounded-full bg-teal-50 text-teal-700 text-xs font-semibold px-2.5 py-0.5">
                    OCR {Math.round(report.ocr_confidence * 100)}%
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {report
                  ? `${report.report_type || "Report"} • ${report.provider || "Diagnostics"} • Uploaded ${new Date(
                      report.created_at
                    ).toLocaleDateString()}`
                  : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
              {reports.length > 1 && (
                <select
                  value={report?.id || ""}
                  onChange={(e) => handleSelectReport(e.target.value)}
                  className="w-full sm:w-auto max-w-full sm:max-w-xs truncate rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                >
                  {reports.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.filename} ({new Date(r.created_at).toLocaleDateString()})
                    </option>
                  ))}
                </select>
              )}
              <span
                className={`shrink-0 w-fit whitespace-nowrap rounded-full text-xs sm:text-sm font-bold px-3.5 py-1.5 ${
                  hasAbnormal
                    ? "bg-amber-50 text-amber-700"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {hasAbnormal ? "Doctor review recommended" : "Within reference limits"}
              </span>
            </div>
          </div>

          {loadError && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-sm text-red-700">
              <span>{loadError}</span>
              <button
                onClick={() => navigate("/upload-report")}
                className="rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold px-4 py-2 text-xs shrink-0"
              >
                Upload a report
              </button>
            </div>
          )}

          {!loadError && report && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6 items-start">
              {/* SIMPLE-LANGUAGE SUMMARY */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900">
                      Simple-language summary
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                      AI-generated from the uploaded document
                    </p>
                  </div>
                  {!report.summary && (
                    <button
                      onClick={handleSummarize}
                      disabled={summarizing}
                      className="whitespace-nowrap shrink-0 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold px-3.5 py-2 text-xs transition disabled:opacity-60"
                    >
                      {summarizing ? "Analyzing..." : "Generate AI summary"}
                    </button>
                  )}
                </div>

                <p className="mt-4 text-sm text-slate-700 leading-relaxed whitespace-pre-line break-words">
                  {loading ? (
                    <span className="inline-flex items-center gap-2">
                      <InlineLoader /> Loading summary...
                    </span>
                  ) : (
                    paragraphLines.join("\n") ||
                    "Saved without AI processing. Click 'Generate AI summary' to analyze findings."
                  )}
                </p>

                {keyFindings.length > 0 ? (
                  <>
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base mt-6 mb-3">
                      Key findings
                    </h3>
                    <div className="divide-y divide-slate-100">
                      {keyFindings.map((f, idx) => (
                        <div
                          key={idx}
                          className="py-3 first:pt-0 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 break-words">
                              {f.label}
                            </p>
                            <p className="text-xs text-slate-500 break-words">{f.reference}</p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <p
                              className={`text-sm font-bold ${
                                f.status === "High" || f.status === "Low"
                                  ? "text-red-600"
                                  : "text-emerald-700"
                              }`}
                            >
                              {f.value}
                            </p>
                            <span
                              className={`inline-block mt-0.5 rounded-full text-xs font-bold px-2.5 py-0.5 whitespace-nowrap ${
                                f.status === "High" || f.status === "Low"
                                  ? "bg-red-50 text-red-700"
                                  : "bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {f.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  bulletLines.length > 0 && (
                    <>
                      <h3 className="font-bold text-slate-900 text-sm sm:text-base mt-6 mb-3">
                        Key findings
                      </h3>
                      <div className="divide-y divide-slate-100">
                        {bulletLines.map((line, idx) => (
                          <div key={idx} className="py-3 first:pt-0 text-sm text-slate-800">
                            {line.replace(/^[-•\d.]+\s*/, "")}
                          </div>
                        ))}
                      </div>
                    </>
                  )
                )}
              </div>

              {/* RIGHT COLUMN */}
              <div className="space-y-5 sm:space-y-6">
                {/* SOURCE EVIDENCE */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Source evidence
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Every claim links back to the document
                  </p>

                  {sourceEvidence.length === 0 ? (
                    <p className="mt-4 text-sm text-slate-500">
                      Open the original document to inspect extracted text or verify lab entries.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-3.5">
                      {sourceEvidence.map((e, idx) => (
                        <div
                          key={idx}
                          className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4"
                        >
                          <span className="text-sm font-bold text-blue-700 sm:w-16 shrink-0">
                            {e.page}
                          </span>
                          <span className="text-sm text-slate-700">{e.claim}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <button
                    onClick={openOriginalSource}
                    className="mt-5 w-full rounded-lg border-2 border-blue-600 text-blue-700 font-semibold py-2.5 sm:py-3 text-sm hover:bg-blue-50 transition"
                  >
                    Open original report at highlighted source
                  </button>
                </div>

                {/* NEXT STEPS */}
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-6">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Next steps
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Safe, non-diagnostic guidance
                  </p>

                  <ul className="mt-4 space-y-2.5">
                    {nextSteps.map((step) => (
                      <li
                        key={step}
                        className="flex items-start gap-2.5 text-sm text-slate-800"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
                        {step}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-5 flex flex-col sm:flex-row gap-3">
                    <button
                      onClick={() => {
                        sessionStorage.setItem("medinexus_last_report_id", String(report.id));
                        navigate("/report-chat");
                      }}
                      className="w-full sm:flex-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold px-5 py-2.5 sm:py-3 text-sm transition"
                    >
                      Ask about this report
                    </button>
                    <button
                      onClick={() => navigate("/find-doctor")}
                      className="w-full sm:flex-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2.5 sm:py-3 text-sm transition"
                    >
                      Book doctor
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* SOURCE DOCUMENT & OCR CORRECTION MODAL */}
      {sourceModalOpen && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSourceModalOpen(false)} />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[92%] max-w-2xl rounded-2xl bg-white p-5 sm:p-6 shadow-xl max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base sm:text-lg">
                  Original Document &amp; Extracted Source
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {sourceContent?.filename || report?.filename} • Version {sourceContent?.version || report?.version || 1}
                </p>
              </div>
              <button
                onClick={() => setSourceModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {loadingSource ? (
              <div className="py-10 text-center text-sm text-slate-500">Loading document content...</div>
            ) : (
              <div className="mt-4 space-y-4">
                {sourceContent?.file_base64 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-950 p-3 flex justify-center">
                    <img
                      src={`data:${sourceContent.mime_type || "image/jpeg"};base64,${sourceContent.file_base64}`}
                      alt={sourceContent.filename}
                      className="max-h-64 rounded-lg object-contain"
                    />
                  </div>
                )}

                {sourceEvidence.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                    <p className="text-xs font-bold text-amber-800 uppercase tracking-wide">
                      Highlighted evidence spans
                    </p>
                    <ul className="mt-2 space-y-1 text-xs text-slate-800">
                      {sourceEvidence.map((ev, i) => (
                        <li key={i}>
                          <span className="font-bold text-blue-700">{ev.page}:</span>{" "}
                          <mark className="bg-amber-200 px-1 rounded">{ev.claim}</mark>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <p className="text-xs font-bold text-slate-700">
                      Extracted document text
                    </p>
                    {!editingOcr && (
                      <button
                        onClick={() => setEditingOcr(true)}
                        className="text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap shrink-0"
                      >
                        Correct OCR text
                      </button>
                    )}
                  </div>

                  {editingOcr ? (
                    <div className="space-y-3">
                      <textarea
                        rows={7}
                        value={ocrDraft}
                        onChange={(e) => setOcrDraft(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 p-3 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                      <div className="flex flex-wrap gap-2 justify-end">
                        <button
                          onClick={() => setEditingOcr(false)}
                          className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={saveOcrCorrection}
                          disabled={savingOcr}
                          className="rounded-lg bg-teal-700 hover:bg-teal-800 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          {savingOcr ? "Saving & re-indexing..." : "Save correction & re-run AI"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <pre className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-800 whitespace-pre-wrap font-mono max-h-60 overflow-y-auto">
                      {sourceContent?.extracted_text || "No extracted text."}
                    </pre>
                  )}
                </div>
              </div>
            )}

            <button
              onClick={() => setSourceModalOpen(false)}
              className="mt-5 w-full rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold py-2.5 text-sm transition"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}