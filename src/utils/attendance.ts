import {
  Absensi,
  AnnualTrendPoint,
  BLUEPRINT_LIMITS,
  DAY_KEYS,
  DAY_LABELS,
  DailyScheduleMap,
  DailyTrendPoint,
  DEFAULT_DAILY_SCHEDULE,
  DayKey,
  DaySchedule,
  EarlyCheckoutEvaluation,
  HariLibur,
  LeaveQuotaSummary,
  Pegawai,
  Pengajuan,
  PersonalCalendarDay,
  PersonalCalendarMonth,
  PersonalDayStatus,
  RekapRow,
  SchoolConfig,
  TodayMonitoringRow,
  TodayMonitoringStatus,
  TodayMonitoringSummary,
  UnitStat,
  UserRole
} from '../types';

export function isSuperAdminRole(role?: UserRole | string): boolean {
  return role === 'SUPERADMIN';
}

export function isAdminRole(role?: UserRole | string): boolean {
  return role === 'SUPERADMIN' || role === 'ADMIN';
}

export function isManagementRole(role?: UserRole | string): boolean {
  return (
    role === 'SUPERADMIN' ||
    role === 'ADMIN' ||
    role === 'KEPALA_SEKOLAH' ||
    role === 'WAKIL_KEPALA_SEKOLAH'
  );
}

export function isApproverRole(role?: UserRole | string): boolean {
  return isManagementRole(role);
}

export function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function getLocalDateAndTime(date: Date, timezone = 'Asia/Jakarta'): {
  tanggal: string;
  bulan: string;
  jamMenit: string;
  minutesSinceMidnight: number;
} {
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);

  const year = dateParts.find(p => p.type === 'year')?.value || '2026';
  const month = dateParts.find(p => p.type === 'month')?.value || '01';
  const day = dateParts.find(p => p.type === 'day')?.value || '01';

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(date);

  const rawHour = Number(timeParts.find(p => p.type === 'hour')?.value || '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(timeParts.find(p => p.type === 'minute')?.value || '0');

  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    tanggal: `${year}-${month}-${day}`,
    bulan: `${year}-${month}`,
    jamMenit: `${pad(hour)}:${pad(minute)}`,
    minutesSinceMidnight: hour * 60 + minute
  };
}

export function parseTimeToMinutes(timeStr: string): number {
  if (!BLUEPRINT_LIMITS.TIME_PATTERN.test(timeStr)) return 7 * 60;
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface LatenessEvaluation {
  tanggal: string;
  bulan: string;
  waktuLokal: string;
  batasWaktu: string;
  statusKehadiran: 'TEPAT_WAKTU' | 'TERLAMBAT';
  terlambatMenit: number;
}

export function evaluateCheckInStatus(
  nowDate: Date,
  jamMasuk: string,
  toleransiMenit: number,
  timezone = 'Asia/Jakarta'
): LatenessEvaluation {
  const local = getLocalDateAndTime(nowDate, timezone);
  const targetMinutes = parseTimeToMinutes(jamMasuk);
  const tolerance = Math.max(0, Math.min(120, Math.round(toleransiMenit || 0)));
  const deadlineMinutes = targetMinutes + tolerance;

  const isLate = local.minutesSinceMidnight > deadlineMinutes;
  const terlambatMenit = isLate
    ? Math.min(720, local.minutesSinceMidnight - deadlineMinutes)
    : 0;

  return {
    tanggal: local.tanggal,
    bulan: local.bulan,
    waktuLokal: local.jamMenit,
    batasWaktu: formatMinutesToTime(deadlineMinutes),
    statusKehadiran: isLate ? 'TERLAMBAT' : 'TEPAT_WAKTU',
    terlambatMenit
  };
}

export function evaluateEarlyCheckout(
  nowDate: Date,
  jamPulang: string,
  timezone = 'Asia/Jakarta'
): EarlyCheckoutEvaluation {
  const local = getLocalDateAndTime(nowDate, timezone);
  const targetMinutes = parseTimeToMinutes(jamPulang);
  const diff = targetMinutes - local.minutesSinceMidnight;
  const isEarly = diff > 0;
  return {
    isEarly,
    pulangCepatMenit: isEarly ? Math.min(720, diff) : 0,
    jamPulang,
    waktuLokal: local.jamMenit
  };
}

const WEEKDAY_TO_KEY: Record<string, DayKey> = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun'
};

