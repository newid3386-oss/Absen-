import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, getSheetsAccessToken, handleFirestoreError, OperationType } from '../firebase';
import {
  Absensi,
  AuditLog,
  BLUEPRINT_LIMITS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_SCHOOL_CONFIG,
  HariLibur,
  Pegawai,
  Pengajuan,
  Pengumuman,
  RequestStatus,
  RequestType,
  SchoolConfig,
  UserPrivateInfo,
  UserProfile,
  UserRole
} from '../types';
import {
  evaluateCheckInStatus,
  evaluateEarlyCheckout,
  generateSafeId,
  getDayKeyForDateString,
  getEffectiveDaySchedule,
  getLocalDateAndTime,
  haversineDistance,
  isManagementRole,
  normalizeDailySchedule,
  parseTimeToMinutes,
  sanitizeText
} from '../utils/attendance';
import {
  absensiToRow,
  isFirestoreQuotaError,
  liburToRow,
  pegawaiToRow,
  pengajuanToRow,
  pengumumanToRow,
  SheetTabName
} from '../utils/sheets';
import { appendRowToSheet } from './sheetsService';
import {
  enqueueFailoverRecord,
  getStoredAutoBackup,
  getStoredSpreadsheetId,
  setStoredAutoBackup,
  setStoredSpreadsheetId
} from './failoverQueue';

export type SaveOutcome =
  | 'FIRESTORE'
  | 'FIRESTORE_AND_SHEETS'
  | 'SHEETS_FAILOVER'
  | 'LOCAL_QUEUE';

function resolveSheetsConfig(config?: Partial<SchoolConfig>): {
  spreadsheetId: string;
  autoBackup: boolean;
} {
  const spreadsheetId = config?.sheetsSpreadsheetId || getStoredSpreadsheetId();
  const autoBackup =
    typeof config?.sheetsAutoBackup === 'boolean'
      ? config.sheetsAutoBackup
      : getStoredAutoBackup();
  return { spreadsheetId, autoBackup };
}

async function mirrorOrFailover(
  tab: SheetTabName,
  label: string,
  row: (string | number)[],
  config: Partial<SchoolConfig> | undefined,
  isQuotaFailover: boolean
): Promise<SaveOutcome> {
  const { spreadsheetId, autoBackup } = resolveSheetsConfig(config);
  const accessToken = getSheetsAccessToken();

  if (isQuotaFailover) {
    if (spreadsheetId && accessToken) {
      try {
        await appendRowToSheet(accessToken, spreadsheetId, tab, row);
        return 'SHEETS_FAILOVER';
      } catch (sheetErr) {
        console.warn(`Sheets failover append (${tab}) failed, queuing locally:`, sheetErr);
      }
    }
    enqueueFailoverRecord(tab, label, row);
    return 'LOCAL_QUEUE';
  }

  if (autoBackup && spreadsheetId && accessToken) {
    try {
      await appendRowToSheet(accessToken, spreadsheetId, tab, row);
      return 'FIRESTORE_AND_SHEETS';
    } catch (sheetErr) {
      console.warn(`Sheets auto-mirror (${tab}) skipped:`, sheetErr);
    }
  }
  return 'FIRESTORE';
}

export async function ensureUserProfile(firebaseUser: User): Promise<{
  profile: UserProfile;
  privateInfo: UserPrivateInfo | null;
}> {
  const uid = firebaseUser.uid;
  const userPath = `users/${uid}`;
  const isBootstrapAdmin =
    firebaseUser.emailVerified && firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL;

  let profile: UserProfile | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      profile = snap.data() as UserProfile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!profile) {
    const newProfile: UserProfile = {
      uid,
      nama: sanitizeText(firebaseUser.displayName || firebaseUser.email || 'Pegawai', BLUEPRINT_LIMITS.NAMA_MAX),
      role: isBootstrapAdmin ? 'SUPERADMIN' : 'PEGAWAI',
      jabatan: isBootstrapAdmin ? 'Operator / Super Admin' : 'Guru / Staf Sekolah',
      unit: isBootstrapAdmin ? 'Tata Usaha' : 'Dewan Guru',
      status: 'AKTIF',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    try {
      await setDoc(doc(db, 'users', uid), newProfile);
      profile = newProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  }

  const privatePath = `users/${uid}/private/info`;
  let privateInfo: UserPrivateInfo | null = null;
  try {
    const pSnap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    if (pSnap.exists()) {
      privateInfo = pSnap.data() as UserPrivateInfo;
    } else {
      const created: UserPrivateInfo = {
        uid,
        email: sanitizeText(firebaseUser.email || '', BLUEPRINT_LIMITS.EMAIL_MAX),
        nipNik: '',
        telepon: '',
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, 'users', uid, 'private', 'info'), created);
      privateInfo = created;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }

  return { profile, privateInfo };
}

export async function updateOwnProfileAndPrivateInfo(
  profile: UserProfile,
  privateInfo: UserPrivateInfo | null,
  input: {
    nama: string;
    jabatan: string;
    unit: string;
    nipNik: string;
    telepon: string;
    email?: string;
  }
): Promise<{ profile: UserProfile; privateInfo: UserPrivateInfo }> {
  const safeNama = sanitizeText(input.nama, BLUEPRINT_LIMITS.NAMA_MAX);
  if (safeNama.length < 2) {
    throw new Error('Nama lengkap minimal 2 karakter.');
  }
  const safeJabatan = sanitizeText(input.jabatan, BLUEPRINT_LIMITS.JABATAN_MAX);
  const safeUnit = sanitizeText(input.unit || 'Dewan Guru', BLUEPRINT_LIMITS.UNIT_MAX);
  const safeNip = sanitizeText(input.nipNik, BLUEPRINT_LIMITS.NIP_MAX);
  const safeTelp = sanitizeText(input.telepon, BLUEPRINT_LIMITS.TELEPON_MAX);
  const safeEmail = sanitizeText(input.email || privateInfo?.email || '', BLUEPRINT_LIMITS.EMAIL_MAX);

  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      nama: safeNama,
      jabatan: safeJabatan,
      unit: safeUnit,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${profile.uid}`);
  }

  try {
    await setDoc(doc(db, 'users', profile.uid, 'private', 'info'), {
      uid: profile.uid,
      email: safeEmail,
      nipNik: safeNip,
      telepon: safeTelp,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${profile.uid}/private/info`);
  }

  const nextProfile: UserProfile = {
    ...profile,
    nama: safeNama,
    jabatan: safeJabatan,
    unit: safeUnit
  };
  const nextPrivate: UserPrivateInfo = {
    uid: profile.uid,
    email: safeEmail,
    nipNik: safeNip,
    telepon: safeTelp
  };
  await writeAuditLog(nextProfile, 'UPDATE_PROFIL', `${safeNama} (${safeUnit})`);
  return { profile: nextProfile, privateInfo: nextPrivate };
}

