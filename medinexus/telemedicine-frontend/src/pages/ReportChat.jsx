import { useState, useEffect } from "react";
import api from "../services/api";
import { useNavigate } from "react-router-dom";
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
  Send,
} from "lucide-react";

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", route: "/dashboard" },
  { icon: CalendarDays, label: "Appointments", route: "/find-doctor" },
  { icon: FileText, label: "Health Records", route: "/health-records" },
  { icon: Bot, label: "AI Assistant", route: "/symptom-checker" },
  { icon: MessageSquare, label: "Messages", route: "/messages" },
  { icon: Bell, label: "Notifications", route: "/notifications" },
  { icon: Settings, label: "Settings", route: "/settings" },
];

const suggestedQuestions = [
  "What was my fasting glucose value?",
  "Which results were flagged as abnormal?",
  "What were my HbA1c and hemoglobin levels?",
  "Is there any mention of cholesterol or kidney function?",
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

export default function ReportChat() {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [docs, setDocs] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [messages, setMessages] = useState([]);
  const [whyThisAnswer, setWhyThisAnswer] = useState(
    "Ask a question below to see the exact retrieved chunks and document citations."
  );
  const [draft, setDraft] = useState("");
  const [sessionId, setSessionId] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const storedId = sessionStorage.getItem("medinexus_last_report_id");
    api
      .get("/api/reports/")
      .then(({ data }) => {
        const list = data || [];
        setDocs(list);
        if (list.length > 0) {
          if (storedId && list.some((d) => String(d.id) === String(storedId))) {
            setSelectedDocIds([Number(storedId)]);
          } else {
            setSelectedDocIds(list.map((d) => d.id));
          }
        }
      })
      .catch(() => setError("Couldn't load your uploaded reports."))
      .finally(() => setLoadingDocs(false));
  }, []);

  const toggleDoc = (id) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  };

  const sendQuestion = async (question) => {
    const text = question.trim();
    if (!text || sending) return;
    if (selectedDocIds.length === 0) {
      setError("Please select at least one document under Document scope first.");
      return;
    }

    setMessages((prev) => [...prev, { role: "user", text }]);
    setDraft("");
    setSending(true);
    setError("");
    try {
      const { data } = await api.post("/api/rag/chat", {
        message: text,
        report_ids: selectedDocIds,
        session_id: sessionId,
      });
      setSessionId(data.session_id);
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          text: data.reply,
          citations: data.citations || [],
        },
      ]);
      setWhyThisAnswer(
        data.why_this_answer ||
          "Answer retrieved strictly from the selected uploaded medical reports."
      );
    } catch (err) {
      setError(err?.response?.data?.detail || "Couldn't get an answer. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const handleSend = () => sendQuestion(draft);

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSend();
    }
  };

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
              Chat with My Reports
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

        <main className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <div className="grid grid-cols-1 xl:grid-cols-[280px_1fr] gap-5 sm:gap-6 items-start">
            {/* DOCUMENT SCOPE + SUGGESTED QUESTIONS */}
            <div className="space-y-5 sm:space-y-6">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Document scope
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Select records available to the chat
                </p>

                {loadingDocs ? (
                  <p className="mt-4 text-xs text-slate-400">Loading your reports...</p>
                ) : docs.length === 0 ? (
                  <div className="mt-4 space-y-2">
                    <p className="text-xs text-slate-500">No reports uploaded yet.</p>
                    <button
                      onClick={() => navigate("/upload-report")}
                      className="w-full rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold py-2 text-xs transition"
                    >
                      Upload a report
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {docs.map((doc) => {
                      const checked = selectedDocIds.includes(doc.id);
                      return (
                        <button
                          key={doc.id}
                          onClick={() => toggleDoc(doc.id)}
                          className={`w-full flex items-center gap-3 rounded-lg border-2 px-3.5 py-3 text-left transition ${
                            checked
                              ? "border-teal-600 bg-teal-50"
                              : "border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          <span
                            className={`h-5 w-5 shrink-0 rounded flex items-center justify-center border-2 ${
                              checked
                                ? "bg-teal-600 border-teal-600"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {checked && (
                              <svg
                                viewBox="0 0 16 16"
                                className="h-3 w-3 text-white"
                                fill="none"
                              >
                                <path
                                  d="M3 8.5L6.5 12L13 4.5"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            )}
                          </span>
                          <div className="min-w-0">
                            <span className="block text-sm font-semibold text-slate-800 truncate">
                              {doc.filename}
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              {doc.report_date || new Date(doc.created_at).toLocaleDateString()}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Suggested questions
                </h2>
                <div className="mt-4 space-y-2.5">
                  {suggestedQuestions.map((q) => (
                    <button
                      key={q}
                      onClick={() => sendQuestion(q)}
                      disabled={sending || selectedDocIds.length === 0}
                      className="w-full text-left rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-700 hover:bg-slate-50 hover:border-teal-300 disabled:opacity-50 transition"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* CONVERSATION */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Evidence-grounded conversation
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Answers are strictly grounded in selected records and cite their source pages.
              </p>

              <div className="mt-5 space-y-4 sm:space-y-5 min-h-[240px] max-h-[55vh] xl:max-h-[52vh] overflow-y-auto pr-1">
                {messages.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                    Select one or more reports on the left and ask any question about your lab values or findings.
                  </div>
                ) : (
                  messages.map((msg, idx) =>
                    msg.role === "ai" ? (
                      <div key={idx} className="flex items-start gap-2.5 sm:gap-3">
                        <span className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-full bg-teal-700 flex items-center justify-center text-white text-xs font-bold">
                          AI
                        </span>
                        <div className="max-w-[85%] sm:max-w-[78%] rounded-2xl rounded-tl-sm bg-emerald-50 px-4 py-3 break-words">
                          <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                            {msg.text}
                          </p>
                          {Array.isArray(msg.citations) && msg.citations.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {msg.citations.map((c, ci) => (
                                <span
                                  key={ci}
                                  className="inline-block rounded-md bg-white border border-teal-200 text-teal-800 text-xs font-bold px-2 py-0.5"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div
                        key={idx}
                        className="flex items-start justify-end gap-2.5 sm:gap-3"
                      >
                        <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tr-sm bg-blue-50 px-4 py-3 text-sm text-slate-800 leading-relaxed break-words">
                          {msg.text}
                        </div>
                        <span className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold">
                          You
                        </span>
                      </div>
                    )
                  )
                )}
              </div>

              {/* WHY THIS ANSWER */}
              <div className="mt-5 rounded-xl border border-violet-200 bg-violet-50 p-4">
                <p className="font-bold text-violet-700 text-sm">
                  Why this answer?
                </p>
                <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">
                  {whyThisAnswer}
                </p>
              </div>

              {/* INPUT */}
              {error && <p className="mt-4 text-xs text-red-600">{error}</p>}
              <div className="mt-3 flex items-center gap-2 sm:gap-3">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask a question about selected records..."
                  disabled={sending || selectedDocIds.length === 0}
                  className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3.5 sm:px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition disabled:bg-slate-50"
                />
                <button
                  onClick={handleSend}
                  disabled={sending || selectedDocIds.length === 0}
                  aria-label="Send question"
                  className="shrink-0 h-11 px-4 sm:px-6 flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold text-sm whitespace-nowrap transition disabled:opacity-60"
                >
                  <Send className="h-4 w-4 sm:hidden" />
                  <span className="hidden sm:inline">{sending ? "..." : "Send"}</span>
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}