import React, { useMemo, useState } from 'react';
import { AlertCircle, CalendarDays, CheckCircle2, Eye, FileText, Paperclip, Send, Trash2, XCircle } from 'lucide-react';
import { HariLibur, Pengajuan, RequestType, SchoolConfig, UserProfile } from '../types';
import {
  computeLeaveQuotaSummary,
  countWorkingDaysInRange,
  findOverlappingLeaveRequest,
  getLocalDateAndTime,
  normalizeDailySchedule
} from '../utils/attendance';
import { cancelPendingLeaveRequest, createLeaveRequest } from '../services/firestoreService';

interface LeaveRequestTabProps {
  profile: UserProfile;
  config?: SchoolConfig;
  requests: Pengajuan[];
  libur?: HariLibur[];
  unseenDecisions?: Pengajuan[];
  darkMode: boolean;
  onDismissDecisions?: (ids?: string[]) => void;
  onRefresh: () => Promise<void>;
  onToast: (text: string, type: 'success' | 'error' | 'info') => void;
}

export default function LeaveRequestTab({
  profile,
  config,
  requests,
  libur = [],
  unseenDecisions = [],
  darkMode,
  onDismissDecisions,
  onRefresh,
  onToast
}: LeaveRequestTabProps) {
  const [jenis, setJenis] = useState<RequestType>('IZIN');
  const [mulai, setMulai] = useState('');
  const [selesai, setSelesai] = useState('');
  const [alasan, setAlasan] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileData, setFileData] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const todayInfo = useMemo(
    () => getLocalDateAndTime(new Date(), config?.timezone || 'Asia/Jakarta'),
    [config?.timezone]
  );
  const currentYear = todayInfo.tanggal.slice(0, 4);
  const effectiveSchedule = useMemo(
    () =>
      config
        ? normalizeDailySchedule(config.dailySchedule, config)
        : undefined,
    [config]
  );
  const quota = useMemo(
    () =>
      computeLeaveQuotaSummary({
        pengajuanList: requests,
        userId: profile.uid,
        year: currentYear,
        kuotaTahunan: config?.kuotaCutiTahunan ?? 12,
        liburList: libur,
        dailySchedule: effectiveSchedule
      }),
    [requests, profile.uid, currentYear, config?.kuotaCutiTahunan, libur, effectiveSchedule]
  );

  const selectedWorkingDays = useMemo(
    () => (mulai && selesai && selesai >= mulai ? countWorkingDaysInRange(mulai, selesai, libur, effectiveSchedule) : 0),
    [mulai, selesai, libur, effectiveSchedule]
  );

  const overlappingRequest = useMemo(
    () =>
      mulai && selesai && selesai >= mulai
        ? findOverlappingLeaveRequest(requests, profile.uid, mulai, selesai)
        : null,
    [requests, profile.uid, mulai, selesai]
  );

  const exceedsQuota = jenis === 'CUTI' && selectedWorkingDays > quota.sisaCutiHari;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 170 * 1024) {
      onToast('Ukuran lampiran maksimal 170 KB agar dapat disimpan di database.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFileName(file.name);
      setFileData(String(reader.result || ''));
      onToast(`Lampiran "${file.name}" siap dikirim.`, 'info');
    };
    reader.readAsDataURL(file);
  };

  const handleCancelRequest = async (req: Pengajuan) => {
    setCancellingId(req.pengajuanId);
    try {
      await cancelPendingLeaveRequest(profile, req.pengajuanId, `${req.jenis} ${req.tanggalMulai}`);
      onToast('Pengajuan yang menunggu berhasil dibatalkan.', 'info');
      setConfirmCancelId(null);
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal membatalkan pengajuan.', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (overlappingRequest) {
      onToast(
        `Tanggal bentrok dengan pengajuan ${overlappingRequest.jenis} (${overlappingRequest.tanggalMulai} s.d. ${overlappingRequest.tanggalSelesai}, ${overlappingRequest.status}).`,
        'error'
      );
      return;
    }
    if (exceedsQuota) {
      onToast(
        `Durasi cuti (${selectedWorkingDays} hari kerja) melebihi sisa kuota cuti tahunan Anda (${quota.sisaCutiHari} hari).`,
        'error'
      );
      return;
    }
    setSubmitting(true);
    try {
      const outcome = await createLeaveRequest({
        profile,
        config,
        jenis,
        tanggalMulai: mulai,
        tanggalSelesai: selesai,
        alasan,
        fileName,
        fileData
      });
      const destMsg =
        outcome === 'SHEETS_FAILOVER'
          ? ' (Limit Firestore: tersimpan aman ke Google Sheets).'
          : outcome === 'LOCAL_QUEUE'
            ? ' (Limit Firestore: masuk antrian failover lokal).'
            : outcome === 'FIRESTORE_AND_SHEETS'
              ? ' (Firestore & Google Sheets).'
              : '.';
      onToast(
        `Pengajuan berhasil dikirim ke pimpinan sekolah${destMsg}`,
        outcome === 'LOCAL_QUEUE' || outcome === 'SHEETS_FAILOVER' ? 'info' : 'success'
      );
      setMulai('');
      setSelesai('');
      setAlasan('');
      setFileName('');
      setFileData('');
      await onRefresh();
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal mengirim pengajuan.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const cardClass = darkMode
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const inputClass = `w-full px-3.5 py-2.5 border rounded-xl text-sm ${
    darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
  }`;

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {unseenDecisions.length > 0 && (
        <div
          className={`rounded-3xl p-5 border shadow-sm space-y-3 ${
            darkMode
              ? 'bg-slate-900 border-emerald-700 text-slate-100'
              : 'bg-emerald-50/70 border-emerald-200 text-slate-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-sm">
              Pemberitahuan Keputusan Pengajuan ({unseenDecisions.length})
            </h3>
            {onDismissDecisions && (
              <button
                type="button"
                onClick={() => onDismissDecisions()}
                className="text-xs font-bold text-emerald-700 hover:underline"
              >
                Tandai Semua Dibaca
              </button>
            )}
          </div>
          <div className="space-y-2">
            {unseenDecisions.map(req => {
              const approved = req.status === 'DISETUJUI';
              return (
                <div
                  key={req.pengajuanId}
                  className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 ${
                    approved
                      ? darkMode
                        ? 'bg-emerald-950/50 border-emerald-800 text-emerald-100'
                        : 'bg-white border-emerald-200 text-emerald-950'
                      : darkMode
                        ? 'bg-red-950/50 border-red-800 text-red-100'
                        : 'bg-white border-red-200 text-red-950'
                  }`}
                >
                  <div className="flex items-start gap-2.5 text-xs">
                    {approved ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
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
                  {onDismissDecisions && (
                    <button
                      type="button"
                      onClick={() => onDismissDecisions([req.pengajuanId])}
                      className="text-[11px] font-bold opacity-70 hover:opacity-100 whitespace-nowrap"
                    >
                      Tutup
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-emerald-600" /> Kuota Cuti Tahunan {currentYear}
          </h2>
          <span className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Hanya menghitung hari kerja untuk pengajuan Cuti
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={`p-3.5 rounded-2xl border ${darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-emerald-50 border-emerald-100'}`}>
            <p className="text-[11px] font-bold uppercase text-emerald-600">Sisa Cuti</p>
            <p className="text-2xl font-extrabold mt-0.5">{quota.sisaCutiHari} Hari</p>
          </div>
          <div className={`p-3.5 rounded-2xl border ${darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
            <p className="text-[11px] font-bold uppercase opacity-70">Terpakai</p>
            <p className="text-2xl font-extrabold mt-0.5">
              {quota.cutiTerpakaiHari}/{quota.kuotaTahunan}
            </p>
          </div>
          <div className={`p-3.5 rounded-2xl border ${darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-amber-50 border-amber-100'}`}>
            <p className="text-[11px] font-bold uppercase text-amber-600">Cuti Menunggu</p>
            <p className="text-2xl font-extrabold mt-0.5">{quota.cutiMenungguHari} Hari</p>
          </div>
          <div className={`p-3.5 rounded-2xl border ${darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-sky-50 border-sky-100'}`}>
            <p className="text-[11px] font-bold uppercase text-sky-600">Izin/Sakit/Tugas</p>
            <p className="text-2xl font-extrabold mt-0.5">{quota.izinSakitLainCount} Kali</p>
          </div>
        </div>
      </div>

      <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
        <h2 className="text-xl font-bold flex items-center gap-2">
          <FileText className="w-5 h-5 text-emerald-600" /> Ajukan Izin, Sakit, Cuti, atau Tugas Luar
        </h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="req-jenis" className="block text-xs font-bold uppercase mb-1">
                Jenis
              </label>
              <select
                id="req-jenis"
                value={jenis}
                onChange={e => setJenis(e.target.value as RequestType)}
                className={inputClass}
              >
                <option value="IZIN">Izin</option>
                <option value="SAKIT">Sakit</option>
                <option value="CUTI">Cuti</option>
                <option value="TUGAS_LUAR">Tugas Luar</option>
              </select>
            </div>
            <div>
              <label htmlFor="req-mulai" className="block text-xs font-bold uppercase mb-1">
                Tanggal Mulai
              </label>
              <input
                id="req-mulai"
                type="date"
                value={mulai}
                onChange={e => setMulai(e.target.value)}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="req-selesai" className="block text-xs font-bold uppercase mb-1">
                Tanggal Selesai
              </label>
              <input
                id="req-selesai"
                type="date"
                value={selesai}
                onChange={e => setSelesai(e.target.value)}
                required
                className={inputClass}
              />
            </div>
          </div>

          {mulai && selesai && selesai >= mulai && (
            <div
              className={`p-3 rounded-2xl border text-xs flex items-start gap-2 ${
                overlappingRequest || exceedsQuota
                  ? darkMode
                    ? 'bg-red-950/40 border-red-800 text-red-200'
                    : 'bg-red-50 border-red-200 text-red-900'
                  : darkMode
                    ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  Durasi efektif: {selectedWorkingDays} hari kerja (di luar akhir pekan/libur rutin & libur nasional).
                </p>
                {overlappingRequest && (
                  <p>
                    Bentrok dengan pengajuan {overlappingRequest.jenis} ({overlappingRequest.tanggalMulai} s.d.{' '}
                    {overlappingRequest.tanggalSelesai}, status {overlappingRequest.status}).
                  </p>
                )}
                {exceedsQuota && (
                  <p>
                    Melebihi sisa kuota cuti tahunan Anda ({quota.sisaCutiHari} hari kerja tersisa).
                  </p>
                )}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="req-alasan" className="block text-xs font-bold uppercase mb-1">
              Alasan Pengajuan
            </label>
            <textarea
              id="req-alasan"
              rows={3}
              value={alasan}
              onChange={e => setAlasan(e.target.value)}
              minLength={5}
              maxLength={600}
              required
              placeholder="Jelaskan alasan pengajuan secara jelas..."
              className={inputClass}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-dashed border-emerald-500 text-emerald-600 text-xs font-bold cursor-pointer hover:bg-emerald-500/10 transition">
              <Paperclip className="w-4 h-4" />
              {fileName ? `Terlampir: ${fileName}` : 'Lampirkan Surat/Bukti (maks 170 KB)'}
              <input type="file" accept="image/*,.pdf" onChange={handleFileChange} className="hidden" />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition"
            >
              <Send className="w-4 h-4" /> {submitting ? 'Mengirim...' : 'Kirim Pengajuan'}
            </button>
          </div>
        </form>
      </div>

      <div className={`rounded-3xl p-6 border shadow-sm space-y-4 ${cardClass}`}>
        <h3 className="text-lg font-bold">Riwayat Pengajuan</h3>
        {requests.length === 0 ? (
          <p className={`text-sm ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Belum ada riwayat pengajuan.
          </p>
        ) : (
          <div className="space-y-3">
            {requests.map(req => (
              <div
                key={req.pengajuanId}
                className={`p-4 rounded-2xl border space-y-1.5 ${
                  darkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-emerald-600">{req.jenis}</span>
                    <span className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      {req.tanggalMulai} s.d. {req.tanggalSelesai}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      req.status === 'DISETUJUI'
                        ? 'bg-emerald-100 text-emerald-800'
                        : req.status === 'DITOLAK'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
                <p className="text-sm">{req.alasan}</p>
                {req.fileData && (
                  <a
                    href={req.fileData}
                    download={req.fileName || 'lampiran'}
                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 underline"
                  >
                    <Eye className="w-3.5 h-3.5" /> Unduh Lampiran ({req.fileName || 'bukti'})
                  </a>
                )}
                {req.diprosesOleh && (
                  <p className={`text-xs italic ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Diproses oleh {req.diprosesOleh}
                    {req.catatanAdmin ? `: "${req.catatanAdmin}"` : ''}
                  </p>
                )}
                {req.userId === profile.uid && req.status === 'MENUNGGU' && (
                  <div className="pt-1.5 flex flex-wrap items-center gap-2">
                    {confirmCancelId === req.pengajuanId ? (
                      <>
                        <span className="text-xs font-semibold text-red-600">
                          Yakin batalkan pengajuan ini?
                        </span>
                        <button
                          type="button"
                          disabled={cancellingId === req.pengajuanId}
                          onClick={() => handleCancelRequest(req)}
                          className="px-3 py-1 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold"
                        >
                          {cancellingId === req.pengajuanId ? 'Membatalkan...' : 'Ya, Batalkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold ${
                            darkMode ? 'bg-slate-700 text-slate-200' : 'bg-slate-200 text-slate-800'
                          }`}
                        >
                          Tidak
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(req.pengajuanId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-300 text-red-600 hover:bg-red-50 text-xs font-bold transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Batalkan Pengajuan
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
