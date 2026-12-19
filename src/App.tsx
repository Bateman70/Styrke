import React, { useState, useEffect, useRef } from 'react';
import { UserProfile, WorkoutLog, WorkoutType, WorkoutProgram } from './types/workout';
import { getStoredLogs, saveStoredLogs, generateAutoSchedule, mergeWorkoutLogs, getUserProfile, saveUserProfile } from './utils/storage';
import { generateAIWorkoutPrograms } from './utils/aiProgramGenerator';
import { Navbar } from './components/Navbar';
import { CalendarView } from './components/calendar/CalendarView';
import { ActiveWorkoutView } from './components/workout/ActiveWorkoutView';
import { ProgramGuideView } from './components/info/ProgramGuideView';
import { StatsOverview } from './components/dashboard/StatsOverview';
import { LogRunModal } from './components/run/LogRunModal';
import { AutoSchedulerModal } from './components/calendar/AutoSchedulerModal';
import { CloudSyncModal } from './components/common/CloudSyncModal';
import { ProfileModal } from './components/common/ProfileModal';
import { WhatsNewModal } from './components/common/WhatsNewModal';
import { autoSaveToCloud, autoFetchFromCloud, checkAndApplyUrlSupabaseConfig, CloudSyncPayload } from './utils/cloudSync';
import { syncWorkoutToMyStryde, deleteWorkoutFromMyStryde } from './utils/myStrydeSync';
import { APP_VERSION, BUILD_TIME } from './constants/version';
import { format } from 'date-fns';
import { Sparkles, CheckCircle2, Zap } from 'lucide-react';

