import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnnualTrends,
  buildDailyTrends,
  buildMonthlyRekap,
  buildPersonalCalendarMonth,
  buildTodayMonitoring,
  buildTodayReminderWhatsAppMessage,
  buildUnitStats,
  computeLeaveQuotaSummary,
  countWorkingDaysInMonth,
  countWorkingDaysInRange,
  evaluateCheckInStatus,
  evaluateEarlyCheckout,
  findOverlappingLeaveRequest,
  getDecisionNotificationKey,
  getEffectiveDaySchedule,
  getUnseenLeaveDecisions,
  haversineDistance,
  isAdminRole,
  isApproverRole,
  isManagementRole,
  normalizeDailySchedule
} from './attendance';
import { Absensi, DEFAULT_DAILY_SCHEDULE, Pegawai, Pengajuan } from '../types';

test('haversineDistance calculates zero at same point and ~111m per 0.001 lat', () => {
  assert.equal(haversineDistance(-6.1783, 106.6318, -6.1783, 106.6318), 0);
  const dist = haversineDistance(-6.1783, 106.6318, -6.1793, 106.6318);
  assert.ok(dist >= 105 && dist <= 115, `Expected ~111m, got ${dist}`);
});

test('evaluateCheckInStatus marks on-time within grace period and late after grace period', () => {
  // 07:15 WIB = 00:15 UTC (exact boundary with 07:00 + 15m tolerance)
  const onTimeBoundary = new Date('2026-05-04T00:15:00.000Z');
  const resOnTime = evaluateCheckInStatus(onTimeBoundary, '07:00', 15, 'Asia/Jakarta');
  assert.equal(resOnTime.tanggal, '2026-05-04');
  assert.equal(resOnTime.waktuLokal, '07:15');
  assert.equal(resOnTime.batasWaktu, '07:15');
  assert.equal(resOnTime.statusKehadiran, 'TEPAT_WAKTU');
  assert.equal(resOnTime.terlambatMenit, 0);

  // 07:28 WIB = 00:28 UTC -> 13 minutes past 07:15 deadline
  const lateTime = new Date('2026-05-04T00:28:00.000Z');
  const resLate = evaluateCheckInStatus(lateTime, '07:00', 15, 'Asia/Jakarta');
  assert.equal(resLate.statusKehadiran, 'TERLAMBAT');
  assert.equal(resLate.terlambatMenit, 13);
});

test('countWorkingDaysInMonth excludes weekends and national holidays', () => {
  // May 2026 has 21 weekdays; subtracting 2026-05-01 (Friday) gives 20 working days
  const days = countWorkingDaysInMonth('2026-05', [{ tanggal: '2026-05-01' }]);
  assert.equal(days, 20);
});

test('role helpers grant management and approval access to WAKIL_KEPALA_SEKOLAH', () => {
  assert.equal(isManagementRole('WAKIL_KEPALA_SEKOLAH'), true);
  assert.equal(isApproverRole('WAKIL_KEPALA_SEKOLAH'), true);
  assert.equal(isAdminRole('WAKIL_KEPALA_SEKOLAH'), false);
  assert.equal(isManagementRole('PEGAWAI'), false);
});