export async function seedInitialSchoolData(profile: UserProfile): Promise<void> {
  if (!isManagementRole(profile.role)) return;

  const isAdmin = profile.role === 'SUPERADMIN' || profile.role === 'ADMIN';
  if (!isAdmin) return;

  try {
    const sentinelSnap = await getDoc(doc(db, 'meta', 'seed'));
    if (sentinelSnap.exists()) return;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'meta/seed');
  }

  // Seed default school config if missing
  try {
    const cfgSnap = await getDoc(doc(db, 'config', 'school'));
    if (!cfgSnap.exists()) {
      await setDoc(doc(db, 'config', 'school'), {
        ...DEFAULT_SCHOOL_CONFIG,
        updatedBy: profile.uid,
        updatedAt: serverTimestamp()
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'config/school');
  }

  // Seed starter holidays
  const starterHolidays = [
    { liburId: 'libur_2026_01_01', tanggal: '2026-01-01', keterangan: 'Tahun Baru Masehi' },
    { liburId: 'libur_2026_05_01', tanggal: '2026-05-01', keterangan: 'Hari Buruh Internasional' },
    { liburId: 'libur_2026_08_17', tanggal: '2026-08-17', keterangan: 'Hari Kemerdekaan RI' }
  ];
  for (const h of starterHolidays) {
    try {
      await setDoc(doc(db, 'libur', h.liburId), {
        ...h,
        createdAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `libur/${h.liburId}`);
    }
  }

  // Seed one announcement
  const today = getLocalDateAndTime(new Date()).tanggal;
  try {
    await setDoc(doc(db, 'pengumuman', 'pengumuman_awal'), {
      pengumumanId: 'pengumuman_awal',
      judul: 'Selamat Datang di Smart Absensi SDN Tangerang 6',
      isi: 'Seluruh guru dan staf diharapkan hadir tepat waktu sesuai jadwal masuk sekolah dan melakukan absensi di dalam radius geofence.',
      tanggal: today,
      pembuat: profile.nama,
      createdBy: profile.uid,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'pengumuman/pengumuman_awal');
  }

  // Mark seed complete
  try {
    await setDoc(doc(db, 'meta', 'seed'), {
      seeded: true,
      seededBy: profile.uid,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'meta/seed');
  }
}

export async function fetchSchoolConfig(): Promise<SchoolConfig> {
  try {
    const snap = await getDoc(doc(db, 'config', 'school'));
    if (snap.exists()) {
      const data = snap.data() as Partial<SchoolConfig>;
      const sheetsSpreadsheetId = typeof data.sheetsSpreadsheetId === 'string' ? data.sheetsSpreadsheetId : '';
      const sheetsAutoBackup = Boolean(data.sheetsAutoBackup);
      const sheetsLastSyncAt = typeof data.sheetsLastSyncAt === 'string' ? data.sheetsLastSyncAt : '';
      if (sheetsSpreadsheetId) setStoredSpreadsheetId(sheetsSpreadsheetId);
      setStoredAutoBackup(sheetsAutoBackup);
      return {
        schoolName: data.schoolName || DEFAULT_SCHOOL_CONFIG.schoolName,
        schoolAddress: data.schoolAddress || DEFAULT_SCHOOL_CONFIG.schoolAddress,
        schoolLat: Number.isFinite(data.schoolLat) ? Number(data.schoolLat) : DEFAULT_SCHOOL_CONFIG.schoolLat,
        schoolLng: Number.isFinite(data.schoolLng) ? Number(data.schoolLng) : DEFAULT_SCHOOL_CONFIG.schoolLng,
        schoolRadiusM: Number.isFinite(data.schoolRadiusM) ? Number(data.schoolRadiusM) : DEFAULT_SCHOOL_CONFIG.schoolRadiusM,
        maxGpsAccuracyM: Number.isFinite(data.maxGpsAccuracyM) ? Number(data.maxGpsAccuracyM) : DEFAULT_SCHOOL_CONFIG.maxGpsAccuracyM,
        jamMasuk: data.jamMasuk || DEFAULT_SCHOOL_CONFIG.jamMasuk,
        jamPulang: data.jamPulang || DEFAULT_SCHOOL_CONFIG.jamPulang,
        toleransiMenit: Number.isFinite(data.toleransiMenit) ? Number(data.toleransiMenit) : DEFAULT_SCHOOL_CONFIG.toleransiMenit,
        allowOutsideGeofence: Boolean(data.allowOutsideGeofence),
        timezone: data.timezone || DEFAULT_SCHOOL_CONFIG.timezone,
        kuotaCutiTahunan: Number.isFinite(data.kuotaCutiTahunan) ? Number(data.kuotaCutiTahunan) : DEFAULT_SCHOOL_CONFIG.kuotaCutiTahunan,
        dailySchedule: normalizeDailySchedule(data.dailySchedule, {
          jamMasuk: data.jamMasuk || DEFAULT_SCHOOL_CONFIG.jamMasuk,
          jamPulang: data.jamPulang || DEFAULT_SCHOOL_CONFIG.jamPulang,
          toleransiMenit: Number.isFinite(data.toleransiMenit)
            ? Number(data.toleransiMenit)
            : DEFAULT_SCHOOL_CONFIG.toleransiMenit
        }),
        sheetsSpreadsheetId,
        sheetsAutoBackup,
        sheetsLastSyncAt,
        updatedBy: data.updatedBy || 'system',
        updatedAt: data.updatedAt
      };
    }
    return {
      ...DEFAULT_SCHOOL_CONFIG,
      sheetsSpreadsheetId: getStoredSpreadsheetId(),
      sheetsAutoBackup: getStoredAutoBackup()
    };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return {
        ...DEFAULT_SCHOOL_CONFIG,
        sheetsSpreadsheetId: getStoredSpreadsheetId(),
        sheetsAutoBackup: getStoredAutoBackup()
      };
    }
    handleFirestoreError(error, OperationType.GET, 'config/school');
  }
}

export async function saveSchoolConfig(
  actor: UserProfile,
  nextConfig: Omit<SchoolConfig, 'updatedBy' | 'updatedAt'>
): Promise<void> {
  const safeSheetId = String(nextConfig.sheetsSpreadsheetId ?? getStoredSpreadsheetId())
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const safeAutoBackup =
    typeof nextConfig.sheetsAutoBackup === 'boolean'
      ? nextConfig.sheetsAutoBackup
      : getStoredAutoBackup();
  const safeLastSync = String(nextConfig.sheetsLastSyncAt || '').slice(0, 40);

  setStoredSpreadsheetId(safeSheetId);
  setStoredAutoBackup(safeAutoBackup);

  const rawName = sanitizeText(nextConfig.schoolName, BLUEPRINT_LIMITS.SCHOOL_NAME_MAX);
  const safeName = rawName.length >= 2 ? rawName : DEFAULT_SCHOOL_CONFIG.schoolName;
  const safeLat = Number.isFinite(Number(nextConfig.schoolLat))
    ? Math.max(-90, Math.min(90, Number(nextConfig.schoolLat)))
    : DEFAULT_SCHOOL_CONFIG.schoolLat;
  const safeLng = Number.isFinite(Number(nextConfig.schoolLng))
    ? Math.max(-180, Math.min(180, Number(nextConfig.schoolLng)))
    : DEFAULT_SCHOOL_CONFIG.schoolLng;
  const safeRadius = Number.isFinite(Number(nextConfig.schoolRadiusM))
    ? Math.max(10, Math.min(10000, Math.round(Number(nextConfig.schoolRadiusM))))
    : DEFAULT_SCHOOL_CONFIG.schoolRadiusM;
  const safeAccuracy = Number.isFinite(Number(nextConfig.maxGpsAccuracyM))
    ? Math.max(10, Math.min(2000, Math.round(Number(nextConfig.maxGpsAccuracyM))))
    : DEFAULT_SCHOOL_CONFIG.maxGpsAccuracyM;
  const safeToleransi = Number.isFinite(Number(nextConfig.toleransiMenit))
    ? Math.max(0, Math.min(120, Math.round(Number(nextConfig.toleransiMenit))))
    : DEFAULT_SCHOOL_CONFIG.toleransiMenit;
  const safeKuota = Number.isFinite(Number(nextConfig.kuotaCutiTahunan))
    ? Math.max(0, Math.min(60, Math.round(Number(nextConfig.kuotaCutiTahunan))))
    : DEFAULT_SCHOOL_CONFIG.kuotaCutiTahunan;
  const safeTimezone = sanitizeText(nextConfig.timezone || DEFAULT_SCHOOL_CONFIG.timezone, 64) || DEFAULT_SCHOOL_CONFIG.timezone;

  const safeDailySchedule = normalizeDailySchedule(nextConfig.dailySchedule, {
    jamMasuk: BLUEPRINT_LIMITS.TIME_PATTERN.test(nextConfig.jamMasuk) ? nextConfig.jamMasuk : '07:00',
    jamPulang: BLUEPRINT_LIMITS.TIME_PATTERN.test(nextConfig.jamPulang) ? nextConfig.jamPulang : '14:00',
    toleransiMenit: safeToleransi
  });

  const payload = {
    schoolName: safeName,
    schoolAddress: sanitizeText(nextConfig.schoolAddress || '', BLUEPRINT_LIMITS.SCHOOL_ADDRESS_MAX),
    schoolLat: safeLat,
    schoolLng: safeLng,
    schoolRadiusM: safeRadius,
    maxGpsAccuracyM: safeAccuracy,
    jamMasuk: BLUEPRINT_LIMITS.TIME_PATTERN.test(nextConfig.jamMasuk) ? nextConfig.jamMasuk : '07:00',
    jamPulang: BLUEPRINT_LIMITS.TIME_PATTERN.test(nextConfig.jamPulang) ? nextConfig.jamPulang : '14:00',
    toleransiMenit: safeToleransi,
    allowOutsideGeofence: Boolean(nextConfig.allowOutsideGeofence),
    timezone: safeTimezone,
    kuotaCutiTahunan: safeKuota,
    dailySchedule: safeDailySchedule,
    sheetsSpreadsheetId: safeSheetId,
    sheetsAutoBackup: safeAutoBackup,
    sheetsLastSyncAt: safeLastSync,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'config', 'school'), payload);
    await writeAuditLog(
      actor,
      'UPDATE_CONFIG',
      `Jadwal ${payload.jamMasuk}-${payload.jamPulang}, toleransi ${payload.toleransiMenit} mnt, radius ${payload.schoolRadiusM}m`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'config/school');
  }
}

export async function writeAuditLog(
  actor: Pick<UserProfile, 'uid' | 'nama'>,
  aksi: string,
  detail: string
): Promise<void> {
  const logId = generateSafeId('log');
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      logId,
      userId: actor.uid,
      actorNama: sanitizeText(actor.nama, BLUEPRINT_LIMITS.NAMA_MAX),
      aksi: sanitizeText(aksi, 80),
      detail: sanitizeText(detail, BLUEPRINT_LIMITS.DETAIL_MAX),
      createdAt: serverTimestamp()
    });
  } catch (error) {
    console.warn('Audit log write failed:', error);
  }
}

