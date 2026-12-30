import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  X
} from 'lucide-react';
import {
  connectSheetsAccess,
  getSheetsAccessToken,
  hasSheetsAccessToken
} from '../firebase';
import {
  Absensi,
  AuditLog,
  HariLibur,
  Pegawai,
  Pengajuan,
  Pengumuman,
  SchoolConfig,
  UserProfile
} from '../types';
import {
  buildSpreadsheetUrl,
  extractSpreadsheetId,
  SHEET_TABS
} from '../utils/sheets';
import {
  createBackupSpreadsheet,
  ensureBackupTabs,
  inspectSpreadsheet,
  SheetsAuthError,
  syncAllDataToSheet
} from '../services/sheetsService';
import {
  FailoverQueueItem,
  flushFailoverQueue,
  getStoredAutoBackup,
  getStoredSpreadsheetId,
  readFailoverQueue,
  setStoredAutoBackup,
  setStoredSpreadsheetId
} from '../services/failoverQueue';
import { saveSchoolConfig } from '../services/firestoreService';

interface SheetsBackupPanelProps {
  profile: UserProfile;
  config: SchoolConfig;
  absensi: Absensi[];
  pengajuan: Pengajuan[];
  pegawai: Pegawai[];
  libur: HariLibur[];
  pengumuman: Pengumuman[];
  auditLogs: AuditLog[];
  darkMode: boolean;
  canManageAdmin: boolean;
  onConfigUpdated: (next: SchoolConfig) => void;
  onQueueChanged: () => void;
  onTokenConnected?: () => void;
  onToast: (text: string, type: 'success' | 'error' | 'info') => void;
}

