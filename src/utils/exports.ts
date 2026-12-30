import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Absensi,
  RekapRow,
  SchoolConfig,
  TodayMonitoringRow,
  TodayMonitoringSummary
} from '../types';

export function buildExcelWorkbookBytes(
  rekap: RekapRow[],
  absensi: Absensi[],
  month: string,
  schoolName: string
): ArrayBuffer {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    [`REKAPITULASI KEHADIRAN PEGAWAI - ${schoolName.toUpperCase()}`],
    [`Periode: ${month}`],
    [],
    [
      'No',
      'Nama Pegawai',
      'NIP / NIK',
      'Jabatan',
      'Unit Kerja',
      'Hari Kerja',
      'Total Hadir',
      'Tepat Waktu',
      'Terlambat',
      'Menit Terlambat',
      'Izin / Sakit / Cuti',
      'Alpa',
      'Persentase Kehadiran'
    ],
    ...rekap.map((item, idx) => [
      idx + 1,
      item.nama,
      item.nipNik,
      item.jabatan,
      item.unit,
      item.hariKerja,
      item.totalHadir,
      item.tepatWaktu,
      item.terlambat,
      item.totalTerlambatMenit,
      item.totalIzin,
      item.totalAlpa,
      `${item.persentase}%`
    ])
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 5 },
    { wch: 28 },
    { wch: 22 },
    { wch: 20 },
    { wch: 16 },
    { wch: 11 },
    { wch: 12 },
    { wch: 13 },
    { wch: 11 },
    { wch: 15 },
    { wch: 17 },
    { wch: 8 },
    { wch: 18 }
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Bulanan');

  const monthLogs = absensi
    .filter(a => a.bulan === month)
    .sort((a, b) => (a.tanggal + a.waktuLokal).localeCompare(b.tanggal + b.waktuLokal));

  const logRows = [
    [
      'Tanggal',
      'Waktu',
      'Nama Pegawai',
      'Unit',
      'Jenis',
      'Status Kehadiran',
      'Terlambat (Menit)',
      'Jarak GPS (m)',
      'Status Lokasi',
      'Catatan'
    ],
    ...monthLogs.map(log => [
      log.tanggal,
      log.waktuLokal,
      log.nama,
      log.unit,
      log.jenis,
      log.statusKehadiran,
      log.terlambatMenit,
      log.jarakM,
      log.statusLokasi,
      log.catatan
    ])
  ];
  const wsLogs = XLSX.utils.aoa_to_sheet(logRows);
  wsLogs['!cols'] = [
    { wch: 12 },
    { wch: 9 },
    { wch: 26 },
    { wch: 15 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
    { wch: 13 },
    { wch: 14 },
    { wch: 28 }
  ];
  XLSX.utils.book_append_sheet(wb, wsLogs, 'Log Harian');

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

export function downloadMonthlyExcel(
  rekap: RekapRow[],
  absensi: Absensi[],
  month: string,
  schoolName: string
): void {
  const bytes = buildExcelWorkbookBytes(rekap, absensi, month, schoolName);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `rekap_absensi_${month}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadMonthlyPdf(
  rekap: RekapRow[],
  month: string,
  config: SchoolConfig,
  printedBy: string,
  kepsekName = 'Kepala Sekolah'
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Official Header
  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(6, 78, 59);
  doc.text('PEMERINTAH KOTA TANGERANG - DINAS PENDIDIKAN', pageWidth / 2, 16, {
    align: 'center'
  });

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(config.schoolName.toUpperCase(), pageWidth / 2, 23, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(config.schoolAddress, pageWidth / 2, 29, { align: 'center' });

  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.7);
  doc.line(14, 33, pageWidth - 14, 33);
  doc.setLineWidth(0.25);
  doc.line(14, 34.2, pageWidth - 14, 34.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`LAPORAN REKAPITULASI KEHADIRAN PEGAWAI — PERIODE ${month}`, pageWidth / 2, 42, {
    align: 'center'
  });

  const totalHadir = rekap.reduce((s, r) => s + r.totalHadir, 0);
  const totalTepat = rekap.reduce((s, r) => s + r.tepatWaktu, 0);
  const totalTelat = rekap.reduce((s, r) => s + r.terlambat, 0);
  const totalIzin = rekap.reduce((s, r) => s + r.totalIzin, 0);
  const avgPct =
    rekap.length > 0
      ? Math.round(rekap.reduce((s, r) => s + r.persentase, 0) / rekap.length)
      : 0;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Jam Masuk: ${config.jamMasuk} (${config.timezone})  |  Toleransi: ${config.toleransiMenit} menit  |  Ringkasan: ${totalHadir} hadir (${totalTepat} tepat waktu, ${totalTelat} terlambat), ${totalIzin} izin/cuti, rata-rata ${avgPct}%`,
    pageWidth / 2,
    48,
    { align: 'center' }
  );

  autoTable(doc, {
    startY: 53,
    head: [
      [
        'No',
        'Nama Pegawai',
        'NIP / NIK',
        'Jabatan',
        'Unit',
        'Hadir',
        'Tepat Waktu',
        'Terlambat',
        'Menit Telat',
        'Izin/Cuti',
        'Alpa',
        'Persentase'
      ]
    ],
    body:
      rekap.length > 0
        ? rekap.map((row, idx) => [
            idx + 1,
            row.nama,
            row.nipNik,
            row.jabatan,
            row.unit,
            `${row.totalHadir}/${row.hariKerja}`,
            row.tepatWaktu,
            row.terlambat,
            row.totalTerlambatMenit > 0 ? `${row.totalTerlambatMenit} mnt` : '0',
            row.totalIzin,
            row.totalAlpa,
            `${row.persentase}%`
          ])
        : [['-', 'Belum ada data pegawai aktif untuk periode ini', '', '', '', '', '', '', '', '', '', '']],
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.15
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      5: { halign: 'center' },
      6: { halign: 'center' },
      7: { halign: 'center' },
      8: { halign: 'center' },
      9: { halign: 'center' },
      10: { halign: 'center' },
      11: { halign: 'center', fontStyle: 'bold' }
    },
    alternateRowStyles: {
      fillColor: [240, 253, 244]
    },
    margin: { left: 14, right: 14 }
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 12;
  const sigY = finalY > 165 ? 165 : finalY;
  const todayFormatted = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }).format(new Date());

  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Mengetahui,', 40, sigY);
  doc.setFont('helvetica', 'bold');
  doc.text(`Kepala ${config.schoolName}`, 40, sigY + 5);
  doc.text(kepsekName, 40, sigY + 24);

  doc.setFont('helvetica', 'normal');
  doc.text(`Tangerang, ${todayFormatted}`, pageWidth - 95, sigY);
  doc.setFont('helvetica', 'bold');
  doc.text('Operator / Admin Absensi', pageWidth - 95, sigY + 5);
  doc.text(printedBy, pageWidth - 95, sigY + 24);

  doc.save(`rekap_absensi_${month}.pdf`);
}

