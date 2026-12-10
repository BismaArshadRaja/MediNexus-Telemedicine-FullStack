import { useState, useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import api from "../services/api";
import Loader from "../components/Loader";
import { useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  CalendarDays,
  FileText,
  Bot,
  MessageSquare,
  Bell,
  Settings,
  Stethoscope,
  CalendarPlus,
  UploadCloud,
  MessageCircleQuestion,
  Menu,
  X,
  ShieldAlert,
} from "lucide-react";

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", active: true, route: "/dashboard" },
  { icon: CalendarDays, label: "Appointments", route: "/find-doctor" },
  { icon: FileText, label: "Health Records", route: "/health-records" },
  { icon: Bot, label: "AI Assistant", route: "/symptom-checker" },
  { icon: MessageSquare, label: "Messages", route: "/messages" },
  { icon: Bell, label: "Notifications", route: "/notifications" },
  { icon: Settings, label: "Settings", route: "/settings" },
];

const staticStatMeta = [
  { label: "Next appointment", valueClass: "text-xl sm:text-2xl lg:text-3xl", subClass: "text-blue-700", dot: "bg-blue-600" },
  { label: "Health records", subClass: "text-emerald-700", dot: "bg-teal-700" },
  { label: "Reports pending review", subClass: "text-orange-600", dot: "bg-orange-500" },
  { label: "Risk alerts", subClass: "text-emerald-700", dot: "bg-emerald-500" },
];