export async function fetchAllAppData(profile: UserProfile): Promise<{
  absensi: Absensi[];
  pengajuan: Pengajuan[];
  pegawai: Pegawai[];
  users: UserProfile[];
  libur: HariLibur[];
  pengumuman: Pengumuman[];
  auditLogs: AuditLog[];
}> {
  const management = isManagementRole(profile.role);

  const absensiPromise = getDocs(
    management
      ? query(collection(db, 'absensi'), limit(500))
      : query(collection(db, 'absensi'), where('userId', '==', profile.uid), limit(200))
  ).catch(err => handleFirestoreError(err, OperationType.LIST, 'absensi'));

  const pengajuanPromise = getDocs(
    management
      ? query(collection(db, 'pengajuan'), limit(300))
      : query(collection(db, 'pengajuan'), where('userId', '==', profile.uid), limit(100))
  ).catch(err => handleFirestoreError(err, OperationType.LIST, 'pengajuan'));

  const pegawaiPromise = getDocs(
    management
      ? query(collection(db, 'pegawai'), limit(300))
      : query(collection(db, 'pegawai'), where('userId', '==', profile.uid), limit(5))
  ).catch(err => handleFirestoreError(err, OperationType.LIST, 'pegawai'));

  const usersPromise = management
    ? getDocs(query(collection(db, 'users'), limit(300))).catch(err =>
        handleFirestoreError(err, OperationType.LIST, 'users')
      )
    : Promise.resolve(null);

  const liburPromise = getDocs(
    query(collection(db, 'libur'), where('tanggal', '>=', '2000-01-01'), limit(150))
  ).catch(err => handleFirestoreError(err, OperationType.LIST, 'libur'));

  const pengumumanPromise = getDocs(
    query(collection(db, 'pengumuman'), where('tanggal', '>=', '2000-01-01'), limit(50))
  ).catch(err => handleFirestoreError(err, OperationType.LIST, 'pengumuman'));

  const auditPromise = management
    ? getDocs(query(collection(db, 'audit_logs'), limit(200))).catch(
        err => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
      )
    : Promise.resolve(null);

  const [absSnap, reqSnap, pegSnap, usrSnap, libSnap, annSnap, logSnap] = await Promise.all([
    absensiPromise,
    pengajuanPromise,
    pegawaiPromise,
    usersPromise,
    liburPromise,
    pengumumanPromise,
    auditPromise
  ]);

  const absensi = absSnap.docs
    .map(d => d.data() as Absensi)
    .sort((a, b) => (b.waktuIso || '').localeCompare(a.waktuIso || ''));

  const pengajuan = reqSnap.docs
    .map(d => d.data() as Pengajuan)
    .sort((a, b) => (b.tanggalMulai || '').localeCompare(a.tanggalMulai || ''));

  const pegawai = pegSnap.docs
    .map(d => d.data() as Pegawai)
    .sort((a, b) => a.nama.localeCompare(b.nama));

  const users = usrSnap
    ? usrSnap.docs.map(d => d.data() as UserProfile).sort((a, b) => a.nama.localeCompare(b.nama))
    : [profile];

  const libur = libSnap.docs
    .map(d => d.data() as HariLibur)
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal));

  const pengumuman = annSnap.docs
    .map(d => d.data() as Pengumuman)
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal));

  const auditLogs = logSnap
    ? logSnap.docs
        .map(d => d.data() as AuditLog)
        .sort((a, b) => {
          const at = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at;
        })
    : [];

  return { absensi, pengajuan, pegawai, users, libur, pengumuman, auditLogs };
}

