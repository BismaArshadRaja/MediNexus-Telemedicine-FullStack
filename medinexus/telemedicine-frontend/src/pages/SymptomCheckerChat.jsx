import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { InlineLoader } from "../components/Loader";
import { useAuth } from "../hooks/useAuth";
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
  Check,
  AlertTriangle,
} from "lucide-react";

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", route: "/dashboard" },
  { icon: CalendarDays, label: "Appointments", route: "/find-doctor" },
  { icon: FileText, label: "Health Records", route: "/health-records" },
  { icon: Bot, label: "AI Assistant", active: true, route: "/symptom-checker" },
  { icon: MessageSquare, label: "Messages", route: "/messages" },
  { icon: Bell, label: "Notifications", route: "/notifications" },
  { icon: Settings, label: "Settings", route: "/settings" },
];

const safetyChecks = [
  "Chest pain",
  "Severe breathing difficulty",
  "Loss of consciousness",
  "Stroke-like symptoms",
  "Heavy bleeding",
];

const greetingMessage = {
  role: "ai",
  text: "I can help organize your symptoms and estimate urgency. This is not a diagnosis. Are you currently having chest pain, severe breathing difficulty, fainting, stroke-like signs, or heavy bleeding? If not, please describe what you are experiencing and when it started.",
};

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
          <p className="text-xs text-slate-400 leading-tight">AI Telemedicine</p>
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
            <span className={`h-2 w-2 rounded-full ${active ? "bg-teal-400" : "bg-slate-600"}`} />
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </nav>
    </>
  );
}