export function downloadJsonBackup(data: Record<string, unknown>): void {
  const dateTag = new Date().toISOString().split('T')[0];
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `smart_absensi_backup_${dateTag}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const PERSONAL_STATUS_LABEL: Record<string, string> = {
  TEPAT_WAKTU: 'Tepat Waktu',
  TERLAMBAT: 'Terlambat',
  IZIN: 'Izin / Sakit / Cuti',
  LIBUR: 'Hari Libur',
  OFF: 'Akhir Pekan / Libur Rutin',
  ALPA: 'Tidak Hadir',
  BELUM: '-'
};

export function buildPersonalExcelBytes(
  calendar: import('../types').PersonalCalendarMonth,
  profile: import('../types').UserProfile,
  privateInfo: import('../types').UserPrivateInfo | null,
  schoolName: string
): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const s = calendar.summary;
  const summarySheet = XLSX.utils.aoa_to_sheet([
    [`REKAP KEHADIRAN PRIBADI - ${schoolName.toUpperCase()}`],
    [`Periode`, calendar.month],
    [`Nama`, profile.nama],
    [`NIP / NIK`, privateInfo?.nipNik || '-'],
    [`Jabatan`, profile.jabatan || '-'],
    [`Unit Kerja`, profile.unit || '-'],
    [`No. Telepon`, privateInfo?.telepon || '-'],
    [],
    ['Metrik', 'Nilai'],
    ['Hari Kerja Efektif', s.workingDays],
    ['Total Hadir', s.hadir],
    ['Tepat Waktu', s.tepatWaktu],
    ['Terlambat', s.terlambat],
    ['Total Menit Terlambat', s.totalTerlambatMenit],
    ['Izin / Sakit / Cuti', s.izin],
    ['Hari Libur', s.libur],
    ['Tidak Hadir (Alpa)', s.alpa],
    ['Persentase Kehadiran', `${s.persentase}%`]
  ]);
  summarySheet['!cols'] = [{ wch: 24 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Ringkasan Pribadi');

  const detailSheet = XLSX.utils.aoa_to_sheet([
    ['Tanggal', 'Status', 'Jam Masuk', 'Jam Pulang', 'Terlambat (Menit)', 'Keterangan'],
    ...calendar.days.map(d => [
      d.tanggal,
      PERSONAL_STATUS_LABEL[d.status] || d.status,
      d.masuk?.waktuLokal || '-',
      d.pulang?.waktuLokal || '-',
      d.masuk?.terlambatMenit || 0,
      d.holidayLabel || (d.leave ? `${d.leave.jenis}: ${d.leave.alasan}` : d.masuk?.catatan || '')
    ])
  ]);
  detailSheet['!cols'] = [
    { wch: 13 },
    { wch: 24 },
    { wch: 12 },
    { wch: 12 },
    { wch: 18 },
    { wch: 36 }
  ];
  XLSX.utils.book_append_sheet(wb, detailSheet, 'Rincian Harian');

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

export function downloadPersonalExcel(
  calendar: import('../types').PersonalCalendarMonth,
  profile: import('../types').UserProfile,
  privateInfo: import('../types').UserPrivateInfo | null,
  schoolName: string
): void {
  const bytes = buildPersonalExcelBytes(calendar, profile, privateInfo, schoolName);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const safeName = profile.nama.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24) || 'pegawai';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `rekap_pribadi_${safeName}_${calendar.month}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadPersonalPdf(
  calendar: import('../types').PersonalCalendarMonth,
  profile: import('../types').UserProfile,
  privateInfo: import('../types').UserPrivateInfo | null,
  config: SchoolConfig
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text('PEMERINTAH KOTA TANGERANG - DINAS PENDIDIKAN', pageWidth / 2, 15, { align: 'center' });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(config.schoolName.toUpperCase(), pageWidth / 2, 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(config.schoolAddress, pageWidth / 2, 27.5, { align: 'center' });

  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.7);
  doc.line(14, 31, pageWidth - 14, 31);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`LAPORAN KEHADIRAN PRIBADI — ${calendar.month}`, pageWidth / 2, 39, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`Nama: ${profile.nama}`, 14, 47);
  doc.text(`NIP / NIK: ${privateInfo?.nipNik || '-'}`, 14, 52.5);
  doc.text(`Jabatan / Unit: ${profile.jabatan || '-'} (${profile.unit || '-'})`, 14, 58);

  const s = calendar.summary;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(6, 78, 59);
  doc.text(
    `Hadir: ${s.hadir}/${s.workingDays} (${s.persentase}%)  |  Tepat Waktu: ${s.tepatWaktu}  |  Terlambat: ${s.terlambat} (${s.totalTerlambatMenit} mnt)  |  Izin/Cuti: ${s.izin}  |  Alpa: ${s.alpa}`,
    14,
    65
  );

  autoTable(doc, {
    startY: 70,
    head: [['Tanggal', 'Status', 'Masuk', 'Pulang', 'Telat', 'Keterangan']],
    body: calendar.days.map(d => [
      d.tanggal,
      PERSONAL_STATUS_LABEL[d.status] || d.status,
      d.masuk?.waktuLokal || '-',
      d.pulang?.waktuLokal || '-',
      d.masuk?.terlambatMenit ? `${d.masuk.terlambatMenit} mnt` : '-',
      d.holidayLabel || (d.leave ? `${d.leave.jenis}: ${d.leave.alasan}` : d.masuk?.catatan || '')
    ]),
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.12
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold'
    },
    alternateRowStyles: {
      fillColor: [240, 253, 244]
    },
    margin: { left: 14, right: 14 }
  });

  const safeName = profile.nama.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24) || 'pegawai';
  doc.save(`rekap_pribadi_${safeName}_${calendar.month}.pdf`);
}

