import { useState } from "react";
import { ShieldCheck, Lock, Sparkles, FileSearch, Pill, X, KeyRound, Eye, EyeOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { dashboardPathForRole } from "../services/authService";
import api from "../services/api";

function extractErrorMessage(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => d?.msg || String(d)).join(", ");
  }
  return err?.message || fallback;
}

export default function MediNexusLogin({ initialMode = "login" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [mode, setMode] = useState(initialMode); // "login" | "register"
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState("patient");
  const [specialty, setSpecialty] = useState("");
  const [consentTelemedicine, setConsentTelemedicine] = useState(true);
  const [consentAI, setConsentAI] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Forgot password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotNewPassword, setForgotNewPassword] = useState("");
  const [forgotMsg, setForgotMsg] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);

  // Optional MFA challenge state
  const [mfaPendingUser, setMfaPendingUser] = useState(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaError, setMfaError] = useState("");

  const navigate = useNavigate();
  const { login, register, verifyMfa } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    if (mode === "register") {
      if (!trimmedName) {
        setError("Please enter your full name.");
        return;
      }
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setError("Please enter a valid email address.");
        return;
      }
      if (!password || password.length < 6) {
        setError("Password must be at least 6 characters.");
        return;
      }
      if (role === "patient" && !consentTelemedicine) {
        setError("Telemedicine platform consent is required to register a patient account.");
        return;
      }
    } else {
      if (!trimmedEmail || !password) {
        setError("Please enter your email address and password.");
        return;
      }
    }

    setLoading(true);
    try {
      let user;
      if (mode === "register") {
        user = await register({
          fullName: trimmedName,
          email: trimmedEmail,
          password,
          role,
          specialty: specialty.trim(),
          consentTelemedicine: role === "patient" ? consentTelemedicine : true,
          consentAI: role === "patient" ? consentAI : true,
        });
        navigate(dashboardPathForRole(user.role));
      } else {
        const result = await login({ email: trimmedEmail, password });
        if (result.mfa_required) {
          setMfaPendingUser(result);
          setMfaCode(result.dev_code || "");
        } else {
          navigate(dashboardPathForRole(result.role));
        }
      }
    } catch (err) {
      setError(extractErrorMessage(err, "Something went wrong. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  const quickDemoLogin = async (demoEmail) => {
    setError("");
    setLoading(true);
    try {
      const result = await login({ email: demoEmail, password: "MediNexusDemo123!" });
      if (result.mfa_required) {
        setMfaPendingUser(result);
        setMfaCode(result.dev_code || "");
      } else {
        navigate(dashboardPathForRole(result.role));
      }
    } catch (err) {
      setError(err?.response?.data?.detail || "Demo sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyMfa = async (e) => {
    e.preventDefault();
    setMfaError("");
    if (!/^\d{6}$/.test(mfaCode.trim())) {
      setMfaError("Enter the 6-digit verification code.");
      return;
    }
    try {
      const verified = await verifyMfa({ mfaToken: mfaPendingUser.mfa_token, code: mfaCode.trim() });
      setMfaPendingUser(null);
      navigate(dashboardPathForRole(verified.role));
    } catch (err) {
      setMfaError(extractErrorMessage(err, "Verification failed."));
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotLoading(true);
    setForgotMsg("");
    try {
      const { data } = await api.post("/api/auth/forgot-password", {
        email: forgotEmail,
        new_password: forgotNewPassword || undefined,
      });
      setForgotMsg(data.message);
      if (data.reset_completed) {
        setEmail(forgotEmail);
        setPassword(forgotNewPassword);
      }
    } catch (err) {
      setForgotMsg(err?.response?.data?.detail || "Could not process password reset.");
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-white font-sans">
      {/* LEFT PANEL */}
      <div className="relative lg:w-1/2 bg-[#0b1220] text-white px-5 sm:px-8 md:px-12 py-8 sm:py-12 lg:py-16 flex flex-col justify-between overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-teal-500/10 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 right-0 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl" />

        <div className="relative">
          <div className="flex items-center gap-3 mb-8 sm:mb-10 lg:mb-14">
            <div className="h-9 w-9 sm:h-11 sm:w-11 shrink-0 rounded-xl bg-teal-500 flex items-center justify-center font-bold text-sm sm:text-lg shadow-lg shadow-teal-500/20">
              M+
            </div>
            <span className="text-xl sm:text-2xl font-bold tracking-tight">MediNexus</span>
          </div>

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold leading-tight tracking-tight max-w-xl">
            Healthcare guidance,
            <br />
            connected with real doctors
          </h1>

          <p className="mt-4 sm:mt-6 text-slate-300 text-base sm:text-lg max-w-md leading-relaxed">
            Book consultations, understand medical reports, and use
            AI-powered tools with clinician oversight.
          </p>
        </div>

        <div className="relative mt-8 sm:mt-10 lg:mt-14 space-y-3 sm:space-y-4 max-w-xl">
          <FeatureRow
            icon={<Sparkles className="h-5 w-5" />}
            iconBg="bg-teal-500"
            title="AI Symptom Triage"
            subtitle="Urgency and red-flag screening"
            cardBg="bg-white/5"
          />
          <FeatureRow
            icon={<FileSearch className="h-5 w-5" />}
            iconBg="bg-blue-600"
            title="Report Intelligence"
            subtitle="Simple summaries with evidence"
            cardBg="bg-blue-500/10"
          />
          <FeatureRow
            icon={<Pill className="h-5 w-5" />}
            iconBg="bg-orange-500"
            title="Prescription Safety"
            subtitle="Interaction and allergy checks"
            cardBg="bg-white/5"
          />
        </div>
      </div>

      {/* RIGHT PANEL */}
      <div className="lg:w-1/2 flex items-center justify-center px-4 sm:px-8 md:px-12 py-10 sm:py-14 bg-white">
        <div className="w-full max-w-md border border-slate-200 rounded-2xl shadow-sm p-5 sm:p-8 md:p-10">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 mb-5">
            <button
              type="button"
              onClick={() => {
                setError("");
                setMode("login");
              }}
              className={`rounded-lg py-2 text-xs sm:text-sm font-semibold transition ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setError("");
                setMode("register");
              }}
              className={`rounded-lg py-2 text-xs sm:text-sm font-semibold transition ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Create Account
            </button>
          </div>

          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
            {mode === "register" ? "Create your account" : "Welcome back"}
          </h2>
          <p className="text-slate-500 text-xs sm:text-sm mt-1">
            Secure access for patients, doctors and administrators
          </p>

          <form noValidate onSubmit={handleSubmit} className="mt-5 sm:mt-6 space-y-4 sm:space-y-5">
            {error && (
              <div role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
                {error}
              </div>
            )}

            {mode === "register" && (
              <>
                <div>
                  <label htmlFor="fullName" className="block text-sm font-semibold text-slate-800 mb-2">
                    Full name
                  </label>
                  <input
                    id="fullName"
                    type="text"
                    placeholder="Your name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 sm:px-4 py-2.5 sm:py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition"
                  />
                </div>
                <div>
                  <label htmlFor="role" className="block text-sm font-semibold text-slate-800 mb-2">
                    I am a
                  </label>
                  <select
                    id="role"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 sm:px-4 py-2.5 sm:py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition"
                  >
                    <option value="patient">Patient</option>
                    <option value="doctor">Doctor</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                {role === "doctor" && (
                  <div>
                    <label htmlFor="specialty" className="block text-sm font-semibold text-slate-800 mb-2">
                      Specialty
                    </label>
                    <input
                      id="specialty"
                      type="text"
                      placeholder="e.g. Cardiology"
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3.5 sm:px-4 py-2.5 sm:py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition"
                    />
                  </div>
                )}
              </>
            )}

            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-slate-800 mb-2">
                Email address
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 sm:px-4 py-2.5 sm:py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-semibold text-slate-800 mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  placeholder={mode === "register" ? "At least 6 characters" : "••••••••••••"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3.5 sm:px-4 pr-11 py-2.5 sm:py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {mode === "register" && (
                <p className="mt-1.5 text-xs text-slate-500">Minimum 6 characters required.</p>
              )}
            </div>

            {mode === "register" && role === "patient" && (
              <div className="space-y-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentTelemedicine}
                    onChange={(e) => setConsentTelemedicine(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>I consent to telemedicine consultations and clinical record storage.</span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentAI}
                    onChange={(e) => setConsentAI(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>Allow supportive AI symptom triage and medical report analysis (revocable anytime in Settings).</span>
                </label>
              </div>
            )}

            {mode === "login" && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-sm">
                <label className="flex items-center gap-2 text-slate-600 cursor-pointer select-none text-xs sm:text-sm">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  Remember this device
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(email);
                    setForgotMsg("");
                    setForgotNewPassword("");
                    setForgotOpen(true);
                  }}
                  className="font-semibold text-blue-700 hover:text-blue-800 text-xs sm:text-sm"
                >
                  Forgot password?
                </button>
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm px-3.5 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold py-2.5 sm:py-3 text-sm transition shadow-sm disabled:opacity-60"
            >
              {loading
                ? mode === "register"
                  ? "Creating account..."
                  : "Signing in..."
                : mode === "register"
                ? "Create account"
                : "Sign in securely"}
            </button>

            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-xs text-slate-400">or</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <button
              type="button"
              onClick={() => {
                setError("");
                setMode(mode === "login" ? "register" : "login");
              }}
              className="w-full rounded-lg border-2 border-teal-700 text-teal-700 font-semibold py-2.5 sm:py-3 text-sm hover:bg-teal-50 transition"
            >
              {mode === "login" ? "Create an account" : "Already have an account? Sign in"}
            </button>
          </form>

          {/* Quick demo role access */}
          <div className="mt-5 pt-4 border-t border-slate-100">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-2">
              Quick Demo Access
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => quickDemoLogin("ayesha.khan@medinexus.local")}
                className="rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold text-slate-700 hover:bg-teal-50 hover:border-teal-300 transition"
              >
                Patient Demo
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => quickDemoLogin("sana.malik@medinexus.local")}
                className="rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:border-blue-300 transition"
              >
                Doctor Demo
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => quickDemoLogin("admin@medinexus.local")}
                className="rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold text-slate-700 hover:bg-violet-50 hover:border-violet-300 transition"
              >
                Admin Demo
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold px-3 py-1.5">
              <ShieldCheck className="h-3.5 w-3.5" />
              MFA protected
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold px-3 py-1.5">
              <Lock className="h-3.5 w-3.5" />
              Encrypted health data
            </span>
          </div>

          <p className="mt-5 text-xs text-slate-400 leading-relaxed">
            AI tools do not replace a doctor. Emergency symptoms should be
            handled through local emergency services.
          </p>
        </div>
      </div>

      {/* FORGOT PASSWORD MODAL */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" onClick={() => setForgotOpen(false)} />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <p className="font-bold text-slate-900 text-base">Reset password</p>
              <button onClick={() => setForgotOpen(false)} className="p-1 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Enter your registered email and a new password (min 6 characters).
            </p>
            <form onSubmit={handleForgotSubmit} className="mt-4 space-y-3">
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                minLength={6}
                value={forgotNewPassword}
                onChange={(e) => setForgotNewPassword(e.target.value)}
                placeholder="New password (optional)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {forgotMsg && (
                <p className="text-xs text-teal-700 bg-teal-50 rounded-lg p-2.5">{forgotMsg}</p>
              )}
              <button
                type="submit"
                disabled={forgotLoading}
                className="w-full rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold py-2.5 text-sm transition"
              >
                {forgotLoading ? "Updating..." : "Reset password"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MFA VERIFICATION MODAL */}
      {mfaPendingUser && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-full bg-teal-50 flex items-center justify-center text-teal-700">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900 text-base">MFA Verification</p>
                <p className="text-xs text-slate-500">Signed in as {mfaPendingUser.user_hint?.full_name}</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 mt-3">
              Enter the 6-digit verification code to complete clinician/admin sign-in. {mfaPendingUser.delivery}{mfaPendingUser.dev_code ? <> (demo code: <span className="font-bold">{mfaPendingUser.dev_code}</span>)</> : null}
            </p>
            <form onSubmit={handleVerifyMfa} className="mt-4 space-y-3">
              <input
                type="text"
                maxLength={6}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center tracking-widest font-bold text-slate-900"
              />
              {mfaError && <p className="text-xs text-red-600">{mfaError}</p>}
              <button
                type="submit"
                className="w-full rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold py-2.5 text-sm transition"
              >
                Verify &amp; Continue
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function FeatureRow({ icon, iconBg, title, subtitle, cardBg }) {
  return (
    <div
      className={`flex items-center gap-3 sm:gap-4 rounded-xl px-4 sm:px-5 py-3 sm:py-4 ${cardBg} backdrop-blur-sm`}
    >
      <div
        className={`h-9 w-9 sm:h-10 sm:w-10 shrink-0 rounded-full ${iconBg} flex items-center justify-center`}
      >
        {icon}
      </div>
      <div>
        <p className="font-semibold text-white text-sm sm:text-base">{title}</p>
        <p className="text-xs sm:text-sm text-slate-300">{subtitle}</p>
      </div>
    </div>
  );
}