export default function SymptomCheckerChat() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useAuth();
  const [messages, setMessages] = useState(() => {
    try {
      const saved = sessionStorage.getItem("medinexus_symptom_messages");
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [greetingMessage];
  });
  const [draft, setDraft] = useState("");
  const [sessionId, setSessionId] = useState(() => sessionStorage.getItem("medinexus_symptom_session_id") || null);
  const [liveSummary, setLiveSummary] = useState(null);
  const [emergencyFlags, setEmergencyFlags] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const initials = (user?.full_name || "PA")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    try {
      sessionStorage.setItem("medinexus_symptom_messages", JSON.stringify(messages));
    } catch {
      // ignore
    }
  }, [messages]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || sending || emergencyFlags.length > 0) return;
    const nextMessages = [...messages, { role: "user", text }];
    setMessages(nextMessages);
    setDraft("");
    setSending(true);
    setError("");
    try {
      const { data } = await api.post("/api/ai/symptom-checker", {
        message: text,
        session_id: sessionId,
      });
      setSessionId(data.session_id);
      sessionStorage.setItem("medinexus_symptom_session_id", data.session_id);
      if (data.live_summary) setLiveSummary(data.live_summary);
      if (data.is_emergency && data.red_flags?.length) {
        setEmergencyFlags(data.red_flags);
      }

      const conversationText = nextMessages
        .filter((m) => m !== greetingMessage)
        .map((m) => `${m.role === "user" ? "Patient" : "Assistant"}: ${m.text}`)
        .join("\n");
      sessionStorage.setItem("medinexus_symptom_summary", conversationText);

      setMessages((prev) => [
        ...prev,
        { role: "ai", text: data.reply, isEmergency: Boolean(data.is_emergency) },
      ]);
    } catch (err) {
      setError(err?.response?.data?.detail || "Couldn't reach the AI assistant. Please try again.");
    } finally {
      setSending(false);
    }
  };

  const resetSession = () => {
    sessionStorage.removeItem("medinexus_symptom_messages");
    sessionStorage.removeItem("medinexus_symptom_summary");
    sessionStorage.removeItem("medinexus_symptom_session_id");
    setMessages([greetingMessage]);
    setSessionId(null);
    setLiveSummary(null);
    setEmergencyFlags([]);
    setError("");
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full flex bg-slate-50 font-sans overflow-x-hidden">
      <aside className="hidden lg:flex lg:w-64 xl:w-72 shrink-0 flex-col bg-[#0b1220] text-white px-4 py-6">
        <SidebarContent />
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenuOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-72 max-w-[80%] bg-[#0b1220] text-white px-4 py-6 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs uppercase tracking-wide text-slate-400 px-2">Menu</span>
              <button onClick={() => setMenuOpen(false)} className="p-2 rounded-lg hover:bg-white/10" aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <SidebarContent />
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setMenuOpen(true)} className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0" aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg sm:text-xl lg:text-2xl font-extrabold text-slate-900 truncate">
              AI Symptom Checker
            </h1>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              onClick={resetSession}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              New check
            </button>
            <div className="hidden sm:flex items-center gap-3 rounded-xl bg-slate-100 pl-3 pr-4 py-2 shrink-0">
              <div className="h-9 w-9 rounded-full bg-teal-500 flex items-center justify-center text-white text-xs font-bold">
                {initials}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800 leading-tight">{user?.full_name || "Patient"}</p>
                <p className="text-xs text-emerald-600 font-medium leading-tight">Verified</p>
              </div>
            </div>
          </div>
        </header>

        <main className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          {emergencyFlags.length > 0 && (
            <div className="mb-5 rounded-2xl border-2 border-red-500 bg-red-50 p-4 sm:p-5 flex items-start gap-3">
              <AlertTriangle className="h-6 w-6 text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="font-extrabold text-red-800 text-sm sm:text-base">
                  Emergency Safety Stop Triggered ({emergencyFlags.join(", ")})
                </p>
                <p className="text-xs sm:text-sm text-red-700 mt-1 leading-relaxed">
                  Routine AI symptom chat and delayed tele-booking are paused. Call your local emergency services or proceed to the nearest Emergency Department immediately.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-[2fr_1fr] gap-5 sm:gap-6 items-start">
            {/* CONVERSATION */}
            <div className="rounded-2xl border border-slate-200 bg-white flex flex-col min-h-[420px] h-[62vh] sm:h-[72vh] xl:h-[calc(100vh-11rem)]">
              <div className="px-4 sm:px-6 pt-4 sm:pt-6 pb-3 sm:pb-4 border-b border-slate-100 shrink-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">Conversation</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Describe what you are experiencing</p>
              </div>

              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5">
                {messages.map((msg, idx) =>
                  msg.role === "ai" ? (
                    <div key={idx} className="flex items-start gap-2.5 sm:gap-3">
                      <span className={`h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-full ${msg.isEmergency ? "bg-red-600" : "bg-teal-700"}`} />
                      <div
                        className={`max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tl-sm px-4 py-3 text-sm leading-relaxed break-words ${
                          msg.isEmergency ? "bg-red-50 border border-red-300 text-red-900 font-medium" : "bg-emerald-50 text-slate-800"
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  ) : (
                    <div key={idx} className="flex items-start justify-end gap-2.5 sm:gap-3">
                      <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tr-sm bg-blue-50 px-4 py-3 text-sm text-slate-800 leading-relaxed break-words">
                        {msg.text}
                      </div>
                      <span className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-full bg-blue-600" />
                    </div>
                  )
                )}
                {sending && (
                  <div className="flex items-start gap-2.5 sm:gap-3">
                    <span className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-full bg-teal-700" />
                    <div className="rounded-2xl rounded-tl-sm bg-emerald-50 px-4 py-3 text-sm text-slate-500 italic flex items-center gap-2">
                      <InlineLoader /> Screening symptoms...
                    </div>
                  </div>
                )}
              </div>

              <div className="px-4 sm:px-6 py-4 border-t border-slate-100 shrink-0">
                {error && <p className="text-xs text-red-600 mb-2">{error}</p>}
                <div className="flex items-center gap-2 sm:gap-3">
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={
                      emergencyFlags.length > 0
                        ? "Emergency stop active — seek immediate care"
                        : "Type your answer..."
                    }
                    disabled={sending || emergencyFlags.length > 0}
                    className="flex-1 min-w-0 rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition disabled:bg-slate-50"
                  />
                  <button
                    onClick={handleSend}
                    disabled={sending || emergencyFlags.length > 0}
                    className="shrink-0 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold px-5 sm:px-6 py-3 text-sm transition disabled:opacity-60"
                  >
                    Send
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN */}
            <div className="space-y-5 sm:space-y-6">
              {/* LIVE TRIAGE SUMMARY */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">Live triage summary</h2>
                {!liveSummary ? (
                  <p className="text-xs sm:text-sm text-slate-500 mt-1">
                    Describe your symptoms in the chat to extract duration, severity, and red-flag status live.
                  </p>
                ) : (
                  <dl className="mt-3 divide-y divide-slate-100 text-xs sm:text-sm">
                    <div className="py-2 flex justify-between gap-3">
                      <dt className="text-slate-500">Symptoms</dt>
                      <dd className="font-semibold text-slate-900 text-right capitalize">{liveSummary.symptoms.join(", ")}</dd>
                    </div>
                    <div className="py-2 flex justify-between gap-3">
                      <dt className="text-slate-500">Duration</dt>
                      <dd className="font-semibold text-slate-900 text-right">{liveSummary.duration}</dd>
                    </div>
                    <div className="py-2 flex justify-between gap-3">
                      <dt className="text-slate-500">Temperature</dt>
                      <dd className="font-semibold text-slate-900 text-right">{liveSummary.temperature}</dd>
                    </div>
                    <div className="py-2 flex justify-between gap-3">
                      <dt className="text-slate-500">Urgency</dt>
                      <dd className={`font-bold capitalize ${liveSummary.estimated_urgency === "emergency" ? "text-red-600" : "text-orange-600"}`}>
                        {liveSummary.estimated_urgency}
                      </dd>
                    </div>
                    {liveSummary.missing_info?.length > 0 && (
                      <div className="pt-2">
                        <dt className="text-slate-500 mb-1">Missing info</dt>
                        <dd className="text-xs text-amber-700">{liveSummary.missing_info.join(", ")}</dd>
                      </div>
                    )}
                  </dl>
                )}
              </div>

              {/* SAFETY CHECKS */}
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 sm:p-6">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">Safety checks</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  The system pauses for emergency symptoms
                </p>
                <ul className="mt-3 sm:mt-4 space-y-2.5">
                  {safetyChecks.map((item) => {
                    const hit = emergencyFlags.some((f) => f.toLowerCase().includes(item.split(" ")[0].toLowerCase()));
                    return (
                      <li key={item} className={`flex items-center gap-2 text-sm ${hit ? "text-red-700 font-bold" : "text-slate-800"}`}>
                        {hit ? (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                        ) : (
                          <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                        )}
                        {item}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* NEXT STEP */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">Next step</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  A structured summary will be generated before booking
                </p>
                <button
                  onClick={() => navigate("/triage-summary")}
                  disabled={messages.filter((m) => m.role === "user").length === 0}
                  className="mt-4 sm:mt-5 w-full rounded-lg bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white font-semibold py-2.5 sm:py-3 text-sm transition"
                >
                  Generate triage summary
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}