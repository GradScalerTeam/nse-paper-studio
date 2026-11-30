/**
 * Minimal .xlsx reader: returns each worksheet as rows of cell text.
 *
 * An .xlsx file is a zip of XML parts. This reads the zip directory, inflates
 * the parts it needs with the browser's DecompressionStream, and parses the
 * XML with DOMParser, so no spreadsheet library is needed. Formulas are read
 * from their cached values; styling and dates are not interpreted.
 */

export interface Sheet {
  name: string;
  rows: string[][];
}

interface ZipEntry {
  method: number;
  compressedSize: number;
  localOffset: number;
}

function readZipDirectory(buf: ArrayBuffer): Map<string, ZipEntry> {
  const view = new DataView(buf);
  // End of central directory record: scan back over a possible comment.
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip file");

  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const entries = new Map<string, ZipEntry>();
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error("broken zip directory");
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const name = decoder.decode(new Uint8Array(buf, p + 46, nameLen));
    entries.set(name, {
      method: view.getUint16(p + 10, true),
      compressedSize: view.getUint32(p + 20, true),
      localOffset: view.getUint32(p + 42, true),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readEntry(buf: ArrayBuffer, entry: ZipEntry): Promise<string> {
  const view = new DataView(buf);
  const p = entry.localOffset;
  const start = p + 30 + view.getUint16(p + 26, true) + view.getUint16(p + 28, true);
  const data = new Uint8Array(buf, start, entry.compressedSize);
  if (entry.method === 0) return new TextDecoder().decode(data);
  if (entry.method !== 8) throw new Error("unsupported zip compression");
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

const xml = (text: string) => new DOMParser().parseFromString(text, "application/xml");
const byTag = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS("*", tag));
const textOf = (el: Element) => byTag(el, "t").map((t) => t.textContent ?? "").join("");

/** "B24" → 1 (zero-based column index) */
function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

function resolveTarget(target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  return `xl/${target}`.replace(/\/\.\//g, "/");
}

export async function readXlsx(buf: ArrayBuffer): Promise<Sheet[]> {
  const entries = readZipDirectory(buf);
  const part = async (name: string) => {
    const entry = entries.get(name);
    return entry ? readEntry(buf, entry) : null;
  };

  const workbook = await part("xl/workbook.xml");
  const rels = await part("xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) throw new Error("not an Excel workbook");

  const shared = await part("xl/sharedStrings.xml");
  const strings = shared ? byTag(xml(shared), "si").map(textOf) : [];

  const targets = new Map(byTag(xml(rels), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));

  const sheets: Sheet[] = [];
  for (const s of byTag(xml(workbook), "sheet")) {
    const relId =
      s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ??
      s.getAttribute("r:id");
    const target = relId ? targets.get(relId) : null;
    const body = target ? await part(resolveTarget(target)) : null;
    if (!body) continue;

    const rows: string[][] = [];
    for (const row of byTag(xml(body), "row")) {
      const cells: string[] = [];
      for (const c of byTag(row, "c")) {
        const type = c.getAttribute("t");
        const v = byTag(c, "v")[0]?.textContent ?? "";
        const value =
          type === "s" ? (strings[Number(v)] ?? "") : type === "inlineStr" ? textOf(c) : type === "b" ? (v === "1" ? "TRUE" : "FALSE") : v;
        const ref = c.getAttribute("r");
        const idx = ref ? columnIndex(ref) : cells.length;
        while (cells.length < idx) cells.push("");
        cells[idx] = value;
      }
      const r = Number(row.getAttribute("r"));
      // Keep row numbers aligned with Excel's so errors can say "row 40".
      while (Number.isFinite(r) && r > 0 && rows.length < r - 1) rows.push([]);
      rows.push(cells);
    }
    sheets.push({ name: s.getAttribute("name") ?? `Sheet ${sheets.length + 1}`, rows });
  }
  return sheets;
}
