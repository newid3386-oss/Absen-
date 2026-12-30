import { Absensi, AuditLog, HariLibur, Pegawai, Pengajuan, Pengumuman } from '../types';
import { clearSheetsAccessToken } from '../firebase';
import {
  absensiToRow,
  auditLogToRow,
  liburToRow,
  pegawaiToRow,
  pengajuanToRow,
  pengumumanToRow,
  SHEET_HEADERS,
  SHEET_TABS,
  SheetTabName
} from '../utils/sheets';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface SpreadsheetInfo {
  spreadsheetId: string;
  title: string;
  sheetTitles: string[];
}

export class SheetsAuthError extends Error {
  constructor(message = 'Sesi izin Google Sheets berakhir. Silakan hubungkan ulang Google Sheets.') {
    super(message);
    this.name = 'SheetsAuthError';
  }
}

async function sheetsFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers || {})
    }
  });
  if (res.status === 401) {
    clearSheetsAccessToken();
    throw new SheetsAuthError();
  }
  return res;
}

async function parseError(res: Response, fallback: string): Promise<Error> {
  try {
    const data = await res.json();
    const msg = data?.error?.message || fallback;
    return new Error(msg);
  } catch {
    return new Error(fallback);
  }
}

export async function inspectSpreadsheet(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetInfo> {
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties.title`;
  const res = await sheetsFetch(url, accessToken);
  if (!res.ok) {
    throw await parseError(res, 'Tidak dapat membuka Spreadsheet tersebut. Pastikan ID benar dan dapat diakses.');
  }
  const data = await res.json();
  const sheetTitles: string[] = Array.isArray(data?.sheets)
    ? data.sheets
        .map((s: { properties?: { title?: string } }) => s?.properties?.title)
        .filter((t: unknown): t is string => typeof t === 'string')
    : [];

  return {
    spreadsheetId,
    title: data?.properties?.title || 'Spreadsheet Tanpa Judul',
    sheetTitles
  };
}

export async function ensureBackupTabs(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetInfo> {
  const info = await inspectSpreadsheet(accessToken, spreadsheetId);
  const missingTabs = SHEET_TABS.filter(tab => !info.sheetTitles.includes(tab));

  if (missingTabs.length > 0) {
    const batchRes = await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map(title => ({
            addSheet: {
              properties: { title }
            }
          }))
        })
      }
    );
    if (!batchRes.ok) {
      throw await parseError(batchRes, 'Gagal membuat tab cadangan di Google Sheets.');
    }

    // Write headers for newly created tabs
    const headerRes = await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: missingTabs.map(tab => ({
            range: `'${tab}'!A1`,
            values: [SHEET_HEADERS[tab]]
          }))
        })
      }
    );
    if (!headerRes.ok) {
      throw await parseError(headerRes, 'Gagal menulis header tab cadangan di Google Sheets.');
    }
  }

  return inspectSpreadsheet(accessToken, spreadsheetId);
}

export async function createBackupSpreadsheet(
  accessToken: string,
  title: string
): Promise<SpreadsheetInfo> {
  const createRes = await sheetsFetch(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: SHEET_TABS.map(tab => ({
        properties: { title: tab }
      }))
    })
  });
  if (!createRes.ok) {
    throw await parseError(createRes, 'Gagal membuat Google Spreadsheet baru.');
  }
  const created = await createRes.json();
  const spreadsheetId = created?.spreadsheetId as string;
  if (!spreadsheetId) {
    throw new Error('Google Sheets tidak mengembalikan ID spreadsheet.');
  }

  // Write headers to every tab
  const headerRes = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: SHEET_TABS.map(tab => ({
          range: `'${tab}'!A1`,
          values: [SHEET_HEADERS[tab]]
        }))
      })
    }
  );
  if (!headerRes.ok) {
    throw await parseError(headerRes, 'Gagal menyiapkan header kolom pada Spreadsheet baru.');
  }

  return {
    spreadsheetId,
    title: created?.properties?.title || title,
    sheetTitles: [...SHEET_TABS]
  };
}

export async function appendRowToSheet(
  accessToken: string,
  spreadsheetId: string,
  tabName: SheetTabName,
  row: (string | number)[]
): Promise<void> {
  await ensureBackupTabs(accessToken, spreadsheetId);
  const range = encodeURIComponent(`'${tabName}'!A1`);
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await sheetsFetch(url, accessToken, {
    method: 'POST',
    body: JSON.stringify({ values: [row] })
  });
  if (!res.ok) {
    throw await parseError(res, `Gagal menyimpan baris baru ke tab ${tabName}.`);
  }
}

export async function syncAllDataToSheet(
  accessToken: string,
  spreadsheetId: string,
  snapshot: {
    absensi: Absensi[];
    pengajuan: Pengajuan[];
    pegawai: Pegawai[];
    libur: HariLibur[];
    pengumuman: Pengumuman[];
    auditLogs: AuditLog[];
  }
): Promise<{ syncedAt: string; totalRows: number }> {
  await ensureBackupTabs(accessToken, spreadsheetId);

  // Clear existing ranges first so stale deleted rows do not remain
  const clearRes = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: SHEET_TABS.map(tab => `'${tab}'!A1:Z5000`)
      })
    }
  );
  if (!clearRes.ok) {
    throw await parseError(clearRes, 'Gagal membersihkan isi tab sebelum sinkronisasi penuh.');
  }

  const data = [
    {
      range: `'Absensi'!A1`,
      values: [SHEET_HEADERS.Absensi, ...snapshot.absensi.map(r => absensiToRow(r, 'FIRESTORE'))]
    },
    {
      range: `'Pengajuan'!A1`,
      values: [SHEET_HEADERS.Pengajuan, ...snapshot.pengajuan.map(r => pengajuanToRow(r, 'FIRESTORE'))]
    },
    {
      range: `'Pegawai'!A1`,
      values: [SHEET_HEADERS.Pegawai, ...snapshot.pegawai.map(r => pegawaiToRow(r, 'FIRESTORE'))]
    },
    {
      range: `'Libur'!A1`,
      values: [SHEET_HEADERS.Libur, ...snapshot.libur.map(r => liburToRow(r, 'FIRESTORE'))]
    },
    {
      range: `'Pengumuman'!A1`,
      values: [SHEET_HEADERS.Pengumuman, ...snapshot.pengumuman.map(r => pengumumanToRow(r, 'FIRESTORE'))]
    },
    {
      range: `'AuditLog'!A1`,
      values: [SHEET_HEADERS.AuditLog, ...snapshot.auditLogs.map(auditLogToRow)]
    }
  ];

  const writeRes = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data
      })
    }
  );
  if (!writeRes.ok) {
    throw await parseError(writeRes, 'Gagal menyinkronkan data ke Google Sheets.');
  }

  const totalRows =
    snapshot.absensi.length +
    snapshot.pengajuan.length +
    snapshot.pegawai.length +
    snapshot.libur.length +
    snapshot.pengumuman.length +
    snapshot.auditLogs.length;

  return { syncedAt: new Date().toISOString(), totalRows };
}
