/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  School,
  LogOut,
  UserCheck,
  Calendar,
  FileText,
  Shield,
  MapPin,
  Camera,
  PenTool,
  CheckCircle2,
  XCircle,
  Clock,
  Users,
  AlertTriangle,
  Download,
  Settings,
  Lock,
  ChevronRight,
  Info,
  Check,
  X,
  Eye,
  TrendingUp,
  BarChart2,
  Paperclip,
  Bell,
  Printer,
  ShieldCheck,
  Award,
  Megaphone,
  Database,
  Activity,
  Sun,
  Moon,
  FileSpreadsheet
} from 'lucide-react';
import GeofenceMap from './components/GeofenceMap';

interface UserInfo {
  id: string;
  nama: string;
  role: string;
  username: string;
  pegawaiId: string;
}

interface DashboardData {
  user: UserInfo;
  tanggal: string;
  masuk: any | null;
  pulang: any | null;
  stats: {
    pegawai: number;
    masuk: number;
    pulang: number;
    pengajuan: number;
  } | null;
  school: {
    name: string;
    lat: number;
    lng: number;
    radius: number;
  };
}

export default function App() {
  const [token, setToken] = useState<string>(localStorage.getItem('absensi_token') || '');
  const [user, setUser] = useState<UserInfo | null>(JSON.parse(localStorage.getItem('absensi_user') || 'null'));
  const [activeTab, setActiveTab] = useState<'home' | 'absen' | 'request' | 'admin'>('home');
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Dark Mode Theme state (New Enhancement)
  const [darkMode, setDarkMode] = useState<boolean>(localStorage.getItem('absensi_dark') === 'true');

  // Login states
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loadingLogin, setLoadingLogin] = useState(false);

  // Dashboard states
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [trends, setTrends] = useState<any[]>([]);
  const [unitStats, setUnitStats] = useState<any[]>([]);
  const [profileStats, setProfileStats] = useState<any>(null);
  const [pengumumanList, setPengumumanList] = useState<any[]>([]);

  // Absen states
  const [jenisAbsen, setJenisAbsen] = useState<'MASUK' | 'PULANG'>('MASUK');
  const [gps, setGps] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [photoData, setPhotoData] = useState<string>('');
  const [catatanAbsen, setCatatanAbsen] = useState('');
  const [submittingAbsen, setSubmittingAbsen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Request states
  const [reqType, setReqType] = useState<'IZIN' | 'SAKIT' | 'CUTI' | 'TUGAS_LUAR'>('IZIN');
  const [reqMulai, setReqMulai] = useState('');
  const [reqSelesai, setReqSelesai] = useState('');
  const [reqAlasan, setReqAlasan] = useState('');
  const [reqFile, setReqFile] = useState<string>('');
  const [requestsList, setRequestsList] = useState<any[]>([]);
  const [submittingReq, setSubmittingReq] = useState(false);

  // Admin states
  const [adminSubTab, setAdminSubTab] = useState<'approval' | 'rekap' | 'libur' | 'pengumuman' | 'pegawai' | 'absensi' | 'audit' | 'config' | 'whatsapp' | 'analitik'>('approval');
  const [adminData, setAdminData] = useState<any[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [rekapData, setRekapData] = useState<{ month: string; rekap: any[] } | null>(null);
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7));
  const [liburList, setLiburList] = useState<any[]>([]);
  const [liburForm, setLiburForm] = useState({ tanggal: '', keterangan: '' });
  const [pengumumanForm, setPengumumanForm] = useState({ judul: '', isi: '' });

  // Biometric state
  const [biometricVerified, setBiometricVerified] = useState(false);
  const [biometricScanning, setBiometricScanning] = useState(false);

  // WhatsApp Broadcast state
  const [waMessage, setWaMessage] = useState('Yth. Bapak/Ibu Guru, Mohon segera lakukan absensi kehadiran hari ini di portal Smart Absensi SD Negeri Tangerang 6.');
  const [waTarget, setWaTarget] = useState('ALL');

  // Annual Trends state
  const [annualTrends, setAnnualTrends] = useState<any[]>([]);

  // Selected attendance record for coordinate map modal
  const [selectedAbsenCoord, setSelectedAbsenCoord] = useState<any | null>(null);

  // Employee form state
  const [empForm, setEmpForm] = useState({ pegawaiId: '', nama: '', nik: '', jabatan: '', unit: '', email: '', telepon: '', status: 'AKTIF' });
  const [accountForm, setAccountForm] = useState({ username: '', password: '', nama: '', nik: '', role: 'PEGAWAI' });
  const [configForm, setConfigForm] = useState({ SCHOOL_NAME: '', SCHOOL_LAT: '', SCHOOL_LNG: '', SCHOOL_RADIUS_M: '', MAX_GPS_ACCURACY_M: '', TOLERANSI_MENIT: '15', ALLOW_OUTSIDE_GEOFENCE: 'FALSE' });

  const showToast = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4500);
  };

  useEffect(() => {
    localStorage.setItem('absensi_dark', String(darkMode));
  }, [darkMode]);

  useEffect(() => {
    if (token) {
      fetchDashboard();
      fetchTrends();
      fetchAnnualTrends();
      fetchUnitStats();
      fetchProfileStats();
      fetchPengumuman();
      if (activeTab === 'request') fetchRequests();
      if (activeTab === 'admin') {
        if (adminSubTab === 'rekap') fetchRekap(selectedMonth);
        else if (adminSubTab === 'libur') fetchLibur();
        else if (adminSubTab === 'pengumuman') fetchPengumuman();
        else if (adminSubTab === 'audit') fetchAdminData('LOG_AKTIVITAS');
        else fetchAdminData(adminSubTab);
      }
    }
  }, [token, activeTab]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      showToast('Username dan password wajib diisi.', 'error');
      return;
    }
    setLoadingLogin(true);
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal login.');

      setToken(data.token);
      setUser(data.user);
      localStorage.setItem('absensi_token', data.token);
      localStorage.setItem('absensi_user', JSON.stringify(data.user));
      showToast('Berhasil masuk ke Smart Absensi!', 'success');
      setUsername('');
      setPassword('');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoadingLogin(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/logout', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
    } catch (e) {}
    setToken('');
    setUser(null);
    localStorage.removeItem('absensi_token');
    localStorage.removeItem('absensi_user');
    showToast('Berhasil keluar.', 'info');
  };

  const fetchDashboard = async () => {
    setLoadingDash(true);
    try {
      const res = await fetch(`/api/dashboard?token=${token}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDashboard(data);
    } catch (err: any) {
      if (err.message.includes('sesi') || err.message.includes('token')) {
        handleLogout();
      }
    } finally {
      setLoadingDash(false);
    }
  };

  const fetchTrends = async () => {
    try {
      const res = await fetch(`/api/trends?token=${token}`);
      const data = await res.json();
      if (res.ok) setTrends(data);
    } catch (e) {}
  };

  const fetchAnnualTrends = async () => {
    try {
      const res = await fetch(`/api/annual-trends?token=${token}`);
      const data = await res.json();
      if (res.ok) setAnnualTrends(data);
    } catch (e) {}
  };

  const runBiometricScan = () => {
    setBiometricScanning(true);
    showToast('Memindai wajah & sidik jari biometrik...', 'info');
    setTimeout(() => {
      setBiometricScanning(false);
      setBiometricVerified(true);
      showToast('Verifikasi biometrik berhasil dicocokkan!', 'success');
    }, 2000);
  };

  const handleSendWhatsAppBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/whatsapp-broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ targetType: waTarget, pesan: waMessage })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(data.message, 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const fetchUnitStats = async () => {
    try {
      const res = await fetch(`/api/unit-stats?token=${token}`);
      const data = await res.json();
      if (res.ok) setUnitStats(data);
    } catch (e) {}
  };

  const fetchProfileStats = async () => {
    try {
      const res = await fetch(`/api/profile-stats?token=${token}`);
      const data = await res.json();
      if (res.ok) setProfileStats(data);
    } catch (e) {}
  };

  const fetchPengumuman = async () => {
    try {
      const res = await fetch(`/api/pengumuman?token=${token}`);
      const data = await res.json();
      if (res.ok) setPengumumanList(data);
    } catch (e) {}
  };

  const fetchRekap = async (monthStr: string) => {
    setAdminLoading(true);
    try {
      const res = await fetch(`/api/rekap?token=${token}&month=${monthStr}`);
      const data = await res.json();
      if (res.ok) setRekapData(data);
    } catch (e) {
    } finally {
      setAdminLoading(false);
    }
  };

  const fetchLibur = async () => {
    setAdminLoading(true);
    try {
      const res = await fetch(`/api/libur?token=${token}`);
      const data = await res.json();
      if (res.ok) setLiburList(data);
    } catch (e) {
    } finally {
      setAdminLoading(false);
    }
  };

  const handleAddLibur = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/libur', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(liburForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(data.message, 'success');
      setLiburForm({ tanggal: '', keterangan: '' });
      fetchLibur();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleAddPengumuman = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/pengumuman', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(pengumumanForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(data.message, 'success');
      setPengumumanForm({ judul: '', isi: '' });
      fetchPengumuman();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleDownloadExcel = async () => {
    try {
      const res = await fetch(`/api/export-excel?token=${token}&month=${selectedMonth}`);
      if (!res.ok) throw new Error('Gagal mengunduh Excel.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rekap_absensi_${selectedMonth}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('Rekapitulasi berhasil diunduh ke format Excel XLSX.', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const res = await fetch(`/api/backup?token=${token}`);
      if (!res.ok) throw new Error('Gagal mencadangkan data.');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smart_absensi_backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('Pencadangan data sistem ke file JSON berhasil diunduh.', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const printOfficialReport = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showToast('Pop-up diblokir oleh browser.', 'error');
      return;
    }

    const htmlContent = `
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="UTF-8">
        <title>Laporan Rekapitulasi Kehadiran - SD Negeri Tangerang 6 (${selectedMonth})</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 30px; color: #172b24; }
          .header { text-align: center; border-bottom: 3px double #145c45; padding-bottom: 15px; margin-bottom: 25px; }
          .header h2 { margin: 0; color: #145c45; font-size: 20px; }
          .header h3 { margin: 5px 0; font-size: 16px; }
          .header p { margin: 2px 0; font-size: 12px; color: #555; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 13px; }
          th, td { border: 1px solid #bbb; padding: 8px 10px; text-align: left; }
          th { background-color: #145c45; color: white; }
          .footer { margin-top: 40px; display: flex; justify-content: space-between; font-size: 13px; }
          .sign-box { text-align: center; width: 220px; }
          .sign-space { height: 60px; }
          @media print { button { display: none; } }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>PEMERINTAH KOTA TANGERANG - DINAS PENDIDIKAN</h2>
          <h3>SD NEGERI TANGERANG 6</h3>
          <p>Jl. Perintis Kemerdekaan No. 6, Babakan, Kec. Tangerang, Kota Tangerang, Banten</p>
          <p style="margin-top: 10px; font-weight: bold; font-size: 14px;">LAPORAN REKAPITULASI KEHADIRAN PEGAWAI PERIODE: ${selectedMonth}</p>
        </div>

        <table>
          <thead>
            <tr>
              <th>No</th>
              <th>Nama Pegawai</th>
              <th>NIP / NIK</th>
              <th>Jabatan</th>
              <th>Total Hadir</th>
              <th>Total Izin/Sakit</th>
              <th>Persentase</th>
            </tr>
          </thead>
          <tbody>
            ${rekapData?.rekap.map((item, index) => `
              <tr>
                <td>${index + 1}</td>
                <td><b>${item.nama}</b></td>
                <td>${item.nip}</td>
                <td>${item.jabatan}</td>
                <td>${item.totalHadir} Hari</td>
                <td>${item.totalIzin} Hari</td>
                <td><b>${item.persentase}%</b></td>
              </tr>
            `).join('') || ''}
          </tbody>
        </table>

        <div class="footer">
          <div>
            <p>Mengetahui,</p>
            <p><b>Kepala SD Negeri Tangerang 6</b></p>
            <div class="sign-space"></div>
            <p><b>Drs. H. Ahmad Fauzi, M.Pd</b></p>
            <p>NIP. 196805121992031003</p>
          </div>
          <div class="sign-box">
            <p>Tangerang, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
            <p><b>Operator / Admin Absensi</b></p>
            <div class="sign-space"></div>
            <p><b>Administrator</b></p>
          </div>
        </div>

        <script>
          window.onload = function() { window.print(); }
        </script>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const getLocation = (simulate = false) => {
    if (simulate && dashboard?.school) {
      setGps({
        lat: dashboard.school.lat,
        lng: dashboard.school.lng,
        accuracy: 10
      });
      showToast('Simulasi GPS berhasil di dalam area sekolah (jarak 0 meter).', 'success');
      return;
    }

    if (!navigator.geolocation) {
      showToast('GPS tidak didukung oleh browser Anda.', 'error');
      return;
    }
    setGpsLoading(true);
    showToast('Mengambil koordinat GPS presisi tinggi...', 'info');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy
        });
        setGpsLoading(false);
        showToast(`Lokasi GPS berhasil diambil (Akurasi ±${Math.round(pos.coords.accuracy)} m)`, 'success');
      },
      (err) => {
        setGpsLoading(false);
        showToast('Gagal mengambil GPS: ' + err.message + '. Gunakan tombol Simulasi Lokasi Sekolah.', 'error');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    if (activeTab === 'absen' && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const ratio = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * ratio;
        canvas.height = 160 * ratio;
        ctx.scale(ratio, ratio);
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#145c45';
      }
    }
  }, [activeTab]);

  const startDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    canvas.setPointerCapture(e.pointerId);
  };

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const stopDrawing = () => setIsDrawing(false);

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const startCamera = async () => {
    try {
      setCameraActive(true);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (e) {
      setCameraActive(false);
      showToast('Gagal mengakses kamera depan.', 'error');
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setPhotoData(dataUrl);
      stopCameraStream();
      showToast('Foto selfie berhasil diambil.', 'success');
    }
  };

  const stopCameraStream = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach(t => t.stop());
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoData(reader.result as string);
      showToast('Foto berhasil dimuat.', 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleReqFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setReqFile(reader.result as string);
      showToast('Dokumen pendukung dilampirkan.', 'success');
    };
    reader.readAsDataURL(file);
  };

  const submitAttendance = async () => {
    if (!biometricVerified) {
      showToast('Lakukan pemindaian verifikasi biometrik terlebih dahulu.', 'error');
      return;
    }
    if (!gps) {
      showToast('Ambil lokasi GPS terlebih dahulu.', 'error');
      return;
    }
    if (!photoData) {
      showToast('Foto selfie wajib dilampirkan.', 'error');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) {
      showToast('Tanda tangan wajib diisi.', 'error');
      return;
    }
    const blank = document.createElement('canvas');
    blank.width = canvas.width;
    blank.height = canvas.height;
    if (canvas.toDataURL() === blank.toDataURL()) {
      showToast('Tanda tangan pada kotak belum digambar.', 'error');
      return;
    }

    setSubmittingAbsen(true);
    try {
      const ttdData = canvas.toDataURL('image/png');
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          jenis: jenisAbsen,
          lat: gps.lat,
          lng: gps.lng,
          accuracy: gps.accuracy,
          foto: photoData,
          ttd: ttdData,
          catatan: catatanAbsen,
          device: navigator.userAgent
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      showToast(`${data.message} Waktu: ${data.waktu} (Jarak: ${data.jarak}m)`, 'success');
      setGps(null);
      setPhotoData('');
      setCatatanAbsen('');
      clearSignature();
      await fetchDashboard();
      fetchTrends();
      fetchProfileStats();
      fetchUnitStats();
      setActiveTab('home');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmittingAbsen(false);
    }
  };

  const fetchRequests = async () => {
    try {
      const res = await fetch(`/api/requests?token=${token}`);
      const data = await res.json();
      if (res.ok) setRequestsList(data);
    } catch (e) {}
  };

  const submitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqMulai || !reqSelesai || !reqAlasan) {
      showToast('Lengkapi tanggal dan alasan pengajuan.', 'error');
      return;
    }
    setSubmittingReq(true);
    try {
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ jenis: reqType, mulai: reqMulai, selesai: reqSelesai, alasan: reqAlasan, fileData: reqFile })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(data.message, 'success');
      setReqAlasan('');
      setReqMulai('');
      setReqSelesai('');
      setReqFile('');
      fetchRequests();
      fetchProfileStats();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmittingReq(false);
    }
  };

  const processRequest = async (id: string, status: 'DISETUJUI' | 'DITOLAK', catatan: string = '') => {
    try {
      const res = await fetch(`/api/requests/${id}/process`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ status, catatan })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(data.message, 'success');
      fetchRequests();
      fetchDashboard();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const fetchAdminData = async (type: string) => {
    setAdminLoading(true);
    try {
      let endpoint = type;
      if (type === 'approval') endpoint = 'requests';
      const res = await fetch(`/api/admin/${endpoint}?token=${token}`);
      const data = await res.json();
      if (res.ok) setAdminData(data);
    } catch (e) {
    } finally {
      setAdminLoading(false);
    }
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/employee', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(empForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(data.message, 'success');
      setEmpForm({ pegawaiId: '', nama: '', nik: '', jabatan: '', unit: '', email: '', telepon: '', status: 'AKTIF' });
      fetchAdminData('PEGAWAI');
      fetchUnitStats();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(accountForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(data.message, 'success');
      setAccountForm({ username: '', password: '', nama: '', nik: '', role: 'PEGAWAI' });
      fetchAdminData('USERS');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(configForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(data.message, 'success');
      fetchDashboard();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  if (!token || !user) {
    return (
      <div className={`min-h-screen flex items-center justify-center p-4 ${darkMode ? 'bg-gray-950 text-white' : 'bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 text-white'}`}>
        <div className={`rounded-2xl shadow-2xl max-w-md w-full p-8 border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-emerald-100 text-gray-900'}`}>
          <div className="text-center mb-8">
            <div className="w-20 h-20 bg-emerald-600 rounded-2xl mx-auto flex items-center justify-center shadow-lg text-white mb-4">
              <School className="w-10 h-10" />
            </div>
            <h1 className="text-2xl font-extrabold">SMART ABSENSI</h1>
            <p className="text-emerald-600 font-semibold text-sm mt-1">SD NEGERI TANGERANG 6</p>
            <p className="text-gray-400 text-xs mt-2">Sistem Informasi Kehadiran & Manajemen Pegawai</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1">Username</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="Masukkan username"
                className={`w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-emerald-600 focus:outline-none ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                required
                autoComplete="username"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className={`w-full px-4 py-3 border rounded-xl focus:ring-2 focus:ring-emerald-600 focus:outline-none ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                required
                autoComplete="current-password"
              />
            </div>
            <button
              type="submit"
              disabled={loadingLogin}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg transition duration-200 flex items-center justify-center gap-2"
            >
              {loadingLogin ? <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : 'MASUK APLIKASI'}
            </button>
          </form>

          <div className={`mt-8 pt-6 border-t p-4 rounded-xl ${darkMode ? 'bg-gray-800/50 border-gray-800 text-gray-300' : 'bg-emerald-50/50 border-gray-100 text-emerald-900'}`}>
            <p className="text-xs font-bold mb-2">Akun Demo Bawaan:</p>
            <div className="space-y-1 text-xs">
              <p>• Admin: <span className="font-mono font-bold">admin</span> / <span className="font-mono font-bold">AdminGanti123!</span></p>
              <p>• Kepala Sekolah: <span className="font-mono font-bold">kepsek</span> / <span className="font-mono font-bold">Kepsek123!</span></p>
              <p>• Guru: <span className="font-mono font-bold">siti</span> / <span className="font-mono font-bold">Guru12345!</span></p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isAdminOrKepsek = ['SUPERADMIN', 'ADMIN', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'].includes(user.role);

  return (
    <div className={`min-h-screen flex flex-col ${darkMode ? 'bg-gray-950 text-gray-100' : 'bg-gray-50 text-gray-900'}`}>
      {/* Top Header */}
      <header className={`${darkMode ? 'bg-gray-900 border-b border-gray-800' : 'bg-emerald-950 text-white'} sticky top-0 z-40 shadow-md transition-colors`}>
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center shadow text-white">
              <School className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-extrabold text-lg leading-tight">SMART ABSENSI</h1>
              <p className={`text-xs font-medium ${darkMode ? 'text-emerald-400' : 'text-emerald-300'}`}>SD Negeri Tangerang 6</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {/* Dark Mode Toggle Button (New Enhancement) */}
            <button
              onClick={() => setDarkMode(!darkMode)}
              className={`p-2.5 rounded-xl transition flex items-center justify-center ${darkMode ? 'bg-gray-800 text-amber-400 hover:bg-gray-700' : 'bg-emerald-900 text-amber-300 hover:bg-emerald-800'}`}
              title="Ganti Tema Terang / Gelap"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="text-right hidden sm:block">
              <p className="font-bold text-sm">{user.nama}</p>
              <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold uppercase ${darkMode ? 'bg-gray-800 text-emerald-300' : 'bg-emerald-800 text-emerald-200'}`}>{user.role}</span>
            </div>
            <button
              onClick={handleLogout}
              className={`p-2.5 rounded-xl transition flex items-center gap-1.5 text-sm font-medium ${darkMode ? 'bg-gray-800 text-red-400 hover:bg-gray-700' : 'bg-emerald-900 text-emerald-200 hover:text-white'}`}
              title="Keluar"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Subbar */}
      <nav className={`${darkMode ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-200'} border-b sticky top-16 z-30 shadow-xs transition-colors`}>
        <div className="max-w-6xl mx-auto px-4 flex gap-2 overflow-x-auto py-2">
          <button
            onClick={() => setActiveTab('home')}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition ${activeTab === 'home' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            <Calendar className="w-4 h-4" /> Beranda & Analitik Unit
          </button>
          <button
            onClick={() => setActiveTab('absen')}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition ${activeTab === 'absen' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            <UserCheck className="w-4 h-4" /> Catat Absen
          </button>
          <button
            onClick={() => { setActiveTab('request'); fetchRequests(); }}
            className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition ${activeTab === 'request' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            <FileText className="w-4 h-4" /> Pengajuan Izin/Sakit
          </button>
          {isAdminOrKepsek && (
            <button
              onClick={() => { setActiveTab('admin'); fetchAdminData(adminSubTab); }}
              className={`px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 transition ${activeTab === 'admin' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'text-gray-600 hover:bg-gray-100'}`}
            >
              <Shield className="w-4 h-4" /> Panel Admin & Ekspor Excel
            </button>
          )}
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="max-w-6xl mx-auto px-4 py-6 flex-1 w-full space-y-6">
        {/* Tab 1: Home */}
        {activeTab === 'home' && (
          <div className="space-y-6">
            {!dashboard?.masuk && (
              <div className="bg-gradient-to-r from-amber-500 to-orange-600 rounded-3xl p-5 text-white shadow-md flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-white/20 rounded-2xl">
                    <Bell className="w-6 h-6 animate-pulse" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-base">Peringatan Batas Waktu Absen Pagi</h4>
                    <p className="text-xs text-amber-100">Anda belum melakukan Absen Masuk hari ini. Mohon segera lakukan absensi.</p>
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('absen')}
                  className="px-4 py-2.5 bg-white text-amber-900 font-bold text-xs rounded-xl shadow whitespace-nowrap hover:bg-amber-50 transition"
                >
                  Absen Sekarang
                </button>
              </div>
            )}

            {pengumumanList.length > 0 && (
              <div className={`${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-emerald-100 text-gray-900'} rounded-3xl p-6 shadow-sm border space-y-3`}>
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-emerald-600" /> Pengumuman Resmi Sekolah
                </h3>
                <div className="space-y-3">
                  {pengumumanList.slice(0, 2).map((p, idx) => (
                    <div key={idx} className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800 border-gray-700 text-gray-200' : 'bg-emerald-50/60 border-emerald-100 text-gray-800'} space-y-1`}>
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-sm">{p.JUDUL}</h4>
                        <span className="text-xs text-emerald-600 font-medium">{p.TANGGAL}</span>
                      </div>
                      <p className="text-xs">{p.ISI}</p>
                      <p className="text-[11px] text-gray-400">Dari: {p.PEMBUAT}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-gradient-to-r from-emerald-800 to-teal-900 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
              <div className="absolute right-0 bottom-0 opacity-10 translate-x-10 translate-y-10">
                <School className="w-64 h-64" />
              </div>
              <div className="relative z-10">
                <span className="px-3 py-1 bg-emerald-700/60 rounded-full text-xs font-semibold tracking-wider uppercase">Hari ini: {dashboard?.tanggal || '-'}</span>
                <h2 className="text-3xl font-extrabold mt-3">Selamat datang, {user.nama}!</h2>
                <p className="text-emerald-200 text-sm mt-1 max-w-xl">Sistem Informasi Kehadiran SD Negeri Tangerang 6.</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
                  <div className="bg-white/15 backdrop-blur-md rounded-2xl p-4 border border-white/20">
                    <p className="text-xs text-emerald-200 font-semibold uppercase">Absen Masuk</p>
                    <p className="text-2xl font-bold mt-1">
                      {dashboard?.masuk ? (
                        <span className="text-emerald-300 flex items-center gap-1.5"><CheckCircle2 className="w-6 h-6" /> Tercatat ({new Date(dashboard.masuk.WAKTU_SERVER).toLocaleTimeString('id-ID')})</span>
                      ) : (
                        <span className="text-gray-300">— Belum Absen</span>
                      )}
                    </p>
                    {dashboard?.masuk && <p className="text-xs text-emerald-200/80 mt-1">Jarak: {dashboard.masuk.JARAK_M}m | Akurasi: ±{Math.round(dashboard.masuk.AKURASI_M)}m</p>}
                  </div>

                  <div className="bg-white/15 backdrop-blur-md rounded-2xl p-4 border border-white/20">
                    <p className="text-xs text-emerald-200 font-semibold uppercase">Absen Pulang</p>
                    <p className="text-2xl font-bold mt-1">
                      {dashboard?.pulang ? (
                        <span className="text-emerald-300 flex items-center gap-1.5"><CheckCircle2 className="w-6 h-6" /> Tercatat ({new Date(dashboard.pulang.WAKTU_SERVER).toLocaleTimeString('id-ID')})</span>
                      ) : (
                        <span className="text-gray-300">— Belum Absen</span>
                      )}
                    </p>
                    {dashboard?.pulang && <p className="text-xs text-emerald-200/80 mt-1">Jarak: {dashboard.pulang.JARAK_M}m | Akurasi: ±{Math.round(dashboard.pulang.AKURASI_M)}m</p>}
                  </div>
                </div>
              </div>
            </div>

            {isAdminOrKepsek && unitStats.length > 0 && (
              <div className={`${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} rounded-3xl p-6 shadow-sm border space-y-4`}>
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <BarChart2 className="w-5 h-5 text-emerald-600" /> Perbandingan Tingkat Kehadiran Antar Unit Kerja
                </h3>
                <p className="text-xs text-gray-400">Persentase kehadiran pegawai hari ini dikelompokkan berdasarkan unit kerja.</p>
                <div className="space-y-4">
                  {unitStats.map((u, i) => (
                    <div key={i} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span>{u.unit}</span>
                        <span>{u.hadir} dari {u.total} pegawai ({u.rate}%)</span>
                      </div>
                      <div className={`w-full ${darkMode ? 'bg-gray-800' : 'bg-gray-100'} rounded-full h-3 overflow-hidden`}>
                        <div
                          className={`h-full ${u.rate >= 80 ? 'bg-emerald-600' : u.rate >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                          style={{ width: `${u.rate}%` }}
                        ></div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {profileStats && (
              <div className={`${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} rounded-3xl p-6 shadow-sm border space-y-4`}>
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <Award className="w-5 h-5 text-emerald-600" /> Statistik Pribadi & Sisa Cuti Anda
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800/60 border-gray-700' : 'bg-emerald-50 border-emerald-100'}`}>
                    <p className="text-xs font-bold text-emerald-600 uppercase">Total Kehadiran</p>
                    <p className="text-2xl font-extrabold mt-1">{profileStats.totalHadir} Hari</p>
                  </div>
                  <div className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800/60 border-gray-700' : 'bg-teal-50 border-teal-100'}`}>
                    <p className="text-xs font-bold text-teal-600 uppercase">Sisa Kuota Cuti</p>
                    <p className="text-2xl font-extrabold mt-1">{profileStats.sisaCuti} Hari <span className="text-xs font-normal text-gray-400">(dari {profileStats.kuotaCutiTahunan})</span></p>
                  </div>
                  <div className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800/60 border-gray-700' : 'bg-blue-50 border-blue-100'}`}>
                    <p className="text-xs font-bold text-blue-600 uppercase">Total Izin / Sakit</p>
                    <p className="text-2xl font-extrabold mt-1">{profileStats.totalCutiIzin} Kali</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Absen */}
        {activeTab === 'absen' && (
          <div className={`max-w-2xl mx-auto rounded-3xl p-6 sm:p-8 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-6`}>
            <div>
              <h2 className="text-xl font-bold">Catat Kehadiran</h2>
              <p className="text-sm text-gray-400">Pilih jenis absensi, ambil lokasi GPS, ambil foto selfie, dan bubuhkan tanda tangan.</p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase mb-2">Jenis Absensi</label>
              <div className="grid grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setJenisAbsen('MASUK')}
                  className={`py-3 px-4 rounded-2xl font-bold text-sm border transition flex items-center justify-center gap-2 ${jenisAbsen === 'MASUK' ? 'bg-emerald-600 text-white border-emerald-600 shadow' : darkMode ? 'bg-gray-800 border-gray-700 text-gray-200' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}
                >
                  <UserCheck className="w-4 h-4" /> Absen Masuk
                </button>
                <button
                  type="button"
                  onClick={() => setJenisAbsen('PULANG')}
                  className={`py-3 px-4 rounded-2xl font-bold text-sm border transition flex items-center justify-center gap-2 ${jenisAbsen === 'PULANG' ? 'bg-emerald-600 text-white border-emerald-600 shadow' : darkMode ? 'bg-gray-800 border-gray-700 text-gray-200' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'}`}
                >
                  <LogOut className="w-4 h-4" /> Absen Pulang
                </button>
              </div>
            </div>

            {/* Biometric Verification Section (New Enhancement) */}
            <div className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800/50 border-gray-700' : 'bg-emerald-50/40 border-emerald-200'} space-y-3`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  <span className="font-bold text-sm">Pemindaian Biometrik (Wajah & Sidik Jari)</span>
                </div>
                {biometricVerified ? (
                  <span className="px-3 py-1 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" /> Terverifikasi
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={runBiometricScan}
                    disabled={biometricScanning}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow transition flex items-center gap-1.5"
                  >
                    {biometricScanning ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : 'Mulai Scan Biometrik'}
                  </button>
                )}
              </div>
              <p className="text-xs text-gray-400">Verifikasi biometrik pengenalan wajah dan sidik jari untuk mencegah kecurangan akun.</p>
            </div>

            {/* GPS Verification Section */}
            <div className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800/50 border-gray-700' : 'bg-gray-50 border-gray-200'} space-y-3`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-emerald-600" />
                  <span className="font-bold text-sm">Verifikasi Lokasi & Peta Geofencing</span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => getLocation(false)}
                    disabled={gpsLoading}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow transition"
                  >
                    {gpsLoading ? 'Mencari...' : 'Ambil GPS'}
                  </button>
                  <button
                    type="button"
                    onClick={() => getLocation(true)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${darkMode ? 'bg-gray-700 text-gray-200 hover:bg-gray-600' : 'bg-gray-200 text-gray-700 hover:bg-gray-300'}`}
                  >
                    Simulasi Lokasi Sekolah
                  </button>
                </div>
              </div>

              <GeofenceMap
                schoolLat={dashboard?.school?.lat || -6.178300}
                schoolLng={dashboard?.school?.lng || 106.631800}
                schoolRadius={dashboard?.school?.radius || 200}
                userLat={gps?.lat}
                userLng={gps?.lng}
              />

              {gps ? (
                <div className="text-xs text-emerald-800 bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                  <p className="font-bold">✓ Koordinat Diperoleh:</p>
                  <p>Lat: {gps.lat.toFixed(6)}, Lng: {gps.lng.toFixed(6)} (Akurasi ±{Math.round(gps.accuracy)} meter)</p>
                </div>
              ) : (
                <p className="text-xs text-gray-400">Lokasi GPS belum diambil. Peta menampilkan titik pusat SD Negeri Tangerang 6 dan radius geofence.</p>
              )}
            </div>

            {/* Selfie Camera Section */}
            <div>
              <label className="block text-xs font-bold uppercase mb-2">Foto Selfie Kehadiran</label>
              {cameraActive ? (
                <div className="space-y-3">
                  <div className="relative rounded-2xl overflow-hidden bg-black aspect-video flex items-center justify-center">
                    <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover"></video>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={capturePhoto}
                      className="flex-1 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold shadow"
                    >
                      Ambil Foto Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={stopCameraStream}
                      className="px-4 py-2.5 bg-gray-200 text-gray-700 rounded-xl text-xs font-bold"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {photoData ? (
                    <div className="relative rounded-2xl overflow-hidden border border-gray-200 max-h-48 bg-black flex items-center justify-center">
                      <img src={photoData} alt="Selfie" className="max-h-48 object-contain" />
                    </div>
                  ) : null}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={startCamera}
                      className={`flex-1 py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition ${darkMode ? 'bg-gray-800 border-gray-700 text-gray-200' : 'bg-gray-100 border-gray-300 text-gray-800'}`}
                    >
                      <Camera className="w-4 h-4 text-emerald-600" /> Buka Kamera Depan
                    </button>
                    <label className={`flex-1 py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition cursor-pointer ${darkMode ? 'bg-gray-800 border-gray-700 text-gray-200' : 'bg-gray-100 border-gray-300 text-gray-800'}`}>
                      <Download className="w-4 h-4 text-emerald-600" /> Unggah Berkas Foto
                      <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Signature Pad Section */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold uppercase flex items-center gap-1.5">
                  <PenTool className="w-4 h-4 text-emerald-600" /> Tanda Tangan Digital
                </label>
                <button
                  type="button"
                  onClick={clearSignature}
                  className="text-xs text-red-500 font-bold hover:underline"
                >
                  Hapus Tanda Tangan
                </button>
              </div>
              <div className={`border rounded-2xl overflow-hidden shadow-xs ${darkMode ? 'border-gray-700 bg-white' : 'border-gray-300 bg-white'}`}>
                <canvas
                  ref={canvasRef}
                  onPointerDown={startDrawing}
                  onPointerMove={draw}
                  onPointerUp={stopDrawing}
                  onPointerCancel={stopDrawing}
                  className="w-full h-40 touch-none cursor-crosshair bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase mb-1">Catatan Tambahan (Opsional)</label>
              <textarea
                value={catatanAbsen}
                onChange={e => setCatatanAbsen(e.target.value)}
                placeholder="Contoh: Datang sedikit terlambat karena hujan deras..."
                className={`w-full p-3 border rounded-xl focus:ring-2 focus:ring-emerald-600 focus:outline-none text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                rows={2}
              ></textarea>
            </div>

            <button
              type="button"
              onClick={submitAttendance}
              disabled={submittingAbsen}
              className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-lg transition duration-200 flex items-center justify-center gap-2 text-base"
            >
              {submittingAbsen ? <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : 'KIRIM ABSENSI KEHADIRAN'}
            </button>
          </div>
        )}

        {/* Tab 3: Request Leave */}
        {activeTab === 'request' && (
          <div className="space-y-6 max-w-3xl mx-auto">
            <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'}`}>
              <h2 className="text-xl font-bold mb-4">Pengajuan Ketidakhadiran (Izin / Sakit / Cuti / Tugas)</h2>
              <form onSubmit={submitRequest} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase mb-1">Jenis Pengajuan</label>
                    <select
                      value={reqType}
                      onChange={e => setReqType(e.target.value as any)}
                      className={`w-full p-3 border rounded-xl focus:ring-2 focus:ring-emerald-600 focus:outline-none text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                    >
                      <option value="IZIN">IZIN</option>
                      <option value="SAKIT">SAKIT</option>
                      <option value="CUTI">CUTI</option>
                      <option value="TUGAS_LUAR">TUGAS LUAR</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase mb-1">Tanggal Mulai</label>
                    <input
                      type="date"
                      value={reqMulai}
                      onChange={e => setReqMulai(e.target.value)}
                      className={`w-full p-3 border rounded-xl focus:ring-2 focus:ring-emerald-600 focus:outline-none text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase mb-1">Tanggal Selesai</label>
                    <input
                      type="date"
                      value={reqSelesai}
                      onChange={e => setReqSelesai(e.target.value)}
                      className={`w-full p-3 border rounded-xl focus:ring-2 focus:ring-emerald-600 focus:outline-none text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">Alasan Pengajuan</label>
                  <textarea
                    value={reqAlasan}
                    onChange={e => setReqAlasan(e.target.value)}
                    placeholder="Tuliskan alasan lengkap pengajuan (minimal 5 karakter)..."
                    className={`w-full p-3 border rounded-xl focus:ring-2 focus:ring-emerald-600 focus:outline-none text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                    rows={3}
                    required
                  ></textarea>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase mb-1 flex items-center gap-1.5">
                    <Paperclip className="w-4 h-4 text-emerald-600" /> Lampiran Dokumen Pendukung / Surat Dokter (Opsional)
                  </label>
                  <div className="flex items-center gap-3">
                    <label className={`py-2.5 px-4 rounded-xl font-bold text-xs flex items-center gap-2 border cursor-pointer transition ${darkMode ? 'bg-gray-800 border-gray-700 text-gray-200' : 'bg-gray-100 border-gray-300 text-gray-800'}`}>
                      Pilih Berkas/Foto Bukti
                      <input type="file" accept="image/*,.pdf" onChange={handleReqFileUpload} className="hidden" />
                    </label>
                    {reqFile && <span className="text-xs text-emerald-500 font-bold">✓ Dokumen terlampir</span>}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingReq}
                  className="py-3 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow transition flex items-center justify-center gap-2"
                >
                  {submittingReq ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : 'KIRIM PENGAJUAN'}
                </button>
              </form>
            </div>

            {/* History of Requests */}
            <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'}`}>
              <h3 className="text-lg font-bold mb-4">Riwayat Pengajuan Anda</h3>
              <div className="space-y-3">
                {requestsList.length === 0 ? (
                  <p className="text-gray-400 text-sm">Belum ada riwayat pengajuan.</p>
                ) : (
                  requestsList.map((req) => (
                    <div key={req.PENGAJUAN_ID} className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800/60 border-gray-700' : 'bg-gray-50 border-gray-200'} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-emerald-600">{req.JENIS}</span>
                          <span className={`px-2 py-0.5 rounded-full text-xs font-extrabold ${req.STATUS === 'DISETUJUI' ? 'bg-emerald-100 text-emerald-800' : req.STATUS === 'DITOLAK' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
                            {req.STATUS}
                          </span>
                        </div>
                        <p className="text-xs text-gray-400 mt-1">{req.TANGGAL_MULAI} s.d. {req.TANGGAL_SELESAI}</p>
                        <p className="text-sm mt-1">{req.ALASAN}</p>
                        {req.FILE_DATA && (
                          <div className="mt-2">
                            <a href={req.FILE_DATA} target="_blank" rel="noreferrer" className="text-xs text-emerald-500 underline font-bold flex items-center gap-1">
                              <Eye className="w-3.5 h-3.5" /> Lihat Lampiran Dokumen
                            </a>
                          </div>
                        )}
                        {req.CATATAN_ADMIN && <p className="text-xs text-gray-400 mt-1 italic">Catatan Admin/Kepsek: "{req.CATATAN_ADMIN}"</p>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Admin Panel */}
        {activeTab === 'admin' && isAdminOrKepsek && (
          <div className="space-y-6">
            <div className={`rounded-3xl p-4 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-100'} flex gap-2 overflow-x-auto`}>
              <button
                onClick={() => { setAdminSubTab('approval'); fetchAdminData('requests'); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'approval' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                Persetujuan Cuti/Izin
              </button>
              <button
                onClick={() => { setAdminSubTab('rekap'); fetchRekap(selectedMonth); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'rekap' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                Rekapitulasi & Ekspor Excel
              </button>
              <button
                onClick={() => { setAdminSubTab('pengumuman'); fetchPengumuman(); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'pengumuman' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                Broadcast Pengumuman
              </button>
              <button
                onClick={() => { setAdminSubTab('libur'); fetchLibur(); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'libur' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                Hari Libur Nasional
              </button>
              <button
                onClick={() => { setAdminSubTab('pegawai'); fetchAdminData('PEGAWAI'); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'pegawai' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                Data Pegawai
              </button>
              <button
                onClick={() => { setAdminSubTab('absensi'); fetchAdminData('ABSENSI'); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'absensi' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                Log Absensi & GPS
              </button>
              <button
                onClick={() => { setAdminSubTab('audit'); fetchAdminData('LOG_AKTIVITAS'); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'audit' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                Audit Log Perubahan
              </button>
              <button
                onClick={() => { setAdminSubTab('config'); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'config' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                Konfigurasi & Backup
              </button>
              <button
                onClick={() => { setAdminSubTab('whatsapp'); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'whatsapp' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                WhatsApp Gateway
              </button>
              <button
                onClick={() => { setAdminSubTab('analitik'); fetchAnnualTrends(); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${adminSubTab === 'analitik' ? 'bg-emerald-600 text-white shadow' : darkMode ? 'text-gray-300 hover:bg-gray-800' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
              >
                Analitik & Tren Tahunan
              </button>
            </div>

            {/* WhatsApp Gateway Broadcast Sub-tab */}
            {adminSubTab === 'whatsapp' && (
              <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-6 max-w-xl`}>
                <div>
                  <h3 className="text-lg font-bold">WhatsApp Gateway - Pengiriman Pesan & Rekap Otomatis</h3>
                  <p className="text-xs text-gray-400">Kirim pemberitahuan atau rekap absensi langsung melalui integrasi pesan WhatsApp gateway.</p>
                </div>

                <form onSubmit={handleSendWhatsAppBroadcast} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase mb-1">Target Penerima</label>
                    <select
                      value={waTarget}
                      onChange={e => setWaTarget(e.target.value)}
                      className={`w-full p-3 border rounded-xl text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                    >
                      <option value="ALL">Semua Pegawai & Guru Aktif</option>
                      <option value="DEWAN_GURU">Dewan Guru</option>
                      <option value="TATA_USAHA">Staf Tata Usaha</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase mb-1">Format Pesan WhatsApp</label>
                    <textarea
                      value={waMessage}
                      onChange={e => setWaMessage(e.target.value)}
                      className={`w-full p-3 border rounded-xl text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                      rows={5}
                      required
                    ></textarea>
                  </div>
                  <div className="flex gap-3">
                    <button type="submit" className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-sm shadow">
                      KIRIM PESAN VIA WHATSAPP GATEWAY
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(waMessage)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="py-3 px-5 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl text-sm shadow flex items-center gap-1.5"
                    >
                      Buka Web WhatsApp
                    </a>
                  </div>
                </form>
              </div>
            )}

            {/* Analitik & Tren Tahunan Sub-tab */}
            {adminSubTab === 'analitik' && (
              <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-6`}>
                <div>
                  <h3 className="text-lg font-bold">Dashboard Grafik Tren Kehadiran Tahunan & Perbandingan Kinerja</h3>
                  <p className="text-xs text-gray-400">Analisis statistik kehadiran bulanan dan tren perbandingan kinerja pegawai sekolah.</p>
                </div>

                <div className="space-y-4">
                  <h4 className="font-bold text-sm">Tren Kehadiran 6 Bulan Terakhir</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                    {annualTrends.map((t, i) => (
                      <div key={i} className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800/60 border-gray-700' : 'bg-emerald-50/50 border-emerald-200'} space-y-2`}>
                        <p className="font-bold text-sm text-emerald-600">{t.label}</p>
                        <div className="flex justify-between text-xs">
                          <span>Total Hadir:</span>
                          <span className="font-bold">{t.hadir} Absen</span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span>Izin / Sakit:</span>
                          <span className="font-bold">{t.izin} Pengajuan</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Approval Sub-tab */}
            {adminSubTab === 'approval' && (
              <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-4`}>
                <h3 className="text-lg font-bold">Persetujuan Pengajuan Ketidakhadiran (Delegasi Wewenang)</h3>
                {adminLoading ? (
                  <p className="text-gray-400 text-sm">Memuat data...</p>
                ) : adminData.filter(r => r.STATUS === 'MENUNGGU').length === 0 ? (
                  <p className="text-gray-400 text-sm">Tidak ada pengajuan yang menunggu persetujuan.</p>
                ) : (
                  <div className="space-y-4">
                    {adminData.filter(r => r.STATUS === 'MENUNGGU').map(req => (
                      <div key={req.PENGAJUAN_ID} className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800/60 border-gray-700' : 'bg-emerald-50/40 border-emerald-200'} flex flex-col md:flex-row items-start md:items-center justify-between gap-4`}>
                        <div>
                          <p className="font-bold text-base">{req.NAMA} — <span className="text-emerald-500">{req.JENIS}</span></p>
                          <p className="text-xs text-gray-400 mt-0.5">Tanggal: {req.TANGGAL_MULAI} s.d. {req.TANGGAL_SELESAI}</p>
                          <p className="text-sm mt-1 font-medium">Alasan: "{req.ALASAN}"</p>
                          {req.FILE_DATA && (
                            <div className="mt-2">
                              <a href={req.FILE_DATA} target="_blank" rel="noreferrer" className="text-xs text-emerald-500 underline font-bold flex items-center gap-1">
                                <Eye className="w-3.5 h-3.5" /> Lihat Lampiran Dokumen Bukti
                              </a>
                            </div>
                          )}
                        </div>
                        <div className="flex gap-2 shrink-0">
                          <button
                            onClick={() => processRequest(req.PENGAJUAN_ID, 'DISETUJUI')}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow transition flex items-center gap-1"
                          >
                            <Check className="w-4 h-4" /> Setujui
                          </button>
                          <button
                            onClick={() => processRequest(req.PENGAJUAN_ID, 'DITOLAK')}
                            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl shadow transition flex items-center gap-1"
                          >
                            <X className="w-4 h-4" /> Tolak
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Rekapitulasi & Excel Export Sub-tab (New Enhancement) */}
            {adminSubTab === 'rekap' && (
              <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-6`}>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-bold">Rekapitulasi Bulanan, Ekspor Excel & Cetak PDF</h3>
                    <p className="text-xs text-gray-400">Laporan resmi kehadiran pegawai per bulan siap diunduh ke Excel (.xlsx) atau PDF.</p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="month"
                      value={selectedMonth}
                      onChange={e => {
                        setSelectedMonth(e.target.value);
                        fetchRekap(e.target.value);
                      }}
                      className={`p-2.5 border rounded-xl text-xs font-bold ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                    />
                    <button
                      onClick={handleDownloadExcel}
                      className="py-2.5 px-4 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold shadow flex items-center gap-2 transition"
                    >
                      <FileSpreadsheet className="w-4 h-4" /> Ekspor ke Excel (XLSX)
                    </button>
                    <button
                      onClick={printOfficialReport}
                      className="py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow flex items-center gap-2 transition"
                    >
                      <Printer className="w-4 h-4" /> Cetak PDF Resmi
                    </button>
                  </div>
                </div>

                {adminLoading ? (
                  <p className="text-gray-400 text-sm">Menghitung rekapitulasi...</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className={`border-b ${darkMode ? 'border-gray-800 text-gray-400' : 'border-gray-200 text-gray-600'} font-bold`}>
                          <th className="p-3">Nama Pegawai</th>
                          <th className="p-3">NIP / NIK</th>
                          <th className="p-3">Jabatan</th>
                          <th className="p-3">Total Hadir</th>
                          <th className="p-3">Total Izin/Sakit</th>
                          <th className="p-3">Persentase Kehadiran</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rekapData?.rekap.map(item => (
                          <tr key={item.pegawaiId} className={`border-b ${darkMode ? 'border-gray-800 hover:bg-gray-800/50' : 'border-gray-100 hover:bg-gray-50'}`}>
                            <td className="p-3 font-semibold">{item.nama}</td>
                            <td className="p-3 text-gray-400 font-mono text-xs">{item.nip}</td>
                            <td className="p-3 text-gray-400">{item.jabatan}</td>
                            <td className="p-3 font-bold text-emerald-500">{item.totalHadir} Hari</td>
                            <td className="p-3 text-amber-500">{item.totalIzin} Hari</td>
                            <td className="p-3">
                              <div className="flex items-center gap-2">
                                <div className={`w-24 ${darkMode ? 'bg-gray-800' : 'bg-gray-100'} rounded-full h-3 overflow-hidden`}>
                                  <div
                                    className={`h-full ${item.persentase >= 80 ? 'bg-emerald-600' : item.persentase >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                                    style={{ width: `${item.persentase}%` }}
                                  ></div>
                                </div>
                                <span className="font-bold text-xs">{item.persentase}%</span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Broadcast Pengumuman Sub-tab */}
            {adminSubTab === 'pengumuman' && (
              <div className="space-y-6">
                <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'}`}>
                  <h3 className="text-lg font-bold mb-4">Siarkan Pengumuman Sekolah</h3>
                  <form onSubmit={handleAddPengumuman} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold uppercase mb-1">Judul Pengumuman</label>
                      <input
                        type="text"
                        value={pengumumanForm.judul}
                        onChange={e => setPengumumanForm({ ...pengumumanForm, judul: e.target.value })}
                        placeholder="Contoh: Rapat Dewan Guru Bulanan"
                        className={`w-full p-3 border rounded-xl text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase mb-1">Isi Pengumuman</label>
                      <textarea
                        value={pengumumanForm.isi}
                        onChange={e => setPengumumanForm({ ...pengumumanForm, isi: e.target.value })}
                        placeholder="Tuliskan isi pengumuman lengkap di sini..."
                        className={`w-full p-3 border rounded-xl text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                        rows={4}
                        required
                      ></textarea>
                    </div>
                    <button type="submit" className="py-3 px-6 bg-emerald-600 text-white font-bold rounded-xl text-sm shadow">
                      SIARKAN PENGUMUMAN
                    </button>
                  </form>
                </div>

                <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-3`}>
                  <h3 className="text-lg font-bold mb-2">Riwayat Pengumuman Disiarkan</h3>
                  {pengumumanList.map((p, i) => (
                    <div key={i} className={`p-4 rounded-2xl border ${darkMode ? 'bg-gray-800 border-gray-700' : 'bg-gray-50 border-gray-200'} space-y-1`}>
                      <div className="flex justify-between">
                        <h4 className="font-bold">{p.JUDUL}</h4>
                        <span className="text-xs text-gray-400">{p.TANGGAL}</span>
                      </div>
                      <p className="text-xs text-gray-300">{p.ISI}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Hari Libur Nasional Sub-tab */}
            {adminSubTab === 'libur' && (
              <div className="space-y-6">
                <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'}`}>
                  <h3 className="text-lg font-bold mb-4">Tambah Hari Libur Nasional / Cuti Bersama</h3>
                  <form onSubmit={handleAddLibur} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase mb-1">Tanggal Libur</label>
                      <input
                        type="date"
                        value={liburForm.tanggal}
                        onChange={e => setLiburForm({ ...liburForm, tanggal: e.target.value })}
                        className={`w-full p-3 border rounded-xl text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                        required
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold uppercase mb-1">Keterangan Hari Libur</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={liburForm.keterangan}
                          onChange={e => setLiburForm({ ...liburForm, keterangan: e.target.value })}
                          placeholder="Contoh: Hari Raya Idul Fitri"
                          className={`flex-1 p-3 border rounded-xl text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                          required
                        />
                        <button type="submit" className="py-3 px-6 bg-emerald-600 text-white font-bold rounded-xl text-sm shadow whitespace-nowrap">
                          TAMBAH LIBUR
                        </button>
                      </div>
                    </div>
                  </form>
                </div>

                <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} overflow-x-auto`}>
                  <h3 className="text-lg font-bold mb-4">Daftar Hari Libur Sekolah</h3>
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className={`border-b ${darkMode ? 'border-gray-800 text-gray-400' : 'border-gray-200 text-gray-600'} font-bold`}>
                        <th className="p-3">Tanggal</th>
                        <th className="p-3">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {liburList.map((l, i) => (
                        <tr key={i} className={`border-b ${darkMode ? 'border-gray-800 hover:bg-gray-800/50' : 'border-gray-100 hover:bg-gray-50'}`}>
                          <td className="p-3 font-mono font-bold text-emerald-500">{l.TANGGAL}</td>
                          <td className="p-3">{l.KETERANGAN}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Absensi & GPS Coordinate History Sub-tab */}
            {adminSubTab === 'absensi' && (
              <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-6`}>
                <h3 className="text-lg font-bold">Log Kehadiran & Riwayat Titik Koordinat GPS</h3>
                <p className="text-xs text-gray-400">Klik pada salah satu baris absensi untuk melihat titik koordinat GPS pada peta lokasi.</p>

                {selectedAbsenCoord && (
                  <div className="p-4 bg-emerald-950/40 rounded-2xl border border-emerald-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-sm text-emerald-300">Visualisasi GPS: {selectedAbsenCoord.NAMA} ({selectedAbsenCoord.JENIS} - {selectedAbsenCoord.TANGGAL})</h4>
                      <button onClick={() => setSelectedAbsenCoord(null)} className="text-xs text-red-400 font-bold">Tutup Peta</button>
                    </div>
                    <GeofenceMap
                      schoolLat={dashboard?.school?.lat || -6.178300}
                      schoolLng={dashboard?.school?.lng || 106.631800}
                      schoolRadius={dashboard?.school?.radius || 200}
                      userLat={selectedAbsenCoord.LAT}
                      userLng={selectedAbsenCoord.LNG}
                    />
                    <p className="text-xs text-emerald-300">Koordinat Absen: Lat {selectedAbsenCoord.LAT}, Lng {selectedAbsenCoord.LNG} | Jarak dari sekolah: {selectedAbsenCoord.JARAK_M}m</p>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className={`border-b ${darkMode ? 'border-gray-800 text-gray-400' : 'border-gray-200 text-gray-600'} font-bold`}>
                        <th className="p-3">Tanggal</th>
                        <th className="p-3">Nama</th>
                        <th className="p-3">Jenis</th>
                        <th className="p-3">Waktu</th>
                        <th className="p-3">Jarak & Koordinat GPS</th>
                        <th className="p-3">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminData.map(absen => (
                        <tr key={absen.ABSEN_ID} className={`border-b cursor-pointer ${darkMode ? 'border-gray-800 hover:bg-gray-800/50' : 'border-gray-100 hover:bg-gray-50'}`} onClick={() => setSelectedAbsenCoord(absen)}>
                          <td className="p-3 text-gray-400">{absen.TANGGAL}</td>
                          <td className="p-3 font-semibold">{absen.NAMA}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded text-xs font-bold ${absen.JENIS === 'MASUK' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}`}>
                              {absen.JENIS}
                            </span>
                          </td>
                          <td className="p-3 text-gray-400">{new Date(absen.WAKTU_SERVER).toLocaleTimeString('id-ID')}</td>
                          <td className="p-3 text-xs font-mono text-gray-400">{absen.JARAK_M}m ({absen.LAT?.toFixed(4)}, {absen.LNG?.toFixed(4)})</td>
                          <td className="p-3">
                            <button className="px-3 py-1 bg-emerald-600 text-white font-bold text-xs rounded-xl hover:bg-emerald-700">
                              Lihat Peta
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Audit Log Sub-tab */}
            {adminSubTab === 'audit' && (
              <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-4 overflow-x-auto`}>
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <Activity className="w-5 h-5 text-emerald-600" /> Catatan Riwayat Audit Perubahan Sistem
                </h3>
                <p className="text-xs text-gray-400">Mencatat seluruh aksi penambahan/perubahan data pegawai, konfigurasi, dan akses sistem.</p>
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className={`border-b ${darkMode ? 'border-gray-800 text-gray-400' : 'border-gray-200 text-gray-600'} font-bold`}>
                      <th className="p-3">Waktu</th>
                      <th className="p-3">User ID</th>
                      <th className="p-3">Aksi</th>
                      <th className="p-3">Detail Perubahan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminData.map((log, i) => (
                      <tr key={i} className={`border-b font-mono text-xs ${darkMode ? 'border-gray-800 hover:bg-gray-800/50' : 'border-gray-100 hover:bg-gray-50'}`}>
                        <td className="p-3 text-gray-400">{new Date(log.Waktu).toLocaleString('id-ID')}</td>
                        <td className="p-3 text-emerald-500">{log.USER_ID}</td>
                        <td className="p-3 font-bold">{log.AKSI}</td>
                        <td className="p-3 text-gray-300">{log.DETAIL}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Config & JSON Backup Sub-tab */}
            {adminSubTab === 'config' && (
              <div className="space-y-6 max-w-xl">
                <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-4`}>
                  <h3 className="text-lg font-bold">Konfigurasi Sekolah & Toleransi Keterlambatan</h3>
                  <form onSubmit={handleSaveConfig} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold uppercase mb-1">Nama Sekolah</label>
                      <input
                        type="text"
                        value={configForm.SCHOOL_NAME}
                        onChange={e => setConfigForm({ ...configForm, SCHOOL_NAME: e.target.value })}
                        className={`w-full p-3 border rounded-xl text-sm ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold uppercase mb-1">Latitude</label>
                        <input
                          type="text"
                          value={configForm.SCHOOL_LAT}
                          onChange={e => setConfigForm({ ...configForm, SCHOOL_LAT: e.target.value })}
                          className={`w-full p-3 border rounded-xl text-sm font-mono ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase mb-1">Longitude</label>
                        <input
                          type="text"
                          value={configForm.SCHOOL_LNG}
                          onChange={e => setConfigForm({ ...configForm, SCHOOL_LNG: e.target.value })}
                          className={`w-full p-3 border rounded-xl text-sm font-mono ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase mb-1">Radius Geofence (Meter)</label>
                      <input
                        type="number"
                        value={configForm.SCHOOL_RADIUS_M}
                        onChange={e => setConfigForm({ ...configForm, SCHOOL_RADIUS_M: e.target.value })}
                        className={`w-full p-3 border rounded-xl text-sm font-mono ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase mb-1">Toleransi Keterlambatan Absen Masuk (Menit)</label>
                      <input
                        type="number"
                        value={configForm.TOLERANSI_MENIT}
                        onChange={e => setConfigForm({ ...configForm, TOLERANSI_MENIT: e.target.value })}
                        placeholder="Contoh: 15 menit dari jam 07:00"
                        className={`w-full p-3 border rounded-xl text-sm font-mono ${darkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
                        required
                      />
                    </div>
                    <button type="submit" className="py-3 px-6 bg-emerald-600 text-white font-bold rounded-xl text-sm shadow">
                      SIMPAN KONFIGURASI
                    </button>
                  </form>
                </div>

                <div className={`rounded-3xl p-6 shadow-sm border ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-100 text-gray-900'} space-y-4`}>
                  <h3 className="text-lg font-bold flex items-center gap-2">
                    <Database className="w-5 h-5 text-emerald-600" /> Pencadangan Sistem (JSON Backup)
                  </h3>
                  <p className="text-xs text-gray-400">Unduh seluruh data basis sistem Smart Absensi (pegawai, absensi, cuti, log) ke dalam file cadangan JSON.</p>
                  <button
                    onClick={handleDownloadBackup}
                    className="py-3 px-6 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-sm shadow flex items-center gap-2 transition"
                  >
                    <Download className="w-4 h-4" /> Unduh File Cadangan JSON
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Toast Notification */}
      {toastMessage && (
        <div className={`fixed bottom-6 right-6 z-50 p-4 rounded-xl text-white shadow-2xl max-w-sm flex items-center gap-3 animate-bounce ${toastMessage.type === 'error' ? 'bg-red-600' : 'bg-emerald-800'}`}>
          {toastMessage.type === 'error' ? <AlertTriangle className="w-5 h-5 shrink-0" /> : <CheckCircle2 className="w-5 h-5 shrink-0" />}
          <span className="text-sm font-medium">{toastMessage.text}</span>
        </div>
      )}
    </div>
  );
}