const MONITORING_STATUS_LABEL: Record<TodayMonitoringRow['status'], string> = {
  BELUM_ABSEN: 'Belum Absen',
  TERLAMBAT: 'Terlambat',
  IZIN: 'Izin / Cuti / Sakit',
  HADIR_TEPAT: 'Hadir Tepat Waktu'
};

export function buildMonitoringExcelBytes(
  rows: TodayMonitoringRow[],
  summary: TodayMonitoringSummary,
  tanggal: string,
  schoolName: string
): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const sheetRows = [
    [`MONITORING KEHADIRAN HARIAN - ${schoolName.toUpperCase()}`],
    [`Tanggal: ${tanggal}`],
    [
      `Ringkasan: Total ${summary.total} | Belum Absen ${summary.belumAbsen} | Terlambat ${summary.terlambat} | Izin/Cuti ${summary.izin} | Hadir Tepat Waktu ${summary.hadirTepat}`
    ],
    [],
    [
      'No',
      'Nama Pegawai',
      'NIP / NIK',
      'Jabatan',
      'Unit Kerja',
      'No. Telepon',
      'Status Hari Ini',
      'Jam Masuk',
      'Jam Pulang',
      'Terlambat (Menit)',
      'Jarak GPS (m)',
      'Keterangan'
    ],
    ...rows.map((row, idx) => [
      idx + 1,
      row.nama,
      row.nipNik,
      row.jabatan,
      row.unit,
      row.telepon || '-',
      MONITORING_STATUS_LABEL[row.status] || row.status,
      row.masukWaktu || '-',
      row.pulangWaktu || '-',
      row.terlambatMenit || 0,
      typeof row.jarakM === 'number' ? row.jarakM : '-',
      row.leaveJenis
        ? `${row.leaveJenis}${row.leaveAlasan ? `: ${row.leaveAlasan}` : ''}`
        : ''
    ])
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 28 },
    { wch: 22 },
    { wch: 20 },
    { wch: 16 },
    { wch: 16 },
    { wch: 19 },
    { wch: 11 },
    { wch: 11 },
    { wch: 16 },
    { wch: 13 },
    { wch: 28 }
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Monitoring Harian');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

