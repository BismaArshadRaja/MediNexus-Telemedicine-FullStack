import { useEffect, useMemo, useState } from "react";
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
  Plus,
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

const levelStyles = {
  High: {
    border: "border-red-300",
    bg: "bg-red-50",
    badgeBg: "bg-red-600",
  },
  Moderate: {
    border: "border-amber-300",
    bg: "bg-amber-50",
    badgeBg: "bg-amber-500",
  },
  Passed: {
    border: "border-emerald-300",
    bg: "bg-emerald-50",
    badgeBg: "bg-emerald-600",
  },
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

export default function PrescriptionSafetyReview() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState(
    location.state?.patientId ? Number(location.state.patientId) : 4
  );
  const [medicines, setMedicines] = useState([
    { id: 1, name: "Azithromycin", dose: "500 mg", frequency: "Once daily", duration: "3 days" },
    { id: 2, name: "Cetirizine", dose: "10 mg", frequency: "At night", duration: "5 days" },
    { id: 3, name: "Paracetamol", dose: "500 mg", frequency: "Every 8h PRN", duration: "3 days" },
  ]);
  const [instructions, setInstructions] = useState(
    "Take after food. Maintain hydration. Return if symptoms worsen."
  );
  const [prescriptions, setPrescriptions] = useState([]);
  const [checks, setChecks] = useState([]);
  const [hasBlockingAlerts, setHasBlockingAlerts] = useState(false);
  const [aiReview, setAiReview] = useState(null);
  const [aiChecking, setAiChecking] = useState(false);
  const [aiError, setAiError] = useState("");
  const [signModal, setSignModal] = useState(null); // { mode: "draft" | "sign" | "saved" | "error", message }
  const [overrideReason, setOverrideReason] = useState("");
  const [savingRx, setSavingRx] = useState(false);

  useEffect(() => {
    api
      .get("/api/patients/mine")
      .then(({ data }) => {
        setPatients(data || []);
        if (data?.length > 0 && !location.state?.patientId) {
          setSelectedPatientId(data[0].id);
        }
      })
      .catch(() => {});

    api
      .get("/api/prescriptions")
      .then(({ data }) => setPrescriptions(data || []))
      .catch(() => {});
  }, [location.state]);

  const activePatient = useMemo(
    () => patients.find((p) => p.id === Number(selectedPatientId)) || {
      id: selectedPatientId,
      full_name: "Ayesha Khan",
      allergies: "Penicillin",
      current_medicines: "Metformin 500 mg OD",
    },
    [patients, selectedPatientId]
  );

  const runAiSafetyCheck = async (medsOverride = medicines, patIdOverride = selectedPatientId) => {
    setAiChecking(true);
    setAiError("");
    try {
      const { data } = await api.post("/api/ai/prescription-safety", {
        medications: medsOverride,
        patient_id: Number(patIdOverride),
      });
      setChecks(data.checks || []);
      setHasBlockingAlerts(Boolean(data.has_blocking_alerts));
      setAiReview(data);
    } catch (err) {
      setAiError(err?.response?.data?.detail || "AI safety check failed. Please try again.");
    } finally {
      setAiChecking(false);
    }
  };

  useEffect(() => {
    runAiSafetyCheck(medicines, selectedPatientId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPatientId]);

  const warningCount = checks.filter((c) => c.level !== "Passed").length;

  const updateMedicine = (id, field, value) => {
    setMedicines((prev) =>
      prev.map((m) => (m.id === id ? { ...m, [field]: value } : m))
    );
  };

  const removeMedicine = (id) => {
    setMedicines((prev) => prev.filter((m) => m.id !== id));
  };

  const addMedicine = () => {
    setMedicines((prev) => [
      ...prev,
      {
        id: Date.now(),
        name: "",
        dose: "",
        frequency: "",
        duration: "",
      },
    ]);
  };

  const submitPrescription = async (sign) => {
    setSavingRx(true);
    setAiError("");
    try {
      const { data } = await api.post("/api/prescriptions", {
        patient_id: Number(selectedPatientId),
        medications: medicines.filter((m) => m.name.trim()),
        instructions,
        override_reason: overrideReason.trim() || null,
        sign,
      });
      setPrescriptions((prev) => [data, ...prev]);
      setSignModal({
        mode: "saved",
        title: sign ? "Prescription signed" : "Draft saved",
        message: sign
          ? `Prescription for ${activePatient.full_name} has been signed and added to their EHR.`
          : "This draft has been saved and can be resumed later.",
      });
      setOverrideReason("");
    } catch (err) {
      setSignModal({
        mode: "error",
        title: "Action blocked",
        message: err?.response?.data?.detail || "Could not save prescription.",
      });
    } finally {
      setSavingRx(false);
    }
  };

  const openSignConfirm = async () => {
    await runAiSafetyCheck(medicines, selectedPatientId);
    setOverrideReason("");
    setSignModal({ mode: "confirm_sign" });
  };

  const loadExistingRx = (rx) => {
    if (rx.patient_id) setSelectedPatientId(rx.patient_id);
    if (Array.isArray(rx.medications) && rx.medications.length > 0) {
      setMedicines(rx.medications);
      runAiSafetyCheck(rx.medications, rx.patient_id || selectedPatientId);
    }
    if (rx.instructions) setInstructions(rx.instructions);
  };

  const inputClass =
    "w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition";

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
              Prescription Safety Review
            </h1>
          </div>
          <div className="hidden sm:flex items-center gap-3 rounded-xl bg-slate-100 pl-3 pr-4 py-2 shrink-0">
            <div className="h-9 w-9 rounded-full bg-teal-500 flex items-center justify-center text-white text-xs font-bold">
              DA
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800 leading-tight">
                Doctor Account
              </p>
              <p className="text-xs text-emerald-600 font-medium leading-tight">
                Verified
              </p>
            </div>
          </div>
        </header>

        <main className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 sm:space-y-6">
          {/* DRAFT PRESCRIPTION HEADER */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Draft prescription
                </h2>
                {patients.length > 0 && (
                  <select
                    value={selectedPatientId}
                    onChange={(e) => setSelectedPatientId(Number(e.target.value))}
                    className="w-full sm:w-auto max-w-full sm:max-w-xs truncate rounded-lg border border-slate-300 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-800 bg-white"
                  >
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-1.5">
                Patient: {activePatient.full_name} • Allergies:{" "}
                <span className="font-semibold text-red-700">
                  {activePatient.allergies || "None recorded"}
                </span>
                {activePatient.current_medicines
                  ? ` • Current meds: ${activePatient.current_medicines}`
                  : ""}
              </p>
            </div>
            {warningCount > 0 ? (
              <span className="shrink-0 w-fit rounded-full bg-red-50 text-red-700 text-xs sm:text-sm font-bold px-3.5 py-1.5">
                {warningCount} warning{warningCount > 1 ? "s" : ""} require review
              </span>
            ) : (
              <span className="shrink-0 w-fit rounded-full bg-emerald-50 text-emerald-700 text-xs sm:text-sm font-bold px-3.5 py-1.5">
                All checks passed
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 sm:gap-6 items-start">
            {/* PRESCRIPTION EDITOR */}
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Prescription editor
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Doctor remains the final decision-maker
                </p>

                <div className="hidden sm:grid grid-cols-[1.3fr_0.9fr_1.1fr_0.9fr_28px] gap-3 mt-5 mb-2 px-1">
                  <p className="text-xs font-bold text-slate-500">Medicine</p>
                  <p className="text-xs font-bold text-slate-500">Dose</p>
                  <p className="text-xs font-bold text-slate-500">Frequency</p>
                  <p className="text-xs font-bold text-slate-500">Duration</p>
                  <span />
                </div>

                <div className="space-y-3 sm:mt-0 mt-4">
                  {medicines.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-slate-200 p-3 sm:p-2.5 sm:border-0 sm:rounded-none sm:border-b sm:pb-3"
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-[1.3fr_0.9fr_1.1fr_0.9fr_28px] gap-2.5 sm:gap-3 sm:items-center">
                        <div className="col-span-2 sm:col-span-1">
                          <label className="text-[11px] font-semibold text-slate-400 sm:hidden">
                            Medicine
                          </label>
                          <input
                            value={m.name}
                            onChange={(e) => updateMedicine(m.id, "name", e.target.value)}
                            placeholder="Medicine name"
                            className={`${inputClass} font-semibold`}
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-400 sm:hidden">
                            Dose
                          </label>
                          <input
                            value={m.dose}
                            onChange={(e) => updateMedicine(m.id, "dose", e.target.value)}
                            placeholder="Dose"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-400 sm:hidden">
                            Frequency
                          </label>
                          <input
                            value={m.frequency}
                            onChange={(e) => updateMedicine(m.id, "frequency", e.target.value)}
                            placeholder="Frequency"
                            className={inputClass}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 min-w-0">
                            <label className="text-[11px] font-semibold text-slate-400 sm:hidden">
                              Duration
                            </label>
                            <input
                              value={m.duration}
                              onChange={(e) => updateMedicine(m.id, "duration", e.target.value)}
                              placeholder="Duration"
                              className={inputClass}
                            />
                          </div>
                          <button
                            onClick={() => removeMedicine(m.id)}
                            className="shrink-0 h-7 w-7 rounded-md flex items-center justify-center text-red-600 hover:bg-red-50 transition"
                            aria-label={`Remove ${m.name || "medicine"}`}
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={addMedicine}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg border-2 border-teal-700 text-teal-700 font-semibold px-4 py-2.5 text-sm hover:bg-teal-50 transition"
                >
                  <Plus className="h-4 w-4" />
                  Add medicine
                </button>

                <h3 className="font-bold text-slate-900 text-sm sm:text-base mt-7 mb-2">
                  Clinical instructions
                </h3>
                <textarea
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition resize-none"
                />
              </div>

              {prescriptions.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
                  <h3 className="text-sm font-bold text-slate-900">Recent prescriptions</h3>
                  <div className="mt-3 divide-y divide-slate-100">
                    {prescriptions.slice(0, 5).map((rx) => (
                      <div key={rx.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {rx.patient_name} • {rx.medications?.map((m) => m.name).join(", ")}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Status: {rx.status} • Risk: {rx.risk_level}
                          </p>
                        </div>
                        <button
                          onClick={() => loadExistingRx(rx)}
                          className="text-xs font-semibold text-teal-700 hover:underline shrink-0"
                        >
                          Load
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* AI SAFETY CHECKS */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    AI safety checks
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Deterministic allergy/interaction engine + clinical review
                  </p>
                </div>
                <button
                  onClick={() => runAiSafetyCheck(medicines, selectedPatientId)}
                  disabled={aiChecking}
                  className="shrink-0 whitespace-nowrap rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold px-3.5 py-2 transition disabled:opacity-60"
                >
                  {aiChecking ? "Checking..." : "Re-run safety check"}
                </button>
              </div>

              <div className="mt-4 space-y-3.5">
                {checks.map((c) => {
                  const style = levelStyles[c.level] || levelStyles.Passed;
                  return (
                    <div
                      key={c.key}
                      className={`rounded-xl border-2 ${style.border} ${style.bg} p-4`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`shrink-0 rounded-full ${style.badgeBg} text-white text-[10px] font-bold px-2.5 py-1 mt-0.5`}
                        >
                          {c.level}
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 text-sm sm:text-base">
                            {c.title}
                          </p>
                          <p className="text-xs sm:text-sm text-slate-700 mt-1 leading-relaxed">
                            {c.description}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* CLINICAL AI SUMMARY */}
              <div className="mt-5 rounded-xl border border-teal-200 bg-teal-50 p-4">
                <p className="font-bold text-teal-800 text-sm">Clinical AI safety note</p>
                {aiError && <p className="text-xs text-red-600 mt-2">{aiError}</p>}
                {aiReview ? (
                  <div className="mt-2">
                    <span
                      className={`inline-block rounded-full text-[10px] font-bold px-2.5 py-1 mb-2 ${
                        aiReview.risk_level === "danger"
                          ? "bg-red-600 text-white"
                          : aiReview.risk_level === "caution"
                          ? "bg-amber-500 text-white"
                          : "bg-emerald-600 text-white"
                      }`}
                    >
                      {aiReview.risk_level?.toUpperCase()}
                    </span>
                    <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                      {aiReview.safety_review}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-teal-700 mt-1">
                    Click &ldquo;Re-run safety check&rdquo; after editing medicines.
                  </p>
                )}
              </div>

              <div className="mt-6 flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => submitPrescription(false)}
                  disabled={savingRx}
                  className="w-full sm:flex-1 whitespace-nowrap rounded-lg border-2 border-slate-300 text-slate-700 font-semibold px-5 py-2.5 sm:py-3 text-sm hover:bg-slate-50 transition"
                >
                  Save draft
                </button>
                <button
                  onClick={openSignConfirm}
                  disabled={savingRx}
                  className="w-full sm:flex-1 whitespace-nowrap rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold px-5 py-2.5 sm:py-3 text-sm transition"
                >
                  Resolve &amp; sign
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* SAVE / SIGN / OVERRIDE MODAL */}
      {signModal && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSignModal(null)} />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl">
            {signModal.mode === "confirm_sign" ? (
              <>
                <p className="font-bold text-slate-900 text-base">
                  {hasBlockingAlerts
                    ? "High-severity safety alert requires override"
                    : "Confirm & Sign Prescription"}
                </p>
                <p className="text-xs sm:text-sm text-slate-500 mt-1.5 leading-relaxed">
                  {hasBlockingAlerts
                    ? "A high-severity conflict was flagged. Remove the conflicting medicine or enter a documented clinical override justification to sign."
                    : `Sign and finalize prescription for ${activePatient.full_name}.`}
                </p>

                {hasBlockingAlerts && (
                  <div className="mt-4">
                    <label className="block text-xs font-bold text-red-700 mb-1">
                      Documented Clinical Override Reason *
                    </label>
                    <textarea
                      rows={3}
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="e.g., Patient confirmed prior tolerance under specialist supervision..."
                      className="w-full rounded-lg border border-red-300 p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                )}

                <div className="mt-5 flex gap-3">
                  <button
                    onClick={() => setSignModal(null)}
                    className="flex-1 rounded-lg border-2 border-slate-300 text-slate-700 font-semibold py-2.5 text-sm hover:bg-slate-50"
                  >
                    Back to edit
                  </button>
                  <button
                    onClick={() => submitPrescription(true)}
                    disabled={savingRx || (hasBlockingAlerts && !overrideReason.trim())}
                    className="flex-1 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold py-2.5 text-sm transition"
                  >
                    {savingRx ? "Signing..." : "Confirm & sign"}
                  </button>
                </div>
              </>
            ) : (
              <div className="text-center">
                <p className="font-bold text-slate-900 text-base">{signModal.title}</p>
                <p className="text-xs sm:text-sm text-slate-500 mt-2 leading-relaxed">
                  {signModal.message}
                </p>
                <button
                  onClick={() => setSignModal(null)}
                  className="mt-4 w-full rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold py-2.5 text-sm transition"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}