export async function recordAttendance(params: {
  profile: UserProfile;
  config: SchoolConfig;
  jenis: 'MASUK' | 'PULANG';
  lat: number;
  lng: number;
  accuracy: number;
  fotoData: string;
  ttdData: string;
  catatan: string;
  device: string;
  existingToday: Absensi[];
}): Promise<Absensi & { savedTo: SaveOutcome }> {
  const { profile, config, jenis, lat, lng, accuracy, fotoData, ttdData, catatan, device, existingToday } =
    params;

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new Error('Koordinat GPS tidak valid.');
  }
  if (!Number.isFinite(accuracy) || accuracy <= 0) {
    throw new Error('Akurasi GPS tidak valid.');
  }
  if (accuracy > config.maxGpsAccuracyM) {
    throw new Error(
      `Akurasi GPS terlalu rendah (±${Math.round(accuracy)} m). Maksimal ${config.maxGpsAccuracyM} m.`
    );
  }
  if (!fotoData || !ttdData) {
    throw new Error('Foto selfie dan tanda tangan wajib dilampirkan.');
  }
  if (existingToday.some(a => a.jenis === jenis)) {
    throw new Error(`Absen ${jenis.toLowerCase()} hari ini sudah tercatat.`);
  }
  if (jenis === 'PULANG' && !existingToday.some(a => a.jenis === 'MASUK')) {
    throw new Error('Anda harus melakukan absen masuk terlebih dahulu.');
  }

  const dist = haversineDistance(lat, lng, config.schoolLat, config.schoolLng);
  if (!config.allowOutsideGeofence && dist > config.schoolRadiusM) {
    throw new Error(
      `Anda berada di luar area sekolah (${dist} m dari sekolah). Maksimal radius ${config.schoolRadiusM} m.`
    );
  }

  const now = new Date();
  const effectiveSchedule = getEffectiveDaySchedule(config, now);
  const evaluation = evaluateCheckInStatus(
    now,
    effectiveSchedule.jamMasuk,
    effectiveSchedule.toleransiMenit,
    config.timezone
  );

  const absenId = generateSafeId('abs');
  const statusKehadiran = jenis === 'PULANG' ? 'PULANG' : evaluation.statusKehadiran;
  const terlambatMenit = jenis === 'PULANG' ? 0 : evaluation.terlambatMenit;

  let finalCatatan = sanitizeText(catatan, BLUEPRINT_LIMITS.CATATAN_MAX);
  if (jenis === 'PULANG' && effectiveSchedule.aktif) {
    const early = evaluateEarlyCheckout(now, effectiveSchedule.jamPulang, config.timezone);
    if (early.isEarly) {
      const tag = `[Pulang Cepat ${early.pulangCepatMenit} mnt sebelum ${effectiveSchedule.jamPulang}]`;
      finalCatatan = sanitizeText(
        finalCatatan ? `${tag} ${finalCatatan}` : tag,
        BLUEPRINT_LIMITS.CATATAN_MAX
      );
    }
  }

  const record: Absensi = {
    absenId,
    tanggal: evaluation.tanggal,
    bulan: evaluation.bulan,
    userId: profile.uid,
    nama: sanitizeText(profile.nama, BLUEPRINT_LIMITS.NAMA_MAX),
    unit: sanitizeText(profile.unit || 'Dewan Guru', BLUEPRINT_LIMITS.UNIT_MAX),
    jabatan: sanitizeText(profile.jabatan || 'Pegawai', BLUEPRINT_LIMITS.JABATAN_MAX),
    jenis,
    waktuIso: now.toISOString(),
    waktuLokal: evaluation.waktuLokal,
    statusKehadiran,
    terlambatMenit,
    lat: Number(lat),
    lng: Number(lng),
    akurasiM: Math.min(10000, Math.max(1, Math.round(accuracy))),
    jarakM: dist,
    statusLokasi: dist <= config.schoolRadiusM ? 'DALAM_AREA' : 'LUAR_AREA',
    fotoData: fotoData.slice(0, BLUEPRINT_LIMITS.FOTO_MAX),
    ttdData: ttdData.slice(0, BLUEPRINT_LIMITS.TTD_MAX),
    catatan: finalCatatan,
    device: sanitizeText(device, BLUEPRINT_LIMITS.DEVICE_MAX),
    createdAt: serverTimestamp()
  };

  const localRecord: Absensi = { ...record, createdAt: now.toISOString() };

  try {
    await setDoc(doc(db, 'absensi', absenId), record);
    await writeAuditLog(
      profile,
      `ABSEN_${jenis}`,
      `${statusKehadiran}${terlambatMenit > 0 ? ` (${terlambatMenit} mnt)` : ''} - Jarak ${dist}m`
    );
    const outcome = await mirrorOrFailover(
      'Absensi',
      `${localRecord.nama} (${jenis} ${localRecord.tanggal})`,
      absensiToRow(localRecord, 'FIRESTORE'),
      config,
      false
    );
    return { ...localRecord, savedTo: outcome };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      const outcome = await mirrorOrFailover(
        'Absensi',
        `${localRecord.nama} (${jenis} ${localRecord.tanggal})`,
        absensiToRow(localRecord, 'SHEETS_FAILOVER'),
        config,
        true
      );
      return { ...localRecord, savedTo: outcome };
    }
    handleFirestoreError(error, OperationType.CREATE, `absensi/${absenId}`);
  }
}

