import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Save,
  User
} from 'lucide-react';
import {
  Absensi,
  DAY_LABELS,
  HariLibur,
  Pengajuan,
  PersonalCalendarDay,
  PersonalDayStatus,
  SchoolConfig,
  UserPrivateInfo,
  UserProfile
} from '../types';
import {
  buildPersonalCalendarMonth,
  formatRoleLabel,
  getLocalDateAndTime
} from '../utils/attendance';
import { downloadPersonalExcel, downloadPersonalPdf } from '../utils/exports';
import { updateOwnProfileAndPrivateInfo } from '../services/firestoreService';

interface PersonalProfileTabProps {
  profile: UserProfile;
  privateInfo: UserPrivateInfo | null;
  userEmail: string;
  config: SchoolConfig;
  absensi: Absensi[];
  pengajuan: Pengajuan[];
  libur: HariLibur[];
  darkMode: boolean;
  onProfileUpdated: (nextProfile: UserProfile, nextPrivate: UserPrivateInfo) => void;
  onToast: (text: string, type: 'success' | 'error' | 'info') => void;
}

const WEEKDAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function getStatusStyles(status: PersonalDayStatus, darkMode: boolean): string {
  switch (status) {
    case 'TEPAT_WAKTU':
      return darkMode
        ? 'bg-emerald-900/50 border-emerald-700 text-emerald-200'
        : 'bg-emerald-50 border-emerald-300 text-emerald-900';
    case 'TERLAMBAT':
      return darkMode
        ? 'bg-amber-900/50 border-amber-700 text-amber-200'
        : 'bg-amber-50 border-amber-300 text-amber-900';
    case 'IZIN':
      return darkMode
        ? 'bg-sky-900/50 border-sky-700 text-sky-200'
        : 'bg-sky-50 border-sky-300 text-sky-900';
    case 'LIBUR':
      return darkMode
        ? 'bg-purple-900/40 border-purple-700 text-purple-200'
        : 'bg-purple-50 border-purple-200 text-purple-900';
    case 'ALPA':
      return darkMode
        ? 'bg-rose-900/40 border-rose-700 text-rose-200'
        : 'bg-rose-50 border-rose-200 text-rose-800';
    case 'OFF':
      return darkMode
        ? 'bg-slate-800/40 border-slate-800 text-slate-500'
        : 'bg-slate-100 border-slate-200 text-slate-400';
    default:
      return darkMode
        ? 'bg-slate-900 border-slate-800 text-slate-300'
        : 'bg-white border-slate-200 text-slate-700';
  }
}

function getStatusShortLabel(status: PersonalDayStatus): string {
  switch (status) {
    case 'TEPAT_WAKTU':
      return 'Hadir';
    case 'TERLAMBAT':
      return 'Telat';
    case 'IZIN':
      return 'Izin';
    case 'LIBUR':
      return 'Libur';
    case 'ALPA':
      return 'Alpa';
    case 'OFF':
      return 'Off';
    default:
      return '';
  }
}

