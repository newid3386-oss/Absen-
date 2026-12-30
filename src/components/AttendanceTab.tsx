import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  LogOut,
  MapPin,
  PenTool,
  Upload,
  UserCheck
} from 'lucide-react';
import GeofenceMap from './GeofenceMap';
import { Absensi, SchoolConfig, UserProfile } from '../types';
import {
  evaluateCheckInStatus,
  evaluateEarlyCheckout,
  getEffectiveDaySchedule,
  getLocalDateAndTime,
  haversineDistance,
  isAdminRole
} from '../utils/attendance';
import { formatSelfieWatermarkLines, SelfieWatermarkMeta } from '../utils/pegawaiImport';
import { recordAttendance } from '../services/firestoreService';

interface AttendanceTabProps {
  profile: UserProfile;
  config: SchoolConfig;
  existingToday: Absensi[];
  darkMode: boolean;
  onSuccess: (record: Absensi) => void;
  onToast: (text: string, type: 'success' | 'error' | 'info') => void;
}

function stampImageWithWatermark(
  imgSource: HTMLImageElement | HTMLVideoElement,
  meta: SelfieWatermarkMeta,
  maxW = 460,
  quality = 0.68
): string {
  const srcW = imgSource instanceof HTMLVideoElement ? imgSource.videoWidth || 640 : imgSource.naturalWidth || 640;
  const srcH = imgSource instanceof HTMLVideoElement ? imgSource.videoHeight || 480 : imgSource.naturalHeight || 480;
  const scale = Math.min(1, maxW / srcW);
  const w = Math.max(240, Math.round(srcW * scale));
  const h = Math.max(180, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(imgSource, 0, 0, w, h);

  const lines = formatSelfieWatermarkLines(meta);
  const fontSize = Math.max(10, Math.min(13, Math.round(w * 0.028)));
  const lineHeight = fontSize + 5;
  const padX = 10;
  const padY = 8;
  const barHeight = lines.length * lineHeight + padY * 2;

  ctx.fillStyle = 'rgba(2, 44, 34, 0.78)';
  ctx.fillRect(0, h - barHeight, w, barHeight);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(0, h - barHeight, 4, barHeight);

  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    ctx.font =
      idx === 0
        ? `bold ${fontSize}px ui-monospace, SFMono-Regular, monospace`
        : `${Math.max(9.5, fontSize - 1)}px system-ui, sans-serif`;
    ctx.fillStyle = idx === 0 ? '#a7f3d0' : '#f8fafc';
    ctx.fillText(line, padX + 2, h - barHeight + padY + idx * lineHeight, w - padX * 2 - 4);
  });

  return canvas.toDataURL('image/jpeg', quality);
}