export async function createManualAttendanceCorrection(params: {
  actor: UserProfile;
  target: Pick<Pegawai, 'userId' | 'pegawaiId' | 'nama' | 'unit' | 'jabatan'>;
  tanggal: string;
  waktuLokal: string;
  jenis: 'MASUK' | 'PULANG';
  alasan: string;
  config: SchoolConfig;
}): Promise<SaveOutcome> {
  const { actor, target, tanggal, waktuLokal, jenis, alasan, config } = params;
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(tanggal)) {
    throw new Error('Format tanggal tidak valid.');
  }
  if (!BLUEPRINT_LIMITS.TIME_PATTERN.test(waktuLokal)) {
    throw new Error('Format waktu tidak valid (gunakan HH:mm).');
  }
  const safeReason = sanitizeText(alasan, 320);
  if (safeReason.length < 5) {
    throw new Error('Alasan koreksi manual minimal 5 karakter.');
  }
  const targetUserId = sanitizeText(target.userId || target.pegawaiId, 128);
  if (!targetUserId || !BLUEPRINT_LIMITS.ID_PATTERN.test(targetUserId)) {
    throw new Error('ID pegawai tidak valid untuk koreksi manual.');
  }

  const normalized = normalizeDailySchedule(config.dailySchedule, config);
  const dayKey = getDayKeyForDateString(tanggal);
  const sched = normalized[dayKey];
  const actualMin = parseTimeToMinutes(waktuLokal);
  const deadlineMin = parseTimeToMinutes(sched.jamMasuk) + Math.max(0, Math.round(sched.toleransiMenit));

  let statusKehadiran: Absensi['statusKehadiran'] = 'PULANG';
  let terlambatMenit = 0;
  let notePrefix = '[Koreksi Manual Admin]';
  if (jenis === 'MASUK') {
    if (actualMin > deadlineMin) {
      statusKehadiran = 'TERLAMBAT';
      terlambatMenit = Math.min(720, actualMin - deadlineMin);
    } else {
      statusKehadiran = 'TEPAT_WAKTU';
    }
  } else if (sched.aktif) {
    const targetPulangMin = parseTimeToMinutes(sched.jamPulang);
    if (actualMin < targetPulangMin) {
      notePrefix = `[Koreksi Manual Admin] [Pulang Cepat ${targetPulangMin - actualMin} mnt sebelum ${sched.jamPulang}]`;
    }
  }

  const absenId = generateSafeId('abs');
  const waktuIso = `${tanggal}T${waktuLokal}:00.000Z`;
  const record: Absensi = {
    absenId,
    tanggal,
    bulan: tanggal.slice(0, 7),
    userId: targetUserId,
    nama: sanitizeText(target.nama, BLUEPRINT_LIMITS.NAMA_MAX),
    unit: sanitizeText(target.unit || 'Dewan Guru', BLUEPRINT_LIMITS.UNIT_MAX),
    jabatan: sanitizeText(target.jabatan || 'Pegawai', BLUEPRINT_LIMITS.JABATAN_MAX),
    jenis,
    waktuIso,
    waktuLokal,
    statusKehadiran,
    terlambatMenit,
    lat: Number(config.schoolLat),
    lng: Number(config.schoolLng),
    akurasiM: 1,
    jarakM: 0,
    statusLokasi: 'DALAM_AREA',
    fotoData: '',
    ttdData: '',
    catatan: sanitizeText(`${notePrefix} ${safeReason}`, BLUEPRINT_LIMITS.CATATAN_MAX),
    device: 'Koreksi Manual Admin',
    createdAt: serverTimestamp()
  };
  const localRecord: Absensi = { ...record, createdAt: new Date().toISOString() };

  try {
    await setDoc(doc(db, 'absensi', absenId), record);
    await writeAuditLog(
      actor,
      'KOREKSI_ABSENSI_MANUAL',
      `${localRecord.nama} (${jenis} ${tanggal} ${waktuLokal}) — ${safeReason}`
    );
    return await mirrorOrFailover(
      'Absensi',
      `${localRecord.nama} (Koreksi ${jenis} ${tanggal})`,
      absensiToRow(localRecord, 'FIRESTORE'),
      config,
      false
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return await mirrorOrFailover(
        'Absensi',
        `${localRecord.nama} (Koreksi ${jenis} ${tanggal})`,
        absensiToRow(localRecord, 'SHEETS_FAILOVER'),
        config,
        true
      );
    }
    handleFirestoreError(error, OperationType.CREATE, `absensi/${absenId}`);
  }
}