export function normalizeDailySchedule(
  schedule: Partial<DailyScheduleMap> | undefined,
  fallback: { jamMasuk: string; jamPulang: string; toleransiMenit: number }
): DailyScheduleMap {
  const result = {} as DailyScheduleMap;
  for (const key of DAY_KEYS) {
    const raw = schedule?.[key];
    const defaultEntry = DEFAULT_DAILY_SCHEDULE[key];
    result[key] = {
      aktif: typeof raw?.aktif === 'boolean' ? raw.aktif : defaultEntry.aktif,
      jamMasuk:
        raw?.jamMasuk && BLUEPRINT_LIMITS.TIME_PATTERN.test(raw.jamMasuk)
          ? raw.jamMasuk
          : fallback.jamMasuk || defaultEntry.jamMasuk,
      jamPulang:
        raw?.jamPulang && BLUEPRINT_LIMITS.TIME_PATTERN.test(raw.jamPulang)
          ? raw.jamPulang
          : key === 'fri'
            ? defaultEntry.jamPulang
            : fallback.jamPulang || defaultEntry.jamPulang,
      toleransiMenit: Number.isFinite(Number(raw?.toleransiMenit))
        ? Math.max(0, Math.min(120, Math.round(Number(raw?.toleransiMenit))))
        : Math.max(0, Math.min(120, Math.round(Number(fallback.toleransiMenit) || 0)))
    };
  }
  return result;
}

export function getDayKeyForDate(date: Date, timezone = 'Asia/Jakarta'): DayKey {
  const wd = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short'
  }).format(date);
  return WEEKDAY_TO_KEY[wd] || 'mon';
}

export function getDayKeyForDateString(dateStr: string): DayKey {
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(dateStr)) return 'mon';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const map: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return map[dow] || 'mon';
}

export function getEffectiveDaySchedule(
  config: Pick<SchoolConfig, 'jamMasuk' | 'jamPulang' | 'toleransiMenit' | 'timezone' | 'dailySchedule'>,
  date: Date = new Date()
): DaySchedule & { dayKey: DayKey; dayLabel: string } {
  const dayKey = getDayKeyForDate(date, config.timezone || 'Asia/Jakarta');
  const schedule = config.dailySchedule
    ? normalizeDailySchedule(config.dailySchedule, config)
    : null;
  const entry = schedule?.[dayKey];
  if (entry) {
    return { ...entry, dayKey, dayLabel: DAY_LABELS[dayKey] };
  }
  const isWeekend = dayKey === 'sat' || dayKey === 'sun';
  return {
    dayKey,
    dayLabel: DAY_LABELS[dayKey],
    aktif: !isWeekend,
    jamMasuk: config.jamMasuk || '07:00',
    jamPulang: config.jamPulang || '14:00',
    toleransiMenit: Number.isFinite(config.toleransiMenit) ? config.toleransiMenit : 15
  };
}

export function countWorkingDaysInMonth(
  month: string,
  liburList: Array<Pick<HariLibur, 'tanggal'>> = [],
  dailySchedule?: DailyScheduleMap
): number {
  if (!BLUEPRINT_LIMITS.MONTH_PATTERN.test(month)) return 20;
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const holidaySet = new Set(liburList.map(l => l.tanggal));
  let working = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dt = new Date(Date.UTC(y, m - 1, day));
    const dow = dt.getUTCDay();
    const keyMap: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const dayKey = keyMap[dow];
    const isActive = dailySchedule ? Boolean(dailySchedule[dayKey]?.aktif) : dow !== 0 && dow !== 6;
    if (!isActive) continue;
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (holidaySet.has(dateStr)) continue;
    working++;
  }

  return Math.max(1, working);
}