export function App() {
  const [activeTab, setActiveTab] = useState<'calendar' | 'workout' | 'run' | 'stats' | 'guide'>('calendar');
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile>(getUserProfile);
  const [myStrydeToast, setMyStrydeToast] = useState<string | null>(null);
  const isFirstLoad = useRef(true);
  
  // Dynamic AI workout programs generated based on current user profile
  const activePrograms = generateAIWorkoutPrograms(userProfile);
  
  // State for active workout execution
  const [activeWorkoutType, setActiveWorkoutType] = useState<WorkoutType>('okt-a');
  const [activeLogToEdit, setActiveLogToEdit] = useState<WorkoutLog | undefined>(undefined);

  // Modals state
  const [runModalData, setRunModalData] = useState<{ date: string; existingLog?: WorkoutLog } | null>(null);
  const [isAutoSchedulerOpen, setIsAutoSchedulerOpen] = useState(false);
  const [isCloudSyncOpen, setIsCloudSyncOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isWhatsNewOpen, setIsWhatsNewOpen] = useState(false);

  const DIRTY_SYNC_KEY = 'styrke_app_dirty_sync';

  const persistAndSync = (updatedLogs: WorkoutLog[], profileToSync: UserProfile) => {
    const updatedAt = new Date().toISOString();
    saveStoredLogs(updatedLogs, updatedAt);
    localStorage.setItem(DIRTY_SYNC_KEY, 'true');
    autoSaveToCloud(updatedLogs, undefined, profileToSync, updatedAt).then((ok) => {
      if (ok) {
        localStorage.removeItem(DIRTY_SYNC_KEY);
      }
    });
  };

  const syncWithCloud = async () => {
    const currentLocal = getStoredLogs();
    const localUpdatedAt = localStorage.getItem('styrke_app_local_updated_at');

    // If local changes failed to upload previously, retry upload instead of overwriting with stale cloud data
    if (localStorage.getItem(DIRTY_SYNC_KEY) === 'true') {
      const ok = await autoSaveToCloud(
        currentLocal,
        undefined,
        getUserProfile(),
        localUpdatedAt || undefined
      );
      if (ok) {
        localStorage.removeItem(DIRTY_SYNC_KEY);
      }
      return;
    }

    const cloudData = await autoFetchFromCloud();
    if (!cloudData) return;

    const latestLocal = getStoredLogs();
    const latestLocalUpdatedAt = localStorage.getItem('styrke_app_local_updated_at');
    const hasOnlySeedLocal = latestLocal.every((l) => l.id.startsWith('seed-'));
    const localTime = latestLocalUpdatedAt ? new Date(latestLocalUpdatedAt).getTime() : 0;
    const cloudTime = cloudData.updatedAt ? new Date(cloudData.updatedAt).getTime() : 0;
    const isCloudNewer = hasOnlySeedLocal || (localTime > 0 && cloudTime > localTime);

    if (cloudData.logs && cloudData.logs.length > 0) {
      const merged = mergeWorkoutLogs(latestLocal, cloudData.logs, isCloudNewer);
      setLogs(merged);
      saveStoredLogs(merged, isCloudNewer ? cloudData.updatedAt : latestLocalUpdatedAt || undefined);
    }
    if (cloudData.userProfile && isCloudNewer) {
      setUserProfile(cloudData.userProfile);
      saveUserProfile(cloudData.userProfile);
    }
  };

  // 1. Initial Load: Check for URL Cloud Config, load local logs, then silently sync with cloud
  useEffect(() => {
    checkAndApplyUrlSupabaseConfig();

    const initialLogs = getStoredLogs();
    setLogs(initialLogs);

    // Check if user has seen current version news popup
    const seenVersion = localStorage.getItem('styrke_seen_version');
    if (seenVersion !== APP_VERSION) {
      setIsWhatsNewOpen(true);
    }

    syncWithCloud().finally(() => {
      isFirstLoad.current = false;
    });
  }, []);

  const handleCloseWhatsNew = () => {
    localStorage.setItem('styrke_seen_version', APP_VERSION);
    setIsWhatsNewOpen(false);
  };

  // 2. Auto-sync on window focus / tab switch
  useEffect(() => {
    const handleFocus = () => {
      syncWithCloud();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') handleFocus();
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Save logs locally and automatically trigger background cloud upload
  const handleSaveLogs = (updatedLogs: WorkoutLog[]) => {
    setLogs(updatedLogs);
    persistAndSync(updatedLogs, userProfile);
  };

  // Save profile locally and trigger cloud save & optionally generate calendar schedule
  const handleSaveProfile = (
    newProfile: UserProfile,
    generatedPrograms?: Record<string, WorkoutProgram>,
    selectedDays?: number[],
    startDate?: string,
    scheduleOptions?: { weeks?: number; endDate?: string }
  ) => {
    setUserProfile(newProfile);
    saveUserProfile(newProfile);

    let updatedLogs = logs;
    if (selectedDays && selectedDays.length > 0 && startDate) {
      updatedLogs = generateAutoSchedule(selectedDays, startDate, logs, scheduleOptions);
      setLogs(updatedLogs);
      setActiveTab('calendar');
    }

    persistAndSync(updatedLogs, newProfile);
  };

  // Start a strength workout (Økt A or Økt B)
  const handleStartWorkout = (type: WorkoutType, date?: string, existingLog?: WorkoutLog) => {
    setActiveWorkoutType(type);
    setActiveLogToEdit(existingLog);
    setActiveTab('workout');
  };

  // Save completed/edited strength workout log
  const handleSaveWorkoutLog = (logToSave: WorkoutLog) => {
    const nonDemoLogs = logs.filter((l) => !l.id.startsWith('seed-') || l.id === logToSave.id);
    const existingIndex = nonDemoLogs.findIndex((l) => l.id === logToSave.id);
    let updated: WorkoutLog[] = [];

    if (existingIndex >= 0) {
      updated = [...nonDemoLogs];
      updated[existingIndex] = logToSave;
    } else {
      updated = [logToSave, ...nonDemoLogs];
    }

    handleSaveLogs(updated);

    // Auto-sync to MyStryde if user profile is connected
    if (logToSave.status === 'completed' && userProfile.myStrydeUsername && userProfile.autoSyncToMyStryde !== false) {
      const currentProgram = (logToSave.type in activePrograms)
        ? activePrograms[logToSave.type as 'okt-a' | 'okt-b' | 'fri-okt']?.title
        : undefined;
      syncWorkoutToMyStryde(logToSave, userProfile, currentProgram).then((res) => {
        if (res.success) {
          setMyStrydeToast(res.message);
          setTimeout(() => setMyStrydeToast(null), 4500);
        }
      });
    }
  };

  // Save run log
  const handleSaveRunLog = (runLog: WorkoutLog) => {
    const nonDemoLogs = logs.filter((l) => !l.id.startsWith('seed-') || l.id === runLog.id);
    const existingIndex = nonDemoLogs.findIndex((l) => l.id === runLog.id);
    let updated: WorkoutLog[] = [];

    if (existingIndex >= 0) {
      updated = [...nonDemoLogs];
      updated[existingIndex] = runLog;
    } else {
      updated = [runLog, ...nonDemoLogs];
    }

    handleSaveLogs(updated);

    // Auto-sync to MyStryde if user profile is connected
    if (runLog.status === 'completed' && userProfile.myStrydeUsername && userProfile.autoSyncToMyStryde !== false) {
      syncWorkoutToMyStryde(runLog, userProfile).then((res) => {
        if (res.success) {
          setMyStrydeToast(res.message);
          setTimeout(() => setMyStrydeToast(null), 4500);
        }
      });
    }
  };

  // Delete a workout log
  const handleDeleteLog = (id: string) => {
    const logToDelete = logs.find((l) => l.id === id);
    const updated = logs.filter((l) => l.id !== id);
    handleSaveLogs(updated);

    // If deleted workout was completed and MyStryde is connected, delete in MyStryde too
    if (logToDelete && logToDelete.status === 'completed' && userProfile.myStrydeUsername && userProfile.autoSyncToMyStryde !== false) {
      deleteWorkoutFromMyStryde(logToDelete, userProfile).then((res) => {
        if (res.success && res.message) {
          setMyStrydeToast(res.message);
          setTimeout(() => setMyStrydeToast(null), 4000);
        }
      });
    }
  };

  // Auto Schedule generation with custom selected days
  const handleGenerateAutoSchedule = (
    selectedDays: number[],
    startDate: string,
    scheduleOptions?: { weeks?: number; endDate?: string }
  ) => {
    const newLogs = generateAutoSchedule(selectedDays, startDate, logs, scheduleOptions);
    handleSaveLogs(newLogs);
    setActiveTab('calendar');
  };

  // Apply downloaded Cloud Sync data from modal
  const handleApplyCloudData = (payload: CloudSyncPayload) => {
    const nextProfile = payload.userProfile || userProfile;
    if (payload.userProfile) {
      setUserProfile(payload.userProfile);
      saveUserProfile(payload.userProfile);
    }
    if (payload.logs) {
      const currentLocal = getStoredLogs();
      // Always replace local uncompleted schedule with incoming cloud schedule
      const merged = mergeWorkoutLogs(currentLocal, payload.logs, true);
      setLogs(merged);
      saveStoredLogs(merged, payload.updatedAt);
      localStorage.removeItem(DIRTY_SYNC_KEY);
      autoSaveToCloud(merged, undefined, nextProfile, payload.updatedAt);
    }
    setActiveTab('calendar');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      
      {/* Top Header Navbar & Mobile Bottom Bar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        userProfile={userProfile}
        onQuickStart={(type) => handleStartWorkout(type, format(new Date(), 'yyyy-MM-dd'))}
        onOpenCloudSync={() => setIsCloudSyncOpen(true)}
        onOpenProfile={() => setIsProfileModalOpen(true)}
      />

      {/* Main View Area with padding for fixed bars */}
      <main className="flex-grow pt-20 pb-24 md:pb-12">

        {/* MyStryde Sync Toast Notification */}
        {myStrydeToast && (
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 max-w-md w-[92%] animate-bounce">
            <div className="bg-gradient-to-r from-cyan-600 to-blue-600 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center space-x-3 border border-cyan-400/30">
              <Zap className="w-5 h-5 text-yellow-300 shrink-0" />
              <div className="text-xs font-bold flex-grow">{myStrydeToast}</div>
              <button
                onClick={() => setMyStrydeToast(null)}
                className="text-cyan-200 hover:text-white text-xs font-bold"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Active Program Sub-Header Banner */}
        {userProfile && (
          <div className="bg-slate-900/90 border-b border-slate-800/90 px-4 py-2.5 mb-6 text-xs text-slate-300 shadow-md">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {logs.some((l) => l.id.startsWith('seed-')) ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40 text-[11px] flex items-center space-x-1 shrink-0">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>Demo-visning (fjernes når du oppretter din plan)</span>
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-400 font-bold border border-blue-500/30 text-[11px] flex items-center space-x-1 shrink-0">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Aktivt Program</span>
                  </span>
                )}
                <span className="font-extrabold text-slate-100 text-sm">
                  {userProfile.goal === 'lopere'
                    ? 'Styrke for Løpere'
                    : userProfile.goal === 'helse_styrke'
                    ? 'Helse & Hverdagsstyrke'
                    : userProfile.goal === 'muskelvekst'
                    ? 'Muskelvekst & Styrke'
                    : 'Vektnedgang & Puls'}
                </span>
                <span className="text-slate-400 text-xs">
                  • {userProfile.location === 'hjemme' ? '🏠 Hjemmegym' : userProfile.location === 'kombinasjon' ? '🔄 Kombinasjon' : '🏋️‍♂️ Treningssenter'}
                </span>
              </div>
              <button
                onClick={() => setIsProfileModalOpen(true)}
                className="text-blue-400 hover:text-blue-300 font-bold underline cursor-pointer text-xs ml-auto transition-colors"
              >
                {logs.some((l) => l.id.startsWith('seed-')) ? 'Opprett din treningsplan →' : 'Endre Profil / Generer Nytt'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'calendar' && (
          <CalendarView
            logs={logs}
            activePrograms={activePrograms}
            onStartWorkout={(type, date, existingLog) => handleStartWorkout(type, date, existingLog)}
            onLogRun={(date, existingLog) => setRunModalData({ date, existingLog })}
            onOpenAutoScheduler={() => setIsProfileModalOpen(true)}
            onDeleteLog={handleDeleteLog}
          />
        )}

        {activeTab === 'workout' && (
          <ActiveWorkoutView
            workoutType={activeWorkoutType}
            existingLog={activeLogToEdit}
            activePrograms={activePrograms}
            onSaveLog={handleSaveWorkoutLog}
            onCancel={() => setActiveTab('calendar')}
          />
        )}

        {activeTab === 'stats' && <StatsOverview logs={logs} />}

        {activeTab === 'guide' && (
          <ProgramGuideView
            activePrograms={activePrograms}
            userProfile={userProfile}
            onOpenProfile={() => setIsProfileModalOpen(true)}
          />
        )}
      </main>

      {/* Footer with App Version & Build Time */}
      <footer className="bg-slate-900/80 border-t border-slate-800/80 py-4 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>MyStrength Treningsapp • Tilpasset din profil</span>
          <button
            onClick={() => setIsWhatsNewOpen(true)}
            className="font-mono text-[11px] text-blue-400 hover:text-blue-300 bg-blue-950/60 hover:bg-blue-900/80 px-2.5 py-1 rounded-full border border-blue-800/40 transition-colors cursor-pointer flex items-center space-x-1"
            title="Klikk for å se nyheter i versjonen"
          >
            <span>Versjon {APP_VERSION} ({BUILD_TIME}) — Nyheter</span>
          </button>
        </div>
      </footer>

      {/* Profile Modal */}
      {isProfileModalOpen && (
        <ProfileModal
          currentProfile={userProfile}
          onSaveProfile={handleSaveProfile}
          onClose={() => setIsProfileModalOpen(false)}
        />
      )}

      {/* What's New Release Modal */}
      {isWhatsNewOpen && (
        <WhatsNewModal onClose={handleCloseWhatsNew} />
      )}

      {/* Run Logging Modal */}
      {runModalData && (
        <LogRunModal
          date={runModalData.date}
          existingLog={runModalData.existingLog}
          onSave={handleSaveRunLog}
          onClose={() => setRunModalData(null)}
        />
      )}

      {/* Auto Scheduler Modal */}
      {isAutoSchedulerOpen && (
        <AutoSchedulerModal
          onGenerate={handleGenerateAutoSchedule}
          onClose={() => setIsAutoSchedulerOpen(false)}
        />
      )}

      {/* Cloud Sync Modal */}
      {isCloudSyncOpen && (
        <CloudSyncModal
          logs={logs}
          userProfile={userProfile}
          onApplyCloudData={handleApplyCloudData}
          onClose={() => setIsCloudSyncOpen(false)}
        />
      )}

    </div>
  );
}

export default App;
