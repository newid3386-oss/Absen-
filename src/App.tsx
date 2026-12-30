import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  LogOut,
  Megaphone,
  Moon,
  RefreshCw,
  School,
  Shield,
  Sun,
  User as UserIcon,
  UserCheck,
  UserX,
  XCircle
} from 'lucide-react';
import { auth, getSheetsAccessToken, googleSignInWithSheets, logoutFirebase } from './firebase';
import {
  Absensi,
  AuditLog,
  DEFAULT_SCHOOL_CONFIG,
  HariLibur,
  Pegawai,
  Pengajuan,
  Pengumuman,
  SchoolConfig,
  UserPrivateInfo,
  UserProfile
} from './types';
import {
  buildDailyTrends,
  buildTodayMonitoring,
  buildUnitStats,
  computeLeaveQuotaSummary,
  evaluateCheckInStatus,
  formatRoleLabel,
  getDecisionNotificationKey,
  getEffectiveDaySchedule,
  getLocalDateAndTime,
  getUnseenLeaveDecisions,
  isManagementRole,
  normalizeDailySchedule
} from './utils/attendance';
import { isFirestoreQuotaError } from './utils/sheets';
import {
  flushFailoverQueue,
  getStoredSpreadsheetId,
  readFailoverQueue
} from './services/failoverQueue';
import {
  ensureUserProfile,
  fetchAllAppData,
  fetchSchoolConfig,
  seedInitialSchoolData
} from './services/firestoreService';
import AttendanceTab from './components/AttendanceTab';
import LeaveRequestTab from './components/LeaveRequestTab';
import PersonalProfileTab from './components/PersonalProfileTab';
import AdminPanel, { AdminSubTab } from './components/AdminPanel';
import PWAInstallButton from './components/PWAInstallButton';
import OfflineIndicator from './components/OfflineIndicator';
import { DailyAttendanceChart, UnitComparisonChart } from './components/AnalyticsCharts';