test('buildMonthlyRekap accurately counts on-time, late, late minutes, and leave', () => {
  const pegawai: Pegawai[] = [
    {
      pegawaiId: 'p1',
      userId: 'u1',
      nama: 'Siti Rahmawati',
      nipNik: '198504202010012002',
      jabatan: 'Guru Kelas 1A',
      unit: 'Dewan Guru',
      email: 'siti@example.com',
      telepon: '0812',
      status: 'AKTIF'
    }
  ];

  const absensi: Absensi[] = [
    {
      absenId: 'a1',
      tanggal: '2026-05-04',
      bulan: '2026-05',
      userId: 'u1',
      nama: 'Siti Rahmawati',
      unit: 'Dewan Guru',
      jabatan: 'Guru Kelas 1A',
      jenis: 'MASUK',
      waktuIso: '2026-05-04T00:05:00Z',
      waktuLokal: '07:05',
      statusKehadiran: 'TEPAT_WAKTU',
      terlambatMenit: 0,
      lat: -6.1783,
      lng: 106.6318,
      akurasiM: 12,
      jarakM: 5,
      statusLokasi: 'DALAM_AREA',
      fotoData: '',
      ttdData: '',
      catatan: '',
      device: 'test'
    },
    {
      absenId: 'a2',
      tanggal: '2026-05-05',
      bulan: '2026-05',
      userId: 'u1',
      nama: 'Siti Rahmawati',
      unit: 'Dewan Guru',
      jabatan: 'Guru Kelas 1A',
      jenis: 'MASUK',
      waktuIso: '2026-05-05T00:35:00Z',
      waktuLokal: '07:35',
      statusKehadiran: 'TERLAMBAT',
      terlambatMenit: 20,
      lat: -6.1783,
      lng: 106.6318,
      akurasiM: 10,
      jarakM: 10,
      statusLokasi: 'DALAM_AREA',
      fotoData: '',
      ttdData: '',
      catatan: '',
      device: 'test'
    }
  ];

  const pengajuan: Pengajuan[] = [
    {
      pengajuanId: 'req1',
      userId: 'u1',
      nama: 'Siti Rahmawati',
      unit: 'Dewan Guru',
      jenis: 'IZIN',
      tanggalMulai: '2026-05-06',
      tanggalSelesai: '2026-05-06',
      bulan: '2026-05',
      alasan: 'Urusan keluarga penting',
      status: 'DISETUJUI',
      catatanAdmin: '',
      diprosesOleh: 'Kepsek',
      fileName: '',
      fileData: ''
    }
  ];

  const rekap = buildMonthlyRekap(pegawai, absensi, pengajuan, '2026-05', [{ tanggal: '2026-05-01' }]);
  assert.equal(rekap.length, 1);
  assert.equal(rekap[0].totalHadir, 2);
  assert.equal(rekap[0].tepatWaktu, 1);
  assert.equal(rekap[0].terlambat, 1);
  assert.equal(rekap[0].totalTerlambatMenit, 20);
  assert.equal(rekap[0].totalIzin, 1);
  assert.equal(rekap[0].hariKerja, 20);
  assert.equal(rekap[0].persentase, 10);

  const unitStats = buildUnitStats(pegawai, absensi, '2026-05-05');
  assert.equal(unitStats[0].unit, 'Dewan Guru');
  assert.equal(unitStats[0].hadir, 1);
  assert.equal(unitStats[0].terlambat, 1);

  const daily = buildDailyTrends(absensi, pengajuan, 3, new Date('2026-05-06T03:00:00Z'));
  assert.equal(daily.length, 3);
  assert.equal(daily[0].tepatWaktu, 1);
  assert.equal(daily[1].terlambat, 1);
  assert.equal(daily[2].izin, 1);

  const annual = buildAnnualTrends(absensi, pengajuan, 6, new Date('2026-05-10T00:00:00Z'));
  assert.equal(annual.length, 6);
  const may = annual[annual.length - 1];
  assert.equal(may.periode, '2026-05');
  assert.equal(may.totalHadir, 2);
  assert.equal(may.tingkatKetepatan, 50);
});

test('getEffectiveDaySchedule returns shorter Friday hours and inactive weekends', () => {
  const cfg = {
    jamMasuk: '07:00',
    jamPulang: '14:00',
    toleransiMenit: 15,
    timezone: 'Asia/Jakarta',
    dailySchedule: normalizeDailySchedule(DEFAULT_DAILY_SCHEDULE, {
      jamMasuk: '07:00',
      jamPulang: '14:00',
      toleransiMenit: 15
    })
  };
  // 2026-05-08 is Friday in WIB
  const friday = getEffectiveDaySchedule(cfg, new Date('2026-05-08T01:00:00Z'));
  assert.equal(friday.dayKey, 'fri');
  assert.equal(friday.aktif, true);
  assert.equal(friday.jamPulang, '11:30');

  // 2026-05-09 is Saturday in WIB
  const saturday = getEffectiveDaySchedule(cfg, new Date('2026-05-09T01:00:00Z'));
  assert.equal(saturday.dayKey, 'sat');
  assert.equal(saturday.aktif, false);
});

