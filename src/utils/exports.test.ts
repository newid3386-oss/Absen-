import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildBlankAttendanceRows,
  buildExcelWorkbookBytes,
  buildMonitoringExcelBytes
} from './exports';
import { Absensi, RekapRow, TodayMonitoringRow, TodayMonitoringSummary } from '../types';

test('buildExcelWorkbookBytes produces a valid two-sheet XLSX workbook', () => {
  const rekap: RekapRow[] = [
    {
      pegawaiId: 'p1',
      nama: 'Budi Santoso, S.Pd',
      nipNik: '199008152015021004',
      jabatan: 'Guru Olahraga',
      unit: 'Dewan Guru',
      totalHadir: 18,
      tepatWaktu: 16,
      terlambat: 2,
      totalTerlambatMenit: 18,
      totalIzin: 1,
      totalAlpa: 1,
      hariKerja: 20,
      persentase: 90
    }
  ];

  const absensi: Absensi[] = [
    {
      absenId: 'a1',
      tanggal: '2026-05-04',
      bulan: '2026-05',
      userId: 'u1',
      nama: 'Budi Santoso, S.Pd',
      unit: 'Dewan Guru',
      jabatan: 'Guru Olahraga',
      jenis: 'MASUK',
      waktuIso: '2026-05-04T00:05:00Z',
      waktuLokal: '07:05',
      statusKehadiran: 'TEPAT_WAKTU',
      terlambatMenit: 0,
      lat: -6.1783,
      lng: 106.6318,
      akurasiM: 10,
      jarakM: 4,
      statusLokasi: 'DALAM_AREA',
      fotoData: '',
      ttdData: '',
      catatan: 'Apel pagi',
      device: 'test'
    }
  ];

  const buf = buildExcelWorkbookBytes(rekap, absensi, '2026-05', 'SD Negeri Tangerang 6');
  assert.ok(buf.byteLength > 1000, 'Expected valid XLSX byte buffer');

  const wb = XLSX.read(buf, { type: 'array' });
  assert.deepEqual(wb.SheetNames, ['Rekap Bulanan', 'Log Harian']);
});

test('buildMonitoringExcelBytes produces a valid single-sheet daily monitoring XLSX workbook', () => {
  const rows: TodayMonitoringRow[] = [
    {
      pegawaiId: 'p1',
      userId: 'u1',
      nama: 'Dedi Kurniawan',
      nipNik: '198801012015011001',
      jabatan: 'Guru Kelas 4',
      unit: 'Dewan Guru',
      telepon: '081234567890',
      status: 'BELUM_ABSEN',
      terlambatMenit: 0
    },
    {
      pegawaiId: 'p2',
      userId: 'u2',
      nama: 'Siti Rahmawati',
      nipNik: '198504202010012002',
      jabatan: 'Guru Kelas 1A',
      unit: 'Dewan Guru',
      telepon: '081298765432',
      status: 'HADIR_TEPAT',
      masukWaktu: '07:02',
      terlambatMenit: 0,
      jarakM: 5
    }
  ];
  const summary: TodayMonitoringSummary = {
    total: 2,
    hadirTepat: 1,
    terlambat: 0,
    izin: 0,
    belumAbsen: 1
  };

  const buf = buildMonitoringExcelBytes(rows, summary, '2026-05-08', 'SD Negeri Tangerang 6');
  assert.ok(buf.byteLength > 1000, 'Expected valid monitoring XLSX byte buffer');

  const wb = XLSX.read(buf, { type: 'array' });
  assert.deepEqual(wb.SheetNames, ['Monitoring Harian']);
  const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['Monitoring Harian'], {
    header: 1
  });
  assert.ok(String(sheetRows[0]?.[0] || '').includes('MONITORING KEHADIRAN HARIAN'));
  assert.equal(sheetRows[5]?.[1], 'Dedi Kurniawan');
  assert.equal(sheetRows[5]?.[6], 'Belum Absen');
  assert.equal(sheetRows[6]?.[6], 'Hadir Tepat Waktu');
});

test('buildBlankAttendanceRows generates alternating signature slots and extra blank rows', () => {
  const rows = buildBlankAttendanceRows(
    [
      { nama: 'Ani', nipNik: '111', jabatan: 'Guru', unit: 'Dewan Guru' },
      { nama: 'Budi', nipNik: '222', jabatan: 'TU', unit: 'Tata Usaha' }
    ],
    3
  );
  assert.equal(rows.length, 5);
  assert.ok(rows[0][4].startsWith('1.'));
  assert.equal(rows[0][5], '');
  assert.equal(rows[1][4], '');
  assert.ok(rows[1][5].startsWith('2.'));
  assert.equal(rows[4][1], '');
  assert.ok(rows[4][4].startsWith('5.'));
});