export function countWorkingDaysInRange(
  startDate: string,
  endDate: string,
  liburList: Array<Pick<HariLibur, 'tanggal'>> = [],
  dailySchedule?: DailyScheduleMap
): number {
  if (
    !BLUEPRINT_LIMITS.DATE_PATTERN.test(startDate) ||
    !BLUEPRINT_LIMITS.DATE_PATTERN.test(endDate) ||
    endDate < startDate
  ) {
    return 0;
  }
  const holidaySet = new Set(liburList.map(l => l.tanggal));
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  let cur = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  const keyMap: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  let count = 0;
  // Cap iteration at 366 days to stay safe against extreme inputs
  let guard = 0;
  while (cur <= end && guard < 366) {
    const dt = new Date(cur);
    const dow = dt.getUTCDay();
    const dayKey = keyMap[dow];
    const isActive = dailySchedule ? Boolean(dailySchedule[dayKey]?.aktif) : dow !== 0 && dow !== 6;
    if (isActive) {
      const ds = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
        dt.getUTCDate()
      ).padStart(2, '0')}`;
      if (!holidaySet.has(ds)) {
        count++;
      }
    }
    cur += 86400000;
    guard++;
  }
  return count;
}

export function computeLeaveQuotaSummary(params: {
  pengajuanList: Pengajuan[];
  userId: string;
  year: string;
  kuotaTahunan: number;
  liburList?: Array<Pick<HariLibur, 'tanggal'>>;
  dailySchedule?: DailyScheduleMap;
}): LeaveQuotaSummary {
  const { pengajuanList, userId, year, kuotaTahunan, liburList = [], dailySchedule } = params;
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const mine = pengajuanList.filter(p => p.userId === userId);

  let cutiTerpakaiHari = 0;
  let cutiMenungguHari = 0;
  let izinSakitLainCount = 0;

  for (const req of mine) {
    if (req.tanggalSelesai < yearStart || req.tanggalMulai > yearEnd) continue;
    if (req.jenis === 'CUTI') {
      const clampedStart = req.tanggalMulai < yearStart ? yearStart : req.tanggalMulai;
      const clampedEnd = req.tanggalSelesai > yearEnd ? yearEnd : req.tanggalSelesai;
      const days = countWorkingDaysInRange(clampedStart, clampedEnd, liburList, dailySchedule);
      if (req.status === 'DISETUJUI') {
        cutiTerpakaiHari += days;
      } else if (req.status === 'MENUNGGU') {
        cutiMenungguHari += days;
      }
    } else if (req.status === 'DISETUJUI') {
      izinSakitLainCount++;
    }
  }

  const safeKuota = Math.max(0, Math.round(Number(kuotaTahunan) || 0));
  return {
    year,
    kuotaTahunan: safeKuota,
    cutiTerpakaiHari,
    cutiMenungguHari,
    sisaCutiHari: Math.max(0, safeKuota - cutiTerpakaiHari),
    izinSakitLainCount
  };
}

export function findOverlappingLeaveRequest(
  pengajuanList: Pengajuan[],
  userId: string,
  startDate: string,
  endDate: string
): Pengajuan | null {
  if (!userId || !startDate || !endDate || endDate < startDate) return null;
  return (
    pengajuanList.find(
      p =>
        p.userId === userId &&
        (p.status === 'MENUNGGU' || p.status === 'DISETUJUI') &&
        p.tanggalMulai <= endDate &&
        p.tanggalSelesai >= startDate
    ) || null
  );
}

export function buildPersonalCalendarMonth(params: {
  month: string;
  userId: string;
  absensiList: Absensi[];
  pengajuanList: Pengajuan[];
  liburList: HariLibur[];
  dailySchedule?: DailyScheduleMap;
  todayStr: string;
}): PersonalCalendarMonth {
  const { month, userId, absensiList, pengajuanList, liburList, dailySchedule, todayStr } = params;
  const safeMonth = BLUEPRINT_LIMITS.MONTH_PATTERN.test(month) ? month : todayStr.slice(0, 7);
  const [y, m] = safeMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

  // Leading empty slots for Monday-first calendar grid (0=Mon ... 6=Sun)
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const leadingEmptySlots = firstDow === 0 ? 6 : firstDow - 1;

  const holidayMap = new Map(liburList.map(h => [h.tanggal, h.keterangan]));
  const userAbsensi = absensiList.filter(a => a.userId === userId && a.bulan === safeMonth);
  const userLeaves = pengajuanList.filter(p => p.userId === userId && p.status === 'DISETUJUI');

  const keyMap: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const days: PersonalCalendarDay[] = [];

  let workingDays = 0;
  let hadir = 0;
  let tepatWaktu = 0;
  let terlambat = 0;
  let totalTerlambatMenit = 0;
  let izin = 0;
  let libur = 0;
  let alpa = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const tanggal = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const dayKey = keyMap[dow];
    const isActive = dailySchedule ? Boolean(dailySchedule[dayKey]?.aktif) : dow !== 0 && dow !== 6;
    const holidayLabel = holidayMap.get(tanggal);
    const masuk = userAbsensi.find(a => a.tanggal === tanggal && a.jenis === 'MASUK') || null;
    const pulang = userAbsensi.find(a => a.tanggal === tanggal && a.jenis === 'PULANG') || null;
    const leave =
      userLeaves.find(p => p.tanggalMulai <= tanggal && p.tanggalSelesai >= tanggal) || null;

    let status: PersonalDayStatus;
    if (holidayLabel) {
      status = 'LIBUR';
      libur++;
    } else if (!isActive) {
      status = 'OFF';
    } else {
      workingDays++;
      if (masuk) {
        hadir++;
        if (masuk.statusKehadiran === 'TERLAMBAT') {
          status = 'TERLAMBAT';
          terlambat++;
          totalTerlambatMenit += Number(masuk.terlambatMenit) || 0;
        } else {
          status = 'TEPAT_WAKTU';
          tepatWaktu++;
        }
      } else if (leave) {
        status = 'IZIN';
        izin++;
      } else if (tanggal < todayStr) {
        status = 'ALPA';
        alpa++;
      } else {
        status = 'BELUM';
      }
    }

    days.push({
      tanggal,
      dayNumber: d,
      dayKey,
      status,
      holidayLabel,
      masuk,
      pulang,
      leave
    });
  }

  const denom = Math.max(1, workingDays);
  const persentase = Math.min(100, Math.round((hadir / denom) * 100));

  return {
    month: safeMonth,
    days,
    leadingEmptySlots,
    summary: {
      workingDays,
      hadir,
      tepatWaktu,
      terlambat,
      totalTerlambatMenit,
      izin,
      libur,
      alpa,
      persentase
    }
  };
}

export function buildMonthlyRekap(
  pegawaiList: Pegawai[],
  absensiList: Absensi[],
  pengajuanList: Pengajuan[],
  month: string,
  liburList: Array<Pick<HariLibur, 'tanggal'>> = [],
  dailySchedule?: DailyScheduleMap,
  todayStr?: string
): RekapRow[] {
  const hariKerja = countWorkingDaysInMonth(month, liburList, dailySchedule);
  const active = pegawaiList.filter(p => p.status === 'AKTIF');

  // Determine elapsed working days for accurate unexcused absence (Alpa) count
  const holidaySet = new Set(liburList.map(l => l.tanggal));
  let elapsedWorkingDays = hariKerja;
  if (todayStr && BLUEPRINT_LIMITS.MONTH_PATTERN.test(month)) {
    const todayMonth = todayStr.slice(0, 7);
    if (month > todayMonth) {
      elapsedWorkingDays = 0;
    } else if (month === todayMonth) {
      const [y, m] = month.split('-').map(Number);
      const maxDay = Math.min(
        new Date(Date.UTC(y, m, 0)).getUTCDate(),
        Number(todayStr.slice(8, 10)) - 1
      );
      const keyMap: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
      let count = 0;
      for (let d = 1; d <= maxDay; d++) {
        const dt = new Date(Date.UTC(y, m - 1, d));
        const dow = dt.getUTCDay();
        const dayKey = keyMap[dow];
        const isActive = dailySchedule ? Boolean(dailySchedule[dayKey]?.aktif) : dow !== 0 && dow !== 6;
        if (!isActive) continue;
        const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        if (holidaySet.has(dateStr)) continue;
        count++;
      }
      elapsedWorkingDays = count;
    }
  }

  return active.map(emp => {
    const empMasuk = absensiList.filter(
      a =>
        a.jenis === 'MASUK' &&
        a.bulan === month &&
        ((emp.userId && a.userId === emp.userId) || a.nama === emp.nama)
    );
    const tepatWaktu = empMasuk.filter(a => a.statusKehadiran === 'TEPAT_WAKTU').length;
    const terlambatRows = empMasuk.filter(a => a.statusKehadiran === 'TERLAMBAT');
    const terlambat = terlambatRows.length;
    const totalTerlambatMenit = terlambatRows.reduce(
      (sum, row) => sum + (Number(row.terlambatMenit) || 0),
      0
    );
    const totalHadir = empMasuk.length;
    const totalIzin = pengajuanList.filter(
      p =>
        p.status === 'DISETUJUI' &&
        ((emp.userId && p.userId === emp.userId) || p.nama === emp.nama) &&
        p.tanggalMulai.startsWith(month)
    ).length;

    const totalAlpa = Math.max(0, elapsedWorkingDays - totalHadir - totalIzin);
    const persentase = Math.min(100, Math.round((totalHadir / hariKerja) * 100));

    return {
      pegawaiId: emp.pegawaiId,
      nama: emp.nama,
      nipNik: emp.nipNik,
      jabatan: emp.jabatan,
      unit: emp.unit || 'Umum',
      totalHadir,
      tepatWaktu,
      terlambat,
      totalTerlambatMenit,
      totalIzin,
      totalAlpa,
      hariKerja,
      persentase
    };
  });
}

export function buildTodayMonitoring(
  pegawaiList: Pegawai[],
  absensiList: Absensi[],
  pengajuanList: Pengajuan[],
  todayDate: string
): { rows: TodayMonitoringRow[]; summary: TodayMonitoringSummary } {
  const active = pegawaiList.filter(p => p.status === 'AKTIF');
  const todayLogs = absensiList.filter(a => a.tanggal === todayDate);
  const activeLeaves = pengajuanList.filter(
    p => p.status === 'DISETUJUI' && p.tanggalMulai <= todayDate && p.tanggalSelesai >= todayDate
  );

  let hadirTepat = 0;
  let terlambat = 0;
  let izin = 0;
  let belumAbsen = 0;

  const rows: TodayMonitoringRow[] = active.map(emp => {
    const matchesEmp = (userId: string, nama: string) =>
      Boolean((emp.userId && userId === emp.userId) || nama === emp.nama);

    const masuk = todayLogs.find(a => a.jenis === 'MASUK' && matchesEmp(a.userId, a.nama));
    const pulang = todayLogs.find(a => a.jenis === 'PULANG' && matchesEmp(a.userId, a.nama));
    const leave = activeLeaves.find(p => matchesEmp(p.userId, p.nama));

    let status: TodayMonitoringStatus;
    if (masuk) {
      if (masuk.statusKehadiran === 'TERLAMBAT') {
        status = 'TERLAMBAT';
        terlambat++;
      } else {
        status = 'HADIR_TEPAT';
        hadirTepat++;
      }
    } else if (leave) {
      status = 'IZIN';
      izin++;
    } else {
      status = 'BELUM_ABSEN';
      belumAbsen++;
    }

    return {
      pegawaiId: emp.pegawaiId,
      userId: emp.userId,
      nama: emp.nama,
      nipNik: emp.nipNik,
      jabatan: emp.jabatan,
      unit: emp.unit || 'Umum',
      telepon: emp.telepon || '',
      status,
      masukWaktu: masuk?.waktuLokal,
      pulangWaktu: pulang?.waktuLokal,
      terlambatMenit: masuk?.terlambatMenit || 0,
      jarakM: masuk?.jarakM,
      leaveJenis: leave?.jenis,
      leaveAlasan: leave?.alasan
    };
  });

  const order: Record<TodayMonitoringStatus, number> = {
    BELUM_ABSEN: 0,
    TERLAMBAT: 1,
    IZIN: 2,
    HADIR_TEPAT: 3
  };
  rows.sort((a, b) => order[a.status] - order[b.status] || a.nama.localeCompare(b.nama));

  return {
    rows,
    summary: {
      total: active.length,
      hadirTepat,
      terlambat,
      izin,
      belumAbsen
    }
  };
}

export function getDecisionNotificationKey(req: Pick<Pengajuan, 'pengajuanId' | 'status'>): string {
  return `${req.pengajuanId}:${req.status}`;
}

export function getUnseenLeaveDecisions(
  pengajuanList: Pengajuan[],
  userId: string,
  seenKeys: string[]
): Pengajuan[] {
  if (!userId) return [];
  const seenSet = new Set(seenKeys);
  return pengajuanList.filter(
    p =>
      p.userId === userId &&
      (p.status === 'DISETUJUI' || p.status === 'DITOLAK') &&
      !seenSet.has(getDecisionNotificationKey(p))
  );
}

export function buildTodayReminderWhatsAppMessage(
  schoolName: string,
  todayDate: string,
  missingNames: string[],
  jamMasuk: string,
  toleransiMenit: number
): string {
  const listText =
    missingNames.length > 0
      ? missingNames.slice(0, 20).map((n, i) => `${i + 1}. ${n}`).join('\n')
      : '-';
  const extra = missingNames.length > 20 ? `\n...dan ${missingNames.length - 20} pegawai lainnya.` : '';
  return `Assalamu'alaikum / Selamat pagi Bapak/Ibu Guru & Staf ${schoolName}.\n\nPengingat absensi masuk tanggal ${todayDate} (jam masuk ${jamMasuk} WIB, toleransi ${toleransiMenit} menit). Data pegawai yang belum tercatat absen masuk hari ini:\n${listText}${extra}\n\nMohon segera melakukan absensi melalui aplikasi Smart Absensi. Terima kasih.`;
}