const quickActions = [
  {
    title: "Check symptoms",
    sub: "Guided triage with red-flag screening",
    icon: Stethoscope,
    iconBg: "bg-red-500",
    cardBg: "bg-red-50",
    route: "/symptom-checker",
  },
  {
    title: "Book appointment",
    sub: "Find a doctor and choose a time",
    icon: CalendarPlus,
    iconBg: "bg-blue-600",
    cardBg: "bg-blue-50",
    route: "/find-doctor",
  },
  {
    title: "Upload report",
    sub: "Get a simple-language summary",
    icon: UploadCloud,
    iconBg: "bg-violet-600",
    cardBg: "bg-violet-50",
    route: "/upload-report",
  },
  {
    title: "Chat with records",
    sub: "Ask questions using your documents",
    icon: MessageCircleQuestion,
    iconBg: "bg-teal-700",
    cardBg: "bg-teal-50",
    route: "/report-chat",
  },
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

export default function PatientDashboard() {
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [healthRecords, setHealthRecords] = useState([]);
  const [reports, setReports] = useState([]);
  const [careSummary, setCareSummary] = useState({ test_orders: [], care_plans: [], prescriptions: [], triages: [] });
  const [statsLoading, setStatsLoading] = useState(true);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);

  useEffect(() => {
    Promise.allSettled([
      api.get("/api/appointments/mine"),
      api.get("/api/health-records/"),
      api.get("/api/reports/"),
      api.get("/api/patients/me/care-summary"),
    ])
      .then(([apptRes, recordsRes, reportsRes, careRes]) => {
        if (apptRes.status === "fulfilled") setAppointments(apptRes.value.data);
        if (recordsRes.status === "fulfilled") setHealthRecords(recordsRes.value.data);
        if (reportsRes.status === "fulfilled") setReports(reportsRes.value.data);
        if (careRes.status === "fulfilled") setCareSummary(careRes.value.data);
      })
      .finally(() => setStatsLoading(false));
  }, []);

  const firstName = user?.full_name?.split(" ")[0] || "there";
  const initials = (user?.full_name || "PA")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const realUpcomingCare = [
    ...appointments
      .filter((a) => new Date(a.scheduled_time) >= new Date() && a.status !== "cancelled")
      .sort((a, b) => new Date(a.scheduled_time) - new Date(b.scheduled_time))
      .map((a) => ({
        id: `appt-${a.id}`,
        time: new Date(a.scheduled_time).toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        title: "Video consultation",
        sub: a.doctor_name || `Doctor #${a.doctor_id}`,
        status: a.status === "scheduled" ? "Confirmed" : a.status,
        statusClass: "bg-emerald-50 text-emerald-700",
        onClick: () =>
          navigate("/video-consultation", {
            state: { doctorName: a.doctor_name, roomId: a.room_id, appointmentId: a.id },
          }),
      })),
    ...(careSummary.test_orders || []).map((t) => ({
      id: `test-${t.id}`,
      time: new Date(t.created_at).toLocaleDateString([], { month: "short", day: "numeric" }),
      title: `Lab order: ${t.test_type}`,
      sub: t.note || "Ordered by your doctor",
      status: t.status || "Ordered",
      statusClass: "bg-blue-50 text-blue-700",
      onClick: () => navigate("/upload-report"),
    })),
    ...(careSummary.care_plans || []).map((c) => ({
      id: `cp-${c.id}`,
      time: new Date(c.created_at).toLocaleDateString([], { month: "short", day: "numeric" }),
      title: "Doctor care plan",
      sub: c.plan_text.slice(0, 70),
      status: "Active",
      statusClass: "bg-amber-50 text-amber-700",
      onClick: () => navigate("/health-records"),
    })),
  ].slice(0, 5);

  const dynamicTimeline = [
    ...reports.map((r) => ({
      id: `rep-${r.id}`,
      rawDate: r.created_at,
      date: new Date(r.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
      title: r.filename,
      sub: r.summary ? r.summary.split("\n")[0] : "Uploaded; summary pending",
      dot: "bg-blue-600",
      onClick: () => {
        sessionStorage.setItem("medinexus_last_report_id", String(r.id));
        navigate("/report-summary");
      },
    })),
    ...healthRecords.map((hr) => ({
      id: `hr-${hr.id}`,
      rawDate: hr.created_at,
      date: new Date(hr.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
      title: hr.title,
      sub: hr.content?.slice(0, 90) || hr.record_type,
      dot: "bg-teal-700",
      onClick: () => navigate("/health-records"),
    })),
    ...(careSummary.prescriptions || []).map((rx) => ({
      id: `rx-${rx.id}`,
      rawDate: rx.signed_at || rx.created_at,
      date: new Date(rx.signed_at || rx.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
      title: "Prescription signed",
      sub: rx.medications?.map((m) => `${m.name} ${m.dose}`).join(", "),
      dot: "bg-orange-500",
      onClick: () => navigate("/health-records"),
    })),
    ...(careSummary.triages || []).map((tr) => ({
      id: `tr-${tr.id}`,
      rawDate: tr.created_at,
      date: new Date(tr.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
      title: `Symptom triage (${tr.urgency_level})`,
      sub: tr.recommendation.slice(0, 90),
      dot: tr.is_emergency ? "bg-red-600" : "bg-violet-600",
      onClick: () => navigate("/health-records"),
    })),
  ]
    .sort((a, b) => new Date(b.rawDate) - new Date(a.rawDate))
    .slice(0, 6);

  const nextAppt = appointments
    .filter((a) => new Date(a.scheduled_time) >= new Date() && a.status !== "cancelled")
    .sort((a, b) => new Date(a.scheduled_time) - new Date(b.scheduled_time))[0];
  const reportsPending = reports.filter((r) => !r.summary).length;
  const abnormalAlerts = reports.reduce(
    (acc, r) => acc + (r.key_findings || []).filter((f) => f.status !== "Normal").length,
    0
  );

  const statValues = [
    nextAppt
      ? {
          value: new Date(nextAppt.scheduled_time).toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          }),
          sub: nextAppt.doctor_name || `Doctor #${nextAppt.doctor_id}`,
        }
      : { value: "None scheduled", sub: "Book an appointment below" },
    { value: String(healthRecords.length + reports.length), sub: `${reports.length} report(s) uploaded` },
    { value: String(reportsPending), sub: reportsPending > 0 ? "Awaiting AI summary" : "All caught up" },
    {
      value: String(abnormalAlerts),
      sub: abnormalAlerts > 0 ? "Abnormal lab value(s) flagged" : "No urgent alerts",
    },
  ];

  const statCards = staticStatMeta.map((meta, idx) => ({ ...meta, ...statValues[idx] }));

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
              Good day, {firstName}
            </h1>
          </div>
          <div className="hidden sm:flex items-center gap-3 rounded-xl bg-slate-100 pl-3 pr-4 py-2 shrink-0">
            <div className="h-9 w-9 rounded-full bg-teal-500 flex items-center justify-center text-white text-xs font-bold">
              {initials}
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800 leading-tight">
                {user?.full_name || "Patient Account"}
              </p>
              <p className="text-xs text-emerald-600 font-medium leading-tight">
                Verified
              </p>
            </div>
          </div>
          <div className="flex sm:hidden h-9 w-9 shrink-0 rounded-full bg-teal-500 items-center justify-center text-white text-xs font-bold">
            {initials}
          </div>
        </header>

        <main className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6">
          {/* STAT CARDS */}
          {statsLoading ? (
            <Loader label="Loading your dashboard..." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
              {statCards.map((card) => (
                <div
                  key={card.label}
                  className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs sm:text-sm text-slate-500">{card.label}</p>
                    <span className={`h-6 w-6 sm:h-7 sm:w-7 shrink-0 rounded-full ${card.dot}`} />
                  </div>
                  <p className={`mt-2 sm:mt-3 font-extrabold text-slate-900 ${card.valueClass || "text-2xl sm:text-3xl"}`}>
                    {card.value}
                  </p>
                  <p className={`mt-1 text-xs sm:text-sm font-semibold ${card.subClass}`}>
                    {card.sub}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* QUICK ACTIONS + UPCOMING CARE */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Quick actions
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Start common health tasks
              </p>
              <div className="mt-4 sm:mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                {quickActions.map(({ title, sub, icon: Icon, iconBg, cardBg, route }) => (
                  <button
                    key={title}
                    onClick={() => navigate(route)}
                    className={`flex items-start gap-3 rounded-xl ${cardBg} p-3.5 sm:p-4 text-left transition hover:brightness-95 cursor-pointer`}
                  >
                    <span className={`h-9 w-9 sm:h-10 sm:w-10 shrink-0 rounded-full ${iconBg} flex items-center justify-center text-white`}>
                      <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                    </span>
                    <span className="min-w-0">
                      <p className="font-semibold text-slate-900 text-sm">{title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{sub}</p>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Upcoming care
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Appointments, lab orders, and care plans
              </p>
              <div className="mt-4 sm:mt-5 divide-y divide-slate-100">
                {realUpcomingCare.length === 0 ? (
                  <p className="text-sm text-slate-400 py-4">
                    No upcoming appointments or pending care tasks. Use Quick actions to book a consultation.
                  </p>
                ) : (
                  realUpcomingCare.map((item) => (
                    <button
                      key={item.id}
                      onClick={item.onClick}
                      className="w-full text-left flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3.5 sm:py-4 first:pt-0 last:pb-0 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition"
                    >
                      <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                        <span className="w-16 shrink-0 text-xs font-semibold text-teal-700">
                          {item.time}
                        </span>
                        <span className="min-w-0">
                          <p className="font-semibold text-slate-900 text-sm truncate">
                            {item.title}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">{item.sub}</p>
                        </span>
                      </div>
                      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${item.statusClass}`}>
                        {item.status}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* HEALTH TIMELINE + SAFETY NOTICE */}
          <div className="grid grid-cols-1 xl:grid-cols-[2fr_1fr] gap-5 sm:gap-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Health timeline
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Latest clinical activity
              </p>
              {dynamicTimeline.length === 0 ? (
                <p className="mt-5 text-sm text-slate-400">
                  Your clinical timeline will populate as you complete symptom checks, upload reports, and attend consultations.
                </p>
              ) : (
                <ol className="mt-5 sm:mt-6 relative border-l border-slate-200 ml-2 space-y-6 sm:space-y-7">
                  {dynamicTimeline.map((item) => (
                    <li key={item.id} className="ml-5 sm:ml-6 cursor-pointer" onClick={item.onClick}>
                      <span className={`absolute -left-[7px] mt-1 h-3.5 w-3.5 rounded-full ring-4 ring-white ${item.dot}`} />
                      <p className="text-xs font-semibold text-slate-500">{item.date}</p>
                      <p className="font-semibold text-slate-900 text-sm mt-0.5 hover:text-teal-700">{item.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{item.sub}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Safety notice
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                AI guidance is supportive, not a diagnosis
              </p>
              <p className="mt-3 sm:mt-4 text-sm text-slate-700 leading-relaxed">
                Your symptom and report tools show source evidence,
                uncertainty, and when to contact a clinician. Critical red
                flags trigger an emergency warning.
              </p>
              <button
                onClick={() => setSafetyModalOpen(true)}
                className="mt-5 sm:mt-6 w-full rounded-lg border-2 border-orange-500 text-orange-600 font-semibold py-2.5 text-sm hover:bg-orange-50 transition"
              >
                View safety guidance
              </button>
            </div>
          </div>
        </main>
      </div>

      {/* SAFETY GUIDANCE MODAL */}
      {safetyModalOpen && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSafetyModalOpen(false)} />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[92%] max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-full bg-red-50 flex items-center justify-center text-red-600">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-slate-900 text-base">Clinical AI Safety Guidance</h3>
              </div>
              <button onClick={() => setSafetyModalOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-700 leading-relaxed list-disc pl-5">
              <li>AI tools never replace a licensed physician or provide a definitive diagnosis.</li>
              <li>Seek immediate emergency services (ER / 1122 / 911) if chest pain, severe shortness of breath, fainting, stroke signs, or heavy bleeding occur.</li>
              <li>Report Q&amp;A only answers from documents you explicitly select and cites page sources.</li>
              <li>You can grant or revoke AI processing and document sharing consent anytime in Settings.</li>
            </ul>
            <button
              onClick={() => setSafetyModalOpen(false)}
              className="mt-5 w-full rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold py-2.5 text-sm transition"
            >
              Understood
            </button>
          </div>
        </div>
      )}
    </div>
  );
}