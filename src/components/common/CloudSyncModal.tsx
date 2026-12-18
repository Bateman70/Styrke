import React, { useState } from 'react';
import { X, Cloud, CloudUpload, CloudDownload, Copy, Check, CheckCircle2, AlertCircle, Key, FileJson, Database, Link, Sparkles, Share2, Link2, Loader2 } from 'lucide-react';
import {
  uploadToCloudDetails,
  downloadFromCloudDetails,
  CloudSyncPayload,
  getActiveSkyId,
  setActiveSkyId,
  getSupabaseConfig,
  setSupabaseConfig,
  getActiveSyncKey,
  setActiveSyncKey,
  getCloudflareWorkerUrl,
  setCloudflareWorkerUrl,
} from '../../utils/cloudSync';
import { WorkoutLog, UserScheduleConfig, UserProfile } from '../../types/workout';
import { getUserProfile, saveUserProfile } from '../../utils/storage';
import { testMyStrydeConnection } from '../../utils/myStrydeSync';

interface CloudSyncModalProps {
  logs: WorkoutLog[];
  scheduleConfig?: UserScheduleConfig;
  userProfile?: UserProfile;
  onApplyCloudData: (payload: CloudSyncPayload) => void;
  onClose: () => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  logs,
  scheduleConfig,
  userProfile,
  onApplyCloudData,
  onClose,
}) => {
  const [syncCode, setSyncCode] = useState<string>(() => getActiveSyncKey());
  const [skyIdInput, setSkyIdInput] = useState<string>(() => getActiveSkyId());
  const [showSupabase, setShowSupabase] = useState(false);
  
  const [supabaseUrl, setSupabaseUrl] = useState(() => getSupabaseConfig()?.url || '');
  const [supabaseKey, setSupabaseKey] = useState(() => getSupabaseConfig()?.anonKey || '');
  const [cfWorkerUrl, setCfWorkerUrl] = useState(() => getCloudflareWorkerUrl());

  const activeProfile = userProfile || getUserProfile();
  const [myStrydeName, setMyStrydeName] = useState(() => activeProfile.myStrydeUsername || '');
  const [isTestingStryde, setIsTestingStryde] = useState(false);
  const [strydeStatus, setStrydeStatus] = useState<{ success: boolean; message: string } | null>(() => {
    if (activeProfile.myStrydeUsername) {
      return { success: true, message: `Koblet til MyStryde som ${activeProfile.myStrydeUsername}` };
    }
    return null;
  });

  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedSkyId, setCopiedSkyId] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedMagicLink, setCopiedMagicLink] = useState(false);

  const activeSkyId = getActiveSkyId();
  const currentSupabase = getSupabaseConfig();
  const currentCfWorker = getCloudflareWorkerUrl();

  const handleCopySkyId = () => {
    if (activeSkyId) {
      navigator.clipboard.writeText(activeSkyId);
      setCopiedSkyId(true);
      setTimeout(() => setCopiedSkyId(false), 2500);
    }
  };

  const handleSaveCloudflare = () => {
    setCloudflareWorkerUrl(cfWorkerUrl);
    setStatusMsg({
      type: 'success',
      text: cfWorkerUrl.trim()
        ? 'Cloudflare Worker-URL lagret! Synkronisering bruker nå Cloudflare D1.'
        : 'Cloudflare Worker-URL fjernet.',
    });
  };

  const handleCopyMagicLink = () => {
    const baseUrl = window.location.origin || 'https://styrke.onrender.com';
    const targetCf = cfWorkerUrl.trim() || currentCfWorker;
    if (targetCf) {
      const magicUrl = `${baseUrl}/?cf_url=${encodeURIComponent(targetCf)}`;
      navigator.clipboard.writeText(magicUrl);
      setCopiedMagicLink(true);
      setTimeout(() => setCopiedMagicLink(false), 2500);
      return;
    }
    const targetUrl = supabaseUrl.trim() || currentSupabase?.url || '';
    const targetKey = supabaseKey.trim() || currentSupabase?.anonKey || '';
    if (targetUrl && targetKey) {
      const magicUrl = `${baseUrl}/?sb_url=${encodeURIComponent(targetUrl)}&sb_key=${encodeURIComponent(targetKey)}`;
      navigator.clipboard.writeText(magicUrl);
      setCopiedMagicLink(true);
      setTimeout(() => setCopiedMagicLink(false), 2500);
    } else {
      setStatusMsg({ type: 'error', text: 'Legg inn Cloudflare Worker URL eller Supabase URL og Anon Key først.' });
    }
  };

  const handleConnectSkyId = () => {
    if (!skyIdInput.trim()) {
      setStatusMsg({ type: 'error', text: 'Vennligst lim inn en gyldig Sky-ID.' });
      return;
    }
    setActiveSkyId(skyIdInput.trim());
    setStatusMsg({
      type: 'success',
      text: 'Sky-ID er koblet til! Trykk "2. Hent fra skyen" for å hente alle dataene dine.',
    });
  };

  const handleConnectMyStryde = async () => {
    const clean = myStrydeName.trim();
    if (!clean) {
      setStrydeStatus({ success: false, message: 'Skriv inn ditt MyStryde fornavn eller PIN først.' });
      return;
    }
    setIsTestingStryde(true);
    setStrydeStatus(null);
    const result = await testMyStrydeConnection(clean);
    setIsTestingStryde(false);
    setStrydeStatus(result);

    if (result.success) {
      const updatedProfile: UserProfile = {
        ...activeProfile,
        myStrydeUsername: clean,
        autoSyncToMyStryde: true,
      };
      saveUserProfile(updatedProfile);
      onApplyCloudData({
        syncCode: getActiveSyncKey(),
        updatedAt: new Date().toISOString(),
        logs,
        scheduleConfig,
        userProfile: updatedProfile,
      });
    }
  };

  const handleDisconnectMyStryde = () => {
    setMyStrydeName('');
    setStrydeStatus({ success: true, message: 'Frakoblet fra MyStryde.' });
    const updatedProfile: UserProfile = {
      ...activeProfile,
      myStrydeUsername: undefined,
      autoSyncToMyStryde: false,
    };
    saveUserProfile(updatedProfile);
    onApplyCloudData({
      syncCode: getActiveSyncKey(),
      updatedAt: new Date().toISOString(),
      logs,
      scheduleConfig,
      userProfile: updatedProfile,
    });
  };

  const handleSaveSupabase = () => {
    if (!supabaseUrl.trim() || !supabaseKey.trim()) {
      setSupabaseConfig('', '');
      setStatusMsg({ type: 'success', text: 'Supabase-innstillinger er tilbakestilt.' });
    } else {
      setSupabaseConfig(supabaseUrl, supabaseKey);
      setStatusMsg({ type: 'success', text: 'Supabase-innstillinger lagret! Appen vil nå bruke din egen Supabase DB.' });
    }
  };

  const handleUpload = async () => {
    if (!syncCode.trim()) {
      setStatusMsg({ type: 'error', text: 'Vennligst skriv inn en synkroniseringskode.' });
      return;
    }
    setLoading(true);
    setStatusMsg(null);

    setActiveSyncKey(syncCode);
    const profileToUpload = userProfile || getUserProfile();
    const result = await uploadToCloudDetails(syncCode, logs, scheduleConfig, profileToUpload);
    setLoading(false);

    if (result.success) {
      const newSkyId = getActiveSkyId();
      setSkyIdInput(newSkyId);
      setStatusMsg({
        type: 'success',
        text: result.message,
      });
    } else {
      setStatusMsg({
        type: 'error',
        text: result.message,
      });
    }
  };

  const handleDownload = async () => {
    if (!syncCode.trim()) {
      setStatusMsg({ type: 'error', text: 'Vennligst skriv inn synkroniseringskoden.' });
      return;
    }
    setLoading(true);
    setStatusMsg(null);

    setActiveSyncKey(syncCode);
    const result = await downloadFromCloudDetails(syncCode);
    setLoading(false);

    if (result.success && result.payload && Array.isArray(result.payload.logs)) {
      onApplyCloudData(result.payload);
      setStatusMsg({
        type: 'success',
        text: result.message,
      });
    } else {
      setStatusMsg({
        type: 'error',
        text: result.message,
      });
    }
  };

  const handleExportJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(logs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `styrke_backup_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const sqlSnippet = `create table public.workout_sync (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz default now()
);
alter table public.workout_sync enable row level security;
create policy "Allow public access" on public.workout_sync for all using (true) with check (true);`;

  const handleCopySql = () => {
    navigator.clipboard.writeText(sqlSnippet);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn cursor-pointer"
    >
      <div 
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col cursor-default"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/50">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-100">Sky-Synkronisering</h3>
              <p className="text-xs text-slate-400">Mobil (iPhone/Pixel) & PC Toveissynk</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 space-y-6 overflow-y-auto flex-grow">
          
          {/* Supabase Active Notification */}
          {currentSupabase && (
            <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-800/80 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-xs font-bold text-emerald-400">
                  <Database className="w-4 h-4" />
                  <span>Din Supabase-database er aktiv! 🟢</span>
                </div>

                <button
                  type="button"
                  onClick={handleCopyMagicLink}
                  className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{copiedMagicLink ? 'Lenke kopiert!' : 'Kopier hurtiglenke til Pixel'}</span>
                </button>
              </div>
              <p className="text-[11px] text-emerald-200/90 leading-relaxed">
                For å koble til Pixel-mobilen: Lim inn Supabase URL/Anon Key på Pixel, eller del hurtiglenken til Pixel-en!
              </p>
            </div>
          )}

          {/* Sync Code Field */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
              Synkroniseringsnavn / Kode
            </label>
            <div className="relative">
              <input
                type="text"
                value={syncCode}
                onChange={(e) => setSyncCode(e.target.value)}
                placeholder="f.eks. styrke55"
                className="w-full px-4 py-2.5 pl-10 bg-slate-950 border border-slate-800 rounded-xl text-slate-100 font-mono font-bold text-sm focus:outline-none focus:border-blue-500 transition-colors uppercase tracking-wider"
              />
              <Key className="w-4 h-4 text-slate-500 absolute left-3 top-3" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">
              Bruk samme kode (f.eks. <strong>styrke55</strong>) på både iPhone, Pixel og PC.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={handleUpload}
              disabled={loading}
              className="p-4 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-bold text-xs transition-all shadow-md shadow-blue-600/20 flex flex-col items-center justify-center space-y-2 disabled:opacity-50"
            >
              <CloudUpload className="w-6 h-6" />
              <span>1. Last opp til skyen</span>
            </button>

            <button
              onClick={handleDownload}
              disabled={loading}
              className="p-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs border border-slate-700 transition-all flex flex-col items-center justify-center space-y-2 disabled:opacity-50"
            >
              <CloudDownload className="w-6 h-6 text-cyan-400" />
              <span>2. Hent fra skyen (på Pixel/PC)</span>
            </button>
          </div>

          {/* Status Message Alert with Exact Error Info */}
          {statusMsg && (
            <div
              className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start space-x-2.5 ${
                statusMsg.type === 'success'
                  ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                  : 'bg-rose-950/40 border-rose-800 text-rose-300'
              }`}
            >
              {statusMsg.type === 'success' ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          {/* MyStryde Cross-App Auto Sync Card */}
          <div className="p-4 bg-slate-950/90 border border-cyan-900/40 rounded-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-cyan-400">
                <Link2 className="w-4 h-4" />
                <span className="text-xs font-bold uppercase tracking-wider">MyStryde-synkronisering</span>
              </div>
              {activeProfile.myStrydeUsername && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30">
                  Tilkoblet
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Fullførte styrke- og løpeøkter overføres automatisk til <strong className="text-slate-200">app.mystryde.no</strong> for logg og poeng på ledertavlen.
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={myStrydeName}
                onChange={(e) => {
                  setMyStrydeName(e.target.value);
                  setStrydeStatus(null);
                }}
                placeholder="Ditt MyStryde fornavn (f.eks. Jostein)"
                className="flex-grow px-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-slate-100 text-xs font-bold focus:outline-none focus:border-cyan-500 transition-colors"
              />
              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={handleConnectMyStryde}
                  disabled={isTestingStryde || !myStrydeName.trim()}
                  className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center space-x-1.5 shrink-0 shadow-md cursor-pointer"
                >
                  {isTestingStryde ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Kobler til...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Koble til</span>
                    </>
                  )}
                </button>
                {activeProfile.myStrydeUsername && (
                  <button
                    type="button"
                    onClick={handleDisconnectMyStryde}
                    className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    title="Koble fra MyStryde"
                  >
                    Koble fra
                  </button>
                )}
              </div>
            </div>

            {strydeStatus && (
              <div
                className={`text-xs p-2.5 rounded-xl border flex items-center space-x-2 ${
                  strydeStatus.success
                    ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                }`}
              >
                {strydeStatus.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span className="font-semibold">{strydeStatus.message}</span>
              </div>
            )}
          </div>

          {/* Optional Cloudflare Worker / Supabase DB Config Toggle */}
          <div className="pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowSupabase(!showSupabase)}
              className="flex items-center space-x-2 text-xs font-semibold text-slate-400 hover:text-slate-200 transition-colors"
            >
              <Database className="w-4 h-4 text-emerald-400" />
              <span>
                Avansert: Skytjener ({currentCfWorker ? '🟠 Cloudflare D1 Aktiv' : currentSupabase ? '🟢 Supabase Aktiv' : 'Valgfritt'})
              </span>
            </button>

            {showSupabase && (
              <div className="mt-3 p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 animate-fadeIn">
                <div className="space-y-2 pb-3 border-b border-slate-800">
                  <p className="text-[11px] text-slate-300 font-semibold">
                    Cloudflare Worker + D1 (Anbefalt, gratis)
                  </p>
                  <label className="block text-[10px] font-semibold text-slate-400">Cloudflare Worker URL</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={cfWorkerUrl}
                      onChange={(e) => setCfWorkerUrl(e.target.value)}
                      placeholder="https://mystrength-sync.ditt-navn.workers.dev"
                      className="flex-grow px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={handleSaveCloudflare}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs transition-colors shrink-0"
                    >
                      Lagre CF
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400">
                  Alternativt: Dersom du bruker Supabase, opprett tabellen <code>workout_sync</code> og legg inn URL og Anon Key her:
                </p>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Supabase URL</label>
                  <input
                    type="text"
                    value={supabaseUrl}
                    onChange={(e) => setSupabaseUrl(e.target.value)}
                    placeholder="https://xyz.supabase.co"
                    className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono text-slate-200"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 mb-1">Supabase Anon Key</label>
                  <input
                    type="password"
                    value={supabaseKey}
                    onChange={(e) => setSupabaseKey(e.target.value)}
                    placeholder="eyJhbGciOi..."
                    className="w-full px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono text-slate-200"
                  />
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2">
                  <div className="flex items-center space-x-3">
                    <button
                      type="button"
                      onClick={handleCopySql}
                      className="inline-flex items-center space-x-1 text-[11px] text-cyan-400 hover:underline"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{copiedSql ? 'SQL Kopiert!' : 'Kopier SQL'}</span>
                    </button>

                    {(supabaseUrl.trim() || currentSupabase) && (
                      <button
                        type="button"
                        onClick={handleCopyMagicLink}
                        className="inline-flex items-center space-x-1 text-[11px] text-emerald-400 hover:underline font-bold"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>{copiedMagicLink ? 'Lenke kopiert!' : 'Kopier hurtiglenke til Pixel'}</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveSupabase}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors shrink-0"
                  >
                    Lagre Supabase
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Backup file export */}
          <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>Lokal Fil-sikkerhetskopi (Offline):</span>
            <button
              onClick={handleExportJSON}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 font-medium transition-colors"
            >
              <FileJson className="w-3.5 h-3.5 text-amber-400" />
              <span>Eksporter fil</span>
            </button>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-900/80 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
          >
            Lukk
          </button>
        </div>
      </div>
    </div>
  );
};