export function buildDailyTrends(
  absensiList: Absensi[],
  pengajuanList: Pengajuan[],
  days = 7,
  refDate = new Date(),
  timezone = 'Asia/Jakarta'
): DailyTrendPoint[] {
  const result: DailyTrendPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(refDate.getTime() - i * 86400000);
    const { tanggal } = getLocalDateAndTime(d, timezone);
    const label = new Intl.DateTimeFormat('id-ID', {
      timeZone: timezone,
      weekday: 'short',
      day: '2-digit'
    }).format(d);

    const masuk = absensiList.filter(a => a.tanggal === tanggal && a.jenis === 'MASUK');
    const tepatWaktu = masuk.filter(a => a.statusKehadiran === 'TEPAT_WAKTU').length;
    const terlambat = masuk.filter(a => a.statusKehadiran === 'TERLAMBAT').length;
    const pulang = absensiList.filter(a => a.tanggal === tanggal && a.jenis === 'PULANG').length;
    const izin = pengajuanList.filter(
      p => p.status === 'DISETUJUI' && p.tanggalMulai <= tanggal && p.tanggalSelesai >= tanggal
    ).length;

    result.push({
      tanggal,
      label,
      tepatWaktu,
      terlambat,
      totalMasuk: masuk.length,
      pulang,
      izin
    });
  }
  return result;
}

