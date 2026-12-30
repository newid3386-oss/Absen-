import test from 'node:test';
import assert from 'node:assert/strict';
import {
  absensiToRow,
  buildSpreadsheetUrl,
  extractSpreadsheetId,
  isFirestoreQuotaError,
  SHEET_HEADERS
} from './sheets';
import { Absensi } from '../types';

test('isFirestoreQuotaError detects quota and resource-exhausted errors cleanly', () => {
  assert.equal(isFirestoreQuotaError(new Error('Quota exceeded.')), true);
  assert.equal(
    isFirestoreQuotaError(
      new Error('Quota exceeded for quota metric Free daily write units per project')
    ),
    true
  );
  assert.equal(isFirestoreQuotaError('FirebaseError: resource-exhausted'), true);
  assert.equal(isFirestoreQuotaError(new Error('Missing or insufficient permissions.')), false);
});

test('extractSpreadsheetId parses full Google Sheets URLs and raw IDs', () => {
  const id = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms';
  assert.equal(
    extractSpreadsheetId(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`),
    id
  );
  assert.equal(extractSpreadsheetId(id), id);
  assert.equal(extractSpreadsheetId('short'), null);
  assert.equal(extractSpreadsheetId(''), null);
  assert.equal(
    buildSpreadsheetUrl(id),
    `https://docs.google.com/spreadsheets/d/${id}/edit`
  );
});

test('absensiToRow matches SHEET_HEADERS length and omits raw base64 blobs', () => {
  const rec: Absensi = {
    absenId: 'abs_1',
    tanggal: '2026-05-04',
    bulan: '2026-05',
    userId: 'usr_1',
    nama: 'Siti Rahmawati',
    unit: 'Dewan Guru',
    jabatan: 'Guru Kelas',
    jenis: 'MASUK',
    waktuIso: '2026-05-04T00:05:00.000Z',
    waktuLokal: '07:05',
    statusKehadiran: 'TEPAT_WAKTU',
    terlambatMenit: 0,
    lat: -6.1783,
    lng: 106.6318,
    akurasiM: 10,
    jarakM: 12,
    statusLokasi: 'DALAM_AREA',
    fotoData: 'data:image/jpeg;base64,/9j/longpayload',
    ttdData: 'data:image/png;base64,iVBORlongpayload',
    catatan: 'Hadir pagi',
    device: 'Chrome'
  };
  const row = absensiToRow(rec, 'SHEETS_FAILOVER');
  assert.equal(row.length, SHEET_HEADERS.Absensi.length);
  assert.equal(row[16], 'YA');
  assert.equal(row[17], 'YA');
  assert.equal(row[19], 'SHEETS_FAILOVER');
});
