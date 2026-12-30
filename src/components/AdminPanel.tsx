import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  Check,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Megaphone,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  Search,
  Settings,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X
} from 'lucide-react';
import GeofenceMap from './GeofenceMap';
import { AnnualTrendChart, DailyAttendanceChart, UnitComparisonChart } from './AnalyticsCharts';
import SheetsBackupPanel from './SheetsBackupPanel';
import PegawaiImportPanel from './PegawaiImportPanel';
import {
  Absensi,
  AuditLog,
  DAY_KEYS,
  DAY_LABELS,
  DailyScheduleMap,
  DEFAULT_DAILY_SCHEDULE,
  DayKey,
  HariLibur,
  Pegawai,
  Pengajuan,
  Pengumuman,
  SchoolConfig,
  UserProfile,
  UserRole
} from '../types';
import {
  buildAnnualTrends,
  buildDailyTrends,
  buildMonthlyRekap,
  buildTodayMonitoring,
  buildTodayReminderWhatsAppMessage,
  buildUnitStats,
  formatRoleLabel,
  getEffectiveDaySchedule,
  getLocalDateAndTime,
  isAdminRole,
  isSuperAdminRole,
  normalizeDailySchedule
} from '../utils/attendance';
import {
  AVAILABLE_HOLIDAY_PRESET_YEARS,
  getMissingPresetHolidays
} from '../utils/holidays';
import {
  downloadBlankAttendanceSheetPdf,
  downloadJsonBackup,
  downloadMonitoringExcel,
  downloadMonitoringPdf,
  downloadMonthlyExcel,
  downloadMonthlyPdf
} from '../utils/exports';
import {
  addHariLibur,
  addPengumuman,
  bulkAddHariLibur,
  createManualAttendanceCorrection,
  deletePengumuman,
  processLeaveRequest,
  removeHariLibur,
  savePegawai,
  saveSchoolConfig,
  togglePegawaiStatus,
  updatePengumuman,
  updateUserAccountStatus,
  updateUserRole
} from '../services/firestoreService';

export type AdminSubTab =
  | 'monitoring'
  | 'approval'
  | 'rekap'
  | 'analitik'
  | 'pengumuman'
  | 'libur'
  | 'pegawai'
  | 'absensi'
  | 'audit'
  | 'whatsapp'
  | 'sheets'
  | 'config';

interface AdminPanelProps {
  profile: UserProfile;
  config: SchoolConfig;
  absensi: Absensi[];
  pengajuan: Pengajuan[];
  pegawai: Pegawai[];
  users: UserProfile[];
  libur: HariLibur[];
  pengumuman: Pengumuman[];
  auditLogs: AuditLog[];
  darkMode: boolean;
  initialSubTab?: AdminSubTab;
  onRefresh: () => Promise<void>;
  onConfigUpdated: (next: SchoolConfig) => void;
  onQueueChanged?: () => void;
  onTokenConnected?: () => void;
  onToast: (text: string, type: 'success' | 'error' | 'info') => void;
}

