import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface User {
  USER_ID: string;
  USERNAME: string;
  PASSWORD_HASH: string;
  PASSWORD_SALT: string;
  PEGAWAI_ID: string;
  NAMA: string;
  NIP_NIK: string;
  ROLE: 'SUPERADMIN' | 'ADMIN' | 'KEPALA_SEKOLAH' | 'PEGAWAI';
  STATUS: string;
  FAILED_ATTEMPTS: number;
  LOCK_UNTIL?: string;
  CREATED_AT: string;
}

interface Pegawai {
  PEGAWAI_ID: string;
  USER_ID: string;
  NAMA: string;
  NIP_NIK: string;
  JABATAN: string;
  UNIT: string;
  EMAIL: string;
  TELEPON: string;
  STATUS: string;
  CREATED_AT: string;
}

interface Absensi {
  ABSEN_ID: string;
  TANGGAL: string;
  USER_ID: string;
  NAMA: string;
  JENIS: 'MASUK' | 'PULANG';
  WAKTU_SERVER: string;
  LAT: number;
  LNG: number;
  AKURASI_M: number;
  JARAK_M: number;
  STATUS_LOKASI: string;
  FOTO_DATA: string;
  TTD_DATA: string;
  CATATAN: string;
  DEVICE: string;
  CREATED_AT: string;
}

interface Pengajuan {
  PENGAJUAN_ID: string;
  USER_ID: string;
  NAMA: string;
  JENIS: 'IZIN' | 'SAKIT' | 'CUTI' | 'TUGAS_LUAR';
  TANGGAL_MULAI: string;
  TANGGAL_SELESAI: string;
  ALASAN: string;
  STATUS: 'MENUNGGU' | 'DISETUJUI' | 'DITOLAK';
  CATATAN_ADMIN: string;
  DIPROSES_OLEH: string;
  FILE_DATA?: string;
  CREATED_AT: string;
  UPDATED_AT: string;
}

interface LogAktivitas {
  LOG_ID: string;
  Waktu: string;
  USER_ID: string;
  AKSI: string;
  DETAIL: string;
}

const db: {
  config: Record<string, string>;
  users: User[];
  pegawai: Pegawai[];
  absensi: Absensi[];
  pengajuan: Pengajuan[];
  libur: Array<{ TANGGAL: string; KETERANGAN: string }>;
  pengumuman: Array<{ PENGUMUMAN_ID: string; JUDUL: string; ISI: string; TANGGAL: string; PEMBUAT: string }>;
  log: LogAktivitas[];
  tokens: Map<string, { id: string; nama: string; role: string; username: string; pegawaiId: string; expires: number }>;
} = {
  config: {
    SCHOOL_NAME: "SD Negeri Tangerang 6",
    SCHOOL_LAT: "-6.178300",
    SCHOOL_LNG: "106.631800",
    SCHOOL_RADIUS_M: "200",
    MAX_GPS_ACCURACY_M: "100",
    TIMEZONE: "Asia/Jakarta",
    ALLOW_OUTSIDE_GEOFENCE: "FALSE",
    TOLERANSI_MENIT: "15"
  },
  users: [],
  pegawai: [],
  absensi: [],
  pengajuan: [],
  libur: [
    { TANGGAL: "2026-01-01", KETERANGAN: "Tahun Baru Masehi" },
    { TANGGAL: "2026-05-01", KETERANGAN: "Hari Buruh Internasional" }
  ],
  pengumuman: [
    {
      PENGUMUMAN_ID: id(),
      JUDUL: "Apel Pagi dan Kesiapan Semester Baru",
      ISI: "Seluruh guru dan staf diwajibkan hadir tepat waktu pukul 06:45 WIB untuk apel pagi di lapangan utama SD Negeri Tangerang 6.",
      TANGGAL: new Date().toISOString().split('T')[0],
      PEMBUAT: "Kepala Sekolah"
    }
  ],
  log: [],
  tokens: new Map()
};

function hashPassword(salt: string, pass: string): string {
  return crypto.createHash('sha256').update(salt + pass).digest('hex');
}

