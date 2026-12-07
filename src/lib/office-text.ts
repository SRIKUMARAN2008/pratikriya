/**
 * Pulls the readable text out of .docx and .pptx files in the browser.
 *
 * The AI model can read PDFs and images directly but not Office files, so these
 * are unpacked here (they are ZIP archives of XML) and sent as plain text.
 * Uses the built-in DecompressionStream, so no extra dependency is needed.
 */

export type OfficeKind = "docx" | "pptx";

export function officeKind(name: string): OfficeKind | null {
  const ext = name.toLowerCase().split(".").pop();
  return ext === "docx" ? "docx" : ext === "pptx" ? "pptx" : null;
}

/** Old binary Office formats we cannot unpack in the browser. */
export function isLegacyOffice(name: string): boolean {
  const ext = name.toLowerCase().split(".").pop();
  return ext === "doc" || ext === "ppt";
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export function decodeXmlEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n =
        code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

/**
 * Text of one Office XML part: one line per paragraph (`<w:p>` / `<a:p>`),
 * joining the text runs (`<w:t>` / `<a:t>`) inside it.
 */
export function xmlPartToText(xml: string): string {
  const lines: string[] = [];
  for (const para of xml.split(/<\/(?:w|a):p>/)) {
    const runs: string[] = [];
    const re = /<(w|a):(t|tab|br)\b[^>]*?(?:\/>|>([\s\S]*?)<\/\1:t>)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(para))) {
      if (m[2] === "tab") runs.push("\t");
      else if (m[2] === "br") runs.push("\n");
      else runs.push(decodeXmlEntities(m[3] ?? ""));
    }
    const line = runs.join("").trim();
    if (line) lines.push(line);
  }
  return lines.join("\n");
}

/* ---------------- minimal ZIP reader ---------------- */

type ZipEntry = { name: string; method: number; offset: number; compressedSize: number };

function readEntries(buf: ArrayBuffer): ZipEntry[] {
  const view = new DataView(buf);
  // End of central directory record: scan back from the end (comment can be ≤ 64 KB).
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a valid Office file");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const offset = view.getUint32(p + 42, true);
    const name = decoder.decode(new Uint8Array(buf, p + 46, nameLen));
    entries.push({ name, method, offset, compressedSize });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readEntry(buf: ArrayBuffer, e: ZipEntry): Promise<string> {
  const view = new DataView(buf);
  if (view.getUint32(e.offset, true) !== 0x04034b50) throw new Error("corrupt Office file");
  const nameLen = view.getUint16(e.offset + 26, true);
  const extraLen = view.getUint16(e.offset + 28, true);
  const start = e.offset + 30 + nameLen + extraLen;
  const raw = new Uint8Array(buf, start, e.compressedSize);
  if (e.method === 0) return new TextDecoder().decode(raw);
  if (e.method !== 8) throw new Error("unsupported compression in Office file");
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return await new Response(stream).text();
}

/** Extracts the text of a .docx or .pptx file. */
export async function extractOfficeText(file: File): Promise<string> {
  const kind = officeKind(file.name);
  if (!kind) throw new Error(`${file.name} is not a .docx or .pptx file`);
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser can't read Office files. Please save it as a PDF instead.");
  }
  const buf = await file.arrayBuffer();
  const entries = readEntries(buf);

  if (kind === "docx") {
    const doc = entries.find((e) => e.name === "word/document.xml");
    if (!doc) throw new Error(`${file.name} doesn't look like a Word document`);
    return xmlPartToText(await readEntry(buf, doc));
  }

  const slideNo = (n: string) => Number(/slide(\d+)\.xml$/.exec(n)?.[1] ?? 0);
  const slides = entries
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
    .sort((a, b) => slideNo(a.name) - slideNo(b.name));
  if (!slides.length) throw new Error(`${file.name} doesn't look like a PowerPoint deck`);
  const parts: string[] = [];
  for (const s of slides) {
    const text = xmlPartToText(await readEntry(buf, s));
    if (text) parts.push(`Slide ${slideNo(s.name)}:\n${text}`);
  }
  return parts.join("\n\n");
}