export function buildAnnualTrends(
  absensiList: Absensi[],
  pengajuanList: Pengajuan[],
  monthsCount = 12,
  refDate = new Date()
): AnnualTrendPoint[] {
  const result: AnnualTrendPoint[] = [];
  const baseYear = refDate.getUTCFullYear();
  const baseMonth = refDate.getUTCMonth();

  for (let i = monthsCount - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(baseYear, baseMonth - i, 1));
    const periode = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'UTC',
      month: 'short',
      year: '2-digit'
    }).format(dt);

    const masuk = absensiList.filter(a => a.bulan === periode && a.jenis === 'MASUK');
    const tepatWaktu = masuk.filter(a => a.statusKehadiran === 'TEPAT_WAKTU').length;
    const terlambat = masuk.filter(a => a.statusKehadiran === 'TERLAMBAT').length;
    const izin = pengajuanList.filter(
      p => p.status === 'DISETUJUI' && p.tanggalMulai.startsWith(periode)
    ).length;
    const tingkatKetepatan =
      masuk.length > 0 ? Math.round((tepatWaktu / masuk.length) * 100) : 0;

    result.push({
      periode,
      label,
      tepatWaktu,
      terlambat,
      totalHadir: masuk.length,
      izin,
      tingkatKetepatan
    });
  }
  return result;
}