export async function createLeaveRequest(params: {
  profile: UserProfile;
  config?: SchoolConfig;
  jenis: RequestType;
  tanggalMulai: string;
  tanggalSelesai: string;
  alasan: string;
  fileName: string;
  fileData: string;
}): Promise<SaveOutcome> {
  const { profile, config, jenis, tanggalMulai, tanggalSelesai, alasan, fileName, fileData } = params;
  const trimmedReason = sanitizeText(alasan, BLUEPRINT_LIMITS.ALASAN_MAX);
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(tanggalMulai) || !BLUEPRINT_LIMITS.DATE_PATTERN.test(tanggalSelesai)) {
    throw new Error('Format tanggal tidak valid.');
  }
  if (tanggalSelesai < tanggalMulai) {
    throw new Error('Tanggal selesai tidak boleh sebelum tanggal mulai.');
  }
  if (trimmedReason.length < BLUEPRINT_LIMITS.ALASAN_MIN) {
    throw new Error(`Alasan minimal ${BLUEPRINT_LIMITS.ALASAN_MIN} karakter.`);
  }

  const pengajuanId = generateSafeId('req');
  const reqBase: Pengajuan = {
    pengajuanId,
    userId: profile.uid,
    nama: sanitizeText(profile.nama, BLUEPRINT_LIMITS.NAMA_MAX),
    unit: sanitizeText(profile.unit || 'Dewan Guru', BLUEPRINT_LIMITS.UNIT_MAX),
    jenis,
    tanggalMulai,
    tanggalSelesai,
    bulan: tanggalMulai.slice(0, 7),
    alasan: trimmedReason,
    status: 'MENUNGGU' as RequestStatus,
    catatanAdmin: '',
    diprosesOleh: '',
    fileName: sanitizeText(fileName, BLUEPRINT_LIMITS.FILE_NAME_MAX),
    fileData: fileData.slice(0, BLUEPRINT_LIMITS.FILE_MAX)
  };
  try {
    await setDoc(doc(db, 'pengajuan', pengajuanId), {
      ...reqBase,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    await writeAuditLog(profile, `AJUKAN_${jenis}`, `${tanggalMulai} s.d. ${tanggalSelesai}`);
    return await mirrorOrFailover(
      'Pengajuan',
      `${reqBase.nama} (${jenis} ${tanggalMulai})`,
      pengajuanToRow(reqBase, 'FIRESTORE'),
      config,
      false
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return await mirrorOrFailover(
        'Pengajuan',
        `${reqBase.nama} (${jenis} ${tanggalMulai})`,
        pengajuanToRow(reqBase, 'SHEETS_FAILOVER'),
        config,
        true
      );
    }
    handleFirestoreError(error, OperationType.CREATE, `pengajuan/${pengajuanId}`);
  }
}

export async function processLeaveRequest(
  actor: UserProfile,
  pengajuanId: string,
  status: 'DISETUJUI' | 'DITOLAK',
  catatanAdmin: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'pengajuan', pengajuanId), {
      status,
      catatanAdmin: sanitizeText(catatanAdmin, BLUEPRINT_LIMITS.CATATAN_MAX),
      diprosesOleh: sanitizeText(actor.nama, BLUEPRINT_LIMITS.NAMA_MAX),
      updatedAt: serverTimestamp()
    });
    await writeAuditLog(actor, 'PROSES_PENGAJUAN', `${pengajuanId} -> ${status}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `pengajuan/${pengajuanId}`);
  }
}

export async function cancelPendingLeaveRequest(
  actor: UserProfile,
  pengajuanId: string,
  detail = ''
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'pengajuan', pengajuanId));
    await writeAuditLog(actor, 'BATAL_PENGAJUAN', `${pengajuanId}${detail ? ` — ${detail}` : ''}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `pengajuan/${pengajuanId}`);
  }
}

