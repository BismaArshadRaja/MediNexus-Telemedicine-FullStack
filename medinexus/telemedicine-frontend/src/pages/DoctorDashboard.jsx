import { useMemo, useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { useAuth } from "../hooks/useAuth";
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
  Send,
  Video,
} from "lucide-react";

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", active: true, route: "/doctor-dashboard" },
  { icon: Clock, label: "Schedule", route: "/doctor-dashboard" },
  { icon: Users, label: "Patients", route: "/patient-clinical-workspace" },
  { icon: Stethoscope, label: "Consultations", route: "/video-consultation" },
  { icon: ShieldCheck, label: "Clinical AI", route: "/clinical-ai-review" },
  { icon: MessageSquare, label: "Messages", route: "/messages" },
  { icon: BarChart3, label: "Reports", route: "/xray-analysis" },
  { icon: Settings, label: "Settings", route: "/settings" },
];

const statusCycle = ["Waiting", "Confirmed", "Completed"];
const statusStyles = {
  Waiting: "bg-amber-50 text-amber-700",
  Confirmed: "bg-blue-50 text-blue-700",
  Completed: "bg-emerald-50 text-emerald-700",
};

const riskStyles = {
  High: "bg-red-50 text-red-700",
  Medium: "bg-amber-50 text-amber-700",
  Low: "bg-emerald-50 text-emerald-700",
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

export default function DoctorDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [schedule, setSchedule] = useState([]);
  const [queue, setQueue] = useState([]);
  const [messages, setMessages] = useState([]);
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [scheduleError, setScheduleError] = useState("");

  useEffect(() => {
    api
      .get("/api/appointments/mine")
      .then(({ data }) => {
        const mapped = (data || []).map((appt) => {
          const dt = new Date(appt.scheduled_time);
          return {
            id: appt.id,
            patientId: appt.patient_id,
            time: dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            patient: appt.patient_name || `Patient #${appt.patient_id}`,
            type: appt.reason || "Consultation",
            status: appt.status === "scheduled" ? "Confirmed" : appt.status,
            roomId: appt.room_id,
          };
        });
        setSchedule(mapped);
      })
      .catch(() => setScheduleError("Couldn't load your appointments."));

    api
      .get("/api/agent-runs")
      .then(({ data }) => {
        const mappedRuns = (data || []).map((r) => ({
          id: r.run_id || r.id,
          runId: r.run_id,
          title: r.agent_label || r.agent_type,
          detail: `${r.patient_name || r.patient_code} • ${r.review?.status === "pending" ? "Needs review" : `Status: ${r.review?.status}`}`,
          risk:
            r.safety_flags?.length > 0 || r.confidence < 0.7
              ? "High"
              : r.review?.status === "pending"
              ? "Medium"
              : "Low",
          route:
            r.agent_type === "prescription_safety"
              ? "/prescription-safety-review"
              : r.agent_type === "imaging_support"
              ? "/xray-analysis"
              : "/clinical-ai-review",
          state: { runId: r.run_id, patientId: r.patient_id },
        }));
        setQueue(mappedRuns);
      })
      .catch(() => {});

    api
      .get("/api/messages/conversations")
      .then(({ data }) => {
        const mappedMsgs = (data || []).map((c) => {
          const initials = (c.other_user_name || "PT")
            .split(" ")
            .map((p) => p[0])
            .join("")
            .slice(0, 2)
            .toUpperCase();
          return {
            id: c.other_user_id,
            initials,
            name: c.other_user_name,
            preview: c.last_message,
            time: new Date(c.last_message_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            }),
            read: c.unread_count === 0,
            thread: (c.messages || []).map((m) => ({
              id: m.id,
              from: m.sender_id === user?.id ? "doctor" : "patient",
              text: m.content,
            })),
          };
        });
        setMessages(mappedMsgs);
      })
      .catch(() => {});
  }, [user?.id]);

  const waitingCount = schedule.filter((s) => s.status === "Waiting").length;
  const highPriorityCount = queue.filter((q) => q.risk === "High").length;
  const unreadCount = messages.filter((m) => !m.read).length;

  const qualityStats = useMemo(() => {
    const reviewed = queue.length;
    return [
      { label: "AI queue items", value: String(reviewed) },
      { label: "High-risk flags", value: String(highPriorityCount) },
      { label: "Active consultations", value: String(schedule.length) },
      { label: "Median review time", value: "2m 14s" },
    ];
  }, [queue.length, highPriorityCount, schedule.length]);

  const statCards = useMemo(
    () => [
      {
        label: "Today's consultations",
        value: String(schedule.length),
        sub: `${waitingCount} waiting now`,
        subClass: "text-blue-700",
        dot: "bg-blue-600",
      },
      {
        label: "AI reviews in queue",
        value: String(queue.length),
        sub: `${highPriorityCount} high priority`,
        subClass: "text-orange-600",
        dot: "bg-orange-500",
      },
      {
        label: "Patient conversations",
        value: String(messages.length),
        sub: `${unreadCount} unread`,
        subClass: "text-teal-700",
        dot: "bg-teal-700",
      },
      {
        label: "Average wait",
        value: "7 min",
        sub: "Within target",
        subClass: "text-emerald-700",
        dot: "bg-emerald-500",
      },
    ],
    [schedule.length, waitingCount, queue.length, highPriorityCount, messages.length, unreadCount]
  );

  const cycleStatus = async (id) => {
    const current = schedule.find((s) => s.id === id);
    if (!current) return;
    const nextIdx = (statusCycle.indexOf(current.status) + 1) % statusCycle.length;
    const nextStatus = statusCycle[nextIdx];

    setSchedule((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: nextStatus } : item))
    );
    try {
      await api.patch(`/api/appointments/${id}/status`, { status: nextStatus });
    } catch {
      // revert on failure
      setSchedule((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: current.status } : item))
      );
    }
  };

  const openReview = (item) => {
    navigate(item.route, { state: item.state });
  };

  const sendReply = async () => {
    const text = replyDraft.trim();
    if (!text || !selectedMessage || sendingReply) return;
    setSendingReply(true);
    try {
      const { data } = await api.post("/api/messages", {
        receiver_id: selectedMessage.id,
        content: text,
      });
      const updatedMsg = { id: data.id, from: "doctor", text: data.content };
      setSelectedMessage((prev) => ({
        ...prev,
        thread: [...prev.thread, updatedMsg],
      }));
      setMessages((prev) =>
        prev.map((m) =>
          m.id === selectedMessage.id
            ? { ...m, preview: data.content, thread: [...m.thread, updatedMsg] }
            : m
        )
      );
      setReplyDraft("");
    } finally {
      setSendingReply(false);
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
              Doctor Dashboard
            </h1>
          </div>
          <div className="hidden sm:flex items-center gap-3 rounded-xl bg-slate-100 pl-3 pr-4 py-2 shrink-0">
            <div className="h-9 w-9 rounded-full bg-teal-500 flex items-center justify-center text-white text-xs font-bold">
              DA
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800 leading-tight">
                {user?.full_name || "Doctor Account"}
              </p>
              <p className="text-xs text-emerald-600 font-medium leading-tight">
                {user?.specialty || "Verified Clinician"}
              </p>
            </div>
          </div>
        </header>

        <main className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6">
          {/* STAT CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
            {statCards.map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs sm:text-sm text-slate-500">
                    {card.label}
                  </p>
                  <span className={`h-6 w-6 sm:h-7 sm:w-7 shrink-0 rounded-full ${card.dot}`} />
                </div>
                <p className="mt-2 sm:mt-3 font-extrabold text-slate-900 text-2xl sm:text-3xl">
                  {card.value}
                </p>
                <p className={`mt-1 text-xs sm:text-sm font-semibold ${card.subClass}`}>
                  {card.sub}
                </p>
              </div>
            ))}
          </div>

          {/* SCHEDULE + REVIEW QUEUE */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6">
            {/* TODAY'S SCHEDULE */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Today's schedule
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Live consultation queue • tap a status to update or join call
              </p>
              {scheduleError && (
                <p className="text-xs text-amber-600 mt-2">{scheduleError}</p>
              )}

              <div className="mt-4 divide-y divide-slate-100">
                {schedule.length === 0 ? (
                  <p className="text-sm text-slate-400 py-6 text-center">
                    No appointments scheduled yet.
                  </p>
                ) : (
                  schedule.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                        <span className="w-16 shrink-0 text-xs font-bold text-teal-700 pt-0.5">
                          {item.time}
                        </span>
                        <span className="min-w-0">
                          <button
                            onClick={() =>
                              navigate("/patient-clinical-workspace", {
                                state: { patientId: item.patientId },
                              })
                            }
                            className="font-bold text-slate-900 text-sm truncate hover:text-teal-700 text-left"
                          >
                            {item.patient}
                          </button>
                          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
                            {item.type}
                          </p>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.roomId && (
                          <button
                            onClick={() =>
                              navigate("/video-consultation", {
                                state: {
                                  doctorName: item.patient,
                                  roomId: item.roomId,
                                },
                              })
                            }
                            className="rounded-lg bg-teal-700 hover:bg-teal-800 text-white px-2.5 py-1 text-xs font-semibold flex items-center gap-1"
                          >
                            <Video className="h-3.5 w-3.5" />
                            Join
                          </button>
                        )}
                        <button
                          onClick={() => cycleStatus(item.id)}
                          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition hover:brightness-95 ${
                            statusStyles[item.status] || statusStyles.Confirmed
                          }`}
                        >
                          {item.status}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* CLINICAL AI REVIEW QUEUE */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Clinical AI review queue
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Click any item to review, modify, approve or reject
                  </p>
                </div>
                <button
                  onClick={() => navigate("/prescription-safety-review")}
                  className="text-xs font-semibold text-teal-700 hover:underline shrink-0"
                >
                  Open Rx Review
                </button>
              </div>

              <div className="mt-4 divide-y divide-slate-100">
                {queue.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => openReview(item)}
                    className="w-full flex items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0 text-left hover:bg-slate-50 -mx-2 px-2 rounded-lg transition"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 text-sm">
                        {item.title}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
                        {item.detail}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                        riskStyles[item.risk] || riskStyles.Low
                      }`}
                    >
                      {item.risk}
                    </span>
                  </button>
                ))}
                {queue.length === 0 && (
                  <p className="text-sm text-slate-400 text-center py-6">
                    All caught up — no reviews pending.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* MESSAGES + QUALITY */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6">
            {/* PATIENT MESSAGES */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    Patient messages
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Recent conversations
                  </p>
                </div>
                <button
                  onClick={() => navigate("/messages")}
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  Open inbox
                </button>
              </div>

              <div className="mt-4 divide-y divide-slate-100">
                {messages.length === 0 ? (
                  <p className="text-sm text-slate-400 py-6 text-center">
                    No patient conversations yet.
                  </p>
                ) : (
                  messages.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        setSelectedMessage(m);
                        setMessages((prev) =>
                          prev.map((msg) =>
                            msg.id === m.id ? { ...msg, read: true } : msg
                          )
                        );
                      }}
                      className="w-full flex items-center gap-3 py-3.5 first:pt-0 last:pb-0 text-left hover:bg-slate-50 -mx-2 px-2 rounded-lg transition"
                    >
                      <span className="relative h-10 w-10 shrink-0 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 text-xs font-bold">
                        {m.initials}
                        {!m.read && (
                          <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-teal-500 ring-2 ring-white" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <p className={`text-sm ${m.read ? "font-semibold" : "font-bold"} text-slate-900`}>
                          {m.name}
                        </p>
                        <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
                          {m.preview}
                        </p>
                      </span>
                      <span className="shrink-0 text-xs text-slate-400">
                        {m.time}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* QUALITY & SAFETY */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Quality &amp; safety
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Live platform indicators
              </p>

              <div className="mt-4 divide-y divide-slate-100">
                {qualityStats.map((s) => (
                  <div
                    key={s.label}
                    className="flex items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                  >
                    <p className="text-sm text-slate-600">{s.label}</p>
                    <p className="font-bold text-slate-900 text-sm sm:text-base">
                      {s.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* MESSAGE THREAD MODAL WITH REPLY */}
      {selectedMessage && (
        <div className="fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setSelectedMessage(null)}
          />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl max-h-[80vh] flex flex-col">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <span className="h-10 w-10 shrink-0 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 text-xs font-bold">
                {selectedMessage.initials}
              </span>
              <div className="min-w-0">
                <p className="font-bold text-slate-900 text-sm">
                  {selectedMessage.name}
                </p>
                <p className="text-xs text-slate-400">
                  Direct clinical messaging
                </p>
              </div>
              <button
                onClick={() => setSelectedMessage(null)}
                className="ml-auto p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 flex-1 overflow-y-auto pr-1">
              {selectedMessage.thread.map((msg, idx) => (
                <div
                  key={idx}
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                    msg.from === "doctor"
                      ? "ml-auto bg-teal-700 text-white rounded-tr-sm"
                      : "bg-slate-100 text-slate-800 rounded-tl-sm"
                  }`}
                >
                  {msg.text}
                </div>
              ))}
            </div>

            <div className="mt-4 flex gap-2 pt-3 border-t border-slate-100">
              <input
                type="text"
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendReply()}
                placeholder="Write a reply..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <button
                onClick={sendReply}
                disabled={sendingReply || !replyDraft.trim()}
                className="rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white px-4 py-2 text-sm font-semibold flex items-center gap-1"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}