test('buildPersonalCalendarMonth classifies hadir, telat, izin, libur, off, alpa, and leading slots', () => {
  const absensi: Absensi[] = [
    {
      absenId: 'a1',
      tanggal: '2026-05-04',
      bulan: '2026-05',
      userId: 'u1',
      nama: 'Budi',
      unit: 'Dewan Guru',
      jabatan: 'Guru',
      jenis: 'MASUK',
      waktuIso: '2026-05-04T00:05:00Z',
      waktuLokal: '07:05',
      statusKehadiran: 'TEPAT_WAKTU',
      terlambatMenit: 0,
      lat: -6.1783,
      lng: 106.6318,
      akurasiM: 10,
      jarakM: 5,
      statusLokasi: 'DALAM_AREA',
      fotoData: '',
      ttdData: '',
      catatan: '',
      device: 'test'
    },
    {
      absenId: 'a2',
      tanggal: '2026-05-05',
      bulan: '2026-05',
      userId: 'u1',
      nama: 'Budi',
      unit: 'Dewan Guru',
      jabatan: 'Guru',
      jenis: 'MASUK',
      waktuIso: '2026-05-05T00:30:00Z',
      waktuLokal: '07:30',
      statusKehadiran: 'TERLAMBAT',
      terlambatMenit: 15,
      lat: -6.1783,
      lng: 106.6318,
      akurasiM: 10,
      jarakM: 5,
      statusLokasi: 'DALAM_AREA',
      fotoData: '',
      ttdData: '',
      catatan: '',
      device: 'test'
    }
  ];
  const pengajuan: Pengajuan[] = [
    {
      pengajuanId: 'r1',
      userId: 'u1',
      nama: 'Budi',
      unit: 'Dewan Guru',
      jenis: 'SAKIT',
      tanggalMulai: '2026-05-06',
      tanggalSelesai: '2026-05-06',
      bulan: '2026-05',
      alasan: 'Demam tinggi',
      status: 'DISETUJUI',
      catatanAdmin: '',
      diprosesOleh: 'Kepsek',
      fileName: '',
      fileData: ''
    }
  ];

  const cal = buildPersonalCalendarMonth({
    month: '2026-05',
    userId: 'u1',
    absensiList: absensi,
    pengajuanList: pengajuan,
    liburList: [{ liburId: 'l1', tanggal: '2026-05-01', keterangan: 'Hari Buruh' }],
    dailySchedule: DEFAULT_DAILY_SCHEDULE,
    todayStr: '2026-05-08'
  });

  // May 1, 2026 is Friday -> Mon=0, Tue=1, Wed=2, Thu=3 -> 4 empty leading slots
  assert.equal(cal.leadingEmptySlots, 4);
  assert.equal(cal.summary.workingDays, 20);
  assert.equal(cal.summary.libur, 1);
  assert.equal(cal.summary.hadir, 2);
  assert.equal(cal.summary.tepatWaktu, 1);
  assert.equal(cal.summary.terlambat, 1);
  assert.equal(cal.summary.totalTerlambatMenit, 15);
  assert.equal(cal.summary.izin, 1);
  // 2026-05-07 (Thu) is past without record -> ALPA = 1
  assert.equal(cal.summary.alpa, 1);
  assert.equal(cal.days.find(d => d.tanggal === '2026-05-01')?.status, 'LIBUR');
  assert.equal(cal.days.find(d => d.tanggal === '2026-05-02')?.status, 'OFF');
  assert.equal(cal.days.find(d => d.tanggal === '2026-05-06')?.status, 'IZIN');
  assert.equal(cal.days.find(d => d.tanggal === '2026-05-07')?.status, 'ALPA');
  assert.equal(cal.days.find(d => d.tanggal === '2026-05-08')?.status, 'BELUM');
});