export default function PersonalProfileTab({
  profile,
  privateInfo,
  userEmail,
  config,
  absensi,
  pengajuan,
  libur,
  darkMode,
  onProfileUpdated,
  onToast
}: PersonalProfileTabProps) {
  const todayInfo = getLocalDateAndTime(new Date(), config.timezone);
  const [selectedMonth, setSelectedMonth] = useState(todayInfo.bulan);
  const [selectedDay, setSelectedDay] = useState<PersonalCalendarDay | null>(null);

  // Self-service profile form state
  const [nama, setNama] = useState(profile.nama);
  const [jabatan, setJabatan] = useState(profile.jabatan || '');
  const [unit, setUnit] = useState(profile.unit || 'Dewan Guru');
  const [nipNik, setNipNik] = useState(privateInfo?.nipNik || '');
  const [telepon, setTelepon] = useState(privateInfo?.telepon || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNama(profile.nama);
    setJabatan(profile.jabatan || '');
    setUnit(profile.unit || 'Dewan Guru');
  }, [profile]);

  useEffect(() => {
    setNipNik(privateInfo?.nipNik || '');
    setTelepon(privateInfo?.telepon || '');
  }, [privateInfo]);

  const calendar = useMemo(
    () =>
      buildPersonalCalendarMonth({
        month: selectedMonth,
        userId: profile.uid,
        absensiList: absensi,
        pengajuanList: pengajuan,
        liburList: libur,
        dailySchedule: config.dailySchedule,
        todayStr: todayInfo.tanggal
      }),
    [selectedMonth, profile.uid, absensi, pengajuan, libur, config.dailySchedule, todayInfo.tanggal]
  );

  useEffect(() => {
    const todayMatch = calendar.days.find(d => d.tanggal === todayInfo.tanggal);
    setSelectedDay(todayMatch || calendar.days[0] || null);
  }, [calendar, todayInfo.tanggal]);

  const cardClass = darkMode
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const inputClass = `w-full px-3.5 py-2.5 border rounded-xl text-sm ${
    darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
  }`;
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateOwnProfileAndPrivateInfo(profile, privateInfo, {
        nama,
        jabatan,
        unit,
        nipNik,
        telepon,
        email: userEmail || privateInfo?.email || ''
      });
      onProfileUpdated(updated.profile, updated.privateInfo);
      onToast('Profil mandiri berhasil diperbarui.', 'success');
    } catch (error) {
      onToast(
        error instanceof Error ? error.message : 'Gagal memperbarui profil pegawai.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadExcel = () => {
    try {
      downloadPersonalExcel(calendar, profile, privateInfo, config.schoolName);
      onToast(`Rekap pribadi Excel (${selectedMonth}) berhasil diunduh.`, 'success');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal membuat file Excel pribadi.', 'error');
    }
  };

  const handleDownloadPdf = () => {
    try {
      downloadPersonalPdf(calendar, profile, privateInfo, config);
      onToast(`Rekap pribadi PDF (${selectedMonth}) berhasil diunduh.`, 'success');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal membuat file PDF pribadi.', 'error');
    }
  };

  const s = calendar.summary;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left 2 Columns: Personal Monthly Attendance Calendar */}
      <div className="lg:col-span-2 space-y-6">
        <div className={`rounded-3xl p-6 border shadow-sm space-y-5 ${cardClass}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold flex items-center gap-2">
                <Calendar className="w-5 h-5 text-emerald-600" />
                Kalender Kehadiran Pribadi
              </h2>
              <p className={`text-xs mt-0.5 ${muted}`}>
                Pantau riwayat hadir, keterlambatan, izin/cuti, dan hari libur sesuai jadwal kerja harian.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="personal-cal-month" className="sr-only">
                Pilih Bulan
              </label>
              <input
                id="personal-cal-month"
                type="month"
                value={selectedMonth}
                onChange={e => setSelectedMonth(e.target.value)}
                className={`px-3 py-2 border rounded-xl text-xs font-bold ${
                  darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300'
                }`}
              />
              <button
                type="button"
                onClick={handleDownloadExcel}
                className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-4 h-4" /> Excel
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" /> PDF
              </button>
            </div>
          </div>

          {/* Monthly KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
            <div className={`p-3 rounded-2xl border ${darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-emerald-50 border-emerald-100'}`}>
              <p className="text-[11px] font-bold uppercase text-emerald-600">Hadir</p>
              <p className="text-lg font-extrabold">{s.hadir}/{s.workingDays}</p>
            </div>
            <div className={`p-3 rounded-2xl border ${darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-teal-50 border-teal-100'}`}>
              <p className="text-[11px] font-bold uppercase text-teal-600">Tepat</p>
              <p className="text-lg font-extrabold">{s.tepatWaktu}</p>
            </div>
            <div className={`p-3 rounded-2xl border ${darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-amber-50 border-amber-100'}`}>
              <p className="text-[11px] font-bold uppercase text-amber-600">Telat</p>
              <p className="text-lg font-extrabold">{s.terlambat}</p>
            </div>
            <div className={`p-3 rounded-2xl border ${darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-sky-50 border-sky-100'}`}>
              <p className="text-[11px] font-bold uppercase text-sky-600">Izin/Cuti</p>
              <p className="text-lg font-extrabold">{s.izin}</p>
            </div>
            <div className={`col-span-2 sm:col-span-1 p-3 rounded-2xl border ${darkMode ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
              <p className="text-[11px] font-bold uppercase text-emerald-600">Disiplin</p>
              <p className="text-lg font-extrabold">{s.persentase}%</p>
            </div>
          </div>

          {/* 7-column Calendar Grid */}
          <div>
            <div className="grid grid-cols-7 gap-1.5 mb-1.5">
              {WEEKDAY_HEADERS.map(label => (
                <div
                  key={label}
                  className={`text-center text-[11px] font-extrabold uppercase py-1 ${muted}`}
                >
                  {label}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: calendar.leadingEmptySlots }).map((_, idx) => (
                <div key={`empty-${idx}`} className="h-14 sm:h-16" aria-hidden="true" />
              ))}
              {calendar.days.map(day => {
                const isSelected = selectedDay?.tanggal === day.tanggal;
                const isToday = day.tanggal === todayInfo.tanggal;
                return (
                  <button
                    key={day.tanggal}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`h-14 sm:h-16 p-1.5 rounded-xl border text-left flex flex-col justify-between transition ${getStatusStyles(
                      day.status,
                      darkMode
                    )} ${isSelected ? 'ring-2 ring-emerald-600 ring-offset-1' : ''} ${
                      isToday ? 'font-extrabold' : ''
                    }`}
                  >
                    <span className="text-xs leading-none">{day.dayNumber}</span>
                    <span className="text-[9px] sm:text-[10px] font-bold truncate leading-none">
                      {getStatusShortLabel(day.status)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap gap-3 text-[11px] pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Tepat Waktu
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Terlambat
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" /> Izin / Cuti
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-purple-500" /> Hari Libur
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Alpa
            </span>
          </div>

          {/* Selected Day Inspector */}
          {selectedDay && (
            <div
              className={`p-4 rounded-2xl border space-y-2 text-xs ${
                darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-extrabold text-sm">
                  {DAY_LABELS[selectedDay.dayKey]}, {selectedDay.tanggal}
                </p>
                <span className="font-bold text-emerald-600">
                  {selectedDay.holidayLabel
                    ? `Libur: ${selectedDay.holidayLabel}`
                    : selectedDay.status === 'OFF'
                      ? 'Bukan Hari Kerja'
                      : selectedDay.status === 'BELUM'
                        ? 'Jadwal Mendatang / Belum Absen'
                        : selectedDay.status === 'ALPA'
                          ? 'Tidak Ada Catatan Kehadiran'
                          : selectedDay.status === 'IZIN'
                            ? `Pengajuan ${selectedDay.leave?.jenis}`
                            : selectedDay.status === 'TERLAMBAT'
                              ? `Terlambat ${selectedDay.masuk?.terlambatMenit || 0} menit`
                              : 'Hadir Tepat Waktu'}
                </span>
              </div>

              {(selectedDay.masuk || selectedDay.pulang) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Masuk: <strong>{selectedDay.masuk?.waktuLokal || '-'}</strong>{' '}
                      {selectedDay.masuk ? `(${selectedDay.masuk.jarakM} m)` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-sky-600 shrink-0" />
                    <span>
                      Pulang: <strong>{selectedDay.pulang?.waktuLokal || '-'}</strong>{' '}
                      {selectedDay.pulang ? `(${selectedDay.pulang.jarakM} m)` : ''}
                    </span>
                  </div>
                </div>
              )}

              {selectedDay.leave && (
                <p className={muted}>
                  Keterangan pengajuan: {selectedDay.leave.alasan} (Disetujui oleh{' '}
                  {selectedDay.leave.diprosesOleh || 'Pimpinan'})
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Self-Service Staff Profile */}
      <div className={`rounded-3xl p-6 border shadow-sm space-y-5 h-fit ${cardClass}`}>
        <div className="space-y-1">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <User className="w-5 h-5 text-emerald-600" />
            Profil Mandiri Pegawai
          </h3>
          <p className={`text-xs ${muted}`}>
            Perbarui identitas kepegawaian Anda sendiri. Perubahan email dan peran hanya melalui administrator.
          </p>
        </div>

        <div
          className={`p-3.5 rounded-2xl border text-xs space-y-1 ${
            darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-emerald-50/70 border-emerald-100'
          }`}
        >
          <p className="font-bold text-emerald-600">{formatRoleLabel(profile.role)}</p>
          <p className="font-mono break-all opacity-85">{userEmail || privateInfo?.email || '-'}</p>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-3.5">
          <div>
            <label htmlFor="prof-nama" className="block text-xs font-bold uppercase mb-1">
              Nama Lengkap
            </label>
            <input
              id="prof-nama"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={nama}
              onChange={e => setNama(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="prof-nip" className="block text-xs font-bold uppercase mb-1">
              NIP / NIK
            </label>
            <input
              id="prof-nip"
              type="text"
              maxLength={40}
              value={nipNik}
              onChange={e => setNipNik(e.target.value)}
              placeholder="Contoh: 198501012010011001"
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="prof-jabatan" className="block text-xs font-bold uppercase mb-1">
              Jabatan
            </label>
            <input
              id="prof-jabatan"
              type="text"
              maxLength={120}
              value={jabatan}
              onChange={e => setJabatan(e.target.value)}
              placeholder="Contoh: Guru Kelas 5A"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="prof-unit" className="block text-xs font-bold uppercase mb-1">
              Unit Kerja
            </label>
            <input
              id="prof-unit"
              type="text"
              maxLength={80}
              value={unit}
              onChange={e => setUnit(e.target.value)}
              placeholder="Contoh: Dewan Guru"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="prof-telp" className="block text-xs font-bold uppercase mb-1">
              No. Telepon / WhatsApp
            </label>
            <input
              id="prof-telp"
              type="text"
              maxLength={30}
              value={telepon}
              onChange={e => setTelepon(e.target.value)}
              placeholder="Contoh: 081234567890"
              className={`${inputClass} font-mono`}
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Profil Saya'}
          </button>
        </form>
      </div>
    </div>
  );
}