type ActiveTab = 'home' | 'absen' | 'request' | 'profile' | 'admin';

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(
    () => localStorage.getItem('absensi_dark') === 'true'
  );
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [adminInitialTab, setAdminInitialTab] = useState<AdminSubTab | undefined>(undefined);
  const [seenDecisionKeys, setSeenDecisionKeys] = useState<string[]>([]);
  const [quotaLimitHit, setQuotaLimitHit] = useState(false);
  const [failoverCount, setFailoverCount] = useState<number>(() => readFailoverQueue().length);
  const [autoSyncingQueue, setAutoSyncingQueue] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(
    null
  );

  const [config, setConfig] = useState<SchoolConfig>(DEFAULT_SCHOOL_CONFIG);
  const [absensi, setAbsensi] = useState<Absensi[]>([]);
  const [pengajuan, setPengajuan] = useState<Pengajuan[]>([]);
  const [pegawai, setPegawai] = useState<Pegawai[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [libur, setLibur] = useState<HariLibur[]>([]);
  const [pengumuman, setPengumuman] = useState<Pengumuman[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const showToast = useCallback(
    (text: string, type: 'success' | 'error' | 'info' = 'success') => {
      setToast({ text, type });
      window.setTimeout(() => setToast(null), 4500);
    },
    []
  );

  useEffect(() => {
    localStorage.setItem('absensi_dark', String(darkMode));
  }, [darkMode]);

  useEffect(() => {
    if (!profile?.uid) {
      setSeenDecisionKeys([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`absensi_seen_decisions_${profile.uid}`);
      const parsed = raw ? JSON.parse(raw) : [];
      setSeenDecisionKeys(Array.isArray(parsed) ? parsed.filter(v => typeof v === 'string') : []);
    } catch {
      setSeenDecisionKeys([]);
    }
  }, [profile?.uid]);

  const refreshFailoverCount = useCallback(() => {
    setFailoverCount(readFailoverQueue().length);
  }, []);

  const tryAutoFlushFailoverQueue = useCallback(
    async (activeCfg?: SchoolConfig) => {
      const pending = readFailoverQueue();
      const token = getSheetsAccessToken();
      const spreadsheetId = activeCfg?.sheetsSpreadsheetId || getStoredSpreadsheetId();
      if (pending.length === 0 || !token || !spreadsheetId) return;

      setAutoSyncingQueue(true);
      try {
        const result = await flushFailoverQueue(token, spreadsheetId);
        setFailoverCount(result.remaining.length);
        if (result.sent > 0) {
          showToast(
            `${result.sent} data antrian failover berhasil disinkronkan otomatis ke Google Sheets.`,
            'success'
          );
        }
      } catch (err) {
        console.warn('Auto-flush failover queue failed:', err);
      } finally {
        setAutoSyncingQueue(false);
      }
    },
    [showToast]
  );

  const loadWorkspaceData = useCallback(
    async (activeProfile: UserProfile) => {
      setLoadingData(true);
      try {
        await seedInitialSchoolData(activeProfile);
        const [cfg, data] = await Promise.all([
          fetchSchoolConfig(),
          fetchAllAppData(activeProfile)
        ]);
        setConfig(cfg);
        setAbsensi(data.absensi);
        setPengajuan(data.pengajuan);
        setPegawai(data.pegawai);
        setUsers(data.users);
        setLibur(data.libur);
        setPengumuman(data.pengumuman);
        setAuditLogs(data.auditLogs);
        setQuotaLimitHit(false);
        // Firestore is healthy again -> automatically flush any queued failover records
        await tryAutoFlushFailoverQueue(cfg);
      } catch (error) {
        if (isFirestoreQuotaError(error)) {
          setQuotaLimitHit(true);
          showToast(
            'Batas kuota Firestore tercapai. Data baru akan otomatis dialihkan ke Google Sheets atau antrian lokal.',
            'info'
          );
        } else {
          showToast(
            error instanceof Error ? error.message : 'Gagal memuat data dari database.',
            'error'
          );
        }
      } finally {
        refreshFailoverCount();
        setLoadingData(false);
      }
    },
    [refreshFailoverCount, showToast, tryAutoFlushFailoverQueue]
  );

  useEffect(() => {
    const handleOnline = () => {
      void tryAutoFlushFailoverQueue(config);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [config, tryAutoFlushFailoverQueue]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async user => {
      setFirebaseUser(user);
      if (user) {
        try {
          const { profile: userProfile, privateInfo: userPrivate } = await ensureUserProfile(user);
          setProfile(userProfile);
          setPrivateInfo(userPrivate);
          await loadWorkspaceData(userProfile);
        } catch (error) {
          showToast(
            error instanceof Error ? error.message : 'Gagal menyiapkan profil akun.',
            'error'
          );
        }
      } else {
        setProfile(null);
        setPrivateInfo(null);
        setAbsensi([]);
        setPengajuan([]);
        setPegawai([]);
        setUsers([]);
        setLibur([]);
        setPengumuman([]);
        setAuditLogs([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadWorkspaceData, showToast]);

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    try {
      const { accessToken } = await googleSignInWithSheets();
      showToast(
        accessToken
          ? 'Berhasil masuk & izin cadangan Google Sheets aktif.'
          : 'Berhasil masuk ke Smart Absensi.',
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Gagal masuk dengan Google.',
        'error'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await logoutFirebase();
    setActiveTab('home');
    setAdminInitialTab(undefined);
    showToast('Anda telah keluar dari aplikasi.', 'info');
  };

  const todayInfo = useMemo(
    () => getLocalDateAndTime(new Date(), config.timezone),
    [config.timezone]
  );
  const todaySchedule = useMemo(
    () => getEffectiveDaySchedule(config, new Date()),
    [config]
  );
  const liveEval = useMemo(
    () =>
      evaluateCheckInStatus(
        new Date(),
        todaySchedule.jamMasuk,
        todaySchedule.toleransiMenit,
        config.timezone
      ),
    [todaySchedule.jamMasuk, todaySchedule.toleransiMenit, config.timezone]
  );

  const myAbsensi = useMemo(
    () => (profile ? absensi.filter(a => a.userId === profile.uid) : []),
    [absensi, profile]
  );
  const myToday = useMemo(
    () => myAbsensi.filter(a => a.tanggal === todayInfo.tanggal),
    [myAbsensi, todayInfo.tanggal]
  );
  const myMasuk = myToday.find(a => a.jenis === 'MASUK') || null;
  const myPulang = myToday.find(a => a.jenis === 'PULANG') || null;

  const leaveQuota = useMemo(
    () =>
      profile
        ? computeLeaveQuotaSummary({
            pengajuanList: pengajuan,
            userId: profile.uid,
            year: todayInfo.tanggal.slice(0, 4),
            kuotaTahunan: config.kuotaCutiTahunan,
            liburList: libur,
            dailySchedule: normalizeDailySchedule(config.dailySchedule, config)
          })
        : {
            year: todayInfo.tanggal.slice(0, 4),
            kuotaTahunan: config.kuotaCutiTahunan,
            cutiTerpakaiHari: 0,
            cutiMenungguHari: 0,
            sisaCutiHari: config.kuotaCutiTahunan,
            izinSakitLainCount: 0
          },
    [pengajuan, profile, todayInfo.tanggal, config, libur]
  );
  const myTotalMasuk = useMemo(
    () => myAbsensi.filter(a => a.jenis === 'MASUK').length,
    [myAbsensi]
  );
  const myLateCount = useMemo(
    () => myAbsensi.filter(a => a.jenis === 'MASUK' && a.statusKehadiran === 'TERLAMBAT').length,
    [myAbsensi]
  );

  const dailyTrends = useMemo(
    () => buildDailyTrends(absensi, pengajuan, 7, new Date(), config.timezone),
    [absensi, pengajuan, config.timezone]
  );
  const unitStats = useMemo(
    () => buildUnitStats(pegawai, absensi, todayInfo.tanggal),
    [pegawai, absensi, todayInfo.tanggal]
  );

  const isManagement = isManagementRole(profile?.role);

  const pendingApprovalCount = useMemo(
    () => pengajuan.filter(p => p.status === 'MENUNGGU').length,
    [pengajuan]
  );

  const unseenDecisions = useMemo(
    () => (profile ? getUnseenLeaveDecisions(pengajuan, profile.uid, seenDecisionKeys) : []),
    [pengajuan, profile, seenDecisionKeys]
  );

  const todayMonitoring = useMemo(
    () =>
      isManagement
        ? buildTodayMonitoring(pegawai, absensi, pengajuan, todayInfo.tanggal)
        : null,
    [isManagement, pegawai, absensi, pengajuan, todayInfo.tanggal]
  );

  const handleDismissDecisions = useCallback(
    (ids?: string[]) => {
      if (!profile?.uid) return;
      const targets = ids
        ? unseenDecisions.filter(r => ids.includes(r.pengajuanId))
        : unseenDecisions;
      if (targets.length === 0) return;
      const next = Array.from(
        new Set([...seenDecisionKeys, ...targets.map(getDecisionNotificationKey)])
      );
      setSeenDecisionKeys(next);
      try {
        localStorage.setItem(`absensi_seen_decisions_${profile.uid}`, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    },
    [profile?.uid, seenDecisionKeys, unseenDecisions]
  );

  const cardClass = darkMode
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  if (!authReady) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center ${
          darkMode ? 'bg-slate-950 text-slate-200' : 'bg-slate-50 text-slate-700'
        }`}
      >
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-semibold">Menyiapkan Smart Absensi...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center p-4 transition-colors ${
          darkMode
            ? 'bg-slate-950 text-slate-100'
            : 'bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 text-slate-900'
        }`}
      >
        <div
          className={`max-w-md w-full rounded-3xl p-8 border shadow-2xl space-y-6 ${
            darkMode
              ? 'bg-slate-900 border-slate-800 text-slate-100'
              : 'bg-white border-emerald-100 text-slate-900'
          }`}
        >
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setDarkMode(d => !d)}
              aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              className={`p-2 rounded-xl border transition ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-amber-400 hover:bg-slate-700'
                  : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="text-center space-y-2">
            <div className="w-16 h-16 bg-emerald-700 rounded-2xl mx-auto flex items-center justify-center text-white shadow-lg">
              <School className="w-9 h-9" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">Smart Absensi</h1>
            <p className="text-sm font-bold text-emerald-600">SD Negeri Tangerang 6</p>
            <p className={`text-xs ${muted}`}>
              Kehadiran berbasis GPS geofencing, verifikasi keterlambatan otomatis, dan penyimpanan cloud permanen.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={signingIn}
            className="w-full py-3.5 px-5 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 border border-slate-300 font-bold rounded-2xl shadow-md transition flex items-center justify-center gap-3"
          >
            {signingIn ? (
              <span className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
            ) : (
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            )}
            <span>{signingIn ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
          </button>

          <div
            className={`rounded-2xl p-4 border text-xs space-y-2 ${
              darkMode
                ? 'bg-slate-800/60 border-slate-700 text-slate-300'
                : 'bg-emerald-50/70 border-emerald-100 text-emerald-950'
            }`}
          >
            <p className="font-bold">Fitur Utama Sistem:</p>
            <ul className="space-y-1 opacity-90">
              <li>• Penyimpanan Firestore + cadangan failover Google Sheets</li>
              <li>• Verifikasi tepat waktu & hitung menit keterlambatan otomatis</li>
              <li>• Grafik analitik interaktif & ekspor Excel (.xlsx) serta PDF resmi</li>
            </ul>
          </div>

          <PWAInstallButton variant="card" />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors ${
        darkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Header */}
      <header
        className={`sticky top-0 z-40 border-b shadow-sm ${
          darkMode ? 'bg-slate-900 border-slate-800' : 'bg-emerald-950 border-emerald-900 text-white'
        }`}
      >
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center text-white shrink-0 shadow">
              <School className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-extrabold text-base sm:text-lg leading-tight truncate">
                Smart Absensi
              </h1>
              <p className={`text-xs truncate ${darkMode ? 'text-emerald-400' : 'text-emerald-200'}`}>
                {config.schoolName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex">
              <PWAInstallButton variant="header" />
            </div>
            <button
              type="button"
              onClick={() => loadWorkspaceData(profile)}
              aria-label="Muat ulang data"
              className={`p-2 rounded-xl transition ${
                darkMode ? 'bg-slate-800 hover:bg-slate-700 text-slate-200' : 'bg-emerald-900 hover:bg-emerald-800 text-emerald-100'
              }`}
            >
              <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setDarkMode(d => !d)}
              aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              className={`p-2 rounded-xl transition ${
                darkMode ? 'bg-slate-800 hover:bg-slate-700 text-amber-400' : 'bg-emerald-900 hover:bg-emerald-800 text-amber-300'
              }`}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <div className="hidden sm:block text-right px-1">
              <p className="font-bold text-xs leading-tight">{profile.nama}</p>
              <span
                className={`text-[11px] font-semibold ${
                  darkMode ? 'text-emerald-400' : 'text-emerald-200'
                }`}
              >
                {formatRoleLabel(profile.role)}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                darkMode ? 'bg-slate-800 text-red-400 hover:bg-slate-700' : 'bg-emerald-900 text-emerald-100 hover:bg-emerald-800'
              }`}
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Primary Navigation (Desktop / Tablet) */}
      <nav
        className={`hidden sm:block sticky top-[65px] z-30 border-b ${
          darkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="max-w-6xl mx-auto px-4 py-2 flex gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap transition ${
              activeTab === 'home'
                ? 'bg-emerald-700 text-white shadow'
                : darkMode
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Calendar className="w-4 h-4" /> Beranda
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('absen')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap transition ${
              activeTab === 'absen'
                ? 'bg-emerald-700 text-white shadow'
                : darkMode
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <UserCheck className="w-4 h-4" /> Catat Absen
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('request')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap transition ${
              activeTab === 'request'
                ? 'bg-emerald-700 text-white shadow'
                : darkMode
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-4 h-4" /> Pengajuan Cuti/Izin
            {unseenDecisions.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                  activeTab === 'request'
                    ? 'bg-white text-emerald-800'
                    : 'bg-sky-600 text-white'
                }`}
              >
                {unseenDecisions.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap transition ${
              activeTab === 'profile'
                ? 'bg-emerald-700 text-white shadow'
                : darkMode
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <UserIcon className="w-4 h-4" /> Kalender & Profil
          </button>
          {isManagement && (
            <button
              type="button"
              onClick={() => {
                setAdminInitialTab(undefined);
                setActiveTab('admin');
              }}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap transition ${
                activeTab === 'admin'
                  ? 'bg-emerald-700 text-white shadow'
                  : darkMode
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Shield className="w-4 h-4" /> Panel Pimpinan & Ekspor
              {pendingApprovalCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                    activeTab === 'admin'
                      ? 'bg-white text-emerald-800'
                      : 'bg-amber-500 text-white'
                  }`}
                >
                  {pendingApprovalCount}
                </span>
              )}
            </button>
          )}
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 py-6 pb-24 sm:pb-6 flex-1 w-full space-y-6">
        <div className="sm:hidden">
          <PWAInstallButton variant="card" />
        </div>
        {(quotaLimitHit || failoverCount > 0) && (
          <div
            className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              darkMode
                ? 'bg-amber-950/40 border-amber-700 text-amber-200'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs space-y-0.5">
                <p className="font-extrabold">
                  {autoSyncingQueue
                    ? 'Menyinkronkan Antrian Failover secara Otomatis...'
                    : quotaLimitHit
                      ? 'Mode Failover Google Sheets Aktif (Batas Kuota Firestore Tercapai)'
                      : `${failoverCount} Data Tersimpan di Antrian Failover Lokal`}
                </p>
                <p className="opacity-90">
                  {autoSyncingQueue
                    ? 'Sedang mengirim data antrian lokal ke Google Sheets Anda.'
                    : quotaLimitHit
                      ? 'Data absensi dan pengajuan baru tetap aman dialihkan ke Google Sheets (atau antrian lokal).'
                      : 'Antrian akan disinkronkan otomatis saat izin Google Sheets aktif atau kuota pulih.'}
                </p>
              </div>
            </div>
            {isManagement && (
              <button
                type="button"
                onClick={() => {
                  setAdminInitialTab('sheets');
                  setActiveTab('admin');
                }}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold whitespace-nowrap shrink-0"
              >
                Kelola Google Sheets
              </button>
            )}
          </div>
        )}

        {activeTab === 'home' && (
          <div className="space-y-6">
            {unseenDecisions.length > 0 && (
              <div
                className={`rounded-3xl p-5 border shadow-sm space-y-3 ${
                  darkMode
                    ? 'bg-slate-900 border-sky-700 text-slate-100'
                    : 'bg-sky-50 border-sky-200 text-sky-950'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-sky-600" />
                    <h2 className="font-extrabold text-sm">
                      Pembaruan Keputusan Pengajuan Anda ({unseenDecisions.length})
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab('request')}
                      className="text-xs font-bold text-emerald-700 hover:underline"
                    >
                      Lihat Riwayat
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissDecisions()}
                      className="text-xs font-bold opacity-75 hover:opacity-100"
                    >
                      Tandai Dibaca
                    </button>
                  </div>
                </div>
                <div className="space-y-2">
                  {unseenDecisions.slice(0, 3).map(req => {
                    const approved = req.status === 'DISETUJUI';
                    return (
                      <div
                        key={req.pengajuanId}
                        className={`p-3 rounded-2xl border flex items-start gap-2.5 text-xs ${
                          approved
                            ? darkMode
                              ? 'bg-emerald-950/40 border-emerald-800 text-emerald-100'
                              : 'bg-white border-emerald-200 text-emerald-950'
                            : darkMode
                              ? 'bg-red-950/40 border-red-800 text-red-100'
                              : 'bg-white border-red-200 text-red-950'
                        }`}
                      >
                        {approved ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-bold">
                            {req.jenis} ({req.tanggalMulai} s.d. {req.tanggalSelesai}) —{' '}
                            {approved ? 'DISETUJUI' : 'DITOLAK'}
                          </p>
                          <p className="opacity-85">
                            Oleh {req.diprosesOleh || 'Pimpinan Sekolah'}
                            {req.catatanAdmin ? `: "${req.catatanAdmin}"` : ''}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!myMasuk && todaySchedule.aktif && (
              <div className="bg-gradient-to-r from-amber-500 to-orange-600 rounded-3xl p-5 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-white/20 rounded-2xl shrink-0">
                    <Bell className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-extrabold text-sm sm:text-base">
                      Pengingat Absensi Masuk ({todaySchedule.dayLabel})
                    </h2>
                    <p className="text-xs text-amber-50">
                      Jadwal {todaySchedule.jamMasuk}–{todaySchedule.jamPulang} WIB (batas tepat waktu{' '}
                      {liveEval.batasWaktu}). Anda belum absen masuk hari ini.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('absen')}
                  className="px-4 py-2.5 bg-white text-amber-900 font-bold text-xs rounded-xl shadow whitespace-nowrap hover:bg-amber-50 transition"
                >
                  Absen Sekarang
                </button>
              </div>
            )}

            {/* Hero Summary */}
            <div className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 rounded-3xl p-6 text-white shadow-xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
                    {todaySchedule.dayLabel}, {todayInfo.tanggal} •{' '}
                    {todaySchedule.aktif
                      ? `Jam ${todaySchedule.jamMasuk}–${todaySchedule.jamPulang} (Toleransi ${todaySchedule.toleransiMenit} mnt)`
                      : 'Hari Non-Aktif / Libur Rutin'}
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-extrabold mt-1">
                    Selamat datang, {profile.nama}
                  </h2>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-white/15 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Batas Tepat Waktu {liveEval.batasWaktu}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white/12 backdrop-blur-sm rounded-2xl p-4 border border-white/15 space-y-1">
                  <p className="text-xs uppercase font-semibold text-emerald-200">Absen Masuk</p>
                  {myMasuk ? (
                    <>
                      <p className="text-xl font-bold flex items-center gap-2">
                        <CheckCircle2 className="w-5 h-5 text-emerald-300" />
                        {myMasuk.waktuLokal} WIB
                      </p>
                      <p className="text-xs font-semibold text-emerald-100">
                        Status:{' '}
                        {myMasuk.statusKehadiran === 'TERLAMBAT'
                          ? `Terlambat ${myMasuk.terlambatMenit} menit`
                          : 'Tepat Waktu'}{' '}
                        • Jarak {myMasuk.jarakM} m
                      </p>
                    </>
                  ) : (
                    <p className="text-lg font-bold text-slate-200">Belum Tercatat</p>
                  )}
                </div>

                <div className="bg-white/12 backdrop-blur-sm rounded-2xl p-4 border border-white/15 space-y-1">
                  <p className="text-xs uppercase font-semibold text-emerald-200">Absen Pulang</p>
                  {myPulang ? (
                    <>
                      <p className="text-xl font-bold flex items-center gap-2">
                        <CheckCircle2 className="w-5 h-5 text-emerald-300" />
                        {myPulang.waktuLokal} WIB
                      </p>
                      <p className="text-xs font-semibold text-emerald-100">
                        Jarak {myPulang.jarakM} m ({myPulang.statusLokasi})
                      </p>
                    </>
                  ) : (
                    <p className="text-lg font-bold text-slate-200">Belum Tercatat</p>
                  )}
                </div>
              </div>
            </div>

            {/* Personal KPIs */}
            <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Award className="w-5 h-5 text-emerald-600" /> Ringkasan Kehadiran Pribadi
              </h3>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className={`p-4 rounded-2xl border ${darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-emerald-50 border-emerald-100'}`}>
                  <p className="text-xs font-bold uppercase text-emerald-600">Total Hadir</p>
                  <p className="text-2xl font-extrabold mt-1">{myTotalMasuk} Hari</p>
                </div>
                <div className={`p-4 rounded-2xl border ${darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-amber-50 border-amber-100'}`}>
                  <p className="text-xs font-bold uppercase text-amber-600">Terlambat</p>
                  <p className="text-2xl font-extrabold mt-1">{myLateCount} Kali</p>
                </div>
                <div className={`p-4 rounded-2xl border ${darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-teal-50 border-teal-100'}`}>
                  <p className="text-xs font-bold uppercase text-teal-600">Sisa Cuti</p>
                  <p className="text-2xl font-extrabold mt-1">
                    {leaveQuota.sisaCutiHari} Hari
                  </p>
                  <p className={`text-[11px] mt-0.5 ${muted}`}>
                    Terpakai {leaveQuota.cutiTerpakaiHari}/{leaveQuota.kuotaTahunan} hari kerja
                  </p>
                </div>
                <div className={`p-4 rounded-2xl border ${darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-sky-50 border-sky-100'}`}>
                  <p className="text-xs font-bold uppercase text-sky-600">Izin/Sakit/Tugas</p>
                  <p className="text-2xl font-extrabold mt-1">{leaveQuota.izinSakitLainCount} Kali</p>
                </div>
              </div>
            </div>

            {/* Management Daily Monitoring Summary */}
            {isManagement && todayMonitoring && (
              <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold flex items-center gap-2">
                      <UserX className="w-5 h-5 text-red-600" /> Monitoring Kehadiran Hari Ini
                    </h3>
                    <p className={`text-xs ${muted}`}>
                      Pantau guru dan staf yang belum absen masuk, terlambat, atau sedang izin/cuti hari ini.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {pendingApprovalCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdminInitialTab('approval');
                          setActiveTab('admin');
                        }}
                        className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold"
                      >
                        {pendingApprovalCount} Pengajuan Menunggu
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAdminInitialTab('monitoring');
                        setActiveTab('admin');
                      }}
                      className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold"
                    >
                      Buka Monitoring Lengkap
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className={`p-3.5 rounded-2xl border ${darkMode ? 'bg-red-950/30 border-red-900' : 'bg-red-50 border-red-200'}`}>
                    <p className="text-xs font-bold uppercase text-red-600">Belum Absen</p>
                    <p className="text-2xl font-extrabold mt-0.5">{todayMonitoring.summary.belumAbsen}</p>
                  </div>
                  <div className={`p-3.5 rounded-2xl border ${darkMode ? 'bg-amber-950/30 border-amber-900' : 'bg-amber-50 border-amber-200'}`}>
                    <p className="text-xs font-bold uppercase text-amber-600">Terlambat</p>
                    <p className="text-2xl font-extrabold mt-0.5">{todayMonitoring.summary.terlambat}</p>
                  </div>
                  <div className={`p-3.5 rounded-2xl border ${darkMode ? 'bg-sky-950/30 border-sky-900' : 'bg-sky-50 border-sky-200'}`}>
                    <p className="text-xs font-bold uppercase text-sky-600">Izin / Cuti</p>
                    <p className="text-2xl font-extrabold mt-0.5">{todayMonitoring.summary.izin}</p>
                  </div>
                  <div className={`p-3.5 rounded-2xl border ${darkMode ? 'bg-emerald-950/30 border-emerald-900' : 'bg-emerald-50 border-emerald-200'}`}>
                    <p className="text-xs font-bold uppercase text-emerald-600">Hadir Tepat</p>
                    <p className="text-2xl font-extrabold mt-0.5">{todayMonitoring.summary.hadirTepat}</p>
                  </div>
                </div>

                {todayMonitoring.summary.belumAbsen > 0 && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs ${
                      darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <p className="font-bold mb-1">Belum tercatat masuk hari ini:</p>
                    <p className={muted}>
                      {todayMonitoring.rows
                        .filter(r => r.status === 'BELUM_ABSEN')
                        .slice(0, 6)
                        .map(r => r.nama)
                        .join(', ')}
                      {todayMonitoring.summary.belumAbsen > 6
                        ? ` (+${todayMonitoring.summary.belumAbsen - 6} lainnya)`
                        : ''}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Interactive Charts for Management */}
            {isManagement && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
                  <h3 className="font-bold flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-emerald-600" /> Tren 7 Hari Terakhir
                  </h3>
                  <DailyAttendanceChart data={dailyTrends} darkMode={darkMode} />
                </div>
                <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
                  <h3 className="font-bold flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-emerald-600" /> Kehadiran Antar Unit Kerja
                  </h3>
                  <UnitComparisonChart data={unitStats} darkMode={darkMode} />
                </div>
              </div>
            )}

            {/* Announcements */}
            {pengumuman.length > 0 && (
              <div className={`rounded-3xl p-6 border shadow-sm space-y-3 ${cardClass}`}>
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-emerald-600" /> Pengumuman Resmi Sekolah
                </h3>
                <div className="space-y-3">
                  {pengumuman.slice(0, 3).map(p => (
                    <div
                      key={p.pengumumanId}
                      className={`p-4 rounded-2xl border space-y-1 ${
                        darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-emerald-50/50 border-emerald-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-bold text-sm">{p.judul}</h4>
                        <span className="text-xs font-semibold text-emerald-600">{p.tanggal}</span>
                      </div>
                      <p className="text-xs">{p.isi}</p>
                      <p className={`text-[11px] ${muted}`}>Dari: {p.pembuat}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'absen' && (
          <AttendanceTab
            profile={profile}
            config={config}
            existingToday={myToday}
            darkMode={darkMode}
            onSuccess={async () => {
              await loadWorkspaceData(profile);
              setActiveTab('home');
            }}
            onToast={showToast}
          />
        )}

        {activeTab === 'request' && (
          <LeaveRequestTab
            profile={profile}
            config={config}
            requests={pengajuan}
            libur={libur}
            unseenDecisions={unseenDecisions}
            darkMode={darkMode}
            onDismissDecisions={handleDismissDecisions}
            onRefresh={() => loadWorkspaceData(profile)}
            onToast={showToast}
          />
        )}

        {activeTab === 'profile' && (
          <PersonalProfileTab
            profile={profile}
            privateInfo={privateInfo}
            userEmail={firebaseUser.email || ''}
            config={config}
            absensi={absensi}
            pengajuan={pengajuan}
            libur={libur}
            darkMode={darkMode}
            onProfileUpdated={(nextProfile, nextPrivate) => {
              setProfile(nextProfile);
              setPrivateInfo(nextPrivate);
            }}
            onToast={showToast}
          />
        )}

        {activeTab === 'admin' && isManagement && (
          <AdminPanel
            profile={profile}
            config={config}
            absensi={absensi}
            pengajuan={pengajuan}
            pegawai={pegawai}
            users={users}
            libur={libur}
            pengumuman={pengumuman}
            auditLogs={auditLogs}
            darkMode={darkMode}
            initialSubTab={adminInitialTab}
            onRefresh={() => loadWorkspaceData(profile)}
            onConfigUpdated={setConfig}
            onQueueChanged={refreshFailoverCount}
            onTokenConnected={() => {
              void tryAutoFlushFailoverQueue(config);
            }}
            onToast={showToast}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi bawah seluler"
        className={`sm:hidden fixed bottom-0 inset-x-0 z-40 border-t shadow-lg ${
          darkMode ? 'bg-slate-900/95 border-slate-800' : 'bg-white/95 border-slate-200'
        } backdrop-blur-md`}
      >
        <div
          className={`grid ${isManagement ? 'grid-cols-5' : 'grid-cols-4'} h-16 px-1`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
              activeTab === 'home' ? 'text-emerald-600' : darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            <Calendar className="w-5 h-5" />
            <span>Beranda</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('absen')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
              activeTab === 'absen' ? 'text-emerald-600' : darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            <UserCheck className="w-5 h-5" />
            <span>Absen</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('request')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
              activeTab === 'request' ? 'text-emerald-600' : darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            <FileText className="w-5 h-5" />
            <span>Izin</span>
            {unseenDecisions.length > 0 && (
              <span className="absolute top-2 right-3 w-4 h-4 rounded-full bg-sky-600 text-white text-[9px] font-extrabold flex items-center justify-center">
                {unseenDecisions.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
              activeTab === 'profile' ? 'text-emerald-600' : darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            <UserIcon className="w-5 h-5" />
            <span>Kalender</span>
          </button>
          {isManagement && (
            <button
              type="button"
              onClick={() => {
                setAdminInitialTab(undefined);
                setActiveTab('admin');
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
                activeTab === 'admin' ? 'text-emerald-600' : darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              <Shield className="w-5 h-5" />
              <span>Admin</span>
              {pendingApprovalCount > 0 && (
                <span className="absolute top-2 right-2.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] font-extrabold flex items-center justify-center">
                  {pendingApprovalCount}
                </span>
              )}
            </button>
          )}
        </div>
      </nav>

      <OfflineIndicator />

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-50 px-4 py-3 rounded-2xl text-white shadow-2xl max-w-sm flex items-center gap-2.5 text-sm font-medium ${
            toast.type === 'error'
              ? 'bg-red-600'
              : toast.type === 'info'
                ? 'bg-slate-800'
                : 'bg-emerald-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
