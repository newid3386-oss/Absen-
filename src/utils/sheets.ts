import { Absensi, AuditLog, HariLibur, Pegawai, Pengajuan, Pengumuman } from '../types';

export type SheetTabName =
  | 'Absensi'
  | 'Pengajuan'
  | 'Pegawai'
  | 'Libur'
  | 'Pengumuman'
  | 'AuditLog';

export const SHEET_TABS: readonly SheetTabName[] = [
  'Absensi',
  'Pengajuan',
  'Pegawai',
  'Libur',
  'Pengumuman',
  'AuditLog'
] as const;

export const SHEET_HEADERS: Record<SheetTabName, string[]> = {
  Absensi: [
    'ID',
    'Tanggal',
    'Bulan',
    'Waktu',
    'User ID',
    'Nama',
    'Unit',
    'Jabatan',
    'Jenis',
    'Status Kehadiran',
    'Terlambat (Menit)',
    'Latitude',
    'Longitude',
    'Akurasi (m)',
    'Jarak (m)',
    'Status Lokasi',
    'Ada Foto',
    'Ada TTD',
    'Catatan',
    'Sumber Simpan',
    'Timestamp ISO'
  ],
  Pengajuan: [
    'ID',
    'User ID',
    'Nama',
    'Unit',
    'Jenis',
    'Tanggal Mulai',
    'Tanggal Selesai',
    'Alasan',
    'Status',
    'Catatan Admin',
    'Diproses Oleh',
    'Nama File Lampiran',
    'Sumber Simpan'
  ],
  Pegawai: [
    'Pegawai ID',
    'User ID',
    'Nama',
    'NIP / NIK',
    'Jabatan',
    'Unit',
    'Email',
    'Telepon',
    'Status',
    'Sumber Simpan'
  ],
  Libur: ['Libur ID', 'Tanggal', 'Keterangan', 'Sumber Simpan'],
  Pengumuman: ['ID', 'Tanggal', 'Judul', 'Isi', 'Pembuat', 'Created By', 'Sumber Simpan'],
  AuditLog: ['Log ID', 'User ID', 'Pelaku', 'Aksi', 'Detail', 'Timestamp']
};

export function isFirestoreQuotaError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error || '');
  const lower = message.toLowerCase();
  return (
    lower.includes('resource-exhausted') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota exceeded') ||
    lower.includes('free daily write units') ||
    lower.includes('free daily read units') ||
    lower.includes('free daily real-time') ||
    lower.includes('daily limit') ||
    lower.includes('maximum number of databases')
  );
}

export function extractSpreadsheetId(input: string): string | null {
  const raw = String(input || '').trim();
  if (!raw) return null;

  // Match full Google Sheets URL: https://docs.google.com/spreadsheets/d/<ID>/...
  const urlMatch = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,128})/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  // Raw spreadsheet ID
  if (/^[a-zA-Z0-9_-]{10,128}$/.test(raw)) {
    return raw;
  }

  return null;
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;
}

export function absensiToRow(
  record: Absensi,
  source: 'FIRESTORE' | 'SHEETS_FAILOVER' = 'FIRESTORE'
): (string | number)[] {
  return [
    record.absenId,
    record.tanggal,
    record.bulan,
    record.waktuLokal,
    record.userId,
    record.nama,
    record.unit,
    record.jabatan,
    record.jenis,
    record.statusKehadiran,
    record.terlambatMenit,
    record.lat,
    record.lng,
    record.akurasiM,
    record.jarakM,
    record.statusLokasi,
    record.fotoData ? 'YA' : 'TIDAK',
    record.ttdData ? 'YA' : 'TIDAK',
    record.catatan || '',
    source,
    record.waktuIso
  ];
}

export function pengajuanToRow(
  req: Pengajuan,
  source: 'FIRESTORE' | 'SHEETS_FAILOVER' = 'FIRESTORE'
): string[] {
  return [
    req.pengajuanId,
    req.userId,
    req.nama,
    req.unit,
    req.jenis,
    req.tanggalMulai,
    req.tanggalSelesai,
    req.alasan,
    req.status,
    req.catatanAdmin || '',
    req.diprosesOleh || '',
    req.fileName || '',
    source
  ];
}

export function pegawaiToRow(
  emp: Pegawai,
  source: 'FIRESTORE' | 'SHEETS_FAILOVER' = 'FIRESTORE'
): string[] {
  return [
    emp.pegawaiId,
    emp.userId || '',
    emp.nama,
    emp.nipNik,
    emp.jabatan || '',
    emp.unit || '',
    emp.email || '',
    emp.telepon || '',
    emp.status,
    source
  ];
}

export function liburToRow(
  item: HariLibur,
  source: 'FIRESTORE' | 'SHEETS_FAILOVER' = 'FIRESTORE'
): string[] {
  return [item.liburId, item.tanggal, item.keterangan, source];
}

export function pengumumanToRow(
  item: Pengumuman,
  source: 'FIRESTORE' | 'SHEETS_FAILOVER' = 'FIRESTORE'
): string[] {
  return [item.pengumumanId, item.tanggal, item.judul, item.isi, item.pembuat, item.createdBy, source];
}

export function auditLogToRow(log: AuditLog): string[] {
  const ts =
    typeof log.createdAt === 'string'
      ? log.createdAt
      : (log.createdAt as { seconds?: number } | undefined)?.seconds
        ? new Date(((log.createdAt as { seconds: number }).seconds) * 1000).toISOString()
        : '';
  return [log.logId, log.userId, log.actorNama, log.aksi, log.detail, ts];
}
