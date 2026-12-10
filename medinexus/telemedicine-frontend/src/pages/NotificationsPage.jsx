import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, CalendarDays, FileText, Pill, FlaskConical, ClipboardCheck } from "lucide-react";
import api from "../services/api";
import Loader from "../components/Loader";

const kindIcon = {
  appointment: CalendarDays,
  report: FileText,
  prescription: Pill,
  test_order: FlaskConical,
  care_plan: ClipboardCheck,
};

export default function NotificationsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [prefs, setPrefs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.allSettled([
      api.get("/api/notifications"),
      api.get("/api/notifications/preferences"),
    ])
      .then(([notifsRes, prefsRes]) => {
        if (notifsRes.status === "fulfilled") {
          setItems(notifsRes.value.data || []);
        } else {
          setError("Couldn't load notifications right now.");
        }
        if (prefsRes.status === "fulfilled") {
          setPrefs(prefsRes.value.data);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const togglePref = async (key) => {
    if (!prefs) return;
    const nextVal = !prefs[key];
    setPrefs((p) => ({ ...p, [key]: nextVal }));
    try {
      const { data } = await api.patch("/api/notifications/preferences", {
        [key]: nextVal,
      });
      setPrefs(data);
    } catch {
      setPrefs((p) => ({ ...p, [key]: !nextVal }));
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 font-sans">
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 sm:px-6 py-4">
        <button
          onClick={() => navigate(-1)}
          className="p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
          aria-label="Go back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">Notifications</h1>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {loading ? (
          <Loader label="Loading notifications..." />
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm text-slate-500">
              No notifications yet. Book an appointment or upload a report to see updates here.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
            {items.map((n) => {
              const Icon = kindIcon[n.kind] || FileText;
              return (
                <div key={n.id} className="flex items-start gap-3 p-4">
                  <span className="h-9 w-9 shrink-0 rounded-full bg-teal-50 flex items-center justify-center">
                    <Icon className="h-4 w-4 text-teal-700" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{n.detail}</p>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {new Date(n.time).toLocaleDateString()}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {prefs && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900">
              Notification preferences
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose how MediNexus alerts you about clinical updates
            </p>
            <div className="mt-4 divide-y divide-slate-100">
              {[
                ["email_appointments", "Email reminders for consultations"],
                ["sms_urgent", "Urgent SMS safety & triage alerts"],
                ["report_ready", "Notify when lab report AI summary is ready"],
                ["care_plan_updates", "Doctor care plan & prescription updates"],
              ].map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 py-3 text-sm text-slate-800 cursor-pointer"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs[key])}
                    onChange={() => togglePref(key)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
