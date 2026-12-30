import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X
} from 'lucide-react';
import { Pegawai, SchoolConfig, UserProfile } from '../types';
import {
  downloadPegawaiTemplateExcel,
  ParsedPegawaiRow,
  parsePegawaiSpreadsheet,
  PegawaiImportParseResult
} from '../utils/pegawaiImport';
import { bulkImportPegawai } from '../services/firestoreService';

interface PegawaiImportPanelProps {
  profile: UserProfile;
  config: SchoolConfig;
  existingPegawai: Pegawai[];
  darkMode: boolean;
  onImported: () => Promise<void>;
  onClose: () => void;
  onToast: (text: string, type: 'success' | 'error' | 'info') => void;
}

export default function PegawaiImportPanel({
  profile,
  config,
  existingPegawai,
  darkMode,
  onImported,
  onClose,
  onToast
}: PegawaiImportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<PegawaiImportParseResult | null>(null);
  const [importing, setImporting] = useState(false);

  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const cardBg = darkMode ? 'bg-slate-900 border-slate-700' : 'bg-emerald-50/40 border-emerald-200';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lower = file.name.toLowerCase();
      let result: PegawaiImportParseResult;
      if (lower.endsWith('.csv')) {
        const text = await file.text();
        result = parsePegawaiSpreadsheet(text, existingPegawai, 'string');
      } else {
        const buf = await file.arrayBuffer();
        result = parsePegawaiSpreadsheet(buf, existingPegawai, 'array');
      }
      setFileName(file.name);
      setParsed(result);
      if (result.rows.length === 0) {
        onToast('File tidak berisi baris data pegawai yang dapat dibaca.', 'error');
      }
    } catch (err) {
      setParsed(null);
      setFileName('');
      onToast(
        err instanceof Error ? `Gagal membaca file: ${err.message}` : 'Gagal membaca file.',
        'error'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!parsed) return;
    const actionable: ParsedPegawaiRow[] = parsed.rows.filter(r => r.action !== 'INVALID');
    if (actionable.length === 0) {
      onToast('Tidak ada baris valid untuk diimpor.', 'error');
      return;
    }
    setImporting(true);
    try {
      const summary = await bulkImportPegawai(
        profile,
        actionable.map(r => ({
          existingPegawaiId: r.existingPegawaiId,
          nama: r.nama,
          nipNik: r.nipNik,
          jabatan: r.jabatan,
          unit: r.unit,
          email: r.email,
          telepon: r.telepon,
          status: r.status
        })),
        config
      );
      const parts = [
        summary.created > 0 ? `${summary.created} ditambah` : '',
        summary.updated > 0 ? `${summary.updated} diperbarui` : '',
        summary.failover > 0 ? `${summary.failover} ke backup/antrian` : '',
        summary.failed > 0 ? `${summary.failed} gagal` : ''
      ].filter(Boolean);
      onToast(
        `Impor pegawai selesai: ${parts.join(', ')}.`,
        summary.failed > 0 || summary.failover > 0 ? 'info' : 'success'
      );
      setParsed(null);
      setFileName('');
      await onImported();
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal mengimpor data pegawai.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const validCount = parsed ? parsed.validCreateCount + parsed.validUpdateCount : 0;

  return (
    <div className={`rounded-3xl p-5 sm:p-6 border shadow-sm space-y-4 ${cardBg}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h4 className="font-bold text-base inline-flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            Impor Massal Data Pegawai (CSV / Excel)
          </h4>
          <p className={`text-xs ${muted}`}>
            Unggah file .xlsx, .xls, atau .csv dengan kolom Nama Lengkap, NIP/NIK, Jabatan, Unit Kerja, Email, Telepon, dan Status (AKTIF/NONAKTIF). NIP/NIK yang sudah terdaftar akan diperbarui otomatis.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup panel impor pegawai"
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            downloadPegawaiTemplateExcel();
            onToast('Template Excel impor pegawai berhasil diunduh.', 'success');
          }}
          className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition ${
            darkMode
              ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
              : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
          }`}
        >
          <Download className="w-4 h-4 text-emerald-600" /> Unduh Template (.xlsx)
        </button>

        <label className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm">
          <Upload className="w-4 h-4" /> Pilih File CSV / Excel
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {fileName && <span className={`text-xs font-mono ${muted}`}>{fileName}</span>}
      </div>

      {parsed && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className={`p-3 rounded-xl border ${darkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'}`}>
              <p className={`text-[11px] font-bold uppercase ${muted}`}>Baru</p>
              <p className="text-lg font-extrabold text-emerald-600">{parsed.validCreateCount}</p>
            </div>
            <div className={`p-3 rounded-xl border ${darkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'}`}>
              <p className={`text-[11px] font-bold uppercase ${muted}`}>Diperbarui</p>
              <p className="text-lg font-extrabold text-sky-600">{parsed.validUpdateCount}</p>
            </div>
            <div className={`p-3 rounded-xl border ${darkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'}`}>
              <p className={`text-[11px] font-bold uppercase ${muted}`}>Dilewati / Error</p>
              <p className="text-lg font-extrabold text-red-600">{parsed.invalidCount}</p>
            </div>
          </div>

          <div className="overflow-x-auto max-h-64 rounded-2xl border border-slate-200 dark:border-slate-700">
            <table className="w-full text-left border-collapse text-xs">
              <thead className={darkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'}>
                <tr>
                  <th className="p-2.5">Baris</th>
                  <th className="p-2.5">Nama</th>
                  <th className="p-2.5">NIP / NIK</th>
                  <th className="p-2.5">Unit & Jabatan</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {parsed.rows.map(row => (
                  <tr
                    key={`${row.rowNumber}-${row.nipNik}`}
                    className={`border-t ${darkMode ? 'border-slate-800 bg-slate-900' : 'border-slate-100 bg-white'}`}
                  >
                    <td className="p-2.5 font-mono">{row.rowNumber}</td>
                    <td className="p-2.5 font-semibold">{row.nama || '-'}</td>
                    <td className="p-2.5 font-mono">{row.nipNik || '-'}</td>
                    <td className="p-2.5">
                      {row.unit}
                      {row.jabatan ? ` • ${row.jabatan}` : ''}
                    </td>
                    <td className="p-2.5 font-bold">{row.status}</td>
                    <td className="p-2.5">
                      {row.action === 'CREATE' && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Tambah Baru
                        </span>
                      )}
                      {row.action === 'UPDATE' && (
                        <span className="inline-flex items-center gap-1 text-sky-600 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Perbarui
                        </span>
                      )}
                      {row.action === 'INVALID' && (
                        <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {row.errors.join('; ')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setParsed(null);
                setFileName('');
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-200 text-slate-800 hover:bg-slate-300"
            >
              Bersihkan
            </button>
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={importing || validCount === 0}
              className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm"
            >
              {importing ? 'Mengimpor...' : `Impor ${validCount} Data Pegawai`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
