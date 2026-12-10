import { useMemo, useRef, useState, useEffect } from "react";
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
  Menu,
  X,
  Upload,
  SearchX,
  ChevronDown,
  Plus,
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

const dateRangeOptions = [
  { value: "all", label: "All time" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "3m", label: "Last 3 months" },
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

export default function HealthRecords() {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [records, setRecords] = useState([]);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All records");
  const [dateRange, setDateRange] = useState("all");
  const [provider, setProvider] = useState("");
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState("note");
  const [newProvider, setNewProvider] = useState("Self-reported");
  const [newContent, setNewContent] = useState("");
  const [savingRecord, setSavingRecord] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);
  const [loadingRecords, setLoadingRecords] = useState(true);

  const loadAll = async () => {
    setLoadingRecords(true);
    try {
      const [recordsRes, reportsRes, careRes] = await Promise.allSettled([
        api.get("/api/health-records/"),
        api.get("/api/reports/"),
        api.get("/api/patients/me/care-summary"),
      ]);

      const realRecords =
        recordsRes.status === "fulfilled"
          ? recordsRes.value.data.map((r) => {
              const dt = new Date(r.created_at);
              const cat =
                r.record_type === "lab"
                  ? "Lab"
                  : r.record_type === "imaging"
                  ? "Imaging"
                  : r.record_type === "medication"
                  ? "Medication"
                  : r.record_type === "consultation"
                  ? "Consultation"
                  : "Document";
              return {
                id: `record-${r.id}`,
                isoDate: dt.toISOString(),
                displayDate: dt.toLocaleDateString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                }),
                title: r.title,
                category: cat,
                provider: r.provider || "You",
                dot: cat === "Imaging" ? "bg-violet-600" : cat === "Medication" ? "bg-orange-500" : "bg-teal-600",
                badgeBg: cat === "Imaging" ? "bg-violet-50" : cat === "Medication" ? "bg-orange-50" : "bg-teal-50",
                badgeText: cat === "Imaging" ? "text-violet-700" : cat === "Medication" ? "text-orange-700" : "text-teal-700",
                description: r.content?.slice(0, 90) || "Clinical entry",
                action: "View",
                details: r.content || "No further details.",
              };
            })
          : [];

      const realReports =
        reportsRes.status === "fulfilled"
          ? reportsRes.value.data.map((r) => {
              const dt = new Date(r.created_at);
              return {
                id: `report-${r.id}`,
                reportId: r.id,
                hasSummary: Boolean(r.summary),
                isoDate: dt.toISOString(),
                displayDate: dt.toLocaleDateString("en-GB", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                }),
                title: r.filename,
                category: "Lab",
                provider: r.provider || "Uploaded by you",
                dot: "bg-blue-600",
                badgeBg: "bg-blue-50",
                badgeText: "text-blue-700",
                description: r.summary ? "AI summary ready" : "Uploaded; awaiting AI summary",
                action: r.summary ? "View summary" : "Summarize",
                details: r.summary || "No AI summary generated yet.",
              };
            })
          : [];

      const careData = careRes.status === "fulfilled" ? careRes.value.data : {};
      const testOrders = (careData.test_orders || []).map((t) => {
        const dt = new Date(t.created_at);
        return {
          id: `order-${t.id}`,
          isoDate: dt.toISOString(),
          displayDate: dt.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          title: `Lab / Test Order: ${t.test_type}`,
          category: "Lab",
          provider: "Your Clinician",
          dot: "bg-indigo-600",
          badgeBg: "bg-indigo-50",
          badgeText: "text-indigo-700",
          description: t.note || `Status: ${t.status}`,
          action: "View",
          details: `${t.test_type} — ${t.note || "Ordered during clinical review."}`,
        };
      });

      const carePlans = (careData.care_plans || []).map((c) => {
        const dt = new Date(c.created_at);
        return {
          id: `plan-${c.id}`,
          isoDate: dt.toISOString(),
          displayDate: dt.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          title: "Doctor Care Plan",
          category: "Consultation",
          provider: "Your Clinician",
          dot: "bg-emerald-600",
          badgeBg: "bg-emerald-50",
          badgeText: "text-emerald-700",
          description: c.plan_text.slice(0, 90),
          action: "Open notes",
          details: c.plan_text,
        };
      });

      const combined = [...realRecords, ...realReports, ...testOrders, ...carePlans].sort(
        (a, b) => new Date(b.isoDate) - new Date(a.isoDate)
      );
      setRecords(combined);
    } finally {
      setLoadingRecords(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const providers = useMemo(
    () => [...new Set(records.map((r) => r.provider))],
    [records]
  );

  const categoryToRecordType = {
    "All records": null,
    Consultations: "Consultation",
    "Lab reports": "Lab",
    Prescriptions: "Medication",
    Imaging: "Imaging",
    Documents: "Document",
  };

  const categories = useMemo(() => {
    const counts = records.reduce((acc, r) => {
      acc[r.category] = (acc[r.category] || 0) + 1;
      return acc;
    }, {});
    return [
      { label: "All records", count: records.length },
      { label: "Consultations", count: counts["Consultation"] || 0 },
      { label: "Lab reports", count: counts["Lab"] || 0 },
      { label: "Prescriptions", count: counts["Medication"] || 0 },
      { label: "Imaging", count: counts["Imaging"] || 0 },
      { label: "Documents", count: counts["Document"] || 0 },
    ].filter((c) => c.label === "All records" || c.count > 0);
  }, [records]);

  const withinDateRange = (isoDate) => {
    if (dateRange === "all") return true;
    const now = new Date();
    const recordDate = new Date(isoDate);
    const diffDays = (now - recordDate) / (1000 * 60 * 60 * 24);
    if (dateRange === "7d") return diffDays <= 7;
    if (dateRange === "30d") return diffDays <= 30;
    if (dateRange === "3m") return diffDays <= 90;
    return true;
  };

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    const wantedType = categoryToRecordType[activeCategory];
    return records
      .filter((r) => {
        const matchesCategory = !wantedType || r.category === wantedType;
        const matchesQuery =
          !q ||
          r.title.toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q);
        const matchesProvider = !provider || r.provider === provider;
        const matchesDate = withinDateRange(r.isoDate);
        return matchesCategory && matchesQuery && matchesProvider && matchesDate;
      })
      .sort((a, b) => new Date(b.isoDate) - new Date(a.isoDate));
  }, [records, query, activeCategory, provider, dateRange]);

  const resetAllFilters = () => {
    setQuery("");
    setActiveCategory("All records");
    setDateRange("all");
    setProvider("");
  };

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    setUploading(true);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("report_type", "Clinical document");
        formData.append("report_date", new Date().toISOString().slice(0, 10));
        formData.append("provider", "Uploaded by you");
        formData.append("consent_doctor", "true");
        formData.append("consent_ai", "true");
        const { data } = await api.post("/api/reports/upload", formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        sessionStorage.setItem("medinexus_last_report_id", String(data.id));
      }
      await loadAll();
      setActiveCategory("All records");
    } finally {
      setUploading(false);
    }
  };

  const handleAddRecord = async (e) => {
    e.preventDefault();
    if (!newTitle.trim() || savingRecord) return;
    setSavingRecord(true);
    try {
      await api.post("/api/health-records/", {
        title: newTitle.trim(),
        record_type: newType,
        provider: newProvider.trim() || "Self-reported",
        content: newContent.trim(),
      });
      setAddModalOpen(false);
      setNewTitle("");
      setNewContent("");
      await loadAll();
    } finally {
      setSavingRecord(false);
    }
  };

  const handleRecordAction = async (r) => {
    if (r.reportId) {
      sessionStorage.setItem("medinexus_last_report_id", String(r.reportId));
      if (!r.hasSummary) {
        await api.post(`/api/reports/${r.reportId}/summarize`).catch(() => {});
      }
      navigate("/report-summary");
      return;
    }
    setSelectedRecord(r);
  };

  const fieldClass =
    "rounded-lg border border-slate-300 px-4 py-2.5 text-sm text-slate-700 bg-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition";

  const activeDateLabel =
    dateRangeOptions.find((d) => d.value === dateRange)?.label || "Date range";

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
              Health Records
            </h1>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setAddModalOpen(true)}
              className="whitespace-nowrap shrink-0 rounded-lg border border-teal-700 text-teal-700 hover:bg-teal-50 px-3 py-2 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition"
            >
              <Plus className="h-4 w-4 shrink-0" />
              Add record
            </button>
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
          </div>
        </header>

        <main className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6">
          {/* SEARCH AND ORGANIZE */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Search and organize
              </h2>
              {(query || activeCategory !== "All records" || dateRange !== "all" || provider) && (
                <button
                  onClick={resetAllFilters}
                  className="text-xs sm:text-sm font-semibold text-teal-700 hover:text-teal-800 shrink-0"
                >
                  Clear all
                </button>
              )}
            </div>

            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search diagnoses, medicines, test values..."
              className={`mt-4 w-full ${fieldClass}`}
            />

            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <button
                onClick={resetAllFilters}
                className={`${fieldClass} text-center font-semibold ${
                  activeCategory === "All records" &&
                  dateRange === "all" &&
                  !provider
                    ? "border-teal-600 text-teal-700"
                    : ""
                }`}
              >
                All records
              </button>

              {/* DATE RANGE DROPDOWN */}
              <div className="relative">
                <button
                  onClick={() => {
                    setDateMenuOpen((o) => !o);
                    setProviderMenuOpen(false);
                  }}
                  className={`${fieldClass} w-full flex items-center justify-center gap-1.5 font-semibold ${
                    dateRange !== "all" ? "border-teal-600 text-teal-700" : ""
                  }`}
                >
                  {activeDateLabel}
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                </button>
                {dateMenuOpen && (
                  <div className="absolute z-20 mt-1.5 w-full min-w-[160px] rounded-lg border border-slate-200 bg-white shadow-lg py-1.5">
                    {dateRangeOptions.map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => {
                          setDateRange(opt.value);
                          setDateMenuOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2 text-sm hover:bg-slate-50 transition ${
                          dateRange === opt.value
                            ? "text-teal-700 font-semibold"
                            : "text-slate-700"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* PROVIDER DROPDOWN */}
              <div className="relative">
                <button
                  onClick={() => {
                    setProviderMenuOpen((o) => !o);
                    setDateMenuOpen(false);
                  }}
                  className={`${fieldClass} w-full flex items-center justify-center gap-1.5 font-semibold truncate ${
                    provider ? "border-teal-600 text-teal-700" : ""
                  }`}
                >
                  <span className="truncate">{provider || "Provider"}</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                </button>
                {providerMenuOpen && (
                  <div className="absolute z-20 mt-1.5 w-full min-w-[200px] rounded-lg border border-slate-200 bg-white shadow-lg py-1.5">
                    <button
                      onClick={() => {
                        setProvider("");
                        setProviderMenuOpen(false);
                      }}
                      className={`w-full text-left px-3.5 py-2 text-sm hover:bg-slate-50 transition ${
                        !provider ? "text-teal-700 font-semibold" : "text-slate-700"
                      }`}
                    >
                      All providers
                    </button>
                    {providers.map((p) => (
                      <button
                        key={p}
                        onClick={() => {
                          setProvider(p);
                          setProviderMenuOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2 text-sm hover:bg-slate-50 transition truncate ${
                          provider === p
                            ? "text-teal-700 font-semibold"
                            : "text-slate-700"
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-bold px-4 py-2.5 text-sm flex items-center justify-center gap-2 transition"
              >
                <Upload className="h-4 w-4" />
                {uploading ? "Uploading..." : "Upload"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,.txt,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5 sm:gap-6 items-start">
            {/* RECORD CATEGORIES */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Record categories
              </h2>
              <div className="mt-4 flex lg:flex-col gap-2 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
                {categories.map(({ label, count }) => (
                  <button
                    key={label}
                    onClick={() => setActiveCategory(label)}
                    className={`shrink-0 lg:w-full flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-sm font-semibold transition ${
                      activeCategory === label
                        ? "bg-teal-50 text-teal-800"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="whitespace-nowrap">{label}</span>
                    <span
                      className={`h-6 w-6 shrink-0 rounded-full flex items-center justify-center text-xs font-bold ${
                        activeCategory === label
                          ? "bg-teal-700 text-white"
                          : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* PATIENT TIMELINE */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                Patient timeline
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Chronological, versioned clinical history
              </p>

              {loadingRecords ? (
                <Loader label="Loading your health records..." />
              ) : filteredRecords.length === 0 ? (
                <div className="mt-8 mb-4 flex flex-col items-center text-center">
                  <SearchX className="h-10 w-10 text-slate-300" />
                  <p className="mt-3 font-semibold text-slate-700 text-sm">
                    No records found
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {records.length === 0
                      ? "Upload a medical report or add a health note to start your record."
                      : "Try a different search, filter, or category."}
                  </p>
                  <div className="mt-4 flex gap-2">
                    {records.length > 0 ? (
                      <button
                        onClick={resetAllFilters}
                        className="rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold px-4 py-2 text-sm transition"
                      >
                        Clear filters
                      </button>
                    ) : (
                      <button
                        onClick={() => navigate("/upload-report")}
                        className="rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold px-4 py-2 text-sm transition"
                      >
                        Upload medical report
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <ol className="mt-6 relative border-l border-slate-200 ml-3">
                  {filteredRecords.map((r) => (
                    <li key={r.id} className="ml-6 pb-8 last:pb-0">
                      <span
                        className={`absolute -left-[7px] mt-1 h-3.5 w-3.5 rounded-full ring-4 ring-white ${r.dot}`}
                      />
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-500">
                            {r.displayDate}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <p className="font-bold text-slate-900 text-sm sm:text-base break-words">
                              {r.title}
                            </p>
                            <span
                              className={`rounded-full ${r.badgeBg} ${r.badgeText} text-xs font-bold px-2.5 py-1 shrink-0`}
                            >
                              {r.category}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-500 mt-1.5">
                            {r.description}
                          </p>
                        </div>
                        <button
                          onClick={() => handleRecordAction(r)}
                          className="shrink-0 rounded-lg border-2 border-teal-700 text-teal-700 font-semibold px-5 py-2 text-sm hover:bg-teal-50 transition w-full sm:w-auto"
                        >
                          {r.action}
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </main>
      </div>

      {/* ADD HEALTH RECORD MODAL */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" onClick={() => setAddModalOpen(false)} />
          <form
            onSubmit={handleAddRecord}
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[92%] max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl space-y-4 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-lg">Add Health Record</h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Title</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Blood pressure reading"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Type</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="note">Clinical Note</option>
                  <option value="lab">Lab Result</option>
                  <option value="medication">Medication</option>
                  <option value="imaging">Imaging</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Provider</label>
                <input
                  type="text"
                  value={newProvider}
                  onChange={(e) => setNewProvider(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Details</label>
              <textarea
                rows={3}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Record readings, allergies, or doctor instructions..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={savingRecord}
              className="w-full rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold py-2.5 text-sm transition"
            >
              {savingRecord ? "Saving..." : "Save to health record"}
            </button>
          </form>
        </div>
      )}

      {/* RECORD DETAIL MODAL */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setSelectedRecord(null)}
          />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  {selectedRecord.displayDate}
                </p>
                <h3 className="font-bold text-slate-900 text-lg mt-0.5">
                  {selectedRecord.title}
                </h3>
              </div>
              <button
                onClick={() => setSelectedRecord(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full ${selectedRecord.badgeBg} ${selectedRecord.badgeText} text-xs font-bold px-2.5 py-1`}
              >
                {selectedRecord.category}
              </span>
              <span className="text-xs text-slate-500">
                Provider: {selectedRecord.provider}
              </span>
            </div>

            <p className="mt-4 text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {selectedRecord.details}
            </p>

            <button
              onClick={() => setSelectedRecord(null)}
              className="mt-6 w-full rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold py-2.5 text-sm transition"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}