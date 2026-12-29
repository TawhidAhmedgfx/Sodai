import { strToU8, zipSync } from 'fflate';
import { Bg, isApp } from './native';

export type Cell = string | number | null | undefined;
const x = (s: string) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const col = (n: number): string => (n > 25 ? col(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26));

/** A small real .xlsx: one sheet, bold frozen header with a filter. Numbers stay numbers, phone numbers stay text. */
export function xlsx(name: string, head: string[], rows: Cell[][]): Uint8Array {
  const cell = (v: Cell, r: number, c: number, s = 0) => v == null || v === '' ? '' : typeof v === 'number' ? `<c r="${col(c)}${r}" s="${s}"><v>${v}</v></c>` : `<c r="${col(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  const line = (row: Cell[], r: number, s = 0) => `<row r="${r}">${row.map((v, c) => cell(v, r, c, s)).join('')}</row>`;
  const wide = head.map((h, c) => Math.min(45, Math.max(h.length, ...rows.map((r) => String(r[c] ?? '').length)) + 3));
  const last = `${col(head.length - 1)}${rows.length + 1}`, H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const files = {
    '[Content_Types].xml': `${H}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${H}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${H}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${x(name.slice(0, 30))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${H}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${H}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDE9FE"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `${H}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${wide.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${line(head, 1, 1)}${rows.map((r, i) => line(r, i + 2)).join('')}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}
/** For Excel too: starts with a mark that says "this is Unicode". A cell can never start a formula. */
export function csv(head: string[], rows: Cell[][]): Uint8Array {
  const q = (v: Cell) => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return strToU8('\ufeff' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n'));
}
/** Saves a file: a download in a browser and on the PC, the Downloads folder on a phone. Returns where it went. */
export async function saveFile(name: string, data: Uint8Array, mime: string): Promise<string> {
  if (isApp) {
    let b = ''; for (let i = 0; i < data.length; i += 0x8000) b += String.fromCharCode(...data.subarray(i, i + 0x8000));
    return (await Bg.saveFile({ name, mime, data: btoa(b) })).where;
  }
  const u = URL.createObjectURL(new Blob([data as BlobPart], { type: mime })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 30000);
  return 'Downloads';
}