export default function AdminPanel({
  profile,
  config,
  absensi,
  pengajuan,
  pegawai,
  users,
  libur,
  pengumuman,
  auditLogs,
  darkMode,
  initialSubTab,
  onRefresh,
  onConfigUpdated,
  onQueueChanged,
  onTokenConnected,
  onToast
}: AdminPanelProps) {
  const [subTab, setSubTab] = useState<AdminSubTab>(initialSubTab || 'monitoring');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);
  const todayInfo = getLocalDateAndTime(new Date(), config.timezone);
  const todaySchedule = useMemo(() => getEffectiveDaySchedule(config, new Date()), [config]);
  const [selectedMonth, setSelectedMonth] = useState(todayInfo.bulan);
  const [selectedAbsen, setSelectedAbsen] = useState<Absensi | null>(null);
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});

  // Monitoring & report filters
  const [monSearch, setMonSearch] = useState('');
  const [monUnit, setMonUnit] = useState('ALL');
  const [monStatus, setMonStatus] = useState('ALL');

  const [rekapSearch, setRekapSearch] = useState('');
  const [rekapUnit, setRekapUnit] = useState('ALL');
  const [rekapCondition, setRekapCondition] = useState<'ALL' | 'LATE' | 'ALPA'>('ALL');

  const [logSearch, setLogSearch] = useState('');
  const [logDate, setLogDate] = useState('');
  const [logJenis, setLogJenis] = useState('ALL');
  const [logStatus, setLogStatus] = useState('ALL');
  const [logLokasi, setLogLokasi] = useState('ALL');

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [manualForm, setManualForm] = useState({
    pegawaiId: '',
    tanggal: todayInfo.tanggal,
    waktuLokal: todaySchedule.jamMasuk || '07:00',
    jenis: 'MASUK' as 'MASUK' | 'PULANG',
    alasan: ''
  });

  // Forms
  const [empForm, setEmpForm] = useState({
    pegawaiId: '',
    userId: '',
    nama: '',
    nipNik: '',
    jabatan: '',
    unit: 'Dewan Guru',
    email: '',
    telepon: '',
    status: 'AKTIF' as 'AKTIF' | 'NONAKTIF'
  });
  const [empSearch, setEmpSearch] = useState('');
  const [empUnitFilter, setEmpUnitFilter] = useState('ALL');
  const [empStatusFilter, setEmpStatusFilter] = useState<'ALL' | 'AKTIF' | 'NONAKTIF'>('ALL');
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [togglingPegawaiId, setTogglingPegawaiId] = useState<string | null>(null);

  const [liburForm, setLiburForm] = useState({ tanggal: '', keterangan: '' });
  const [presetYear, setPresetYear] = useState<number>(AVAILABLE_HOLIDAY_PRESET_YEARS[0] || 2026);
  const [showPresetConfirm, setShowPresetConfirm] = useState(false);
  const [importingPreset, setImportingPreset] = useState(false);

  const [annForm, setAnnForm] = useState({ judul: '', isi: '' });
  const [editingAnn, setEditingAnn] = useState<{
    pengumumanId: string;
    judul: string;
    isi: string;
    tanggal: string;
  } | null>(null);
  const [confirmDeleteAnnId, setConfirmDeleteAnnId] = useState<string | null>(null);
  const [annBusyId, setAnnBusyId] = useState<string | null>(null);

  const [pendingUserAction, setPendingUserAction] = useState<
    | { kind: 'ROLE'; uid: string; nama: string; from: UserRole; to: UserRole }
    | { kind: 'STATUS'; uid: string; nama: string; from: 'AKTIF' | 'NONAKTIF'; to: 'AKTIF' | 'NONAKTIF' }
    | null
  >(null);
  const [applyingUserAction, setApplyingUserAction] = useState(false);

  const [showBlankSheetForm, setShowBlankSheetForm] = useState(false);
  const [blankSheetForm, setBlankSheetForm] = useState({
    title: 'Daftar Hadir Rapat Dewan Guru & Staf',
    tanggal: todayInfo.tanggal,
    waktuLokasi: `Pukul 09.00 WIB • Ruang Guru ${config.schoolName}`,
    extraBlankRows: '5'
  });
  const [waMessage, setWaMessage] = useState(
    `Yth. Bapak/Ibu Guru & Staf ${config.schoolName}, mohon memastikan absensi masuk sebelum pukul ${config.jamMasuk} WIB (batas toleransi ${config.toleransiMenit} menit).`
  );
  const [dailySchedule, setDailySchedule] = useState<DailyScheduleMap>(() =>
    normalizeDailySchedule(config.dailySchedule, config)
  );
  const [configForm, setConfigForm] = useState({
    schoolName: config.schoolName,
    schoolAddress: config.schoolAddress,
    schoolLat: String(config.schoolLat),
    schoolLng: String(config.schoolLng),
    schoolRadiusM: String(config.schoolRadiusM),
    maxGpsAccuracyM: String(config.maxGpsAccuracyM),
    jamMasuk: config.jamMasuk,
    jamPulang: config.jamPulang,
    toleransiMenit: String(config.toleransiMenit),
    allowOutsideGeofence: config.allowOutsideGeofence,
    timezone: config.timezone,
    kuotaCutiTahunan: String(config.kuotaCutiTahunan)
  });

  // Always hydrate configForm from Firestore config
  useEffect(() => {
    setDailySchedule(normalizeDailySchedule(config.dailySchedule, config));
    setConfigForm({
      schoolName: config.schoolName,
      schoolAddress: config.schoolAddress,
      schoolLat: String(config.schoolLat),
      schoolLng: String(config.schoolLng),
      schoolRadiusM: String(config.schoolRadiusM),
      maxGpsAccuracyM: String(config.maxGpsAccuracyM),
      jamMasuk: config.jamMasuk,
      jamPulang: config.jamPulang,
      toleransiMenit: String(config.toleransiMenit),
      allowOutsideGeofence: config.allowOutsideGeofence,
      timezone: config.timezone,
      kuotaCutiTahunan: String(config.kuotaCutiTahunan)
    });
  }, [config]);

  const canManageAdmin = isAdminRole(profile.role);
  const isSuper = isSuperAdminRole(profile.role);

  const monitoring = useMemo(
    () => buildTodayMonitoring(pegawai, absensi, pengajuan, todayInfo.tanggal),
    [pegawai, absensi, pengajuan, todayInfo.tanggal]
  );

  const unitOptions = useMemo(() => {
    const set = new Set(pegawai.map(p => p.unit || 'Umum').filter(Boolean));
    return Array.from(set).sort();
  }, [pegawai]);

  const filteredMonitoringRows = useMemo(() => {
    const q = monSearch.trim().toLowerCase();
    return monitoring.rows.filter(r => {
      if (monUnit !== 'ALL' && r.unit !== monUnit) return false;
      if (monStatus !== 'ALL' && r.status !== monStatus) return false;
      if (q && !`${r.nama} ${r.nipNik} ${r.jabatan}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [monitoring.rows, monSearch, monUnit, monStatus]);

  const missingNames = useMemo(
    () => monitoring.rows.filter(r => r.status === 'BELUM_ABSEN').map(r => r.nama),
    [monitoring.rows]
  );

  const reminderWaUrl = useMemo(() => {
    const text = buildTodayReminderWhatsAppMessage(
      config.schoolName,
      todayInfo.tanggal,
      missingNames,
      todaySchedule.jamMasuk,
      todaySchedule.toleransiMenit
    );
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [config.schoolName, todayInfo.tanggal, missingNames, todaySchedule.jamMasuk, todaySchedule.toleransiMenit]);

  const effectiveDailySchedule = useMemo(
    () => normalizeDailySchedule(config.dailySchedule, config),
    [config]
  );

  const rekapRows = useMemo(
    () =>
      buildMonthlyRekap(
        pegawai,
        absensi,
        pengajuan,
        selectedMonth,
        libur,
        effectiveDailySchedule,
        todayInfo.tanggal
      ),
    [pegawai, absensi, pengajuan, selectedMonth, libur, effectiveDailySchedule, todayInfo.tanggal]
  );

  const filteredRekapRows = useMemo(() => {
    const q = rekapSearch.trim().toLowerCase();
    return rekapRows.filter(r => {
      if (rekapUnit !== 'ALL' && r.unit !== rekapUnit) return false;
      if (rekapCondition === 'LATE' && r.terlambat <= 0) return false;
      if (rekapCondition === 'ALPA' && r.totalAlpa <= 0) return false;
      if (q && !`${r.nama} ${r.nipNik} ${r.jabatan}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rekapRows, rekapSearch, rekapUnit, rekapCondition]);

  const filteredAbsensiLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return absensi.filter(a => {
      if (logDate && a.tanggal !== logDate) return false;
      if (logJenis !== 'ALL' && a.jenis !== logJenis) return false;
      if (logStatus !== 'ALL' && a.statusKehadiran !== logStatus) return false;
      if (logLokasi !== 'ALL' && a.statusLokasi !== logLokasi) return false;
      if (q && !`${a.nama} ${a.unit} ${a.catatan}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [absensi, logSearch, logDate, logJenis, logStatus, logLokasi]);

  const filteredPegawai = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return pegawai.filter(p => {
      if (empUnitFilter !== 'ALL' && (p.unit || 'Umum') !== empUnitFilter) return false;
      if (empStatusFilter !== 'ALL' && p.status !== empStatusFilter) return false;
      if (q && !`${p.nama} ${p.nipNik} ${p.jabatan} ${p.unit}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [pegawai, empSearch, empUnitFilter, empStatusFilter]);

  const pegawaiStatusCounts = useMemo(
    () => ({
      total: pegawai.length,
      aktif: pegawai.filter(p => p.status === 'AKTIF').length,
      nonaktif: pegawai.filter(p => p.status === 'NONAKTIF').length
    }),
    [pegawai]
  );

  const dailyTrends = useMemo(
    () => buildDailyTrends(absensi, pengajuan, 7, new Date(), config.timezone),
    [absensi, pengajuan, config.timezone]
  );

  const annualTrends = useMemo(
    () => buildAnnualTrends(absensi, pengajuan, 12, new Date()),
    [absensi, pengajuan]
  );

  const unitStats = useMemo(
    () => buildUnitStats(pegawai, absensi, todayInfo.tanggal),
    [pegawai, absensi, todayInfo.tanggal]
  );

  const pendingRequests = pengajuan.filter(p => p.status === 'MENUNGGU');
  const kepsekRecord = users.find(u => u.role === 'KEPALA_SEKOLAH');

  const cardClass = darkMode
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const inputClass = `w-full px-3.5 py-2.5 border rounded-xl text-sm ${
    darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
  }`;
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  const handleDecision = async (req: Pengajuan, status: 'DISETUJUI' | 'DITOLAK') => {
    try {
      await processLeaveRequest(profile, req.pengajuanId, status, decisionNotes[req.pengajuanId] || '');
      onToast(`Pengajuan ${req.nama} berhasil ${status.toLowerCase()}.`, 'success');
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal memproses pengajuan.', 'error');
    }
  };

  const handleExportExcel = () => {
    try {
      downloadMonthlyExcel(filteredRekapRows, absensi, selectedMonth, config.schoolName);
      onToast(
        `File Excel (.xlsx) periode ${selectedMonth} (${filteredRekapRows.length} pegawai) berhasil diunduh.`,
        'success'
      );
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal membuat file Excel.', 'error');
    }
  };

  const handleExportPdf = () => {
    try {
      downloadMonthlyPdf(
        filteredRekapRows,
        selectedMonth,
        config,
        profile.nama,
        kepsekRecord?.nama || 'Kepala Sekolah'
      );
      onToast(
        `Laporan PDF resmi periode ${selectedMonth} (${filteredRekapRows.length} pegawai) berhasil diunduh.`,
        'success'
      );
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal membuat file PDF.', 'error');
    }
  };

  const handleExportMonitoringExcel = () => {
    try {
      downloadMonitoringExcel(
        filteredMonitoringRows,
        monitoring.summary,
        todayInfo.tanggal,
        config.schoolName
      );
      onToast(
        `Monitoring harian Excel (${filteredMonitoringRows.length} pegawai) berhasil diunduh.`,
        'success'
      );
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal membuat file Excel monitoring.', 'error');
    }
  };

  const handleExportMonitoringPdf = () => {
    try {
      downloadMonitoringPdf(
        filteredMonitoringRows,
        monitoring.summary,
        todayInfo.tanggal,
        todaySchedule.dayLabel,
        config,
        profile.nama,
        kepsekRecord?.nama || 'Kepala Sekolah'
      );
      onToast(
        `Monitoring harian PDF (${filteredMonitoringRows.length} pegawai) berhasil diunduh.`,
        'success'
      );
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal membuat file PDF monitoring.', 'error');
    }
  };

  const handleBackup = () => {
    downloadJsonBackup({
      exportedAt: new Date().toISOString(),
      config,
      pegawai,
      absensi: absensi.map(({ fotoData, ttdData, ...rest }) => ({
        ...rest,
        hasFoto: Boolean(fotoData),
        hasTtd: Boolean(ttdData)
      })),
      pengajuan: pengajuan.map(({ fileData, ...rest }) => ({
        ...rest,
        hasLampiran: Boolean(fileData)
      })),
      libur,
      pengumuman,
      auditLogs
    });
    onToast('Cadangan data sistem (JSON) berhasil diunduh.', 'success');
  };

  const handleSaveEmp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const outcome = await savePegawai(profile, empForm, config);
      const suffix =
        outcome === 'SHEETS_FAILOVER'
          ? ' (Limit Firestore: disimpan ke Google Sheets)'
          : outcome === 'LOCAL_QUEUE'
            ? ' (Limit Firestore: masuk antrian failover lokal)'
            : '';
      onToast(
        `${empForm.pegawaiId ? 'Data pegawai diperbarui' : 'Pegawai baru ditambahkan'}${suffix}.`,
        outcome === 'LOCAL_QUEUE' || outcome === 'SHEETS_FAILOVER' ? 'info' : 'success'
      );
      setEmpForm({
        pegawaiId: '',
        userId: '',
        nama: '',
        nipNik: '',
        jabatan: '',
        unit: 'Dewan Guru',
        email: '',
        telepon: '',
        status: 'AKTIF'
      });
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal menyimpan pegawai.', 'error');
    }
  };

  const handleTogglePegawaiStatus = async (emp: Pegawai) => {
    const nextStatus = emp.status === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
    setTogglingPegawaiId(emp.pegawaiId);
    try {
      const outcome = await togglePegawaiStatus(profile, emp, nextStatus, config);
      const suffix =
        outcome === 'SHEETS_FAILOVER'
          ? ' (Limit Firestore: disimpan ke Google Sheets)'
          : outcome === 'LOCAL_QUEUE'
            ? ' (Limit Firestore: masuk antrian failover lokal)'
            : '';
      onToast(
        `Status ${emp.nama} diubah menjadi ${nextStatus}${suffix}.`,
        outcome === 'LOCAL_QUEUE' || outcome === 'SHEETS_FAILOVER' ? 'info' : 'success'
      );
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal mengubah status pegawai.', 'error');
    } finally {
      setTogglingPegawaiId(null);
    }
  };

  const handleSaveLibur = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const outcome = await addHariLibur(profile, liburForm.tanggal, liburForm.keterangan, config);
      const suffix =
        outcome === 'SHEETS_FAILOVER'
          ? ' (Limit Firestore: disimpan ke Google Sheets)'
          : outcome === 'LOCAL_QUEUE'
            ? ' (Limit Firestore: masuk antrian failover lokal)'
            : '';
      onToast(
        `Hari libur berhasil ditambahkan${suffix}.`,
        outcome === 'LOCAL_QUEUE' || outcome === 'SHEETS_FAILOVER' ? 'info' : 'success'
      );
      setLiburForm({ tanggal: '', keterangan: '' });
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal menambah hari libur.', 'error');
    }
  };

  const handleDeleteLibur = async (liburId: string) => {
    try {
      await removeHariLibur(profile, liburId);
      onToast('Hari libur dihapus.', 'info');
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal menghapus hari libur.', 'error');
    }
  };

  const missingPresetHolidays = useMemo(
    () => getMissingPresetHolidays(presetYear, libur),
    [presetYear, libur]
  );

  const handleImportPresetHolidays = async () => {
    if (missingPresetHolidays.length === 0) {
      onToast(`Seluruh preset hari libur ${presetYear} sudah tercatat.`, 'info');
      setShowPresetConfirm(false);
      return;
    }
    setImportingPreset(true);
    try {
      const summary = await bulkAddHariLibur(profile, missingPresetHolidays, presetYear, config);
      const parts = [
        summary.added > 0 ? `${summary.added} ditambah` : '',
        summary.failover > 0 ? `${summary.failover} ke backup/antrian` : '',
        summary.failed > 0 ? `${summary.failed} gagal` : ''
      ].filter(Boolean);
      onToast(
        `Preset hari libur ${presetYear}: ${parts.join(', ')}.`,
        summary.failed > 0 || summary.failover > 0 ? 'info' : 'success'
      );
      setShowPresetConfirm(false);
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal memuat preset hari libur.', 'error');
    } finally {
      setImportingPreset(false);
    }
  };

  const handleSaveAnn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const outcome = await addPengumuman(profile, annForm.judul, annForm.isi, config);
      const suffix =
        outcome === 'SHEETS_FAILOVER'
          ? ' (Limit Firestore: disimpan ke Google Sheets)'
          : outcome === 'LOCAL_QUEUE'
            ? ' (Limit Firestore: masuk antrian failover lokal)'
            : '';
      onToast(
        `Pengumuman berhasil disiarkan ke seluruh dashboard pegawai${suffix}.`,
        outcome === 'LOCAL_QUEUE' || outcome === 'SHEETS_FAILOVER' ? 'info' : 'success'
      );
      setAnnForm({ judul: '', isi: '' });
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal menyimpan pengumuman.', 'error');
    }
  };

  const handleUpdateAnn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAnn) return;
    setAnnBusyId(editingAnn.pengumumanId);
    try {
      await updatePengumuman(
        profile,
        editingAnn.pengumumanId,
        editingAnn.judul,
        editingAnn.isi,
        editingAnn.tanggal
      );
      onToast('Pengumuman berhasil diperbarui.', 'success');
      setEditingAnn(null);
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal memperbarui pengumuman.', 'error');
    } finally {
      setAnnBusyId(null);
    }
  };

  const handleDeleteAnn = async (item: Pengumuman) => {
    setAnnBusyId(item.pengumumanId);
    try {
      await deletePengumuman(profile, item.pengumumanId, item.judul);
      onToast('Pengumuman berhasil dihapus.', 'info');
      setConfirmDeleteAnnId(null);
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal menghapus pengumuman.', 'error');
    } finally {
      setAnnBusyId(null);
    }
  };

  const handleConfirmUserAction = async () => {
    if (!pendingUserAction) return;
    setApplyingUserAction(true);
    try {
      if (pendingUserAction.kind === 'ROLE') {
        await updateUserRole(profile, pendingUserAction.uid, pendingUserAction.to);
        onToast(
          `Peran ${pendingUserAction.nama} diubah menjadi ${formatRoleLabel(pendingUserAction.to)}.`,
          'success'
        );
      } else {
        await updateUserAccountStatus(
          profile,
          pendingUserAction.uid,
          pendingUserAction.nama,
          pendingUserAction.to
        );
        onToast(
          `Status akun ${pendingUserAction.nama} diubah menjadi ${pendingUserAction.to}.`,
          'success'
        );
      }
      setPendingUserAction(null);
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal memperbarui akun pengguna.', 'error');
    } finally {
      setApplyingUserAction(false);
    }
  };

  const handleExportBlankSheetPdf = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const activeList = pegawai
        .filter(p => p.status === 'AKTIF')
        .map(p => ({
          nama: p.nama,
          nipNik: p.nipNik,
          jabatan: p.jabatan,
          unit: p.unit
        }));
      downloadBlankAttendanceSheetPdf(activeList, config, {
        title: blankSheetForm.title,
        tanggal: blankSheetForm.tanggal,
        waktuLokasi: blankSheetForm.waktuLokasi,
        extraBlankRows: Number(blankSheetForm.extraBlankRows) || 5,
        kepsekName: kepsekRecord?.nama || 'Kepala Sekolah',
        printedBy: profile.nama
      });
      onToast(
        `Daftar hadir fisik (${activeList.length} pegawai aktif + ${Number(blankSheetForm.extraBlankRows) || 0} baris tamu) berhasil diunduh.`,
        'success'
      );
      setShowBlankSheetForm(false);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal membuat daftar hadir fisik PDF.', 'error');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next: Omit<SchoolConfig, 'updatedBy' | 'updatedAt'> = {
        schoolName: configForm.schoolName,
        schoolAddress: configForm.schoolAddress,
        schoolLat: Number(configForm.schoolLat),
        schoolLng: Number(configForm.schoolLng),
        schoolRadiusM: Number(configForm.schoolRadiusM),
        maxGpsAccuracyM: Number(configForm.maxGpsAccuracyM),
        jamMasuk: configForm.jamMasuk,
        jamPulang: configForm.jamPulang,
        toleransiMenit: Number(configForm.toleransiMenit),
        allowOutsideGeofence: configForm.allowOutsideGeofence,
        timezone: configForm.timezone,
        kuotaCutiTahunan: Number(configForm.kuotaCutiTahunan),
        dailySchedule,
        sheetsSpreadsheetId: config.sheetsSpreadsheetId || '',
        sheetsAutoBackup: Boolean(config.sheetsAutoBackup),
        sheetsLastSyncAt: config.sheetsLastSyncAt || ''
      };
      await saveSchoolConfig(profile, next);
      onConfigUpdated({ ...next, updatedBy: profile.uid });
      onToast('Konfigurasi sekolah & aturan keterlambatan berhasil disimpan.', 'success');
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal menyimpan konfigurasi.', 'error');
    }
  };

  const tabs: Array<{ id: AdminSubTab; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: 'monitoring',
      label: 'Monitoring Hari Ini',
      icon: <UserX className="w-3.5 h-3.5" />,
      badge: monitoring.summary.belumAbsen
    },
    {
      id: 'approval',
      label: 'Persetujuan',
      icon: <Check className="w-3.5 h-3.5" />,
      badge: pendingRequests.length
    },
    { id: 'rekap', label: 'Rekap & Ekspor', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'analitik', label: 'Grafik & Tren', icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: 'absensi', label: 'Log Absensi & GPS', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'pegawai', label: 'Pegawai & Peran', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'pengumuman', label: 'Pengumuman', icon: <Megaphone className="w-3.5 h-3.5" /> },
    { id: 'libur', label: 'Hari Libur', icon: <Calendar className="w-3.5 h-3.5" /> },
    { id: 'audit', label: 'Log Audit', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'whatsapp', label: 'Bagikan WhatsApp', icon: <MessageSquare className="w-3.5 h-3.5" /> },
    { id: 'sheets', label: 'Google Sheets Backup', icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'config', label: 'Konfigurasi & JSON', icon: <Settings className="w-3.5 h-3.5" /> }
  ];

  return (
    <div className="space-y-6">
      <div className={`rounded-2xl p-2.5 border shadow-sm flex gap-1.5 overflow-x-auto ${cardClass}`} role="tablist">
        {tabs.map(t => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={subTab === t.id}
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition ${
              subTab === t.id
                ? 'bg-emerald-700 text-white shadow'
                : darkMode
                  ? 'text-slate-300 hover:bg-slate-800'
                  : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.icon}
            {t.label}
            {typeof t.badge === 'number' && t.badge > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                  subTab === t.id
                    ? 'bg-white text-emerald-800'
                    : t.id === 'monitoring'
                      ? 'bg-red-600 text-white'
                      : 'bg-amber-500 text-white'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* 0. Daily Monitoring */}
      {subTab === 'monitoring' && (
        <div className={`rounded-3xl p-6 border shadow-sm space-y-5 ${cardClass}`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold">
                Monitoring Kehadiran Hari Ini ({todaySchedule.dayLabel}, {todayInfo.tanggal})
              </h3>
              <p className={`text-xs ${muted}`}>
                {todaySchedule.aktif
                  ? `Jadwal ${todaySchedule.jamMasuk}–${todaySchedule.jamPulang} WIB (toleransi ${todaySchedule.toleransiMenit} mnt). Pegawai yang belum absen ditampilkan paling atas.`
                  : 'Hari ini tercatat sebagai hari non-aktif / libur rutin sekolah.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportMonitoringExcel}
                className="px-3.5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" /> Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={handleExportMonitoringPdf}
                className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap"
              >
                <Download className="w-4 h-4" /> PDF Harian
              </button>
              {missingNames.length > 0 && (
                <a
                  href={reminderWaUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap"
                >
                  <MessageSquare className="w-4 h-4" /> Pengingat WA ({missingNames.length})
                </a>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setMonStatus(monStatus === 'BELUM_ABSEN' ? 'ALL' : 'BELUM_ABSEN')}
              className={`p-4 rounded-2xl border text-left transition ${
                monStatus === 'BELUM_ABSEN'
                  ? 'border-red-500 ring-2 ring-red-500/30'
                  : darkMode
                    ? 'bg-red-950/30 border-red-900'
                    : 'bg-red-50 border-red-200'
              }`}
            >
              <p className="text-xs font-bold uppercase text-red-600">Belum Absen</p>
              <p className="text-2xl font-extrabold mt-1">{monitoring.summary.belumAbsen}</p>
            </button>
            <button
              type="button"
              onClick={() => setMonStatus(monStatus === 'TERLAMBAT' ? 'ALL' : 'TERLAMBAT')}
              className={`p-4 rounded-2xl border text-left transition ${
                monStatus === 'TERLAMBAT'
                  ? 'border-amber-500 ring-2 ring-amber-500/30'
                  : darkMode
                    ? 'bg-amber-950/30 border-amber-900'
                    : 'bg-amber-50 border-amber-200'
              }`}
            >
              <p className="text-xs font-bold uppercase text-amber-600">Terlambat</p>
              <p className="text-2xl font-extrabold mt-1">{monitoring.summary.terlambat}</p>
            </button>
            <button
              type="button"
              onClick={() => setMonStatus(monStatus === 'IZIN' ? 'ALL' : 'IZIN')}
              className={`p-4 rounded-2xl border text-left transition ${
                monStatus === 'IZIN'
                  ? 'border-sky-500 ring-2 ring-sky-500/30'
                  : darkMode
                    ? 'bg-sky-950/30 border-sky-900'
                    : 'bg-sky-50 border-sky-200'
              }`}
            >
              <p className="text-xs font-bold uppercase text-sky-600">Izin / Cuti</p>
              <p className="text-2xl font-extrabold mt-1">{monitoring.summary.izin}</p>
            </button>
            <button
              type="button"
              onClick={() => setMonStatus(monStatus === 'HADIR_TEPAT' ? 'ALL' : 'HADIR_TEPAT')}
              className={`p-4 rounded-2xl border text-left transition ${
                monStatus === 'HADIR_TEPAT'
                  ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                  : darkMode
                    ? 'bg-emerald-950/30 border-emerald-900'
                    : 'bg-emerald-50 border-emerald-200'
              }`}
            >
              <p className="text-xs font-bold uppercase text-emerald-600">Hadir Tepat</p>
              <p className="text-2xl font-extrabold mt-1">{monitoring.summary.hadirTepat}</p>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={monSearch}
                onChange={e => setMonSearch(e.target.value)}
                placeholder="Cari nama, NIP, atau jabatan..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              aria-label="Filter unit monitoring"
              value={monUnit}
              onChange={e => setMonUnit(e.target.value)}
              className={inputClass}
            >
              <option value="ALL">Semua Unit Kerja</option>
              {unitOptions.map(u => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter status monitoring"
              value={monStatus}
              onChange={e => setMonStatus(e.target.value)}
              className={inputClass}
            >
              <option value="ALL">Semua Status ({monitoring.summary.total})</option>
              <option value="BELUM_ABSEN">Belum Absen ({monitoring.summary.belumAbsen})</option>
              <option value="TERLAMBAT">Terlambat ({monitoring.summary.terlambat})</option>
              <option value="IZIN">Izin / Cuti ({monitoring.summary.izin})</option>
              <option value="HADIR_TEPAT">Hadir Tepat Waktu ({monitoring.summary.hadirTepat})</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr
                  className={`border-b text-xs uppercase ${
                    darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <th className="p-3">Pegawai</th>
                  <th className="p-3">Unit</th>
                  <th className="p-3">Status Hari Ini</th>
                  <th className="p-3 text-center">Masuk</th>
                  <th className="p-3 text-center">Pulang</th>
                  <th className="p-3 text-right">Pengingat</th>
                </tr>
              </thead>
              <tbody>
                {filteredMonitoringRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={`p-6 text-center text-sm ${muted}`}>
                      Tidak ada pegawai yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredMonitoringRows.map(row => {
                    const cleanPhone = row.telepon.replace(/[^0-9]/g, '').replace(/^0/, '62');
                    const personalMsg = `Assalamu'alaikum / Selamat pagi ${row.nama}, mohon segera melakukan absensi masuk hari ini (${todayInfo.tanggal}) melalui Smart Absensi ${config.schoolName}. Terima kasih.`;
                    return (
                      <tr
                        key={row.pegawaiId}
                        className={`border-b ${
                          darkMode ? 'border-slate-800 hover:bg-slate-800/40' : 'border-slate-100 hover:bg-slate-50'
                        }`}
                      >
                        <td className="p-3">
                          <p className="font-bold">{row.nama}</p>
                          <p className={`text-xs ${muted}`}>{row.jabatan || row.nipNik}</p>
                        </td>
                        <td className="p-3 text-xs">{row.unit}</td>
                        <td className="p-3">
                          {row.status === 'BELUM_ABSEN' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-800 inline-flex items-center gap-1">
                              <UserX className="w-3 h-3" /> Belum Absen
                            </span>
                          ) : row.status === 'TERLAMBAT' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                              Terlambat ({row.terlambatMenit} mnt)
                            </span>
                          ) : row.status === 'IZIN' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-100 text-sky-800">
                              {row.leaveJenis || 'Izin'}
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                              <UserCheck className="w-3 h-3" /> Tepat Waktu
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-center text-xs font-mono">
                          {row.masukWaktu || '-'}
                        </td>
                        <td className="p-3 text-center text-xs font-mono">
                          {row.pulangWaktu || '-'}
                        </td>
                        <td className="p-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {row.status === 'BELUM_ABSEN' && canManageAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setManualForm({
                                    pegawaiId: row.pegawaiId,
                                    tanggal: todayInfo.tanggal,
                                    waktuLokal: todaySchedule.jamMasuk || '07:00',
                                    jenis: 'MASUK',
                                    alasan: ''
                                  });
                                  setShowManualForm(true);
                                  setSubTab('absensi');
                                }}
                                className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg"
                              >
                                Koreksi
                              </button>
                            )}
                            {row.status === 'BELUM_ABSEN' && cleanPhone ? (
                              <a
                                href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(personalMsg)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1"
                              >
                                <MessageSquare className="w-3 h-3" /> WA
                              </a>
                            ) : !(row.status === 'BELUM_ABSEN' && canManageAdmin) ? (
                              <span className={`text-xs ${muted}`}>—</span>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 1. Approval */}
      {subTab === 'approval' && (
        <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
          <div>
            <h3 className="text-lg font-bold">Persetujuan Pengajuan Cuti / Izin / Sakit</h3>
            <p className={`text-xs ${muted}`}>
              Dapat diproses oleh Kepala Sekolah, Wakil Kepala Sekolah, Admin TU, atau Super Admin.
            </p>
          </div>
          {pendingRequests.length === 0 ? (
            <p className={`text-sm ${muted}`}>Tidak ada pengajuan menunggu persetujuan.</p>
          ) : (
            <div className="space-y-3">
              {pendingRequests.map(req => (
                <div
                  key={req.pengajuanId}
                  className={`p-4 rounded-2xl border space-y-3 ${
                    darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-emerald-50/40 border-emerald-200'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <p className="font-bold">
                        {req.nama} — <span className="text-emerald-600">{req.jenis}</span>
                      </p>
                      <p className={`text-xs ${muted}`}>
                        {req.unit} | {req.tanggalMulai} s.d. {req.tanggalSelesai}
                      </p>
                      <p className="text-sm mt-1">{req.alasan}</p>
                      {req.fileData && (
                        <a
                          href={req.fileData}
                          download={req.fileName || 'lampiran'}
                          className="inline-flex items-center gap-1 mt-1 text-xs font-bold text-emerald-600 underline"
                        >
                          <Eye className="w-3.5 h-3.5" /> Unduh Lampiran
                        </a>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        placeholder="Catatan (opsional)"
                        value={decisionNotes[req.pengajuanId] || ''}
                        onChange={e =>
                          setDecisionNotes(prev => ({ ...prev, [req.pengajuanId]: e.target.value }))
                        }
                        className={`px-3 py-2 text-xs border rounded-xl ${
                          darkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300'
                        }`}
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleDecision(req, 'DISETUJUI')}
                          className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Setujui
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision(req, 'DITOLAK')}
                          className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" /> Tolak
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. Monthly Rekap + Genuine XLSX & PDF */}
      {subTab === 'rekap' && (
        <div className={`rounded-3xl p-6 border shadow-sm space-y-5 ${cardClass}`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold">Rekapitulasi Kehadiran Bulanan</h3>
              <p className={`text-xs ${muted}`}>
                Mencakup hitungan tepat waktu, terlambat, total menit keterlambatan, dan ekspor file XLSX & PDF asli.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="rekap-month" className="sr-only">
                Pilih Bulan Rekap
              </label>
              <input
                id="rekap-month"
                type="month"
                value={selectedMonth}
                onChange={e => setSelectedMonth(e.target.value)}
                className={`px-3 py-2 border rounded-xl text-xs font-bold ${
                  darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300'
                }`}
              />
              <button
                type="button"
                onClick={handleExportExcel}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm"
              >
                <FileSpreadsheet className="w-4 h-4" /> Unduh Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shadow-sm"
              >
                <Download className="w-4 h-4" /> Unduh PDF Resmi
              </button>
              <button
                type="button"
                onClick={() => setShowBlankSheetForm(v => !v)}
                className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition ${
                  showBlankSheetForm
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : darkMode
                      ? 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <Printer className="w-4 h-4" /> Cetak Daftar Hadir Fisik
              </button>
            </div>
          </div>

          {showBlankSheetForm && (
            <form
              onSubmit={handleExportBlankSheetPdf}
              className={`p-4 rounded-2xl border space-y-3 ${
                darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-emerald-50/50 border-emerald-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-sm">Cetak Daftar Hadir Fisik Kosong (PDF Siap Tanda Tangan)</h4>
                  <p className={`text-xs ${muted}`}>
                    Memuat {pegawaiStatusCounts.aktif} pegawai aktif dengan kolom tanda tangan basah kiri-kanan serta baris kosong tambahan untuk tamu/undangan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBlankSheetForm(false)}
                  aria-label="Tutup form daftar hadir fisik"
                  className="text-xs font-bold text-slate-500 hover:underline"
                >
                  Tutup
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={blankSheetForm.title}
                  onChange={e => setBlankSheetForm({ ...blankSheetForm, title: e.target.value })}
                  required
                  placeholder="Judul kegiatan / rapat"
                  className={inputClass}
                />
                <input
                  type="date"
                  aria-label="Tanggal daftar hadir fisik"
                  value={blankSheetForm.tanggal}
                  onChange={e => setBlankSheetForm({ ...blankSheetForm, tanggal: e.target.value })}
                  required
                  className={inputClass}
                />
                <input
                  type="text"
                  value={blankSheetForm.waktuLokasi}
                  onChange={e => setBlankSheetForm({ ...blankSheetForm, waktuLokasi: e.target.value })}
                  placeholder="Waktu & tempat"
                  className={inputClass}
                />
                <input
                  type="number"
                  min={0}
                  max={30}
                  aria-label="Jumlah baris kosong tamu"
                  value={blankSheetForm.extraBlankRows}
                  onChange={e => setBlankSheetForm({ ...blankSheetForm, extraBlankRows: e.target.value })}
                  placeholder="Baris tamu (mis. 5)"
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" /> Unduh PDF Daftar Hadir Fisik
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rekapSearch}
                onChange={e => setRekapSearch(e.target.value)}
                placeholder="Cari nama atau NIP pegawai..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              aria-label="Filter unit rekap"
              value={rekapUnit}
              onChange={e => setRekapUnit(e.target.value)}
              className={inputClass}
            >
              <option value="ALL">Semua Unit Kerja</option>
              {unitOptions.map(u => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter kondisi rekap"
              value={rekapCondition}
              onChange={e => setRekapCondition(e.target.value as 'ALL' | 'LATE' | 'ALPA')}
              className={inputClass}
            >
              <option value="ALL">Semua Pegawai ({rekapRows.length})</option>
              <option value="LATE">Pernah Terlambat</option>
              <option value="ALPA">Ada Hari Alpa</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr
                  className={`border-b text-xs uppercase ${
                    darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <th className="p-3">No</th>
                  <th className="p-3">Nama Pegawai</th>
                  <th className="p-3">Unit</th>
                  <th className="p-3 text-center">Hadir</th>
                  <th className="p-3 text-center">Tepat Waktu</th>
                  <th className="p-3 text-center">Terlambat</th>
                  <th className="p-3 text-center">Menit Telat</th>
                  <th className="p-3 text-center">Izin/Cuti</th>
                  <th className="p-3 text-center">Alpa</th>
                  <th className="p-3 text-center">Persentase</th>
                </tr>
              </thead>
              <tbody>
                {filteredRekapRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className={`p-6 text-center text-sm ${muted}`}>
                      {rekapRows.length === 0
                        ? 'Belum ada data pegawai aktif. Tambahkan di tab Pegawai & Peran.'
                        : 'Tidak ada data rekap yang sesuai filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredRekapRows.map((row, idx) => (
                    <tr
                      key={row.pegawaiId}
                      className={`border-b ${
                        darkMode ? 'border-slate-800 hover:bg-slate-800/40' : 'border-slate-100 hover:bg-slate-50'
                      }`}
                    >
                      <td className="p-3">{idx + 1}</td>
                      <td className="p-3">
                        <p className="font-bold">{row.nama}</p>
                        <p className={`text-xs font-mono ${muted}`}>{row.nipNik}</p>
                      </td>
                      <td className="p-3 text-xs">{row.unit}</td>
                      <td className="p-3 text-center font-semibold">
                        {row.totalHadir}/{row.hariKerja}
                      </td>
                      <td className="p-3 text-center font-semibold text-emerald-600">{row.tepatWaktu}</td>
                      <td className="p-3 text-center font-semibold text-amber-600">{row.terlambat}</td>
                      <td className="p-3 text-center text-xs font-mono">
                        {row.totalTerlambatMenit > 0 ? `${row.totalTerlambatMenit} mnt` : '0'}
                      </td>
                      <td className="p-3 text-center">{row.totalIzin}</td>
                      <td className={`p-3 text-center font-semibold ${row.totalAlpa > 0 ? 'text-red-600' : muted}`}>
                        {row.totalAlpa}
                      </td>
                      <td className="p-3 text-center font-extrabold text-emerald-600">{row.persentase}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Interactive Recharts Analytics */}
      {subTab === 'analitik' && (
        <div className="space-y-6">
          <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
            <div>
              <h3 className="text-lg font-bold">Tren Kehadiran Tahunan (12 Bulan) & Ketepatan Waktu</h3>
              <p className={`text-xs ${muted}`}>
                Grafik interaktif perbandingan total hadir, keterlambatan, izin/cuti, dan persentase ketepatan waktu.
              </p>
            </div>
            <AnnualTrendChart data={annualTrends} darkMode={darkMode} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
              <h4 className="font-bold">Kehadiran 7 Hari Terakhir</h4>
              <DailyAttendanceChart data={dailyTrends} darkMode={darkMode} />
            </div>
            <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
              <h4 className="font-bold">Perbandingan Unit Kerja Hari Ini</h4>
              <UnitComparisonChart data={unitStats} darkMode={darkMode} />
            </div>
          </div>
        </div>
      )}

      {/* 4. Attendance Logs & GPS History */}
      {subTab === 'absensi' && (
        <div className={`rounded-3xl p-6 border shadow-sm space-y-5 ${cardClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold">Log Kehadiran & Riwayat Koordinat GPS</h3>
              <p className={`text-xs ${muted}`}>Klik baris absensi untuk membuka titik GPS, foto selfie, dan tanda tangan.</p>
            </div>
            {canManageAdmin && (
              <button
                type="button"
                onClick={() => setShowManualForm(v => !v)}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                {showManualForm ? 'Tutup Form Koreksi' : 'Input Koreksi Manual'}
              </button>
            )}
          </div>

          {canManageAdmin && showManualForm && (
            <form
              onSubmit={async e => {
                e.preventDefault();
                const target = pegawai.find(p => p.pegawaiId === manualForm.pegawaiId);
                if (!target) {
                  onToast('Pilih pegawai terlebih dahulu.', 'error');
                  return;
                }
                setManualSaving(true);
                try {
                  const outcome = await createManualAttendanceCorrection({
                    actor: profile,
                    target,
                    tanggal: manualForm.tanggal,
                    waktuLokal: manualForm.waktuLokal,
                    jenis: manualForm.jenis,
                    alasan: manualForm.alasan,
                    config
                  });
                  const suffix =
                    outcome === 'SHEETS_FAILOVER'
                      ? ' (Limit Firestore: tersimpan ke Google Sheets)'
                      : outcome === 'LOCAL_QUEUE'
                        ? ' (Limit Firestore: masuk antrian failover lokal)'
                        : '';
                  onToast(
                    `Koreksi absensi manual untuk ${target.nama} berhasil dicatat${suffix}.`,
                    outcome === 'LOCAL_QUEUE' || outcome === 'SHEETS_FAILOVER' ? 'info' : 'success'
                  );
                  setManualForm({
                    pegawaiId: '',
                    tanggal: todayInfo.tanggal,
                    waktuLokal: todaySchedule.jamMasuk || '07:00',
                    jenis: 'MASUK',
                    alasan: ''
                  });
                  setShowManualForm(false);
                  await onRefresh();
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Gagal menyimpan koreksi manual.', 'error');
                } finally {
                  setManualSaving(false);
                }
              }}
              className={`p-4 rounded-2xl border space-y-3 ${
                darkMode ? 'bg-amber-950/20 border-amber-800' : 'bg-amber-50/70 border-amber-200'
              }`}
            >
              <div>
                <h4 className="font-bold text-sm">Input Koreksi Absensi Manual (Khusus Admin)</h4>
                <p className={`text-xs ${muted}`}>
                  Gunakan saat ponsel pegawai bermasalah atau kendala GPS. Tercatat permanen pada Log Audit.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <select
                  aria-label="Pilih pegawai untuk koreksi manual"
                  value={manualForm.pegawaiId}
                  onChange={e => setManualForm({ ...manualForm, pegawaiId: e.target.value })}
                  required
                  className={inputClass}
                >
                  <option value="">— Pilih Pegawai —</option>
                  {pegawai
                    .filter(p => p.status === 'AKTIF')
                    .map(p => (
                      <option key={p.pegawaiId} value={p.pegawaiId}>
                        {p.nama} ({p.unit})
                      </option>
                    ))}
                </select>
                <input
                  type="date"
                  aria-label="Tanggal koreksi"
                  value={manualForm.tanggal}
                  onChange={e => setManualForm({ ...manualForm, tanggal: e.target.value })}
                  required
                  className={inputClass}
                />
                <input
                  type="time"
                  aria-label="Waktu koreksi"
                  value={manualForm.waktuLokal}
                  onChange={e => setManualForm({ ...manualForm, waktuLokal: e.target.value })}
                  required
                  className={inputClass}
                />
                <select
                  aria-label="Jenis koreksi"
                  value={manualForm.jenis}
                  onChange={e => setManualForm({ ...manualForm, jenis: e.target.value as 'MASUK' | 'PULANG' })}
                  className={inputClass}
                >
                  <option value="MASUK">Absen Masuk</option>
                  <option value="PULANG">Absen Pulang</option>
                </select>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={manualForm.alasan}
                  onChange={e => setManualForm({ ...manualForm, alasan: e.target.value })}
                  minLength={5}
                  maxLength={320}
                  required
                  placeholder="Alasan koreksi (mis. Ponsel lowbat saat apel pagi, hadir terverifikasi Kepsek)"
                  className={`${inputClass} flex-1`}
                />
                <button
                  type="submit"
                  disabled={manualSaving}
                  className="px-5 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold whitespace-nowrap"
                >
                  {manualSaving ? 'Menyimpan...' : 'Simpan Koreksi'}
                </button>
              </div>
            </form>
          )}

          {selectedAbsen && (
            <div
              className={`p-4 rounded-2xl border space-y-3 ${
                darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-emerald-50/50 border-emerald-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-sm">
                  {selectedAbsen.nama} — {selectedAbsen.jenis} ({selectedAbsen.tanggal} {selectedAbsen.waktuLokal})
                </h4>
                <button
                  type="button"
                  onClick={() => setSelectedAbsen(null)}
                  className="text-xs font-bold text-red-500 hover:underline"
                >
                  Tutup Detail
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <GeofenceMap
                    schoolLat={config.schoolLat}
                    schoolLng={config.schoolLng}
                    schoolRadius={config.schoolRadiusM}
                    userLat={selectedAbsen.lat}
                    userLng={selectedAbsen.lng}
                  />
                </div>
                <div className="space-y-3">
                  {selectedAbsen.fotoData && (
                    <img
                      src={selectedAbsen.fotoData}
                      alt={`Foto ${selectedAbsen.nama}`}
                      className="w-full h-32 object-cover rounded-xl border border-slate-300"
                    />
                  )}
                  {selectedAbsen.ttdData && (
                    <div className="bg-white rounded-xl border border-slate-300 p-2">
                      <p className="text-[10px] font-bold text-slate-500 mb-1 uppercase">Tanda Tangan</p>
                      <img src={selectedAbsen.ttdData} alt="Tanda tangan" className="h-16 mx-auto object-contain" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={e => setLogSearch(e.target.value)}
                placeholder="Cari pegawai / catatan..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <input
              type="date"
              aria-label="Filter tanggal log absensi"
              value={logDate}
              onChange={e => setLogDate(e.target.value)}
              className={inputClass}
            />
            <select
              aria-label="Filter jenis log absensi"
              value={logJenis}
              onChange={e => setLogJenis(e.target.value)}
              className={inputClass}
            >
              <option value="ALL">Semua Jenis</option>
              <option value="MASUK">Masuk</option>
              <option value="PULANG">Pulang</option>
            </select>
            <select
              aria-label="Filter status log absensi"
              value={logStatus}
              onChange={e => setLogStatus(e.target.value)}
              className={inputClass}
            >
              <option value="ALL">Semua Status</option>
              <option value="TEPAT_WAKTU">Tepat Waktu</option>
              <option value="TERLAMBAT">Terlambat</option>
              <option value="PULANG">Pulang</option>
            </select>
            <select
              aria-label="Filter lokasi log absensi"
              value={logLokasi}
              onChange={e => setLogLokasi(e.target.value)}
              className={inputClass}
            >
              <option value="ALL">Semua Lokasi</option>
              <option value="DALAM_AREA">Dalam Area</option>
              <option value="LUAR_AREA">Luar Area</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className={`border-b text-xs uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-600'}`}>
                  <th className="p-3">Tanggal & Jam</th>
                  <th className="p-3">Pegawai</th>
                  <th className="p-3">Jenis</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Jarak GPS</th>
                  <th className="p-3">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredAbsensiLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={`p-6 text-center text-sm ${muted}`}>
                      {absensi.length === 0
                        ? 'Belum ada catatan absensi.'
                        : 'Tidak ada catatan absensi yang sesuai filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredAbsensiLogs.map(a => (
                    <tr
                      key={a.absenId}
                      className={`border-b ${darkMode ? 'border-slate-800 hover:bg-slate-800/40' : 'border-slate-100 hover:bg-slate-50'}`}
                    >
                      <td className="p-3 text-xs font-mono">
                        {a.tanggal} {a.waktuLokal}
                      </td>
                      <td className="p-3 font-semibold">{a.nama}</td>
                      <td className="p-3 text-xs font-bold">{a.jenis}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            a.statusKehadiran === 'TERLAMBAT'
                              ? 'bg-amber-100 text-amber-800'
                              : a.statusKehadiran === 'TEPAT_WAKTU'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {a.statusKehadiran === 'TERLAMBAT'
                            ? `Terlambat (${a.terlambatMenit} mnt)`
                            : a.statusKehadiran === 'TEPAT_WAKTU'
                              ? 'Tepat Waktu'
                              : 'Pulang'}
                        </span>
                      </td>
                      <td className="p-3 text-xs font-mono">{a.jarakM} m</td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => setSelectedAbsen(a)}
                          className="px-3 py-1 bg-emerald-700 text-white rounded-lg text-xs font-bold hover:bg-emerald-800"
                        >
                          Detail
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. Employees & Role Management */}
      {subTab === 'pegawai' && (
        <div className="space-y-6">
          {canManageAdmin && (
            <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold">
                  {empForm.pegawaiId ? 'Edit Data Pegawai' : 'Tambah Data Pegawai'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowImportPanel(v => !v)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition ${
                    showImportPanel
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : darkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  {showImportPanel ? 'Tutup Impor Massal' : 'Impor CSV / Excel'}
                </button>
              </div>
              {showImportPanel && (
                <PegawaiImportPanel
                  profile={profile}
                  config={config}
                  existingPegawai={pegawai}
                  darkMode={darkMode}
                  onImported={onRefresh}
                  onClose={() => setShowImportPanel(false)}
                  onToast={onToast}
                />
              )}
              <form onSubmit={handleSaveEmp} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <input
                  type="text"
                  placeholder="Nama Lengkap *"
                  value={empForm.nama}
                  onChange={e => setEmpForm({ ...empForm, nama: e.target.value })}
                  required
                  className={inputClass}
                />
                <input
                  type="text"
                  placeholder="NIP / NIK *"
                  value={empForm.nipNik}
                  onChange={e => setEmpForm({ ...empForm, nipNik: e.target.value })}
                  required
                  className={inputClass}
                />
                <input
                  type="text"
                  placeholder="Jabatan"
                  value={empForm.jabatan}
                  onChange={e => setEmpForm({ ...empForm, jabatan: e.target.value })}
                  className={inputClass}
                />
                <input
                  type="text"
                  placeholder="Unit Kerja (mis. Dewan Guru)"
                  value={empForm.unit}
                  onChange={e => setEmpForm({ ...empForm, unit: e.target.value })}
                  className={inputClass}
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={empForm.email}
                  onChange={e => setEmpForm({ ...empForm, email: e.target.value })}
                  className={inputClass}
                />
                <input
                  type="text"
                  placeholder="No. Telepon"
                  value={empForm.telepon}
                  onChange={e => setEmpForm({ ...empForm, telepon: e.target.value })}
                  className={inputClass}
                />
                <div className="sm:col-span-2 lg:col-span-3 flex gap-2">
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-sm font-bold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" /> {empForm.pegawaiId ? 'Simpan Perubahan' : 'Tambah Pegawai'}
                  </button>
                  {empForm.pegawaiId && (
                    <button
                      type="button"
                      onClick={() =>
                        setEmpForm({
                          pegawaiId: '',
                          userId: '',
                          nama: '',
                          nipNik: '',
                          jabatan: '',
                          unit: 'Dewan Guru',
                          email: '',
                          telepon: '',
                          status: 'AKTIF'
                        })
                      }
                      className="px-4 py-2.5 bg-slate-200 text-slate-800 rounded-xl text-sm font-bold"
                    >
                      Batal
                    </button>
                  )}
                </div>
              </form>
            </div>
          )}

          <div className={`rounded-3xl p-6 border shadow-sm space-y-4 overflow-x-auto ${cardClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold">Daftar Data Pegawai</h3>
                <p className={`text-xs ${muted}`}>
                  Aktif: <strong className="text-emerald-600">{pegawaiStatusCounts.aktif}</strong> • Nonaktif:{' '}
                  <strong className="text-slate-500">{pegawaiStatusCounts.nonaktif}</strong> • Total: {pegawaiStatusCounts.total}. Pegawai nonaktif tidak masuk hitungan monitoring & rekap harian.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={empSearch}
                  onChange={e => setEmpSearch(e.target.value)}
                  placeholder="Cari nama, NIP, atau jabatan..."
                  className={`${inputClass} pl-9`}
                />
              </div>
              <select
                aria-label="Filter unit pegawai"
                value={empUnitFilter}
                onChange={e => setEmpUnitFilter(e.target.value)}
                className={inputClass}
              >
                <option value="ALL">Semua Unit Kerja</option>
                {unitOptions.map(u => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter status pegawai"
                value={empStatusFilter}
                onChange={e => setEmpStatusFilter(e.target.value as 'ALL' | 'AKTIF' | 'NONAKTIF')}
                className={inputClass}
              >
                <option value="ALL">Semua Status ({pegawaiStatusCounts.total})</option>
                <option value="AKTIF">Aktif ({pegawaiStatusCounts.aktif})</option>
                <option value="NONAKTIF">Nonaktif ({pegawaiStatusCounts.nonaktif})</option>
              </select>
            </div>

            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className={`border-b text-xs uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-600'}`}>
                  <th className="p-3">Nama</th>
                  <th className="p-3">NIP / NIK</th>
                  <th className="p-3">Jabatan</th>
                  <th className="p-3">Unit</th>
                  <th className="p-3">Status</th>
                  {canManageAdmin && <th className="p-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {filteredPegawai.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={`p-5 text-center ${muted}`}>
                      {pegawai.length === 0
                        ? 'Belum ada data pegawai.'
                        : 'Tidak ada data pegawai yang sesuai filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredPegawai.map(p => (
                    <tr
                      key={p.pegawaiId}
                      className={`border-b ${
                        darkMode ? 'border-slate-800' : 'border-slate-100'
                      } ${p.status === 'NONAKTIF' ? 'opacity-65' : ''}`}
                    >
                      <td className="p-3 font-semibold">{p.nama}</td>
                      <td className="p-3 font-mono text-xs">{p.nipNik}</td>
                      <td className="p-3 text-xs">{p.jabatan}</td>
                      <td className="p-3 text-xs">{p.unit}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            p.status === 'AKTIF'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      {canManageAdmin && (
                        <td className="p-3 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setEmpForm({
                                  pegawaiId: p.pegawaiId,
                                  userId: p.userId,
                                  nama: p.nama,
                                  nipNik: p.nipNik,
                                  jabatan: p.jabatan,
                                  unit: p.unit,
                                  email: p.email,
                                  telepon: p.telepon,
                                  status: p.status
                                })
                              }
                              className="text-xs font-bold text-emerald-600 hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={togglingPegawaiId === p.pegawaiId}
                              onClick={() => handleTogglePegawaiStatus(p)}
                              aria-label={`${p.status === 'AKTIF' ? 'Nonaktifkan' : 'Aktifkan'} ${p.nama}`}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition disabled:opacity-50 ${
                                p.status === 'AKTIF'
                                  ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                                  : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              }`}
                            >
                              {togglingPegawaiId === p.pegawaiId
                                ? '...'
                                : p.status === 'AKTIF'
                                  ? 'Nonaktifkan'
                                  : 'Aktifkan'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className={`rounded-3xl p-6 border shadow-sm space-y-4 overflow-x-auto ${cardClass}`}>
            <div>
              <h3 className="text-lg font-bold">Akun Pengguna & Delegasi Peran</h3>
              <p className={`text-xs ${muted}`}>
                Atur peran Kepala Sekolah, Wakil Kepala Sekolah, Admin TU, atau Guru/Pegawai. Setiap perubahan peran atau status akun wajib dikonfirmasi.
              </p>
            </div>

            {pendingUserAction && (
              <div
                role="alertdialog"
                aria-label="Konfirmasi perubahan akun pengguna"
                className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  darkMode ? 'bg-amber-950/30 border-amber-700 text-amber-100' : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-sm">
                    Konfirmasi {pendingUserAction.kind === 'ROLE' ? 'Perubahan Peran' : 'Perubahan Status Akun'}
                  </p>
                  <p>
                    {pendingUserAction.kind === 'ROLE' ? (
                      <>
                        Ubah peran <strong>{pendingUserAction.nama}</strong> dari{' '}
                        <strong>{formatRoleLabel(pendingUserAction.from)}</strong> menjadi{' '}
                        <strong>{formatRoleLabel(pendingUserAction.to)}</strong>?
                      </>
                    ) : (
                      <>
                        Ubah status akun <strong>{pendingUserAction.nama}</strong> dari{' '}
                        <strong>{pendingUserAction.from}</strong> menjadi{' '}
                        <strong>{pendingUserAction.to}</strong>?
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={applyingUserAction}
                    onClick={() => setPendingUserAction(null)}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-200 text-slate-800 hover:bg-slate-300"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={applyingUserAction}
                    onClick={handleConfirmUserAction}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50"
                  >
                    {applyingUserAction ? 'Menyimpan...' : 'Ya, Konfirmasi'}
                  </button>
                </div>
              </div>
            )}

            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className={`border-b text-xs uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-600'}`}>
                  <th className="p-3">Nama</th>
                  <th className="p-3">Unit</th>
                  <th className="p-3">Peran Saat Ini</th>
                  <th className="p-3">Status</th>
                  {canManageAdmin && <th className="p-3">Ubah Peran & Status</th>}
                </tr>
              </thead>
              <tbody>
                {users.map(u => {
                  const lockedRole = u.role === 'SUPERADMIN' && !isSuper;
                  const isSelf = u.uid === profile.uid;
                  return (
                    <tr
                      key={u.uid}
                      className={`border-b ${darkMode ? 'border-slate-800' : 'border-slate-100'} ${
                        u.status === 'NONAKTIF' ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="p-3 font-semibold">
                        {u.nama}
                        {isSelf && <span className="ml-1.5 text-[10px] font-bold text-emerald-600">(Anda)</span>}
                      </td>
                      <td className="p-3 text-xs">{u.unit}</td>
                      <td className="p-3 text-xs font-bold">{formatRoleLabel(u.role)}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            u.status === 'AKTIF'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      {canManageAdmin && (
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label={`Ubah peran ${u.nama}`}
                              value={u.role}
                              disabled={lockedRole}
                              onChange={e => {
                                const nextRole = e.target.value as UserRole;
                                if (nextRole === u.role) return;
                                setPendingUserAction({
                                  kind: 'ROLE',
                                  uid: u.uid,
                                  nama: u.nama,
                                  from: u.role,
                                  to: nextRole
                                });
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs disabled:opacity-50 ${
                                darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300'
                              }`}
                            >
                              <option value="PEGAWAI">Guru / Pegawai</option>
                              <option value="WAKIL_KEPALA_SEKOLAH">Wakil Kepala Sekolah</option>
                              <option value="KEPALA_SEKOLAH">Kepala Sekolah</option>
                              <option value="ADMIN">Admin TU</option>
                              {isSuper && <option value="SUPERADMIN">Super Admin</option>}
                            </select>
                            <button
                              type="button"
                              disabled={lockedRole || isSelf}
                              aria-label={`${u.status === 'AKTIF' ? 'Nonaktifkan akun' : 'Aktifkan akun'} ${u.nama}`}
                              onClick={() =>
                                setPendingUserAction({
                                  kind: 'STATUS',
                                  uid: u.uid,
                                  nama: u.nama,
                                  from: u.status,
                                  to: u.status === 'AKTIF' ? 'NONAKTIF' : 'AKTIF'
                                })
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition disabled:opacity-40 ${
                                u.status === 'AKTIF'
                                  ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                                  : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              }`}
                            >
                              {u.status === 'AKTIF' ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. Announcements */}
      {subTab === 'pengumuman' && (
        <div className="space-y-6">
          <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
            <h3 className="text-lg font-bold">Siarkan Pengumuman Sekolah</h3>
            <form onSubmit={handleSaveAnn} className="space-y-3">
              <input
                type="text"
                placeholder="Judul pengumuman"
                value={annForm.judul}
                onChange={e => setAnnForm({ ...annForm, judul: e.target.value })}
                required
                maxLength={160}
                className={inputClass}
              />
              <textarea
                rows={3}
                placeholder="Isi pengumuman resmi..."
                value={annForm.isi}
                onChange={e => setAnnForm({ ...annForm, isi: e.target.value })}
                required
                maxLength={1200}
                className={inputClass}
              />
              <button
                type="submit"
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-sm font-bold"
              >
                Siarkan Pengumuman
              </button>
            </form>
          </div>

          <div className={`rounded-3xl p-6 border shadow-sm space-y-3 ${cardClass}`}>
            <h3 className="text-lg font-bold">Riwayat Pengumuman</h3>
            {pengumuman.length === 0 ? (
              <p className={`text-sm ${muted}`}>Belum ada pengumuman yang disiarkan.</p>
            ) : (
              pengumuman.map(item => {
                const isEditing = editingAnn?.pengumumanId === item.pengumumanId;
                const isConfirmDelete = confirmDeleteAnnId === item.pengumumanId;
                const isBusy = annBusyId === item.pengumumanId;
                return (
                  <div
                    key={item.pengumumanId}
                    className={`p-4 rounded-2xl border space-y-2 ${
                      darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    {isEditing && editingAnn ? (
                      <form onSubmit={handleUpdateAnn} className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <input
                            type="text"
                            aria-label="Edit judul pengumuman"
                            value={editingAnn.judul}
                            onChange={e => setEditingAnn({ ...editingAnn, judul: e.target.value })}
                            required
                            maxLength={160}
                            className={`${inputClass} sm:col-span-2`}
                          />
                          <input
                            type="date"
                            aria-label="Edit tanggal pengumuman"
                            value={editingAnn.tanggal}
                            onChange={e => setEditingAnn({ ...editingAnn, tanggal: e.target.value })}
                            required
                            className={inputClass}
                          />
                        </div>
                        <textarea
                          rows={3}
                          aria-label="Edit isi pengumuman"
                          value={editingAnn.isi}
                          onChange={e => setEditingAnn({ ...editingAnn, isi: e.target.value })}
                          required
                          maxLength={1200}
                          className={inputClass}
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingAnn(null)}
                            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-slate-200 text-slate-800 hover:bg-slate-300"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50"
                          >
                            {isBusy ? 'Menyimpan...' : 'Simpan Perubahan'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <h4 className="font-bold text-sm">{item.judul}</h4>
                          <span className="text-xs text-emerald-600 font-medium">{item.tanggal}</span>
                        </div>
                        <p className="text-xs whitespace-pre-line">{item.isi}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <p className={`text-[11px] ${muted}`}>Oleh: {item.pembuat}</p>
                          {canManageAdmin && (
                            <div className="flex items-center gap-2">
                              {isConfirmDelete ? (
                                <>
                                  <span className="text-[11px] font-bold text-red-600">Hapus?</span>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteAnn(item)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
                                  >
                                    {isBusy ? '...' : 'Ya, Hapus'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteAnnId(null)}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-200 text-slate-800"
                                  >
                                    Batal
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    aria-label={`Edit pengumuman ${item.judul}`}
                                    onClick={() => {
                                      setConfirmDeleteAnnId(null);
                                      setEditingAnn({
                                        pengumumanId: item.pengumumanId,
                                        judul: item.judul,
                                        isi: item.isi,
                                        tanggal: item.tanggal
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-emerald-700 bg-emerald-100 hover:bg-emerald-200"
                                  >
                                    <Pencil className="w-3 h-3" /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Hapus pengumuman ${item.judul}`}
                                    onClick={() => {
                                      setEditingAnn(null);
                                      setConfirmDeleteAnnId(item.pengumumanId);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-red-700 bg-red-100 hover:bg-red-200"
                                  >
                                    <Trash2 className="w-3 h-3" /> Hapus
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 7. National Holidays */}
      {subTab === 'libur' && (
        <div className="space-y-6">
          {canManageAdmin && (
            <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-lg font-bold">Tambah Hari Libur Nasional / Cuti Bersama</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Pilih tahun preset libur nasional"
                    value={presetYear}
                    onChange={e => {
                      setPresetYear(Number(e.target.value));
                      setShowPresetConfirm(false);
                    }}
                    className={`px-3 py-2 border rounded-xl text-xs font-bold ${
                      darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300'
                    }`}
                  >
                    {AVAILABLE_HOLIDAY_PRESET_YEARS.map(y => (
                      <option key={y} value={y}>
                        Tahun {y}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowPresetConfirm(v => !v)}
                    className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold whitespace-nowrap"
                  >
                    Muat Preset Libur Nasional {presetYear}
                  </button>
                </div>
              </div>

              {showPresetConfirm && (
                <div
                  className={`p-4 rounded-2xl border space-y-2.5 text-xs ${
                    darkMode ? 'bg-teal-950/30 border-teal-800' : 'bg-teal-50/70 border-teal-200'
                  }`}
                >
                  <p className="font-bold text-sm">
                    {missingPresetHolidays.length > 0
                      ? `${missingPresetHolidays.length} hari libur nasional baru tahun ${presetYear} siap ditambahkan`
                      : `Seluruh preset hari libur nasional tahun ${presetYear} sudah tersedia`}
                  </p>
                  <p className={muted}>
                    Tanggal yang sudah tercatat akan dilewati otomatis. Periksa kembali tanggal libur keagamaan sesuai SKB 3 Menteri terbaru.
                  </p>
                  {missingPresetHolidays.length > 0 && (
                    <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 p-2 bg-white/70 dark:bg-slate-900/50 space-y-1">
                      {missingPresetHolidays.map(h => (
                        <div key={h.tanggal} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                            {h.tanggal}
                          </span>
                          <span className="flex-1 truncate">{h.keterangan}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPresetConfirm(false)}
                      className="px-3.5 py-1.5 rounded-lg font-bold bg-slate-200 text-slate-800"
                    >
                      Batal
                    </button>
                    {missingPresetHolidays.length > 0 && (
                      <button
                        type="button"
                        disabled={importingPreset}
                        onClick={handleImportPresetHolidays}
                        className="px-4 py-1.5 rounded-lg font-bold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50"
                      >
                        {importingPreset
                          ? 'Menambahkan...'
                          : `Tambahkan ${missingPresetHolidays.length} Hari Libur`}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <form onSubmit={handleSaveLibur} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="date"
                  value={liburForm.tanggal}
                  onChange={e => setLiburForm({ ...liburForm, tanggal: e.target.value })}
                  required
                  className={inputClass}
                />
                <input
                  type="text"
                  placeholder="Keterangan libur"
                  value={liburForm.keterangan}
                  onChange={e => setLiburForm({ ...liburForm, keterangan: e.target.value })}
                  required
                  maxLength={160}
                  className={inputClass}
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-sm font-bold"
                >
                  Tambah Libur
                </button>
              </form>
            </div>
          )}

          <div className={`rounded-3xl p-6 border shadow-sm overflow-x-auto ${cardClass}`}>
            <h3 className="text-lg font-bold mb-3">Kalender Hari Libur Sekolah</h3>
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className={`border-b text-xs uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-600'}`}>
                  <th className="p-3">Tanggal</th>
                  <th className="p-3">Keterangan</th>
                  {canManageAdmin && <th className="p-3 w-24">Hapus</th>}
                </tr>
              </thead>
              <tbody>
                {libur.map(l => (
                  <tr key={l.liburId} className={`border-b ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
                    <td className="p-3 font-mono font-bold text-emerald-600">{l.tanggal}</td>
                    <td className="p-3">{l.keterangan}</td>
                    {canManageAdmin && (
                      <td className="p-3">
                        <button
                          type="button"
                          aria-label={`Hapus libur ${l.keterangan}`}
                          onClick={() => handleDeleteLibur(l.liburId)}
                          className="p-1.5 text-red-500 hover:bg-red-500/10 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 8. Audit Logs */}
      {subTab === 'audit' && (
        <div className={`rounded-3xl p-6 border shadow-sm overflow-x-auto space-y-4 ${cardClass}`}>
          <div>
            <h3 className="text-lg font-bold">Catatan Audit Perubahan Sistem</h3>
            <p className={`text-xs ${muted}`}>Bersifat append-only dan tidak dapat dihapus.</p>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className={`border-b uppercase ${darkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-600'}`}>
                <th className="p-3">Pelaku</th>
                <th className="p-3">Aksi</th>
                <th className="p-3">Detail</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={3} className={`p-5 text-center ${muted}`}>
                    Belum ada aktivitas tercatat.
                  </td>
                </tr>
              ) : (
                auditLogs.map(log => (
                  <tr key={log.logId} className={`border-b font-mono ${darkMode ? 'border-slate-800' : 'border-slate-100'}`}>
                    <td className="p-3 text-emerald-600 font-bold">{log.actorNama}</td>
                    <td className="p-3 font-bold">{log.aksi}</td>
                    <td className="p-3">{log.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 9. Share via WhatsApp Web */}
      {subTab === 'whatsapp' && (
        <div className={`rounded-3xl p-6 border shadow-sm space-y-4 max-w-xl ${cardClass}`}>
          <div>
            <h3 className="text-lg font-bold">Kirim Pengingat via WhatsApp</h3>
            <p className={`text-xs ${muted}`}>
              Susun pesan pengingat atau ringkasan kehadiran lalu buka langsung di WhatsApp untuk dibagikan ke grup sekolah.
            </p>
          </div>
          <textarea
            rows={5}
            value={waMessage}
            onChange={e => setWaMessage(e.target.value)}
            className={inputClass}
          />
          <a
            href={`https://wa.me/?text=${encodeURIComponent(waMessage)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 px-5 py-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-sm font-bold"
          >
            <MessageSquare className="w-4 h-4" /> Buka di WhatsApp
          </a>
        </div>
      )}

      {/* 9b. Google Sheets Backup & Quota Failover */}
      {subTab === 'sheets' && (
        <SheetsBackupPanel
          profile={profile}
          config={config}
          absensi={absensi}
          pengajuan={pengajuan}
          pegawai={pegawai}
          libur={libur}
          pengumuman={pengumuman}
          auditLogs={auditLogs}
          darkMode={darkMode}
          canManageAdmin={canManageAdmin}
          onConfigUpdated={onConfigUpdated}
          onQueueChanged={() => {
            onQueueChanged?.();
          }}
          onTokenConnected={onTokenConnected}
          onToast={onToast}
        />
      )}

      {/* 10. School Config & JSON Backup */}
      {subTab === 'config' && (
        <div className="space-y-6 max-w-2xl">
          <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
            <h3 className="text-lg font-bold">Konfigurasi Sekolah, Jadwal & Toleransi Keterlambatan</h3>
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div>
                <label htmlFor="cfg-name" className="block text-xs font-bold uppercase mb-1">
                  Nama Sekolah
                </label>
                <input
                  id="cfg-name"
                  type="text"
                  value={configForm.schoolName}
                  onChange={e => setConfigForm({ ...configForm, schoolName: e.target.value })}
                  disabled={!canManageAdmin}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="cfg-addr" className="block text-xs font-bold uppercase mb-1">
                  Alamat Sekolah
                </label>
                <input
                  id="cfg-addr"
                  type="text"
                  value={configForm.schoolAddress}
                  onChange={e => setConfigForm({ ...configForm, schoolAddress: e.target.value })}
                  disabled={!canManageAdmin}
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="cfg-masuk" className="block text-xs font-bold uppercase mb-1">
                    Jam Masuk
                  </label>
                  <input
                    id="cfg-masuk"
                    type="time"
                    value={configForm.jamMasuk}
                    onChange={e => setConfigForm({ ...configForm, jamMasuk: e.target.value })}
                    disabled={!canManageAdmin}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="cfg-pulang" className="block text-xs font-bold uppercase mb-1">
                    Jam Pulang
                  </label>
                  <input
                    id="cfg-pulang"
                    type="time"
                    value={configForm.jamPulang}
                    onChange={e => setConfigForm({ ...configForm, jamPulang: e.target.value })}
                    disabled={!canManageAdmin}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="cfg-tol" className="block text-xs font-bold uppercase mb-1">
                    Toleransi (Menit)
                  </label>
                  <input
                    id="cfg-tol"
                    type="number"
                    min={0}
                    max={120}
                    value={configForm.toleransiMenit}
                    onChange={e => setConfigForm({ ...configForm, toleransiMenit: e.target.value })}
                    disabled={!canManageAdmin}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cfg-lat" className="block text-xs font-bold uppercase mb-1">
                    Latitude Sekolah
                  </label>
                  <input
                    id="cfg-lat"
                    type="number"
                    step="any"
                    value={configForm.schoolLat}
                    onChange={e => setConfigForm({ ...configForm, schoolLat: e.target.value })}
                    disabled={!canManageAdmin}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="cfg-lng" className="block text-xs font-bold uppercase mb-1">
                    Longitude Sekolah
                  </label>
                  <input
                    id="cfg-lng"
                    type="number"
                    step="any"
                    value={configForm.schoolLng}
                    onChange={e => setConfigForm({ ...configForm, schoolLng: e.target.value })}
                    disabled={!canManageAdmin}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="cfg-radius" className="block text-xs font-bold uppercase mb-1">
                    Radius Geofence (m)
                  </label>
                  <input
                    id="cfg-radius"
                    type="number"
                    min={10}
                    max={10000}
                    value={configForm.schoolRadiusM}
                    onChange={e => setConfigForm({ ...configForm, schoolRadiusM: e.target.value })}
                    disabled={!canManageAdmin}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="cfg-acc" className="block text-xs font-bold uppercase mb-1">
                    Maks. Akurasi GPS (m)
                  </label>
                  <input
                    id="cfg-acc"
                    type="number"
                    min={10}
                    max={2000}
                    value={configForm.maxGpsAccuracyM}
                    onChange={e => setConfigForm({ ...configForm, maxGpsAccuracyM: e.target.value })}
                    disabled={!canManageAdmin}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="cfg-cuti" className="block text-xs font-bold uppercase mb-1">
                    Kuota Cuti Tahunan
                  </label>
                  <input
                    id="cfg-cuti"
                    type="number"
                    min={0}
                    max={60}
                    value={configForm.kuotaCutiTahunan}
                    onChange={e => setConfigForm({ ...configForm, kuotaCutiTahunan: e.target.value })}
                    disabled={!canManageAdmin}
                    className={inputClass}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={configForm.allowOutsideGeofence}
                  disabled={!canManageAdmin}
                  onChange={e =>
                    setConfigForm({ ...configForm, allowOutsideGeofence: e.target.checked })
                  }
                />
                Izinkan absen di luar radius geofence (untuk kondisi tugas luar)
              </label>

              {/* Per-day Work Schedule Table */}
              <div
                className={`rounded-2xl p-4 border space-y-3 ${
                  darkMode ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold">Jadwal Kerja Harian (Senin – Minggu)</h4>
                    <p className={`text-[11px] ${muted}`}>
                      Atur jam masuk, pulang, dan toleransi berbeda per hari (misalnya Jumat lebih pendek).
                    </p>
                  </div>
                  {canManageAdmin && (
                    <button
                      type="button"
                      onClick={() => setDailySchedule({ ...DEFAULT_DAILY_SCHEDULE })}
                      className="px-3 py-1.5 bg-emerald-700/10 hover:bg-emerald-700/20 text-emerald-700 dark:text-emerald-300 rounded-xl text-[11px] font-bold"
                    >
                      Terapkan Jumat Pendek (07:00–11:30)
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className={`border-b text-left uppercase ${darkMode ? 'border-slate-700 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                        <th className="py-2 pr-2">Hari</th>
                        <th className="py-2 px-2">Aktif</th>
                        <th className="py-2 px-2">Masuk</th>
                        <th className="py-2 px-2">Pulang</th>
                        <th className="py-2 pl-2">Toleransi (mnt)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {DAY_KEYS.map((dayKey: DayKey) => {
                        const row = dailySchedule[dayKey];
                        const updateDay = (patch: Partial<typeof row>) =>
                          setDailySchedule(prev => ({
                            ...prev,
                            [dayKey]: { ...prev[dayKey], ...patch }
                          }));
                        return (
                          <tr
                            key={dayKey}
                            className={`border-b ${darkMode ? 'border-slate-700/60' : 'border-slate-200/70'}`}
                          >
                            <td className="py-2 pr-2 font-bold whitespace-nowrap">
                              {DAY_LABELS[dayKey]}
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="checkbox"
                                aria-label={`Aktifkan hari ${DAY_LABELS[dayKey]}`}
                                checked={row.aktif}
                                disabled={!canManageAdmin}
                                onChange={e => updateDay({ aktif: e.target.checked })}
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="time"
                                aria-label={`Jam masuk ${DAY_LABELS[dayKey]}`}
                                value={row.jamMasuk}
                                disabled={!canManageAdmin || !row.aktif}
                                onChange={e => updateDay({ jamMasuk: e.target.value })}
                                className={`px-2 py-1 border rounded-lg text-xs ${
                                  darkMode
                                    ? 'bg-slate-900 border-slate-700 text-white disabled:opacity-40'
                                    : 'bg-white border-slate-300 disabled:opacity-40'
                                }`}
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="time"
                                aria-label={`Jam pulang ${DAY_LABELS[dayKey]}`}
                                value={row.jamPulang}
                                disabled={!canManageAdmin || !row.aktif}
                                onChange={e => updateDay({ jamPulang: e.target.value })}
                                className={`px-2 py-1 border rounded-lg text-xs ${
                                  darkMode
                                    ? 'bg-slate-900 border-slate-700 text-white disabled:opacity-40'
                                    : 'bg-white border-slate-300 disabled:opacity-40'
                                }`}
                              />
                            </td>
                            <td className="py-2 pl-2">
                              <input
                                type="number"
                                min={0}
                                max={120}
                                aria-label={`Toleransi ${DAY_LABELS[dayKey]}`}
                                value={row.toleransiMenit}
                                disabled={!canManageAdmin || !row.aktif}
                                onChange={e =>
                                  updateDay({ toleransiMenit: Number(e.target.value) || 0 })
                                }
                                className={`w-16 px-2 py-1 border rounded-lg text-xs ${
                                  darkMode
                                    ? 'bg-slate-900 border-slate-700 text-white disabled:opacity-40'
                                    : 'bg-white border-slate-300 disabled:opacity-40'
                                }`}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {canManageAdmin && (
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-sm font-bold"
                >
                  Simpan Konfigurasi
                </button>
              )}
            </form>
          </div>

          <div className={`rounded-3xl p-6 border shadow-sm space-y-3 ${cardClass}`}>
            <h3 className="text-lg font-bold flex items-center gap-2">
              <Database className="w-5 h-5 text-emerald-600" /> Pencadangan Data Sistem (JSON)
            </h3>
            <p className={`text-xs ${muted}`}>
              Unduh salinan data terstruktur (konfigurasi, pegawai, log absensi, pengajuan, libur, pengumuman, audit).
            </p>
            <button
              type="button"
              onClick={handleBackup}
              className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-sm font-bold inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" /> Unduh Cadangan JSON
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