export async function savePegawai(
  actor: UserProfile,
  input: Omit<Pegawai, 'pegawaiId' | 'createdAt' | 'updatedAt'> & { pegawaiId?: string },
  config?: SchoolConfig
): Promise<SaveOutcome> {
  const nama = sanitizeText(input.nama, BLUEPRINT_LIMITS.NAMA_MAX);
  const nipNik = sanitizeText(input.nipNik, BLUEPRINT_LIMITS.NIP_MAX);
  if (nama.length < 2 || nipNik.length < 3) {
    throw new Error('Nama (min 2 karakter) dan NIP/NIK (min 3 karakter) wajib diisi.');
  }

  const isEdit = Boolean(input.pegawaiId);
  const pegawaiId = input.pegawaiId || generateSafeId('peg');
  const pegBase: Pegawai = {
    pegawaiId,
    userId: sanitizeText(input.userId, 128),
    nama,
    nipNik,
    jabatan: sanitizeText(input.jabatan, BLUEPRINT_LIMITS.JABATAN_MAX),
    unit: sanitizeText(input.unit || 'Dewan Guru', BLUEPRINT_LIMITS.UNIT_MAX),
    email: sanitizeText(input.email, BLUEPRINT_LIMITS.EMAIL_MAX),
    telepon: sanitizeText(input.telepon, BLUEPRINT_LIMITS.TELEPON_MAX),
    status: input.status
  };

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'pegawai', pegawaiId), {
        userId: pegBase.userId,
        nama: pegBase.nama,
        nipNik: pegBase.nipNik,
        jabatan: pegBase.jabatan,
        unit: pegBase.unit,
        email: pegBase.email,
        telepon: pegBase.telepon,
        status: pegBase.status,
        updatedAt: serverTimestamp()
      });
      await writeAuditLog(actor, 'EDIT_PEGAWAI', nama);
    } else {
      await setDoc(doc(db, 'pegawai', pegawaiId), {
        ...pegBase,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      await writeAuditLog(actor, 'TAMBAH_PEGAWAI', nama);
    }
    return await mirrorOrFailover(
      'Pegawai',
      `${nama} (${nipNik})`,
      pegawaiToRow(pegBase, 'FIRESTORE'),
      config,
      false
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return await mirrorOrFailover(
        'Pegawai',
        `${nama} (${nipNik})`,
        pegawaiToRow(pegBase, 'SHEETS_FAILOVER'),
        config,
        true
      );
    }
    handleFirestoreError(
      error,
      isEdit ? OperationType.UPDATE : OperationType.CREATE,
      `pegawai/${pegawaiId}`
    );
  }
}

export async function togglePegawaiStatus(
  actor: UserProfile,
  target: Pegawai,
  nextStatus: 'AKTIF' | 'NONAKTIF',
  config?: SchoolConfig
): Promise<SaveOutcome> {
  const updatedBase: Pegawai = { ...target, status: nextStatus };
  try {
    await updateDoc(doc(db, 'pegawai', target.pegawaiId), {
      status: nextStatus,
      updatedAt: serverTimestamp()
    });
    await writeAuditLog(
      actor,
      'UBAH_STATUS_PEGAWAI',
      `${target.nama} (${target.nipNik}) -> ${nextStatus}`
    );
    return await mirrorOrFailover(
      'Pegawai',
      `${target.nama} (${nextStatus})`,
      pegawaiToRow(updatedBase, 'FIRESTORE'),
      config,
      false
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return await mirrorOrFailover(
        'Pegawai',
        `${target.nama} (${nextStatus})`,
        pegawaiToRow(updatedBase, 'SHEETS_FAILOVER'),
        config,
        true
      );
    }
    handleFirestoreError(error, OperationType.UPDATE, `pegawai/${target.pegawaiId}`);
  }
}

export interface BulkImportPegawaiSummary {
  created: number;
  updated: number;
  failover: number;
  failed: number;
  errors: string[];
}

export async function bulkImportPegawai(
  actor: UserProfile,
  items: Array<{
    existingPegawaiId?: string;
    nama: string;
    nipNik: string;
    jabatan: string;
    unit: string;
    email: string;
    telepon: string;
    status: 'AKTIF' | 'NONAKTIF';
  }>,
  config?: SchoolConfig
): Promise<BulkImportPegawaiSummary> {
  let created = 0;
  let updated = 0;
  let failover = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const item of items) {
    const nama = sanitizeText(item.nama, BLUEPRINT_LIMITS.NAMA_MAX);
    const nipNik = sanitizeText(item.nipNik, BLUEPRINT_LIMITS.NIP_MAX);
    if (nama.length < 2 || nipNik.length < 3) {
      failed++;
      errors.push(`Baris dilewati: nama/NIP tidak valid (${nama || '-'})`);
      continue;
    }

    const isEdit = Boolean(item.existingPegawaiId);
    const pegawaiId = item.existingPegawaiId || generateSafeId('peg');
    const pegBase: Pegawai = {
      pegawaiId,
      userId: '',
      nama,
      nipNik,
      jabatan: sanitizeText(item.jabatan, BLUEPRINT_LIMITS.JABATAN_MAX),
      unit: sanitizeText(item.unit || 'Dewan Guru', BLUEPRINT_LIMITS.UNIT_MAX),
      email: sanitizeText(item.email, BLUEPRINT_LIMITS.EMAIL_MAX),
      telepon: sanitizeText(item.telepon, BLUEPRINT_LIMITS.TELEPON_MAX),
      status: item.status
    };

    try {
      if (isEdit) {
        await updateDoc(doc(db, 'pegawai', pegawaiId), {
          nama: pegBase.nama,
          nipNik: pegBase.nipNik,
          jabatan: pegBase.jabatan,
          unit: pegBase.unit,
          email: pegBase.email,
          telepon: pegBase.telepon,
          status: pegBase.status,
          updatedAt: serverTimestamp()
        });
        updated++;
      } else {
        await setDoc(doc(db, 'pegawai', pegawaiId), {
          ...pegBase,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        created++;
      }
      await mirrorOrFailover(
        'Pegawai',
        `${nama} (${nipNik})`,
        pegawaiToRow(pegBase, 'FIRESTORE'),
        config,
        false
      );
    } catch (error) {
      if (isFirestoreQuotaError(error)) {
        await mirrorOrFailover(
          'Pegawai',
          `${nama} (${nipNik})`,
          pegawaiToRow(pegBase, 'SHEETS_FAILOVER'),
          config,
          true
        );
        failover++;
      } else {
        failed++;
        errors.push(`${nama}: ${error instanceof Error ? error.message : 'Gagal menyimpan'}`);
      }
    }
  }

  await writeAuditLog(
    actor,
    'IMPOR_PEGAWAI_MASSAL',
    `Baru: ${created}, Diperbarui: ${updated}, Failover: ${failover}, Gagal: ${failed}`
  );

  return { created, updated, failover, failed, errors };
}

export async function updateUserRole(
  actor: UserProfile,
  targetUid: string,
  role: UserRole
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      updatedAt: serverTimestamp()
    });
    await writeAuditLog(actor, 'UBAH_ROLE', `${targetUid} -> ${role}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function updateUserAccountStatus(
  actor: UserProfile,
  targetUid: string,
  targetNama: string,
  status: 'AKTIF' | 'NONAKTIF'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      status,
      updatedAt: serverTimestamp()
    });
    await writeAuditLog(actor, 'UBAH_STATUS_AKUN', `${targetNama} (${targetUid}) -> ${status}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function addHariLibur(
  actor: UserProfile,
  tanggal: string,
  keterangan: string,
  config?: SchoolConfig
): Promise<SaveOutcome> {
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(tanggal)) {
    throw new Error('Tanggal libur tidak valid.');
  }
  const ket = sanitizeText(keterangan, BLUEPRINT_LIMITS.KETERANGAN_MAX);
  if (ket.length < 2) {
    throw new Error('Keterangan libur wajib diisi.');
  }
  const liburId = `libur_${tanggal.replace(/-/g, '_')}`;
  const liburBase: HariLibur = { liburId, tanggal, keterangan: ket };
  try {
    await setDoc(doc(db, 'libur', liburId), {
      ...liburBase,
      createdAt: serverTimestamp()
    });
    await writeAuditLog(actor, 'TAMBAH_LIBUR', `${tanggal} - ${ket}`);
    return await mirrorOrFailover(
      'Libur',
      `${tanggal} - ${ket}`,
      liburToRow(liburBase, 'FIRESTORE'),
      config,
      false
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return await mirrorOrFailover(
        'Libur',
        `${tanggal} - ${ket}`,
        liburToRow(liburBase, 'SHEETS_FAILOVER'),
        config,
        true
      );
    }
    handleFirestoreError(error, OperationType.CREATE, `libur/${liburId}`);
  }
}