test('buildTodayMonitoring sorts missing staff first and classifies late and approved leave', () => {
  const pegawai: Pegawai[] = [
    {
      pegawaiId: 'p1',
      userId: 'u1',
      nama: 'Ani',
      nipNik: '111',
      jabatan: 'Guru',
      unit: 'Dewan Guru',
      email: 'ani@example.com',
      telepon: '0811',
      status: 'AKTIF'
    },
    {
      pegawaiId: 'p2',
      userId: 'u2',
      nama: 'Budi',
      nipNik: '222',
      jabatan: 'Guru',
      unit: 'Dewan Guru',
      email: 'budi@example.com',
      telepon: '0812',
      status: 'AKTIF'
    },
    {
      pegawaiId: 'p3',
      userId: 'u3',
      nama: 'Citra',
      nipNik: '333',
      jabatan: 'TU',
      unit: 'Tata Usaha',
      email: 'citra@example.com',
      telepon: '0813',
      status: 'AKTIF'
    },
    {
      pegawaiId: 'p4',
      userId: 'u4',
      nama: 'Dedi',
      nipNik: '444',
      jabatan: 'Guru',
      unit: 'Dewan Guru',
      email: 'dedi@example.com',
      telepon: '',
      status: 'AKTIF'
    }
  ];

  const absensi: Absensi[] = [
    {
      absenId: 'a1',
      tanggal: '2026-05-08',
      bulan: '2026-05',
      userId: 'u1',
      nama: 'Ani',
      unit: 'Dewan Guru',
      jabatan: 'Guru',
      jenis: 'MASUK',
      waktuIso: '2026-05-08T00:05:00Z',
      waktuLokal: '07:05',
      statusKehadiran: 'TEPAT_WAKTU',
      terlambatMenit: 0,
      lat: -6.1783,
      lng: 106.6318,
      akurasiM: 10,
      jarakM: 5,
      statusLokasi: 'DALAM_AREA',
      fotoData: '',
      ttdData: '',
      catatan: '',
      device: 'test'
    },
    {
      absenId: 'a2',
      tanggal: '2026-05-08',
      bulan: '2026-05',
      userId: 'u2',
      nama: 'Budi',
      unit: 'Dewan Guru',
      jabatan: 'Guru',
      jenis: 'MASUK',
      waktuIso: '2026-05-08T00:30:00Z',
      waktuLokal: '07:30',
      statusKehadiran: 'TERLAMBAT',
      terlambatMenit: 15,
      lat: -6.1783,
      lng: 106.6318,
      akurasiM: 10,
      jarakM: 8,
      statusLokasi: 'DALAM_AREA',
      fotoData: '',
      ttdData: '',
      catatan: '',
      device: 'test'
    }
  ];

  const pengajuan: Pengajuan[] = [
    {
      pengajuanId: 'req1',
      userId: 'u3',
      nama: 'Citra',
      unit: 'Tata Usaha',
      jenis: 'SAKIT',
      tanggalMulai: '2026-05-08',
      tanggalSelesai: '2026-05-09',
      bulan: '2026-05',
      alasan: 'Sakit flu',
      status: 'DISETUJUI',
      catatanAdmin: 'Semoga lekas sembuh',
      diprosesOleh: 'Kepsek',
      fileName: '',
      fileData: ''
    }
  ];

  const result = buildTodayMonitoring(pegawai, absensi, pengajuan, '2026-05-08');
  assert.deepEqual(result.summary, {
    total: 4,
    hadirTepat: 1,
    terlambat: 1,
    izin: 1,
    belumAbsen: 1
  });
  assert.equal(result.rows[0].nama, 'Dedi');
  assert.equal(result.rows[0].status, 'BELUM_ABSEN');
  assert.equal(result.rows[1].nama, 'Budi');
  assert.equal(result.rows[1].status, 'TERLAMBAT');
  assert.equal(result.rows[2].nama, 'Citra');
  assert.equal(result.rows[2].status, 'IZIN');
  assert.equal(result.rows[3].nama, 'Ani');
  assert.equal(result.rows[3].status, 'HADIR_TEPAT');

  const msg = buildTodayReminderWhatsAppMessage(
    'SD Negeri Tangerang 6',
    '2026-05-08',
    ['Dedi'],
    '07:00',
    15
  );
  assert.ok(msg.includes('1. Dedi'));
  assert.ok(msg.includes('SD Negeri Tangerang 6'));
});

test('getUnseenLeaveDecisions only returns decided requests for target user not yet seen', () => {
  const list: Pengajuan[] = [
    {
      pengajuanId: 'r1',
      userId: 'u1',
      nama: 'Guru 1',
      unit: 'Dewan Guru',
      jenis: 'IZIN',
      tanggalMulai: '2026-05-05',
      tanggalSelesai: '2026-05-05',
      bulan: '2026-05',
      alasan: 'Acara keluarga',
      status: 'DISETUJUI',
      catatanAdmin: 'OK',
      diprosesOleh: 'Kepsek',
      fileName: '',
      fileData: ''
    },
    {
      pengajuanId: 'r2',
      userId: 'u1',
      nama: 'Guru 1',
      unit: 'Dewan Guru',
      jenis: 'CUTI',
      tanggalMulai: '2026-05-10',
      tanggalSelesai: '2026-05-11',
      bulan: '2026-05',
      alasan: 'Libur pribadi',
      status: 'DITOLAK',
      catatanAdmin: 'Jadwal ujian',
      diprosesOleh: 'Kepsek',
      fileName: '',
      fileData: ''
    },
    {
      pengajuanId: 'r3',
      userId: 'u1',
      nama: 'Guru 1',
      unit: 'Dewan Guru',
      jenis: 'SAKIT',
      tanggalMulai: '2026-05-12',
      tanggalSelesai: '2026-05-12',
      bulan: '2026-05',
      alasan: 'Demam',
      status: 'MENUNGGU',
      catatanAdmin: '',
      diprosesOleh: '',
      fileName: '',
      fileData: ''
    },
    {
      pengajuanId: 'r4',
      userId: 'u2',
      nama: 'Guru 2',
      unit: 'Dewan Guru',
      jenis: 'IZIN',
      tanggalMulai: '2026-05-05',
      tanggalSelesai: '2026-05-05',
      bulan: '2026-05',
      alasan: 'Urusan dinas',
      status: 'DISETUJUI',
      catatanAdmin: '',
      diprosesOleh: 'Kepsek',
      fileName: '',
      fileData: ''
    }
  ];

  const unseen = getUnseenLeaveDecisions(list, 'u1', [getDecisionNotificationKey(list[0])]);
  assert.equal(unseen.length, 1);
  assert.equal(unseen[0].pengajuanId, 'r2');
});