export function buildUnitStats(
  pegawaiList: Pegawai[],
  absensiList: Absensi[],
  targetDate: string
): UnitStat[] {
  const active = pegawaiList.filter(p => p.status === 'AKTIF');
  const units = Array.from(new Set(active.map(p => p.unit || 'Umum'))).sort();

  return units.map(unit => {
    const emps = active.filter(p => (p.unit || 'Umum') === unit);
    const total = emps.length;
    const userIds = new Set(emps.map(e => e.userId).filter(Boolean));
    const names = new Set(emps.map(e => e.nama));

    const masukHariIni = absensiList.filter(
      a =>
        a.tanggal === targetDate &&
        a.jenis === 'MASUK' &&
        (userIds.has(a.userId) || names.has(a.nama))
    );

    const tepatWaktu = masukHariIni.filter(a => a.statusKehadiran === 'TEPAT_WAKTU').length;
    const terlambat = masukHariIni.filter(a => a.statusKehadiran === 'TERLAMBAT').length;
    const hadir = masukHariIni.length;
    const rate = total > 0 ? Math.min(100, Math.round((hadir / total) * 100)) : 0;

    return {
      unit,
      total,
      hadir,
      tepatWaktu,
      terlambat,
      rate
    };
  });
}

export function sanitizeText(value: string, maxLen: number): string {
  return String(value || '').trim().slice(0, maxLen);
}

export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'rec';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}_${rand}`.slice(0, 128);
}

export function formatRoleLabel(role: UserRole | string): string {
  switch (role) {
    case 'SUPERADMIN':
      return 'Super Admin';
    case 'ADMIN':
      return 'Admin TU';
    case 'KEPALA_SEKOLAH':
      return 'Kepala Sekolah';
    case 'WAKIL_KEPALA_SEKOLAH':
      return 'Wakil Kepala Sekolah';
    default:
      return 'Guru / Pegawai';
  }
}