export default function SheetsBackupPanel({
  profile,
  config,
  absensi,
  pengajuan,
  pegawai,
  libur,
  pengumuman,
  auditLogs,
  darkMode,
  canManageAdmin,
  onConfigUpdated,
  onQueueChanged,
  onTokenConnected,
  onToast
}: SheetsBackupPanelProps) {
  const [tokenReady, setTokenReady] = useState<boolean>(() => hasSheetsAccessToken());
  const [spreadsheetInput, setSpreadsheetInput] = useState<string>(
    () => config.sheetsSpreadsheetId || getStoredSpreadsheetId()
  );
  const [linkedTitle, setLinkedTitle] = useState<string>('');
  const [newSheetTitle, setNewSheetTitle] = useState<string>(
    `Cadangan Smart Absensi - ${config.schoolName}`
  );
  const [autoBackup, setAutoBackup] = useState<boolean>(
    () => config.sheetsAutoBackup ?? getStoredAutoBackup()
  );
  const [queue, setQueue] = useState<FailoverQueueItem[]>(() => readFailoverQueue());
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);

  const activeSpreadsheetId = config.sheetsSpreadsheetId || getStoredSpreadsheetId();

  useEffect(() => {
    setAutoBackup(config.sheetsAutoBackup ?? getStoredAutoBackup());
    if (config.sheetsSpreadsheetId) {
      setSpreadsheetInput(config.sheetsSpreadsheetId);
    }
  }, [config.sheetsSpreadsheetId, config.sheetsAutoBackup]);

  useEffect(() => {
    const token = getSheetsAccessToken();
    setTokenReady(Boolean(token));
    if (token && activeSpreadsheetId) {
      inspectSpreadsheet(token, activeSpreadsheetId)
        .then(info => setLinkedTitle(info.title))
        .catch(err => {
          if (err instanceof SheetsAuthError) {
            setTokenReady(false);
          }
        });
    }
  }, [activeSpreadsheetId]);

  const cardClass = darkMode
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const inputClass = `w-full px-3.5 py-2.5 border rounded-xl text-sm ${
    darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
  }`;
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  const persistSheetsSettings = async (patch: {
    sheetsSpreadsheetId?: string;
    sheetsAutoBackup?: boolean;
    sheetsLastSyncAt?: string;
  }) => {
    const nextId = patch.sheetsSpreadsheetId ?? activeSpreadsheetId ?? '';
    const nextAuto = patch.sheetsAutoBackup ?? autoBackup;
    const nextSync = patch.sheetsLastSyncAt ?? config.sheetsLastSyncAt ?? '';

    setStoredSpreadsheetId(nextId);
    setStoredAutoBackup(nextAuto);

    const nextConfigPayload: Omit<SchoolConfig, 'updatedBy' | 'updatedAt'> = {
      schoolName: config.schoolName,
      schoolAddress: config.schoolAddress,
      schoolLat: config.schoolLat,
      schoolLng: config.schoolLng,
      schoolRadiusM: config.schoolRadiusM,
      maxGpsAccuracyM: config.maxGpsAccuracyM,
      jamMasuk: config.jamMasuk,
      jamPulang: config.jamPulang,
      toleransiMenit: config.toleransiMenit,
      allowOutsideGeofence: config.allowOutsideGeofence,
      timezone: config.timezone,
      kuotaCutiTahunan: config.kuotaCutiTahunan,
      sheetsSpreadsheetId: nextId,
      sheetsAutoBackup: nextAuto,
      sheetsLastSyncAt: nextSync
    };

    onConfigUpdated({ ...nextConfigPayload, updatedBy: profile.uid });

    if (canManageAdmin) {
      try {
        await saveSchoolConfig(profile, nextConfigPayload);
      } catch (err) {
        console.warn('Firestore config save skipped (maybe quota limit):', err);
      }
    }
  };

  const handleConnectGoogleSheets = async () => {
    setBusy('connect');
    try {
      const token = await connectSheetsAccess();
      setTokenReady(true);
      if (activeSpreadsheetId) {
        const info = await inspectSpreadsheet(token, activeSpreadsheetId);
        setLinkedTitle(info.title);
        const pending = readFailoverQueue();
        if (pending.length > 0) {
          const flushed = await flushFailoverQueue(token, activeSpreadsheetId);
          setQueue(flushed.remaining);
          onQueueChanged();
          if (flushed.sent > 0) {
            onToast(
              `Terhubung & ${flushed.sent} data antrian failover otomatis disinkronkan ke Google Sheets.`,
              'success'
            );
            onTokenConnected?.();
            return;
          }
        }
      }
      onTokenConnected?.();
      onToast('Berhasil terhubung ke Google Sheets.', 'success');
    } catch (error) {
      setTokenReady(false);
      onToast(
        error instanceof Error ? error.message : 'Gagal menghubungkan izin Google Sheets.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  };

  const requireToken = async (): Promise<string> => {
    const existing = getSheetsAccessToken();
    if (existing) return existing;
    const fresh = await connectSheetsAccess();
    setTokenReady(true);
    return fresh;
  };

  const handleCreateSpreadsheet = async () => {
    if (!newSheetTitle.trim()) {
      onToast('Masukkan judul spreadsheet baru terlebih dahulu.', 'error');
      return;
    }
    setBusy('create');
    try {
      const token = await requireToken();
      const created = await createBackupSpreadsheet(token, newSheetTitle.trim());
      setLinkedTitle(created.title);
      setSpreadsheetInput(created.spreadsheetId);
      await persistSheetsSettings({
        sheetsSpreadsheetId: created.spreadsheetId,
        sheetsAutoBackup: true
      });
      setAutoBackup(true);
      onToast(`Spreadsheet "${created.title}" berhasil dibuat dan terhubung.`, 'success');
    } catch (error) {
      if (error instanceof SheetsAuthError) setTokenReady(false);
      onToast(
        error instanceof Error ? error.message : 'Gagal membuat spreadsheet baru.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleLinkExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    const extracted = extractSpreadsheetId(spreadsheetInput);
    if (!extracted) {
      onToast('URL atau ID Google Sheets tidak valid.', 'error');
      return;
    }
    setBusy('link');
    try {
      const token = await requireToken();
      const info = await ensureBackupTabs(token, extracted);
      setLinkedTitle(info.title);
      setSpreadsheetInput(info.spreadsheetId);
      await persistSheetsSettings({ sheetsSpreadsheetId: info.spreadsheetId });
      onToast(`Terhubung ke "${info.title}". Tab cadangan siap digunakan.`, 'success');
    } catch (error) {
      if (error instanceof SheetsAuthError) setTokenReady(false);
      onToast(
        error instanceof Error ? error.message : 'Gagal menghubungkan ke spreadsheet tersebut.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleToggleAutoBackup = async (enabled: boolean) => {
    setAutoBackup(enabled);
    await persistSheetsSettings({ sheetsAutoBackup: enabled });
    onToast(
      enabled
        ? 'Cadangan otomatis (auto-mirror) ke Google Sheets diaktifkan.'
        : 'Cadangan otomatis (auto-mirror) dinonaktifkan. Failover kuota tetap aktif.',
      'info'
    );
  };

  const handleFlushQueue = async () => {
    if (!activeSpreadsheetId) {
      onToast('Hubungkan spreadsheet tujuan terlebih dahulu.', 'error');
      return;
    }
    setBusy('flush');
    try {
      const token = await requireToken();
      const result = await flushFailoverQueue(token, activeSpreadsheetId);
      setQueue(result.remaining);
      onQueueChanged();
      if (result.remaining.length === 0) {
        onToast(`${result.sent} data antrian failover berhasil dikirim ke Google Sheets.`, 'success');
      } else {
        onToast(
          `${result.sent} terkirim, ${result.remaining.length} data masih menunggu koneksi.`,
          'info'
        );
      }
    } catch (error) {
      if (error instanceof SheetsAuthError) setTokenReady(false);
      onToast(
        error instanceof Error ? error.message : 'Gagal mengirim antrian ke Google Sheets.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleExecuteFullSync = async () => {
    setConfirmSyncOpen(false);
    if (!activeSpreadsheetId) {
      onToast('Hubungkan spreadsheet tujuan terlebih dahulu.', 'error');
      return;
    }
    setBusy('sync');
    try {
      const token = await requireToken();
      const res = await syncAllDataToSheet(token, activeSpreadsheetId, {
        absensi,
        pengajuan,
        pegawai,
        libur,
        pengumuman,
        auditLogs
      });
      await persistSheetsSettings({ sheetsLastSyncAt: res.syncedAt });
      onToast(`Sinkronisasi selesai (${res.totalRows} baris diperbarui di Google Sheets).`, 'success');
    } catch (error) {
      if (error instanceof SheetsAuthError) setTokenReady(false);
      onToast(
        error instanceof Error ? error.message : 'Gagal menyinkronkan semua data ke Google Sheets.',
        'error'
      );
    } finally {
      setBusy(null);
    }
  };

  const tabCounts = [
    { name: 'Absensi', count: absensi.length },
    { name: 'Pengajuan', count: pengajuan.length },
    { name: 'Pegawai', count: pegawai.length },
    { name: 'Libur', count: libur.length },
    { name: 'Pengumuman', count: pengumuman.length },
    { name: 'AuditLog', count: auditLogs.length }
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Status Overview */}
      <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
              Koneksi Cadangan Google Sheets (Failover Kuota)
            </h3>
            <p className={`text-xs ${muted}`}>
              Ketika Firebase Firestore mencapai batas kuota harian, data absensi, pengajuan, pegawai,
              hari libur, dan pengumuman akan otomatis dialihkan ke Google Sheets Anda.
            </p>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleConnectGoogleSheets}
            className="px-4 py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold shadow-sm inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
            {busy === 'connect'
              ? 'Menghubungkan...'
              : tokenReady
                ? 'Perbarui Izin Google Sheets'
                : 'Hubungkan Google Sheets'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div
            className={`p-3.5 rounded-2xl border ${
              tokenReady
                ? darkMode
                  ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : darkMode
                  ? 'bg-amber-950/40 border-amber-800 text-amber-200'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <p className="font-bold flex items-center gap-1.5">
              {tokenReady ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
              {tokenReady ? 'Izin Sheets Aktif' : 'Perlu Hubungkan Izin'}
            </p>
            <p className="mt-1 opacity-85">
              {tokenReady
                ? 'Token OAuth aktif sementara di memori sesi.'
                : 'Klik Hubungkan Google Sheets untuk memberi izin tulis.'}
            </p>
          </div>

          <div
            className={`p-3.5 rounded-2xl border ${
              darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <p className="font-bold">Spreadsheet Tujuan</p>
            {activeSpreadsheetId ? (
              <div className="mt-1 space-y-1">
                <p className="font-semibold truncate">{linkedTitle || activeSpreadsheetId}</p>
                <a
                  href={buildSpreadsheetUrl(activeSpreadsheetId)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-600 font-bold hover:underline"
                >
                  Buka Spreadsheet <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ) : (
              <p className={`mt-1 ${muted}`}>Belum terhubung</p>
            )}
          </div>

          <div
            className={`p-3.5 rounded-2xl border ${
              darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <p className="font-bold">Antrian Failover Lokal</p>
            <p
              className={`mt-1 font-extrabold text-sm ${
                queue.length > 0 ? 'text-amber-600' : 'text-emerald-600'
              }`}
            >
              {queue.length} data menunggu
            </p>
            {config.sheetsLastSyncAt && (
              <p className={`text-[11px] mt-0.5 ${muted}`}>
                Sinkron terakhir: {new Date(config.sheetsLastSyncAt).toLocaleString('id-ID')}
              </p>
            )}
          </div>
        </div>

        {/* Auto-mirror toggle */}
        <label className="flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition border-emerald-500/30 bg-emerald-500/5">
          <input
            type="checkbox"
            checked={autoBackup}
            onChange={e => handleToggleAutoBackup(e.target.checked)}
            className="mt-0.5"
          />
          <div className="text-xs">
            <p className="font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Auto-Mirror Data Baru ke Google Sheets
            </p>
            <p className={`mt-0.5 ${muted}`}>
              Jika aktif, setiap absensi, pengajuan, pegawai, libur, dan pengumuman baru langsung
              disalin ke Google Sheets (selain failover otomatis saat Firestore mencapai limit).
            </p>
          </div>
        </label>
      </div>

      {/* Create New or Link Existing */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
          <h4 className="font-bold flex items-center gap-2 text-sm">
            <Plus className="w-4 h-4 text-emerald-600" />
            Buat Spreadsheet Cadangan Baru
          </h4>
          <p className={`text-xs ${muted}`}>
            Otomatis membuat tab: {SHEET_TABS.join(', ')} beserta header kolomnya.
          </p>
          <input
            type="text"
            value={newSheetTitle}
            onChange={e => setNewSheetTitle(e.target.value)}
            placeholder="Judul spreadsheet cadangan"
            className={inputClass}
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleCreateSpreadsheet}
            className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {busy === 'create' ? 'Membuat Spreadsheet...' : 'Buat & Hubungkan Otomatis'}
          </button>
        </div>

        <form onSubmit={handleLinkExisting} className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
          <h4 className="font-bold flex items-center gap-2 text-sm">
            <Link2 className="w-4 h-4 text-emerald-600" />
            Gunakan Spreadsheet yang Sudah Ada
          </h4>
          <p className={`text-xs ${muted}`}>
            Tempelkan URL lengkap Google Sheets atau ID spreadsheet yang dapat Anda edit.
          </p>
          <input
            type="text"
            value={spreadsheetInput}
            onChange={e => setSpreadsheetInput(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/..."
            className={`${inputClass} font-mono text-xs`}
          />
          <button
            type="submit"
            disabled={busy !== null}
            className="w-full py-2.5 bg-slate-800 hover:bg-slate-900 disabled:opacity-60 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            <Link2 className="w-4 h-4" />
            {busy === 'link' ? 'Menghubungkan...' : 'Hubungkan & Siapkan Tab'}
          </button>
        </form>
      </div>

      {/* Sync & Flush Actions */}
      <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
        <h4 className="font-bold text-sm">Tindakan Sinkronisasi & Pemulihan Antrian</h4>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy !== null || !activeSpreadsheetId}
            onClick={() => setConfirmSyncOpen(true)}
            className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2"
          >
            <UploadCloud className="w-4 h-4" />
            {busy === 'sync' ? 'Menyinkronkan...' : 'Sinkronkan Semua Data ke Spreadsheet'}
          </button>

          <button
            type="button"
            disabled={busy !== null || queue.length === 0 || !activeSpreadsheetId}
            onClick={handleFlushQueue}
            className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${busy === 'flush' ? 'animate-spin' : ''}`} />
            Kirim Antrian Failover ({queue.length})
          </button>
        </div>

        <p className={`text-[11px] ${muted}`}>
          Catatan keamanan: foto selfie, tanda tangan digital, dan lampiran file base64 tidak disalin ke sel
          Google Sheets agar tidak melebihi batas karakter sel — hanya status keberadaan dan nama file yang dicatat.
        </p>

        {queue.length > 0 && (
          <div
            className={`p-3 rounded-2xl border text-xs space-y-1 max-h-40 overflow-y-auto ${
              darkMode ? 'bg-amber-950/30 border-amber-800/60' : 'bg-amber-50 border-amber-200'
            }`}
          >
            <p className="font-bold text-amber-700 dark:text-amber-300">Daftar Antrian Menunggu:</p>
            {queue.map(item => (
              <p key={item.queueId} className="font-mono text-[11px]">
                [{item.tab}] {item.label} ({new Date(item.queuedAt).toLocaleTimeString('id-ID')})
              </p>
            ))}
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal before Full Spreadsheet Overwrite */}
      {confirmSyncOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-sync-title"
        >
          <div
            className={`max-w-md w-full rounded-3xl p-6 border shadow-2xl space-y-4 ${cardClass}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-amber-600">
                <AlertTriangle className="w-6 h-6 shrink-0" />
                <h4 id="confirm-sync-title" className="text-base font-extrabold">
                  Konfirmasi Sinkronisasi Penuh
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSyncOpen(false)}
                aria-label="Tutup dialog konfirmasi"
                className="p-1 rounded-lg hover:bg-slate-500/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed">
              Tindakan ini akan <strong>membersihkan dan menimpa ulang isi rentang A1:Z5000</strong>{' '}
              pada spreadsheet <strong>{linkedTitle || activeSpreadsheetId}</strong> dengan data terbaru
              dari aplikasi:
            </p>

            <div
              className={`rounded-2xl p-3.5 border text-xs grid grid-cols-2 gap-2 ${
                darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              {tabCounts.map(t => (
                <div key={t.name} className="flex items-center justify-between">
                  <span className="font-semibold">{t.name}</span>
                  <span className="font-mono font-bold text-emerald-600">{t.count} baris</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmSyncOpen(false)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                  darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                }`}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleExecuteFullSync}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white"
              >
                Ya, Timpa & Sinkronkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