function captureRawImageDataUrl(imgSource: HTMLImageElement | HTMLVideoElement, maxW = 460, quality = 0.85): string {
  const srcW = imgSource instanceof HTMLVideoElement ? imgSource.videoWidth || 640 : imgSource.naturalWidth || 640;
  const srcH = imgSource instanceof HTMLVideoElement ? imgSource.videoHeight || 480 : imgSource.naturalHeight || 480;
  const scale = Math.min(1, maxW / srcW);
  const w = Math.max(240, Math.round(srcW * scale));
  const h = Math.max(180, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(imgSource, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

export default function AttendanceTab({
  profile,
  config,
  existingToday,
  darkMode,
  onSuccess,
  onToast
}: AttendanceTabProps) {
  const hasMasuk = existingToday.some(a => a.jenis === 'MASUK');
  const [jenis, setJenis] = useState<'MASUK' | 'PULANG'>(hasMasuk ? 'PULANG' : 'MASUK');
  const [gps, setGps] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [rawPhotoData, setRawPhotoData] = useState('');
  const [photoCapturedAt, setPhotoCapturedAt] = useState<Date | null>(null);
  const [photoData, setPhotoData] = useState('');
  const [catatan, setCatatan] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(240, rect.width) * ratio;
    canvas.height = 150 * ratio;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#065f46';
  }, []);

  useEffect(() => {
    return () => {
      if (videoRef.current?.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  const todaySchedule = getEffectiveDaySchedule(config, now);
  const liveEval = evaluateCheckInStatus(
    now,
    todaySchedule.jamMasuk,
    todaySchedule.toleransiMenit,
    config.timezone
  );
  const earlyEval = evaluateEarlyCheckout(now, todaySchedule.jamPulang, config.timezone);
  const distanceM = gps ? haversineDistance(gps.lat, gps.lng, config.schoolLat, config.schoolLng) : null;
  const inArea = distanceM !== null ? distanceM <= config.schoolRadiusM : null;

  const canSimulateGps = isAdminRole(profile.role);

  useEffect(() => {
    if (!rawPhotoData || !photoCapturedAt) {
      return;
    }
    const localTime = getLocalDateAndTime(photoCapturedAt, config.timezone);
    const meta: SelfieWatermarkMeta = {
      schoolName: config.schoolName,
      userName: profile.nama,
      jenis,
      tanggal: localTime.tanggal,
      waktuLokal: localTime.jamMenit,
      timezone: config.timezone,
      lat: gps?.lat ?? null,
      lng: gps?.lng ?? null,
      distanceM,
      inArea
    };
    const img = new Image();
    img.onload = () => {
      setPhotoData(stampImageWithWatermark(img, meta, 460, 0.66));
    };
    img.src = rawPhotoData;
  }, [rawPhotoData, photoCapturedAt, gps?.lat, gps?.lng, distanceM, inArea, jenis, profile.nama, config.schoolName, config.timezone]);

  const handleGetLocation = (simulate = false) => {
    if (simulate) {
      if (!canSimulateGps) {
        onToast('Simulasi titik sekolah hanya tersedia untuk Admin.', 'error');
        return;
      }
      setGps({ lat: config.schoolLat, lng: config.schoolLng, accuracy: 8 });
      onToast('Koordinat simulasi area sekolah diterapkan (jarak 0 meter).', 'success');
      return;
    }
    if (!navigator.geolocation) {
      onToast('Browser Anda tidak mendukung GPS.', 'error');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setGps({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy
        });
        setGpsLoading(false);
        onToast(`GPS diperoleh (akurasi ±${Math.round(pos.coords.accuracy)} m).`, 'success');
      },
      err => {
        setGpsLoading(false);
        onToast(`Gagal membaca GPS: ${err.message}`, 'error');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const startCamera = async () => {
    try {
      setCameraActive(true);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraActive(false);
      onToast('Tidak dapat mengakses kamera. Anda dapat mengunggah foto.', 'error');
    }
  };

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(t => t.stop());
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const raw = captureRawImageDataUrl(videoRef.current, 460, 0.85);
    const capturedTime = new Date();
    setRawPhotoData(raw);
    setPhotoCapturedAt(capturedTime);
    const localTime = getLocalDateAndTime(capturedTime, config.timezone);
    setPhotoData(
      stampImageWithWatermark(
        videoRef.current,
        {
          schoolName: config.schoolName,
          userName: profile.nama,
          jenis,
          tanggal: localTime.tanggal,
          waktuLokal: localTime.jamMenit,
          timezone: config.timezone,
          lat: gps?.lat ?? null,
          lng: gps?.lng ?? null,
          distanceM,
          inArea
        },
        460,
        0.66
      )
    );
    stopCamera();
    onToast('Foto selfie berhasil diambil dengan watermark waktu & lokasi.', 'success');
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const raw = captureRawImageDataUrl(img, 460, 0.85);
        setRawPhotoData(raw);
        setPhotoCapturedAt(new Date());
        onToast('Foto kehadiran siap digunakan dengan watermark otomatis.', 'success');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const startDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    setIsDrawing(true);
    setHasSignature(true);
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    canvas.setPointerCapture(e.pointerId);
  };

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasSignature(false);
  };

  const handleSubmit = async () => {
    if (!gps) {
      onToast('Ambil lokasi GPS terlebih dahulu.', 'error');
      return;
    }
    if (!photoData) {
      onToast('Foto selfie kehadiran wajib dilampirkan.', 'error');
      return;
    }
    if (!hasSignature || !canvasRef.current) {
      onToast('Tanda tangan digital wajib digambar.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const ttdData = canvasRef.current.toDataURL('image/png');
      const saved = await recordAttendance({
        profile,
        config,
        jenis,
        lat: gps.lat,
        lng: gps.lng,
        accuracy: gps.accuracy,
        fotoData: photoData,
        ttdData,
        catatan,
        device: navigator.userAgent,
        existingToday
      });
      const statusText =
        saved.statusKehadiran === 'TERLAMBAT'
          ? `Terlambat ${saved.terlambatMenit} menit`
          : saved.statusKehadiran === 'TEPAT_WAKTU'
            ? 'Tepat waktu'
            : 'Absen pulang';
      const destText =
        saved.savedTo === 'SHEETS_FAILOVER'
          ? ' (Limit Firestore: aman tersimpan ke Google Sheets)'
          : saved.savedTo === 'LOCAL_QUEUE'
            ? ' (Limit Firestore: masuk antrian failover lokal)'
            : saved.savedTo === 'FIRESTORE_AND_SHEETS'
              ? ' (Firestore & Google Sheets)'
              : '';
      onToast(
        `Absen ${jenis.toLowerCase()} tersimpan — ${statusText} (${saved.waktuLokal})${destText}.`,
        saved.savedTo === 'LOCAL_QUEUE' || saved.savedTo === 'SHEETS_FAILOVER' ? 'info' : 'success'
      );
      setRawPhotoData('');
      setPhotoCapturedAt(null);
      setPhotoData('');
      setCatatan('');
      setGps(null);
      clearSignature();
      onSuccess(saved);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Gagal menyimpan absensi.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const cardClass = darkMode
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';

  const mutedText = darkMode ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className={`max-w-2xl mx-auto rounded-3xl p-6 sm:p-8 border shadow-sm space-y-6 ${cardClass}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Catat Kehadiran</h2>
          <p className={`text-sm ${mutedText}`}>
            Data disimpan permanen ke database dengan verifikasi lokasi dan status keterlambatan otomatis.
          </p>
        </div>
      </div>

      {/* Live Automatic Lateness Schedule Banner */}
      <div
        className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          jenis === 'MASUK' && liveEval.statusKehadiran === 'TERLAMBAT'
            ? darkMode
              ? 'bg-amber-950/40 border-amber-800 text-amber-200'
              : 'bg-amber-50 border-amber-200 text-amber-900'
            : darkMode
              ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
        }`}
      >
        <div className="flex items-center gap-3">
          <Clock className="w-5 h-5 shrink-0" />
          <div className="text-xs space-y-0.5">
            <p className="font-bold text-sm">
              {todaySchedule.dayLabel} • Waktu Saat Ini: {liveEval.waktuLokal} ({config.timezone})
            </p>
            <p className="opacity-85">
              {todaySchedule.aktif ? (
                <>
                  Masuk {todaySchedule.jamMasuk} – Pulang {todaySchedule.jamPulang} + Toleransi{' '}
                  {todaySchedule.toleransiMenit} mnt = Batas Tepat Waktu{' '}
                  <strong>{liveEval.batasWaktu}</strong>
                </>
              ) : (
                <>Hari ini tercatat sebagai hari non-aktif / libur rutin sekolah.</>
              )}
            </p>
          </div>
        </div>
        {jenis === 'MASUK' && (
          <span
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 ${
              liveEval.statusKehadiran === 'TERLAMBAT'
                ? 'bg-amber-600 text-white'
                : 'bg-emerald-600 text-white'
            }`}
          >
            {liveEval.statusKehadiran === 'TERLAMBAT' ? (
              <>
                <AlertCircle className="w-3.5 h-3.5" /> Terlambat {liveEval.terlambatMenit} mnt
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" /> Tepat Waktu
              </>
            )}
          </span>
        )}
      </div>

      {jenis === 'PULANG' && todaySchedule.aktif && earlyEval.isEarly && (
        <div
          className={`rounded-2xl p-4 border flex items-start gap-3 text-xs ${
            darkMode
              ? 'bg-amber-950/40 border-amber-700 text-amber-200'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold text-sm">
              Peringatan: Pulang Lebih Awal ({earlyEval.pulangCepatMenit} menit)
            </p>
            <p className="opacity-90">
              Jadwal pulang hari {todaySchedule.dayLabel} adalah pukul{' '}
              <strong>{todaySchedule.jamPulang} WIB</strong>. Absen tetap dapat dikirim dan keterangan
              pulang cepat akan otomatis dicatat pada kolom keterangan log absensi.
            </p>
          </div>
        </div>
      )}

      {/* Attendance Type */}
      <div>
        <span className="block text-xs font-bold uppercase mb-2">Jenis Absensi</span>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setJenis('MASUK')}
            className={`py-3 px-4 rounded-2xl font-bold text-sm border transition flex items-center justify-center gap-2 ${
              jenis === 'MASUK'
                ? 'bg-emerald-700 text-white border-emerald-700 shadow'
                : darkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <UserCheck className="w-4 h-4" /> Absen Masuk
          </button>
          <button
            type="button"
            onClick={() => setJenis('PULANG')}
            className={`py-3 px-4 rounded-2xl font-bold text-sm border transition flex items-center justify-center gap-2 ${
              jenis === 'PULANG'
                ? 'bg-emerald-700 text-white border-emerald-700 shadow'
                : darkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <LogOut className="w-4 h-4" /> Absen Pulang
          </button>
        </div>
      </div>

      {/* GPS Geofencing Section */}
      <div
        className={`p-4 rounded-2xl border space-y-3 ${
          darkMode ? 'bg-slate-800/40 border-slate-700' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-600" />
            <span className="font-bold text-sm">Verifikasi Lokasi & Radius Geofencing</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handleGetLocation(false)}
              disabled={gpsLoading}
              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition"
            >
              {gpsLoading ? 'Mencari GPS...' : 'Ambil GPS'}
            </button>
            {canSimulateGps && (
              <button
                type="button"
                onClick={() => handleGetLocation(true)}
                title="Shortcut khusus Admin untuk uji coba lokasi sekolah"
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  darkMode ? 'bg-slate-700 text-slate-200 hover:bg-slate-600' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                }`}
              >
                Titik Sekolah (Admin)
              </button>
            )}
          </div>
        </div>

        <GeofenceMap
          schoolLat={config.schoolLat}
          schoolLng={config.schoolLng}
          schoolRadius={config.schoolRadiusM}
          userLat={gps?.lat}
          userLng={gps?.lng}
        />

        {gps ? (
          <div
            className={`text-xs p-3 rounded-xl border ${
              inArea
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <p className="font-bold">
              {inArea ? 'Dalam Area Sekolah' : 'Di Luar Area Sekolah'} — Jarak {distanceM} meter (Maks.{' '}
              {config.schoolRadiusM} m)
            </p>
            <p className="mt-0.5 font-mono">
              {gps.lat.toFixed(6)}, {gps.lng.toFixed(6)} (±{Math.round(gps.accuracy)} m)
            </p>
          </div>
        ) : (
          <p className={`text-xs ${mutedText}`}>
            Peta menampilkan titik pusat {config.schoolName} dengan radius {config.schoolRadiusM} meter.
          </p>
        )}
      </div>

      {/* Selfie Photo */}
      <div className="space-y-2">
        <span className="block text-xs font-bold uppercase">Foto Selfie Kehadiran</span>
        {cameraActive ? (
          <div className="space-y-3">
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-video">
              <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={capturePhoto}
                className="flex-1 py-2.5 bg-emerald-700 text-white rounded-xl text-xs font-bold"
              >
                Ambil Foto
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="px-4 py-2.5 bg-slate-200 text-slate-800 rounded-xl text-xs font-bold"
              >
                Batal
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {photoData && (
              <div className="space-y-1.5">
                <div className="rounded-2xl overflow-hidden border border-slate-200 bg-black flex items-center justify-center max-h-60">
                  <img src={photoData} alt="Pratinjau selfie kehadiran berwatermark" className="max-h-60 object-contain" />
                </div>
                <p className={`text-[11px] ${mutedText}`}>
                  Watermark otomatis berisi tanggal, jam, jenis absen, nama, serta koordinat GPS saat foto diambil.
                </p>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={startCamera}
                className={`py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition ${
                  darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <Camera className="w-4 h-4 text-emerald-600" /> Buka Kamera Depan
              </button>
              <label
                className={`py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition cursor-pointer ${
                  darkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <Upload className="w-4 h-4 text-emerald-600" /> Unggah Foto
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Signature Pad */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase flex items-center gap-1.5">
            <PenTool className="w-4 h-4 text-emerald-600" /> Tanda Tangan Digital
          </span>
          <button
            type="button"
            onClick={clearSignature}
            className="text-xs text-red-500 font-bold hover:underline"
          >
            Hapus
          </button>
        </div>
        <div className="border border-slate-300 rounded-2xl overflow-hidden bg-white">
          <canvas
            ref={canvasRef}
            data-testid="signature-canvas"
            className="w-full h-[150px] touch-none cursor-crosshair block"
            onPointerDown={startDrawing}
            onPointerMove={draw}
            onPointerUp={() => setIsDrawing(false)}
            onPointerLeave={() => setIsDrawing(false)}
          />
        </div>
      </div>

      {/* Notes */}
      <div>
        <label htmlFor="attendance-notes" className="block text-xs font-bold uppercase mb-1">
          Catatan (Opsional)
        </label>
        <input
          id="attendance-notes"
          type="text"
          value={catatan}
          onChange={e => setCatatan(e.target.value)}
          maxLength={400}
          placeholder="Contoh: Apel pagi selesai / tugas piket gerbang"
          className={`w-full px-4 py-2.5 border rounded-xl text-sm ${
            darkMode ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
          }`}
        />
      </div>

      <button
        type="button"
        onClick={handleSubmit}
        disabled={submitting}
        className="w-full py-3.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold rounded-2xl shadow-md transition flex items-center justify-center gap-2"
      >
        {submitting ? 'Menyimpan...' : `Simpan Absen ${jenis === 'MASUK' ? 'Masuk' : 'Pulang'}`}
      </button>
    </div>
  );
}