export function downloadMonitoringExcel(
  rows: TodayMonitoringRow[],
  summary: TodayMonitoringSummary,
  tanggal: string,
  schoolName: string
): void {
  const bytes = buildMonitoringExcelBytes(rows, summary, tanggal, schoolName);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `monitoring_harian_${tanggal}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadMonitoringPdf(
  rows: TodayMonitoringRow[],
  summary: TodayMonitoringSummary,
  tanggal: string,
  dayLabel: string,
  config: SchoolConfig,
  printedBy: string,
  kepsekName = 'Kepala Sekolah'
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(6, 78, 59);
  doc.text('PEMERINTAH KOTA TANGERANG - DINAS PENDIDIKAN', pageWidth / 2, 15, { align: 'center' });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(config.schoolName.toUpperCase(), pageWidth / 2, 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(config.schoolAddress, pageWidth / 2, 27.5, { align: 'center' });

  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.7);
  doc.line(14, 31, pageWidth - 14, 31);
  doc.setLineWidth(0.25);
  doc.line(14, 32.2, pageWidth - 14, 32.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `LAPORAN MONITORING KEHADIRAN HARIAN — ${dayLabel.toUpperCase()}, ${tanggal}`,
    pageWidth / 2,
    40,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Total Aktif: ${summary.total}  |  Belum Absen: ${summary.belumAbsen}  |  Terlambat: ${summary.terlambat}  |  Izin/Cuti/Sakit: ${summary.izin}  |  Hadir Tepat Waktu: ${summary.hadirTepat}`,
    pageWidth / 2,
    46,
    { align: 'center' }
  );

  autoTable(doc, {
    startY: 51,
    head: [
      [
        'No',
        'Nama Pegawai',
        'NIP / NIK',
        'Jabatan',
        'Unit',
        'Status',
        'Masuk',
        'Pulang',
        'Telat',
        'Keterangan'
      ]
    ],
    body:
      rows.length > 0
        ? rows.map((row, idx) => [
            idx + 1,
            row.nama,
            row.nipNik,
            row.jabatan,
            row.unit,
            MONITORING_STATUS_LABEL[row.status] || row.status,
            row.masukWaktu || '-',
            row.pulangWaktu || '-',
            row.terlambatMenit > 0 ? `${row.terlambatMenit} mnt` : '-',
            row.leaveJenis
              ? `${row.leaveJenis}${row.leaveAlasan ? `: ${row.leaveAlasan}` : ''}`
              : ''
          ])
        : [['-', 'Tidak ada data pegawai sesuai filter', '', '', '', '', '', '', '', '']],
    styles: {
      fontSize: 8.5,
      cellPadding: 2.8,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.15
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      5: { halign: 'center', fontStyle: 'bold' },
      6: { halign: 'center' },
      7: { halign: 'center' },
      8: { halign: 'center' }
    },
    alternateRowStyles: {
      fillColor: [240, 253, 244]
    },
    margin: { left: 14, right: 14 }
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 12;
  const sigY = finalY > 165 ? 165 : finalY;

  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Mengetahui,', 40, sigY);
  doc.setFont('helvetica', 'bold');
  doc.text(`Kepala ${config.schoolName}`, 40, sigY + 5);
  doc.text(kepsekName, 40, sigY + 24);

  doc.setFont('helvetica', 'normal');
  doc.text(`Tangerang, ${tanggal}`, pageWidth - 95, sigY);
  doc.setFont('helvetica', 'bold');
  doc.text('Operator / Admin Absensi', pageWidth - 95, sigY + 5);
  doc.text(printedBy, pageWidth - 95, sigY + 24);

  doc.save(`monitoring_harian_${tanggal}.pdf`);
}

export interface BlankAttendanceSheetOptions {
  title: string;
  tanggal: string;
  waktuLokasi?: string;
  extraBlankRows?: number;
  kepsekName?: string;
  printedBy: string;
}

export function buildBlankAttendanceRows(
  activePegawai: Array<{ nama: string; nipNik: string; jabatan: string; unit: string }>,
  extraBlankRows = 5
): Array<[number, string, string, string, string, string]> {
  const safeExtra = Math.max(0, Math.min(30, Math.round(extraBlankRows)));
  const rows: Array<[number, string, string, string, string, string]> = activePegawai.map(
    (p, idx) => {
      const no = idx + 1;
      const sigColLeft = no % 2 === 1 ? `${no}. ................` : '';
      const sigColRight = no % 2 === 0 ? `${no}. ................` : '';
      return [no, p.nama, p.nipNik || '-', `${p.jabatan || '-'} (${p.unit || '-'})`, sigColLeft, sigColRight];
    }
  );
  for (let i = 0; i < safeExtra; i++) {
    const no = activePegawai.length + i + 1;
    rows.push([
      no,
      '',
      '',
      '',
      no % 2 === 1 ? `${no}. ................` : '',
      no % 2 === 0 ? `${no}. ................` : ''
    ]);
  }
  return rows;
}

export function downloadBlankAttendanceSheetPdf(
  activePegawai: Array<{ nama: string; nipNik: string; jabatan: string; unit: string }>,
  config: SchoolConfig,
  options: BlankAttendanceSheetOptions
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, pageWidth, 5.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(6, 78, 59);
  doc.text('PEMERINTAH KOTA TANGERANG - DINAS PENDIDIKAN', pageWidth / 2, 14, { align: 'center' });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(config.schoolName.toUpperCase(), pageWidth / 2, 20.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(config.schoolAddress, pageWidth / 2, 25.5, { align: 'center' });

  doc.setDrawColor(6, 78, 59);
  doc.setLineWidth(0.7);
  doc.line(14, 29, pageWidth - 14, 29);
  doc.setLineWidth(0.25);
  doc.line(14, 30.2, pageWidth - 14, 30.2);

  const safeTitle = options.title.trim() || 'DAFTAR HADIR RAPAT DEWAN GURU & STAF';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(safeTitle.toUpperCase(), pageWidth / 2, 38, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`Hari / Tanggal : ${options.tanggal}`, 14, 46);
  doc.text(`Waktu / Tempat : ${options.waktuLokasi?.trim() || '........................................................'}`, 14, 51.5);

  const bodyRows = buildBlankAttendanceRows(activePegawai, options.extraBlankRows ?? 5);

  autoTable(doc, {
    startY: 56,
    head: [
      [
        { content: 'No', styles: { halign: 'center' } },
        { content: 'Nama Lengkap' },
        { content: 'NIP / NIK' },
        { content: 'Jabatan / Unit' },
        { content: 'Tanda Tangan', colSpan: 2, styles: { halign: 'center' } }
      ]
    ],
    body: bodyRows,
    styles: {
      fontSize: 8.5,
      minCellHeight: 11,
      valign: 'middle',
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [148, 163, 184],
      lineWidth: 0.2
    },
    headStyles: {
      fillColor: [6, 78, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      minCellHeight: 8.5
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 46 },
      2: { cellWidth: 34, fontSize: 7.5 },
      3: { cellWidth: 38, fontSize: 7.5 },
      4: { cellWidth: 27, textColor: [100, 116, 139], fontSize: 8 },
      5: { cellWidth: 27, textColor: [100, 116, 139], fontSize: 8 }
    },
    margin: { left: 14, right: 14 }
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 220) + 12;
  const pageHeight = doc.internal.pageSize.getHeight();
  const sigY = finalY > pageHeight - 40 ? 25 : finalY;
  if (finalY > pageHeight - 40) {
    doc.addPage();
  }

  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.text('Mengetahui,', 20, sigY);
  doc.setFont('helvetica', 'bold');
  doc.text(`Kepala ${config.schoolName}`, 20, sigY + 5);
  doc.text(options.kepsekName || 'Kepala Sekolah', 20, sigY + 25);

  doc.setFont('helvetica', 'normal');
  doc.text(`Tangerang, ${options.tanggal}`, pageWidth - 78, sigY);
  doc.setFont('helvetica', 'bold');
  doc.text('Notulis / Operator TU', pageWidth - 78, sigY + 5);
  doc.text(options.printedBy, pageWidth - 78, sigY + 25);

  doc.save(`daftar_hadir_fisik_${options.tanggal}.pdf`);
}