export async function bulkAddHariLibur(
  actor: UserProfile,
  items: Array<{ tanggal: string; keterangan: string }>,
  yearLabel: number,
  config?: SchoolConfig
): Promise<{ added: number; failover: number; failed: number }> {
  let added = 0;
  let failover = 0;
  let failed = 0;

  for (const item of items) {
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(item.tanggal)) {
      failed++;
      continue;
    }
    const ket = sanitizeText(item.keterangan, BLUEPRINT_LIMITS.KETERANGAN_MAX);
    if (ket.length < 2) {
      failed++;
      continue;
    }
    const liburId = `libur_${item.tanggal.replace(/-/g, '_')}`;
    const liburBase: HariLibur = { liburId, tanggal: item.tanggal, keterangan: ket };
    try {
      await setDoc(doc(db, 'libur', liburId), {
        ...liburBase,
        createdAt: serverTimestamp()
      });
      added++;
      await mirrorOrFailover(
        'Libur',
        `${item.tanggal} - ${ket}`,
        liburToRow(liburBase, 'FIRESTORE'),
        config,
        false
      );
    } catch (error) {
      if (isFirestoreQuotaError(error)) {
        await mirrorOrFailover(
          'Libur',
          `${item.tanggal} - ${ket}`,
          liburToRow(liburBase, 'SHEETS_FAILOVER'),
          config,
          true
        );
        failover++;
      } else {
        failed++;
      }
    }
  }

  await writeAuditLog(
    actor,
    'IMPOR_PRESET_LIBUR',
    `Preset ${yearLabel}: ditambah ${added}, failover ${failover}, gagal ${failed}`
  );
  return { added, failover, failed };
}

export async function removeHariLibur(actor: UserProfile, liburId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'libur', liburId));
    await writeAuditLog(actor, 'HAPUS_LIBUR', liburId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `libur/${liburId}`);
  }
}

export async function addPengumuman(
  actor: UserProfile,
  judul: string,
  isi: string,
  config?: SchoolConfig
): Promise<SaveOutcome> {
  const j = sanitizeText(judul, BLUEPRINT_LIMITS.JUDUL_MAX);
  const body = sanitizeText(isi, BLUEPRINT_LIMITS.ISI_MAX);
  if (j.length < 2 || body.length < 2) {
    throw new Error('Judul dan isi pengumuman wajib diisi.');
  }
  const pengumumanId = generateSafeId('ann');
  const today = getLocalDateAndTime(new Date()).tanggal;
  const annBase: Pengumuman = {
    pengumumanId,
    judul: j,
    isi: body,
    tanggal: today,
    pembuat: sanitizeText(actor.nama, BLUEPRINT_LIMITS.NAMA_MAX),
    createdBy: actor.uid
  };
  try {
    await setDoc(doc(db, 'pengumuman', pengumumanId), {
      ...annBase,
      createdAt: serverTimestamp()
    });
    await writeAuditLog(actor, 'BUAT_PENGUMUMAN', j);
    return await mirrorOrFailover(
      'Pengumuman',
      j,
      pengumumanToRow(annBase, 'FIRESTORE'),
      config,
      false
    );
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return await mirrorOrFailover(
        'Pengumuman',
        j,
        pengumumanToRow(annBase, 'SHEETS_FAILOVER'),
        config,
        true
      );
    }
    handleFirestoreError(error, OperationType.CREATE, `pengumuman/${pengumumanId}`);
  }
}

export async function updatePengumuman(
  actor: UserProfile,
  pengumumanId: string,
  judul: string,
  isi: string,
  tanggal: string
): Promise<void> {
  const j = sanitizeText(judul, BLUEPRINT_LIMITS.JUDUL_MAX);
  const body = sanitizeText(isi, BLUEPRINT_LIMITS.ISI_MAX);
  if (j.length < 2 || body.length < 2) {
    throw new Error('Judul dan isi pengumuman minimal 2 karakter.');
  }
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(tanggal)) {
    throw new Error('Format tanggal pengumuman tidak valid.');
  }
  try {
    await updateDoc(doc(db, 'pengumuman', pengumumanId), {
      judul: j,
      isi: body,
      tanggal
    });
    await writeAuditLog(actor, 'EDIT_PENGUMUMAN', `${j} (${tanggal})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `pengumuman/${pengumumanId}`);
  }
}

export async function deletePengumuman(
  actor: UserProfile,
  pengumumanId: string,
  judul: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'pengumuman', pengumumanId));
    await writeAuditLog(actor, 'HAPUS_PENGUMUMAN', judul);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `pengumuman/${pengumumanId}`);
  }
}