function id(): string {
  return crypto.randomUUID();
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayStr(): string {
  const d = new Date();
  return d.toISOString().split('T')[0];
}

function seedData() {
  if (db.users.length > 0) return;

  const p1Id = "emp-admin-1";
  const p2Id = "emp-kepsek-1";
  const p3Id = "emp-guru-1";
  const p4Id = "emp-guru-2";

  db.pegawai.push(
    { PEGAWAI_ID: p1Id, USER_ID: "usr-admin-1", NAMA: "Administrator", NIP_NIK: "198001012010011001", JABATAN: "Operator / Admin", UNIT: "Tata Usaha", EMAIL: "admin@sdntangerang6.sch.id", TELEPON: "081234567890", STATUS: "AKTIF", CREATED_AT: nowIso() },
    { PEGAWAI_ID: p2Id, USER_ID: "usr-kepsek-1", NAMA: "Drs. H. Ahmad Fauzi, M.Pd", NIP_NIK: "196805121992031003", JABATAN: "Kepala Sekolah", UNIT: "Kepala Sekolah", EMAIL: "kepsek@sdntangerang6.sch.id", TELEPON: "081298765432", STATUS: "AKTIF", CREATED_AT: nowIso() },
    { PEGAWAI_ID: p3Id, USER_ID: "usr-guru-1", NAMA: "Siti Rahmawati, S.Pd", NIP_NIK: "198504202010012002", JABATAN: "Guru Kelas 1A", UNIT: "Dewan Guru", EMAIL: "siti.rahmawati@sdntangerang6.sch.id", TELEPON: "085612345678", STATUS: "AKTIF", CREATED_AT: nowIso() },
    { PEGAWAI_ID: p4Id, USER_ID: "usr-guru-2", NAMA: "Budi Santoso, S.Pd", NIP_NIK: "199008152015021004", JABATAN: "Guru Olahraga", UNIT: "Dewan Guru", EMAIL: "budi.santoso@sdntangerang6.sch.id", TELEPON: "087812345678", STATUS: "AKTIF", CREATED_AT: nowIso() }
  );

  const salt1 = "salt_admin_123";
  const salt2 = "salt_kepsek_123";
  const salt3 = "salt_guru1_123";
  const salt4 = "salt_guru2_123";

  db.users.push(
    { USER_ID: "usr-admin-1", USERNAME: "admin", PASSWORD_HASH: hashPassword(salt1, "AdminGanti123!"), PASSWORD_SALT: salt1, PEGAWAI_ID: p1Id, NAMA: "Administrator", NIP_NIK: "198001012010011001", ROLE: "SUPERADMIN", STATUS: "AKTIF", FAILED_ATTEMPTS: 0, CREATED_AT: nowIso() },
    { USER_ID: "usr-kepsek-1", USERNAME: "kepsek", PASSWORD_HASH: hashPassword(salt2, "Kepsek123!"), PASSWORD_SALT: salt2, PEGAWAI_ID: p2Id, NAMA: "Drs. H. Ahmad Fauzi, M.Pd", NIP_NIK: "196805121992031003", ROLE: "KEPALA_SEKOLAH", STATUS: "AKTIF", FAILED_ATTEMPTS: 0, CREATED_AT: nowIso() },
    { USER_ID: "usr-guru-1", USERNAME: "siti", PASSWORD_HASH: hashPassword(salt3, "Guru12345!"), PASSWORD_SALT: salt3, PEGAWAI_ID: p3Id, NAMA: "Siti Rahmawati, S.Pd", NIP_NIK: "198504202010012002", ROLE: "PEGAWAI", STATUS: "AKTIF", FAILED_ATTEMPTS: 0, CREATED_AT: nowIso() },
    { USER_ID: "usr-guru-2", USERNAME: "budi", PASSWORD_HASH: hashPassword(salt4, "Guru12345!"), PASSWORD_SALT: salt4, PEGAWAI_ID: p4Id, NAMA: "Budi Santoso, S.Pd", NIP_NIK: "199008152015021004", ROLE: "PEGAWAI", STATUS: "AKTIF", FAILED_ATTEMPTS: 0, CREATED_AT: nowIso() }
  );

  db.pengajuan.push({
    PENGAJUAN_ID: id(),
    USER_ID: "usr-guru-1",
    NAMA: "Siti Rahmawati, S.Pd",
    JENIS: "IZIN",
    TANGGAL_MULAI: todayStr(),
    TANGGAL_SELESAI: todayStr(),
    ALASAN: "Menghadiri acara keluarga mendadak.",
    STATUS: "MENUNGGU",
    CATATAN_ADMIN: "",
    DIPROSES_OLEH: "",
    CREATED_AT: nowIso(),
    UPDATED_AT: nowIso()
  });

  db.log.push({
    LOG_ID: id(),
    Waktu: nowIso(),
    USER_ID: "SYSTEM",
    AKSI: "SETUP",
    DETAIL: "Sistem Smart Absensi diinisialisasi dengan data awal."
  });
}

seedData();

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function authenticate(req: express.Request): { id: string; nama: string; role: string; username: string; pegawaiId: string } {
  const authHeader = req.headers.authorization || req.query.token;
  const token = typeof authHeader === 'string' ? authHeader.replace(/^Bearer\s+/, '') : '';
  if (!token || !db.tokens.has(token)) {
    throw new Error("Sesi berakhir atau tidak valid. Silakan login kembali.");
  }
  const session = db.tokens.get(token)!;
  if (Date.now() > session.expires) {
    db.tokens.delete(token);
    throw new Error("Sesi telah kedaluwarsa. Silakan login kembali.");
  }
  return session;
}

function logAction(userId: string, aksi: string, detail: string) {
  db.log.unshift({
    LOG_ID: id(),
    Waktu: nowIso(),
    USER_ID: userId,
    AKSI: aksi,
    DETAIL: detail
  });
  if (db.log.length > 500) db.log.pop();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.post('/api/login', (req, res) => {
    try {
      const { username, password } = req.body;
      const user = db.users.find(u => u.USERNAME.toLowerCase() === String(username || '').trim().toLowerCase());
      if (!user || user.STATUS !== 'AKTIF') {
        return res.status(401).json({ error: "Username atau password salah." });
      }
      if (user.LOCK_UNTIL && new Date(user.LOCK_UNTIL) > new Date()) {
        return res.status(403).json({ error: "Akun terkunci sementara karena terlalu banyak percobaan gagal." });
      }

      const valid = hashPassword(user.PASSWORD_SALT, password) === user.PASSWORD_HASH;
      if (!valid) {
        user.FAILED_ATTEMPTS = (user.FAILED_ATTEMPTS || 0) + 1;
        if (user.FAILED_ATTEMPTS >= 5) {
          user.LOCK_UNTIL = new Date(Date.now() + 15 * 60000).toISOString();
        }
        return res.status(401).json({ error: "Username atau password salah." });
      }

      user.FAILED_ATTEMPTS = 0;
      user.LOCK_UNTIL = undefined;

      const token = id();
      const expires = Date.now() + 8 * 3600 * 1000;
      db.tokens.set(token, {
        id: user.USER_ID,
        nama: user.NAMA,
        role: user.ROLE,
        username: user.USERNAME,
        pegawaiId: user.PEGAWAI_ID || '',
        expires
      });

      logAction(user.USER_ID, "LOGIN", "Login berhasil");
      res.json({
        token,
        user: {
          id: user.USER_ID,
          nama: user.NAMA,
          role: user.ROLE,
          username: user.USERNAME,
          pegawaiId: user.PEGAWAI_ID
        }
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/logout', (req, res) => {
    try {
      const user = authenticate(req);
      const authHeader = req.headers.authorization || req.query.token;
      const token = typeof authHeader === 'string' ? authHeader.replace(/^Bearer\s+/, '') : '';
      if (token) db.tokens.delete(token);
      logAction(user.id, "LOGOUT", "Keluar aplikasi");
      res.json({ ok: true });
    } catch (err: any) {
      res.status(401).json({ error: err.message });
    }
  });

  app.post('/api/change-password', (req, res) => {
    try {
      const user = authenticate(req);
      const { oldPassword, newPassword } = req.body;
      if (!newPassword || newPassword.length < 10) {
        return res.status(400).json({ error: "Password baru minimal 10 karakter." });
      }
      const u = db.users.find(x => x.USER_ID === user.id);
      if (!u) return res.status(404).json({ error: "Pengguna tidak ditemukan." });

      const valid = hashPassword(u.PASSWORD_SALT, oldPassword) === u.PASSWORD_HASH;
      if (!valid) return res.status(400).json({ error: "Password lama salah." });

      const newSalt = crypto.randomBytes(16).toString('hex');
      u.PASSWORD_SALT = newSalt;
      u.PASSWORD_HASH = hashPassword(newSalt, newPassword);
      logAction(user.id, "GANTI_PASSWORD", "Password diperbarui");
      res.json({ ok: true, message: "Password berhasil diperbarui." });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/dashboard', (req, res) => {
    try {
      const user = authenticate(req);
      const today = todayStr();
      const mine = db.absensi.filter(a => a.USER_ID === user.id && a.TANGGAL === today);
      const isAdmin = ["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role);

      res.json({
        user,
        tanggal: today,
        masuk: mine.find(a => a.JENIS === "MASUK") || null,
        pulang: mine.find(a => a.JENIS === "PULANG") || null,
        stats: isAdmin ? {
          pegawai: db.pegawai.filter(p => p.STATUS === "AKTIF").length,
          masuk: db.absensi.filter(a => a.TANGGAL === today && a.JENIS === "MASUK").length,
          pulang: db.absensi.filter(a => a.TANGGAL === today && a.JENIS === "PULANG").length,
          pengajuan: db.pengajuan.filter(p => p.STATUS === "MENUNGGU").length
        } : null,
        school: {
          name: db.config.SCHOOL_NAME,
          lat: Number(db.config.SCHOOL_LAT),
          lng: Number(db.config.SCHOOL_LNG),
          radius: Number(db.config.SCHOOL_RADIUS_M)
        }
      });
    } catch (err: any) {
      res.status(401).json({ error: err.message });
    }
  });

  app.post('/api/attendance', (req, res) => {
    try {
      const user = authenticate(req);
      const { jenis, lat, lng, accuracy, foto, ttd, catatan, device } = req.body;

      if (!["MASUK", "PULANG"].includes(jenis)) {
        return res.status(400).json({ error: "Jenis absensi tidak valid." });
      }
      const nLat = Number(lat);
      const nLng = Number(lng);
      const nAcc = Number(accuracy);

      if (!isFinite(nLat) || !isFinite(nLng) || Math.abs(nLat) > 90 || Math.abs(nLng) > 180) {
        return res.status(400).json({ error: "Koordinat GPS tidak valid." });
      }
      if (!isFinite(nAcc) || nAcc <= 0) {
        return res.status(400).json({ error: "Akurasi GPS tidak valid." });
      }
      if (!foto || !ttd) {
        return res.status(400).json({ error: "Foto selfie dan tanda tangan wajib dilampirkan." });
      }

      const maxAcc = Number(db.config.MAX_GPS_ACCURACY_M || 100);
      if (nAcc > maxAcc) {
        return res.status(400).json({ error: `Akurasi GPS terlalu rendah (±${Math.round(nAcc)} m). Maksimal ${maxAcc} m.` });
      }

      const schoolLat = Number(db.config.SCHOOL_LAT);
      const schoolLng = Number(db.config.SCHOOL_LNG);
      const radius = Number(db.config.SCHOOL_RADIUS_M || 200);
      const dist = haversine(nLat, nLng, schoolLat, schoolLng);

      const allowOutside = String(db.config.ALLOW_OUTSIDE_GEOFENCE).toUpperCase() === "TRUE";
      if (!allowOutside && dist > radius) {
        return res.status(400).json({
          error: `Anda berada di luar area sekolah (${dist} meter dari titik sekolah). Radius maksimal adalah ${radius} meter.`
        });
      }

      const today = todayStr();
      const todays = db.absensi.filter(a => a.USER_ID === user.id && a.TANGGAL === today);
      if (todays.some(a => a.JENIS === jenis)) {
        return res.status(400).json({ error: `Absen ${jenis.toLowerCase()} hari ini sudah tercatat.` });
      }
      if (jenis === "PULANG" && !todays.some(a => a.JENIS === "MASUK")) {
        return res.status(400).json({ error: "Anda harus melakukan absen masuk terlebih dahulu." });
      }

      const emp = db.pegawai.find(p => p.PEGAWAI_ID === user.pegawaiId || p.USER_ID === user.id);
      const absenRecord: Absensi = {
        ABSEN_ID: id(),
        TANGGAL: today,
        USER_ID: user.id,
        NAMA: emp ? emp.NAMA : user.nama,
        JENIS: jenis as any,
        WAKTU_SERVER: nowIso(),
        LAT: nLat,
        LNG: nLng,
        AKURASI_M: nAcc,
        JARAK_M: dist,
        STATUS_LOKASI: dist <= radius ? "DALAM_AREA" : "LUAR_AREA",
        FOTO_DATA: foto,
        TTD_DATA: ttd,
        CATATAN: String(catatan || "").trim(),
        DEVICE: String(device || req.headers['user-agent'] || ''),
        CREATED_AT: nowIso()
      };

      db.absensi.push(absenRecord);
      logAction(user.id, `ABSEN_${jenis}`, `Jarak ${dist}m`);

      const timeFmt = new Date().toLocaleTimeString('id-ID', { timeZone: db.config.TIMEZONE || 'Asia/Jakarta' });
      res.json({
        ok: true,
        message: `Absen ${jenis.toLowerCase()} berhasil.`,
        waktu: timeFmt,
        jarak: dist
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/requests', (req, res) => {
    try {
      const user = authenticate(req);
      const isAdmin = ["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role);
      const reqs = isAdmin ? db.pengajuan : db.pengajuan.filter(p => p.USER_ID === user.id);
      res.json(reqs.slice().reverse());
    } catch (err: any) {
      res.status(401).json({ error: err.message });
    }
  });

  app.post('/api/requests', (req, res) => {
    try {
      const user = authenticate(req);
      const { jenis, mulai, selesai, alasan, fileData } = req.body;
      if (!["IZIN", "SAKIT", "CUTI", "TUGAS_LUAR"].includes(jenis)) {
        return res.status(400).json({ error: "Jenis pengajuan tidak valid." });
      }
      if (!mulai || !selesai || !alasan || String(alasan).trim().length < 5) {
        return res.status(400).json({ error: "Lengkapi tanggal dan alasan (minimal 5 karakter)." });
      }
      if (selesai < mulai) {
        return res.status(400).json({ error: "Tanggal selesai tidak valid." });
      }

      const p: Pengajuan = {
        PENGAJUAN_ID: id(),
        USER_ID: user.id,
        NAMA: user.nama,
        JENIS: jenis as any,
        TANGGAL_MULAI: mulai,
        TANGGAL_SELESAI: selesai,
        ALASAN: String(alasan).trim(),
        STATUS: "MENUNGGU",
        CATATAN_ADMIN: "",
        DIPROSES_OLEH: "",
        FILE_DATA: fileData || "",
        CREATED_AT: nowIso(),
        UPDATED_AT: nowIso()
      };

      db.pengajuan.push(p);
      logAction(user.id, `AJUKAN_${jenis}`, `${mulai} s.d. ${selesai}`);
      res.json({ ok: true, message: "Pengajuan berhasil dikirim dengan dokumen pendukung." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/rekap', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const month = String(req.query.month || new Date().toISOString().slice(0, 7)); // YYYY-MM
      const pegawaiList = db.pegawai.filter(p => p.STATUS === "AKTIF");
      
      const rekap = pegawaiList.map(emp => {
        const empAbsen = db.absensi.filter(a => (a.USER_ID === emp.USER_ID || a.NAMA === emp.NAMA) && a.TANGGAL.startsWith(month) && a.JENIS === "MASUK");
        const empIzin = db.pengajuan.filter(p => p.USER_ID === emp.USER_ID && p.STATUS === "DISETUJUI" && p.TANGGAL_MULAI.startsWith(month));
        
        const totalHadir = empAbsen.length;
        const totalIzin = empIzin.length;
        // Assume ~20 working days per month for percentage calculation
        const hariKerjaTarget = 20;
        const persentase = Math.min(100, Math.round((totalHadir / hariKerjaTarget) * 100));

        return {
          pegawaiId: emp.PEGAWAI_ID,
          nama: emp.NAMA,
          nip: emp.NIP_NIK,
          jabatan: emp.JABATAN,
          unit: emp.UNIT,
          totalHadir,
          totalIzin,
          persentase
        };
      });

      res.json({ month, rekap });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/trends', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      // Generate last 7 days trend
      const trends = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split('T')[0];
        const countMasuk = db.absensi.filter(a => a.TANGGAL === dateStr && a.JENIS === "MASUK").length;
        const countPulang = db.absensi.filter(a => a.TANGGAL === dateStr && a.JENIS === "PULANG").length;
        const countIzin = db.pengajuan.filter(p => p.STATUS === "DISETUJUI" && p.TANGGAL_MULAI <= dateStr && p.TANGGAL_SELESAI >= dateStr).length;
        
        trends.push({
          tanggal: dateStr,
          hari: d.toLocaleDateString('id-ID', { weekday: 'short' }),
          masuk: countMasuk,
          pulang: countPulang,
          izin: countIzin
        });
      }
      res.json(trends);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/annual-trends', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      // Generate last 6 months annual trends
      const months = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        const ym = d.toISOString().slice(0, 7);
        const monthName = d.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
        const countHadir = db.absensi.filter(a => a.TANGGAL.startsWith(ym) && a.JENIS === "MASUK").length;
        const countIzin = db.pengajuan.filter(p => p.STATUS === "DISETUJUI" && p.TANGGAL_MULAI.startsWith(ym)).length;
        months.push({
          periode: ym,
          label: monthName,
          hadir: countHadir,
          izin: countIzin
        });
      }
      res.json(months);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp-broadcast', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const { targetType, targetId, pesan } = req.body;
      if (!pesan) {
        return res.status(400).json({ error: "Pesan WhatsApp wajib diisi." });
      }
      logAction(user.id, "WHATSAPP_BROADCAST", `Kirim pesan ke ${targetType}`);
      res.json({ ok: true, message: "Pesan WhatsApp gateway berhasil disiapkan untuk dikirim." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });


  app.post('/api/requests/:id/process', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "KEPALA_SEKOLAH", "WAKIL_KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Hanya Kepala Sekolah, Wakil Kepala Sekolah, atau Super Admin yang dapat memproses pengajuan." });
      }
      const { status, catatan } = req.body;
      if (!["DISETUJUI", "DITOLAK"].includes(status)) {
        return res.status(400).json({ error: "Status tidak valid." });
      }

      const item = db.pengajuan.find(p => p.PENGAJUAN_ID === req.params.id);
      if (!item) return res.status(404).json({ error: "Pengajuan tidak ditemukan." });
      if (item.STATUS !== "MENUNGGU") {
        return res.status(400).json({ error: "Pengajuan sudah pernah diproses." });
      }

      item.STATUS = status;
      item.CATATAN_ADMIN = String(catatan || "").trim();
      item.DIPROSES_OLEH = user.nama;
      item.UPDATED_AT = nowIso();

      logAction(user.id, "PROSES_PENGAJUAN", `${item.PENGAJUAN_ID} -> ${status}`);
      res.json({ ok: true, message: `Pengajuan berhasil ${status.toLowerCase()}.` });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/admin/:type', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const type = req.params.type.toUpperCase();
      if (type === "PEGAWAI") return res.json(db.pegawai.slice().reverse());
      if (type === "ABSENSI") return res.json(db.absensi.slice().reverse().slice(0, 500));
      if (type === "USERS") {
        const safe = db.users.map(({ PASSWORD_HASH, PASSWORD_SALT, ...rest }) => rest);
        return res.json(safe.reverse());
      }
      if (type === "LOG_AKTIVITAS") return res.json(db.log.slice(0, 300));
      res.status(400).json({ error: "Jenis data tidak dikenal." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/employee', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const { pegawaiId, nama, nik, jabatan, unit, email, telepon, status } = req.body;
      if (!nama || !nik) {
        return res.status(400).json({ error: "Nama dan NIP/NIK wajib diisi." });
      }

      if (pegawaiId) {
        const existing = db.pegawai.find(p => p.PEGAWAI_ID === pegawaiId);
        if (existing) {
          existing.NAMA = nama;
          existing.NIP_NIK = nik;
          existing.JABATAN = jabatan || "";
          existing.UNIT = unit || "";
          existing.EMAIL = email || "";
          existing.TELEPON = telepon || "";
          existing.STATUS = status || "AKTIF";
          logAction(user.id, "EDIT_PEGAWAI", nama);
          return res.json({ ok: true, message: "Data pegawai diperbarui." });
        }
      }

      const newId = id();
      db.pegawai.push({
        PEGAWAI_ID: newId,
        USER_ID: "",
        NAMA: nama,
        NIP_NIK: nik,
        JABATAN: jabatan || "",
        UNIT: unit || "",
        EMAIL: email || "",
        TELEPON: telepon || "",
        STATUS: status || "AKTIF",
        CREATED_AT: nowIso()
      });
      logAction(user.id, "TAMBAH_PEGAWAI", nama);
      res.json({ ok: true, message: "Pegawai ditambahkan.", pegawaiId: newId });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/account', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const { username, password, nama, nik, role } = req.body;
      if (!username || !password || password.length < 10) {
        return res.status(400).json({ error: "Username dan password minimal 10 karakter wajib diisi." });
      }
      if (!["PEGAWAI", "KEPALA_SEKOLAH", "ADMIN"].includes(role)) {
        return res.status(400).json({ error: "Role tidak valid." });
      }
      if (user.role !== "SUPERADMIN" && (role === "ADMIN" || role === "SUPERADMIN")) {
        return res.status(403).json({ error: "Hanya Super Admin yang dapat membuat akun Admin." });
      }
      if (db.users.some(u => u.USERNAME.toLowerCase() === username.toLowerCase())) {
        return res.status(400).json({ error: "Username sudah digunakan." });
      }

      const emp = db.pegawai.find(p => p.NIP_NIK === String(nik));
      if (!emp) {
        return res.status(400).json({ error: "Pegawai dengan NIP/NIK tersebut tidak ditemukan." });
      }
      if (db.users.some(u => u.PEGAWAI_ID === emp.PEGAWAI_ID)) {
        return res.status(400).json({ error: "Pegawai ini sudah memiliki akun." });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const newUser: User = {
        USER_ID: id(),
        USERNAME: username.trim(),
        PASSWORD_HASH: hashPassword(salt, password),
        PASSWORD_SALT: salt,
        PEGAWAI_ID: emp.PEGAWAI_ID,
        NAMA: nama || emp.NAMA,
        NIP_NIK: nik,
        ROLE: role || "PEGAWAI",
        STATUS: "AKTIF",
        FAILED_ATTEMPTS: 0,
        CREATED_AT: nowIso()
      };

      db.users.push(newUser);
      emp.USER_ID = newUser.USER_ID;
      logAction(user.id, "BUAT_AKUN", username);
      res.json({ ok: true, message: "Akun berhasil dibuat." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/report', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const { from, to } = req.query;
      const data = db.absensi.filter(a => {
        if (from && a.TANGGAL < String(from)) return false;
        if (to && a.TANGGAL > String(to)) return false;
        return true;
      });
      res.json(data.slice().reverse());
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/config', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      res.json(db.config);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/config', (req, res) => {
    try {
      const user = authenticate(req);
      if (user.role !== "SUPERADMIN") {
        return res.status(403).json({ error: "Hanya Super Admin yang dapat mengubah konfigurasi." });
      }
      const updates = req.body;
      for (const [k, v] of Object.entries(updates)) {
        db.config[k] = String(v);
      }
      logAction(user.id, "UPDATE_CONFIG", "Konfigurasi diperbarui");
      res.json({ ok: true, message: "Konfigurasi berhasil disimpan." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/libur', (req, res) => {
    try {
      authenticate(req);
      res.json(db.libur);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/libur', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const { tanggal, keterangan } = req.body;
      if (!tanggal || !keterangan) {
        return res.status(400).json({ error: "Tanggal dan keterangan libur wajib diisi." });
      }
      db.libur.push({ TANGGAL: tanggal, KETERANGAN: keterangan });
      logAction(user.id, "TAMBAH_LIBUR", `${tanggal} - ${keterangan}`);
      res.json({ ok: true, message: "Hari libur berhasil ditambahkan." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/profile-stats', (req, res) => {
    try {
      const user = authenticate(req);
      const userAbsen = db.absensi.filter(a => a.USER_ID === user.id && a.JENIS === "MASUK");
      const userIzin = db.pengajuan.filter(p => p.USER_ID === user.id && p.STATUS === "DISETUJUI");
      
      const totalHadir = userAbsen.length;
      const totalCutiIzin = userIzin.length;
      const kuotaCutiTahunan = 12;
      const sisaCuti = Math.max(0, kuotaCutiTahunan - totalCutiIzin);

      res.json({
        totalHadir,
        totalCutiIzin,
        kuotaCutiTahunan,
        sisaCuti,
        riwayatTerbaru: userAbsen.slice(0, 5)
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/pengumuman', (req, res) => {
    try {
      authenticate(req);
      res.json(db.pengumuman.slice().reverse());
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/pengumuman', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const { judul, isi } = req.body;
      if (!judul || !isi) {
        return res.status(400).json({ error: "Judul dan isi pengumuman wajib diisi." });
      }
      const p = {
        PENGUMUMAN_ID: id(),
        JUDUL: String(judul).trim(),
        ISI: String(isi).trim(),
        TANGGAL: new Date().toISOString().split('T')[0],
        PEMBUAT: user.nama
      };
      db.pengumuman.push(p);
      logAction(user.id, "BUAT_PENGUMUMAN", judul);
      res.json({ ok: true, message: "Pengumuman berhasil disiarkan." });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/backup', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename=smart_absensi_backup_${new Date().toISOString().split('T')[0]}.json`);
      res.send(JSON.stringify(db, (key, value) => key === 'tokens' ? undefined : value, 2));
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/unit-stats', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const today = todayStr();
      const units = Array.from(new Set(db.pegawai.map(p => p.UNIT || "Umum")));
      const stats = units.map(unit => {
        const empInUnit = db.pegawai.filter(p => (p.UNIT || "Umum") === unit && p.STATUS === "AKTIF");
        const totalEmp = empInUnit.length;
        const empIds = empInUnit.map(e => e.USER_ID);
        const hadirCount = db.absensi.filter(a => a.TANGGAL === today && a.JENIS === "MASUK" && empIds.includes(a.USER_ID)).length;
        const rate = totalEmp > 0 ? Math.round((hadirCount / totalEmp) * 100) : 0;
        return {
          unit,
          total: totalEmp,
          hadir: hadirCount,
          rate
        };
      });
      res.json(stats);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/export-excel', (req, res) => {
    try {
      const user = authenticate(req);
      if (!["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH", "WAKIL_KEPALA_SEKOLAH"].includes(user.role)) {
        return res.status(403).json({ error: "Akses ditolak." });
      }
      const month = String(req.query.month || new Date().toISOString().slice(0, 7));
      const pegawaiList = db.pegawai.filter(p => p.STATUS === "AKTIF");
      
      let csv = "No,Nama Pegawai,NIP / NIK,Jabatan,Unit Kerja,Total Hadir,Total Izin/Sakit,Persentase\n";
      pegawaiList.forEach((emp, i) => {
        const empAbsen = db.absensi.filter(a => (a.USER_ID === emp.USER_ID || a.NAMA === emp.NAMA) && a.TANGGAL.startsWith(month) && a.JENIS === "MASUK");
        const empIzin = db.pengajuan.filter(p => p.USER_ID === emp.USER_ID && p.STATUS === "DISETUJUI" && p.TANGGAL_MULAI.startsWith(month));
        const totalHadir = empAbsen.length;
        const totalIzin = empIzin.length;
        const persentase = Math.min(100, Math.round((totalHadir / 20) * 100));
        csv += `${i+1},"${emp.NAMA}","${emp.NIP_NIK}","${emp.JABATAN}","${emp.UNIT}",${totalHadir},${totalIzin},"${persentase}%"\n`;
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename=rekap_absensi_${month}.xlsx`);
      res.send(csv);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });

  app.use(vite.middlewares);

  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Smart Absensi SDN Tangerang 6 running on port ${port}`);
  });
}

startServer();
