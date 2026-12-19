export type BinaryFileKind =
  | "png"
  | "jpeg"
  | "webp"
  | "glb"
  | "zip"
  | "wav"
  | "mp3"
  | "ogg"
  | "flac"
  | "mp4"
  | "webm";

function ascii(bytes: Uint8Array, start: number, text: string) {
  if (start < 0 || start + text.length > bytes.length) return false;
  return [...text].every((char, index) => bytes[start + index] === char.charCodeAt(0));
}

/** Detects only formats whose binary signature is unambiguous enough for storage validation. */
export function detectFileKind(bytes: Uint8Array): BinaryFileKind | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, "PNG")) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP")) return "webp";
  if (ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WAVE")) return "wav";
  if (ascii(bytes, 0, "OggS")) return "ogg";
  if (ascii(bytes, 0, "fLaC")) return "flac";
  if (ascii(bytes, 4, "ftyp")) return "mp4";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "webm";
  if (ascii(bytes, 0, "ID3") || (bytes[0] === 0xff && (bytes[1] ?? 0) >= 0xe0)) return "mp3";
  if (ascii(bytes, 0, "PK\x03\x04") || ascii(bytes, 0, "PK\x05\x06") || ascii(bytes, 0, "PK\x07\x08")) return "zip";
  if (ascii(bytes, 0, "glTF") && bytes.length >= 20) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(4, true) === 2 && view.getUint32(8, true) === bytes.length) return "glb";
  }
  return null;
}

export function assertFileKind(bytes: Uint8Array, allowed: readonly BinaryFileKind[]) {
  const kind = detectFileKind(bytes);
  if (!kind || !allowed.includes(kind)) throw new Error("invalid_file_content");
  return kind;
}