test('evaluateEarlyCheckout detects early checkout minutes accurately', () => {
  // Friday 10:45 WIB = 03:45 UTC; schedule 11:30 -> 45 minutes early
  const early = evaluateEarlyCheckout(new Date('2026-05-08T03:45:00Z'), '11:30', 'Asia/Jakarta');
  assert.equal(early.isEarly, true);
  assert.equal(early.pulangCepatMenit, 45);

  const onTime = evaluateEarlyCheckout(new Date('2026-05-08T04:30:00Z'), '11:30', 'Asia/Jakarta');
  assert.equal(onTime.isEarly, false);
  assert.equal(onTime.pulangCepatMenit, 0);
});

test('countWorkingDaysInRange, computeLeaveQuotaSummary, and findOverlappingLeaveRequest handle holidays and CUTI only', () => {
  // 2026-05-01 (Fri holiday), 2026-05-02 (Sat off), 2026-05-03 (Sun off), 2026-05-04 (Mon), 2026-05-05 (Tue)
  const libur = [{ tanggal: '2026-05-01' }];
  assert.equal(countWorkingDaysInRange('2026-05-01', '2026-05-05', libur, DEFAULT_DAILY_SCHEDULE), 2);

  const pengajuan: Pengajuan[] = [
    {
      pengajuanId: 'c1',
      userId: 'u1',
      nama: 'Siti',
      unit: 'Dewan Guru',
      jenis: 'CUTI',
      tanggalMulai: '2026-05-04',
      tanggalSelesai: '2026-05-06',
      bulan: '2026-05',
      alasan: 'Cuti keluarga',
      status: 'DISETUJUI',
      catatanAdmin: '',
      diprosesOleh: 'Kepsek',
      fileName: '',
      fileData: ''
    },
    {
      pengajuanId: 'c2',
      userId: 'u1',
      nama: 'Siti',
      unit: 'Dewan Guru',
      jenis: 'CUTI',
      tanggalMulai: '2026-05-11',
      tanggalSelesai: '2026-05-12',
      bulan: '2026-05',
      alasan: 'Rencana cuti',
      status: 'MENUNGGU',
      catatanAdmin: '',
      diprosesOleh: '',
      fileName: '',
      fileData: ''
    },
    {
      pengajuanId: 'i1',
      userId: 'u1',
      nama: 'Siti',
      unit: 'Dewan Guru',
      jenis: 'SAKIT',
      tanggalMulai: '2026-05-14',
      tanggalSelesai: '2026-05-15',
      bulan: '2026-05',
      alasan: 'Sakit gigi',
      status: 'DISETUJUI',
      catatanAdmin: '',
      diprosesOleh: 'Kepsek',
      fileName: '',
      fileData: ''
    }
  ];

  const quota = computeLeaveQuotaSummary({
    pengajuanList: pengajuan,
    userId: 'u1',
    year: '2026',
    kuotaTahunan: 12,
    liburList: libur,
    dailySchedule: DEFAULT_DAILY_SCHEDULE
  });
  assert.equal(quota.cutiTerpakaiHari, 3);
  assert.equal(quota.cutiMenungguHari, 2);
  assert.equal(quota.sisaCutiHari, 9);
  assert.equal(quota.izinSakitLainCount, 1);

  assert.equal(findOverlappingLeaveRequest(pengajuan, 'u1', '2026-05-06', '2026-05-07')?.pengajuanId, 'c1');
  assert.equal(findOverlappingLeaveRequest(pengajuan, 'u1', '2026-05-18', '2026-05-19'), null);
});
