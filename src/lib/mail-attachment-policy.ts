// Welche Anhänge eingehender E-Mails gespeichert werden. Rein, ohne Netzwerk – getestet in src/test/mail-attachment-policy.test.ts.

export const MAX_INBOUND_ATTACHMENT_BYTES = 15 * 1024 * 1024;

type Kind = "pdf" | "jpeg" | "png" | "gif" | "webp" | "heic" | "zip" | "ole" | "text";
const TYPES: Record<string, { mime: string; kind: Kind }> = {
  pdf: { mime: "application/pdf", kind: "pdf" },
  jpg: { mime: "image/jpeg", kind: "jpeg" },
  jpeg: { mime: "image/jpeg", kind: "jpeg" },
  png: { mime: "image/png", kind: "png" },
  gif: { mime: "image/gif", kind: "gif" },
  webp: { mime: "image/webp", kind: "webp" },
  heic: { mime: "image/heic", kind: "heic" },
  heif: { mime: "image/heif", kind: "heic" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", kind: "zip" },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "zip" },
  odt: { mime: "application/vnd.oasis.opendocument.text", kind: "zip" },
  ods: { mime: "application/vnd.oasis.opendocument.spreadsheet", kind: "zip" },
  doc: { mime: "application/msword", kind: "ole" },
  xls: { mime: "application/vnd.ms-excel", kind: "ole" },
  txt: { mime: "text/plain", kind: "text" },
  csv: { mime: "text/csv", kind: "text" },
};

function startsWith(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  return sig.every((b, i) => bytes[offset + i] === b);
}

function contentMatches(kind: Kind, bytes: Uint8Array): boolean {
  switch (kind) {
    case "pdf": return startsWith(bytes, [0x25, 0x50, 0x44, 0x46]);
    case "jpeg": return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "png": return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]);
    case "gif": return startsWith(bytes, [0x47, 0x49, 0x46, 0x38]);
    case "webp": return startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8);
    case "heic": return startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4);
    case "zip": return startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
    case "ole": return startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]);
    case "text": return !bytes.subarray(0, 4096).includes(0);
  }
}

export type AttachmentVerdict = { ok: true; mime: string } | { ok: false; reason: "type" | "size" | "content" };

/**
 * Gespeichert wird nur, was nach Dateiendung erlaubt ist, tatsächlich höchstens 15 MB groß ist und
 * dessen Inhalt zur Endung passt. Der Dateityp kommt aus dieser Liste, nie aus der Angabe des Absenders.
 */
export function checkInboundAttachment(name: string, bytes: Uint8Array): AttachmentVerdict {
  const ext = (/\.([a-z0-9]{1,5})$/i.exec(String(name ?? "").trim())?.[1] ?? "").toLowerCase();
  const type = TYPES[ext];
  if (!type) return { ok: false, reason: "type" };
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_INBOUND_ATTACHMENT_BYTES) return { ok: false, reason: "size" };
  if (!contentMatches(type.kind, bytes)) return { ok: false, reason: "content" };
  return { ok: true, mime: type.mime };
}
