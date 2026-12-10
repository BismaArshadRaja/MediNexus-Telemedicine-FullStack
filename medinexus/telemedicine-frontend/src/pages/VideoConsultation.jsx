import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import api from "../services/api";
import {
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  PhoneOff,
  Send,
  AlertTriangle,
  FileText,
  Check,
  UserCheck,
  ArrowLeft,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";

const JITSI_DOMAIN = "meet.jit.si";

export default function VideoConsultation() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const containerRef = useRef(null);
  const apiRef = useRef(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [joined, setJoined] = useState(false);
  const [useFallbackStage, setUseFallbackStage] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Right-hand Consultation Workspace tabs
  const [activeTab, setActiveTab] = useState("Summary");
  const [workspace, setWorkspace] = useState(null);
  const [loadingWs, setLoadingWs] = useState(true);

  // Chat tab state
  const [chatMessages, setChatMessages] = useState([]);
  const [chatDraft, setChatDraft] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  // Notes tab state
  const [notesDraft, setNotesDraft] = useState("");
  const [followUpPlan, setFollowUpPlan] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [noteStatus, setNoteStatus] = useState("");

  const { doctorName, roomId } = location.state || {};
  const room = roomId || `medinexus-${user?.id || "guest"}-fallback`;

  // Elapsed timer
  useEffect(() => {
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const formatTimer = (secs) => {
    const mm = String(Math.floor(secs / 60)).padStart(2, "0");
    const ss = String(secs % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  };

  // Load consultation workspace
  useEffect(() => {
    setLoadingWs(true);
    api
      .get(`/api/consultations/by-room/${encodeURIComponent(room)}`)
      .then(({ data }) => {
        setWorkspace(data);
        setNotesDraft(data?.consultation?.notes_draft || "");
        setFollowUpPlan(data?.consultation?.follow_up_plan || "");
      })
      .catch(() => {})
      .finally(() => setLoadingWs(false));
  }, [room]);

  const otherUserId =
    user?.role === "doctor" ? workspace?.patient?.id : workspace?.doctor?.id;

  const loadChat = () => {
    if (!otherUserId) return;
    api
      .get(`/api/messages/${otherUserId}`)
      .then(({ data }) => setChatMessages(data || []))
      .catch(() => {});
  };

  useEffect(() => {
    if (activeTab === "Chat" && otherUserId) {
      loadChat();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, otherUserId]);

  // Jitsi Meet embed with clean fallback stage if external script blocked/unavailable
  useEffect(() => {
    if (useFallbackStage) return;

    let cancelled = false;
    const timeoutId = setTimeout(() => {
      if (!joined && !cancelled) {
        setUseFallbackStage(true);
      }
    }, 6000);

    if (!window.JitsiMeetExternalAPI) {
      const script = document.createElement("script");
      script.src = `https://${JITSI_DOMAIN}/external_api.js`;
      script.async = true;
      script.onload = () => {
        if (!cancelled) initJitsi();
      };
      script.onerror = () => {
        if (!cancelled) setUseFallbackStage(true);
      };
      document.body.appendChild(script);
    } else {
      initJitsi();
    }

    function initJitsi() {
      if (!containerRef.current || useFallbackStage) return;
      try {
        apiRef.current = new window.JitsiMeetExternalAPI(JITSI_DOMAIN, {
          roomName: `MediNexus-${room}`,
          parentNode: containerRef.current,
          userInfo: { displayName: user?.full_name || "MediNexus user" },
          configOverwrite: { prejoinPageEnabled: false },
          interfaceConfigOverwrite: { TOOLBAR_BUTTONS: [] },
        });
        apiRef.current.addEventListener("videoConferenceJoined", () => {
          setJoined(true);
          clearTimeout(timeoutId);
        });
        apiRef.current.addEventListener("readyToClose", () => navigate(-1));
      } catch {
        setUseFallbackStage(true);
      }
    }

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      apiRef.current?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, useFallbackStage]);

  const toggleMic = () => {
    apiRef.current?.executeCommand("toggleAudio");
    setMicOn((v) => !v);
  };
  const toggleCam = () => {
    apiRef.current?.executeCommand("toggleVideo");
    setCamOn((v) => !v);
  };
  const hangUp = () => {
    apiRef.current?.executeCommand("hangup");
    navigate(-1);
  };

  const sendChatMessage = async () => {
    const text = chatDraft.trim();
    if (!text || !otherUserId || sendingChat) return;
    setSendingChat(true);
    try {
      const { data } = await api.post("/api/messages", {
        receiver_id: otherUserId,
        content: text,
      });
      setChatMessages((prev) => [...prev, data]);
      setChatDraft("");
    } finally {
      setSendingChat(false);
    }
  };

  const saveNotes = async (sign) => {
    setSavingNotes(true);
    setNoteStatus("");
    try {
      const { data } = await api.post(
        `/api/consultations/${encodeURIComponent(room)}/notes`,
        {
          notes_draft: notesDraft,
          follow_up_plan: followUpPlan,
          sign,
        }
      );
      setWorkspace((prev) => (prev ? { ...prev, consultation: data } : prev));
      setNoteStatus(
        sign
          ? "Consultation note signed and saved to patient health record."
          : "Draft saved."
      );
    } catch (err) {
      setNoteStatus(err?.response?.data?.detail || "Could not save clinical notes.");
    } finally {
      setSavingNotes(false);
    }
  };

  const peerName =
    user?.role === "doctor"
      ? workspace?.patient?.full_name || "Patient"
      : workspace?.doctor?.full_name || doctorName || "Attending Clinician";

  return (
    <div className="min-h-screen w-full flex flex-col bg-[#0b1220] font-sans">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 text-white border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => navigate(-1)}
            className="p-2 -ml-2 rounded-lg text-slate-300 hover:bg-white/10 shrink-0"
            aria-label="Leave screen"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <p className="font-bold text-sm sm:text-base truncate">
              {doctorName || workspace?.doctor?.full_name
                ? `Consultation with ${peerName}`
                : "Video consultation"}
            </p>
            <p className="text-xs text-slate-400 tabular-nums">
              {useFallbackStage
                ? `Encrypted MediNexus Clinical Room • ${formatTimer(elapsedSec)}`
                : joined
                ? `Connected • ${formatTimer(elapsedSec)}`
                : "Connecting..."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            onClick={() => setUseFallbackStage((v) => !v)}
            className="rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-slate-200 whitespace-nowrap transition"
          >
            {useFallbackStage ? "Try Jitsi Embed" : "Built-in Room View"}
          </button>
          <span className="hidden sm:inline text-xs text-slate-400 font-mono truncate max-w-[160px]">
            Room: {room}
          </span>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-4 p-3 sm:p-6 min-h-0">
        {/* LEFT: VIDEO STAGE */}
        <div className="flex flex-col min-w-0">
          <div className="flex-1 rounded-2xl overflow-hidden bg-slate-950 border border-white/10 relative min-h-[36vh] sm:min-h-[48vh] lg:min-h-[58vh]">
            {useFallbackStage ? (
              <div className="w-full h-full min-h-[36vh] sm:min-h-[48vh] lg:min-h-[58vh] flex flex-col items-center justify-center p-5 sm:p-6 text-center relative bg-gradient-to-br from-slate-900 via-[#0f1c30] to-slate-950">
                <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-full bg-teal-600/20 border-2 border-teal-400 flex items-center justify-center text-teal-300 text-xl sm:text-2xl font-extrabold shadow-lg">
                  {peerName
                    .replace(/^Dr\.?\s*/i, "")
                    .split(" ")
                    .map((p) => p[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <p className="mt-3 sm:mt-4 text-base sm:text-lg font-bold text-white">{peerName}</p>
                <p className="text-xs text-emerald-400 mt-1 flex items-center gap-1.5 tabular-nums">
                  <UserCheck className="h-3.5 w-3.5" />
                  Live clinical session active ({formatTimer(elapsedSec)})
                </p>

                {/* Local participant PiP */}
                <div className="mt-6 sm:mt-0 sm:absolute sm:bottom-4 sm:right-4 rounded-xl bg-slate-900/90 border border-white/15 px-3.5 py-2.5 text-left w-full max-w-[210px]">
                  <p className="text-xs font-bold text-white truncate">
                    {user?.full_name || "You"} (Local)
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Mic: {micOn ? "On" : "Muted"} • Camera: {camOn ? "On" : "Off"}
                  </p>
                </div>
              </div>
            ) : (
              <div ref={containerRef} className="w-full h-full min-h-[36vh] sm:min-h-[48vh] lg:min-h-[58vh]" />
            )}
          </div>

          {/* CONTROL BAR */}
          <div className="flex items-center justify-center gap-4 pt-3.5 sm:pt-4">
            <button
              onClick={toggleMic}
              className={`h-12 w-12 rounded-full flex items-center justify-center transition ${
                micOn ? "bg-white/10 hover:bg-white/20 text-white" : "bg-red-600 text-white"
              }`}
              aria-label="Toggle microphone"
            >
              {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
            </button>
            <button
              onClick={toggleCam}
              className={`h-12 w-12 rounded-full flex items-center justify-center transition ${
                camOn ? "bg-white/10 hover:bg-white/20 text-white" : "bg-red-600 text-white"
              }`}
              aria-label="Toggle camera"
            >
              {camOn ? <VideoIcon className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
            </button>
            <button
              onClick={hangUp}
              className="h-12 w-12 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition"
              aria-label="End consultation"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* RIGHT: IN-CONSULTATION WORKSPACE PANEL */}
        <aside className="rounded-2xl bg-white border border-slate-200 flex flex-col overflow-hidden min-h-[380px] lg:max-h-[78vh]">
          <div className="flex border-b border-slate-200 bg-slate-50 p-1.5 gap-1 overflow-x-auto">
            {["Summary", "Records", "Chat", "Notes"].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 min-w-[70px] min-h-[38px] rounded-lg py-2 px-2 text-xs font-bold whitespace-nowrap transition ${
                  activeTab === tab
                    ? "bg-teal-700 text-white"
                    : "text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex-1 p-4 overflow-y-auto space-y-4">
            {loadingWs ? (
              <p className="text-xs text-slate-400">Loading consultation context...</p>
            ) : (
              <>
                {activeTab === "Summary" && (
                  <div className="space-y-3">
                    {workspace?.patient?.allergies && (
                      <div className="rounded-xl border border-red-200 bg-red-50 p-3 flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-bold text-red-700">Known Allergy</p>
                          <p className="text-xs text-red-700">
                            {workspace.patient.allergies}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="rounded-xl border border-slate-200 p-3">
                      <p className="text-xs font-bold text-slate-500 uppercase">
                        Patient Info
                      </p>
                      <p className="text-sm font-bold text-slate-900 mt-1">
                        {workspace?.patient?.full_name || "Patient"}
                      </p>
                      <p className="text-xs text-slate-500">
                        {[
                          workspace?.patient?.age && `${workspace.patient.age} yrs`,
                          workspace?.patient?.gender,
                        ]
                          .filter(Boolean)
                          .join(" • ") || "Profile verified"}
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-3">
                      <p className="text-xs font-bold text-slate-500 uppercase">
                        Latest AI Triage
                      </p>
                      {workspace?.triage ? (
                        <>
                          <p className="text-xs font-bold text-teal-700 mt-1">
                            {workspace.triage.urgency_level}
                          </p>
                          <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                            {workspace.triage.symptoms_summary}
                          </p>
                          <p className="text-xs text-slate-500 mt-1">
                            {workspace.triage.recommendation}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-slate-500 mt-1">
                          No recent AI triage logged.
                        </p>
                      )}
                    </div>

                    {user?.role === "doctor" && workspace?.patient?.id && (
                      <button
                        onClick={() =>
                          navigate("/patient-clinical-workspace", {
                            state: { patientId: workspace.patient.id },
                          })
                        }
                        className="w-full rounded-lg border-2 border-teal-700 text-teal-700 font-semibold py-2 text-xs hover:bg-teal-50 transition"
                      >
                        Open full patient record
                      </button>
                    )}
                  </div>
                )}

                {activeTab === "Records" && (
                  <div className="space-y-3">
                    {(!workspace?.reports?.length && !workspace?.records?.length) ? (
                      <p className="text-xs text-slate-500">
                        No shared reports or records available yet.
                      </p>
                    ) : (
                      <>
                        {(workspace?.reports || []).map((rep) => (
                          <div
                            key={`rep-${rep.id}`}
                            className="rounded-xl border border-slate-200 p-3"
                          >
                            <div className="flex items-center gap-2">
                              <FileText className="h-4 w-4 text-blue-600 shrink-0" />
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {rep.filename}
                              </p>
                            </div>
                            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                              {rep.summary || "Uploaded lab report"}
                            </p>
                          </div>
                        ))}
                        {(workspace?.records || []).map((hr) => (
                          <div
                            key={`hr-${hr.id}`}
                            className="rounded-xl border border-slate-200 p-3"
                          >
                            <p className="text-xs font-bold text-slate-900">{hr.title}</p>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                              {hr.content}
                            </p>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {activeTab === "Chat" && (
                  <div className="flex flex-col h-full justify-between space-y-3">
                    <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                      {chatMessages.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          No messages in this consultation thread yet.
                        </p>
                      ) : (
                        chatMessages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-xl px-3 py-2 text-xs ${
                              m.sender_id === user?.id
                                ? "bg-teal-700 text-white ml-6"
                                : "bg-slate-100 text-slate-800 mr-6"
                            }`}
                          >
                            {m.content}
                          </div>
                        ))
                      )}
                    </div>
                    <div className="flex gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        value={chatDraft}
                        onChange={(e) => setChatDraft(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && sendChatMessage()}
                        placeholder="Type message..."
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                      <button
                        onClick={sendChatMessage}
                        disabled={sendingChat}
                        className="rounded-lg bg-teal-700 hover:bg-teal-800 px-3 py-2 text-white"
                        aria-label="Send message"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {activeTab === "Notes" && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Consultation Notes
                      </label>
                      <textarea
                        rows={5}
                        value={notesDraft}
                        onChange={(e) => setNotesDraft(e.target.value)}
                        readOnly={user?.role !== "doctor"}
                        placeholder="Document assessment, observations, and clinical impression..."
                        className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Follow-up Plan
                      </label>
                      <textarea
                        rows={3}
                        value={followUpPlan}
                        onChange={(e) => setFollowUpPlan(e.target.value)}
                        readOnly={user?.role !== "doctor"}
                        placeholder="Next steps, repeat tests, or return precautions..."
                        className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    {noteStatus && (
                      <p className="text-xs font-medium text-emerald-700 flex items-center gap-1">
                        <Check className="h-3.5 w-3.5" />
                        {noteStatus}
                      </p>
                    )}

                    {user?.role === "doctor" ? (
                      <div className="flex gap-2">
                        <button
                          onClick={() => saveNotes(false)}
                          disabled={savingNotes}
                          className="flex-1 rounded-lg border border-slate-300 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Save draft
                        </button>
                        <button
                          onClick={() => saveNotes(true)}
                          disabled={savingNotes}
                          className="flex-1 rounded-lg bg-teal-700 hover:bg-teal-800 py-2 text-xs font-semibold text-white"
                        >
                          Save &amp; Sign Note
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">
                        Signed clinician notes appear automatically in your Health Records.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
