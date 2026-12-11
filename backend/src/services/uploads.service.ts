import { randomUUID } from "node:crypto";
import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env.js";
import { HttpError, badRequest } from "../utils/http-error.js";

/**
 * Imaginile încărcate (avatar, poza câinelui, poza unei postări).
 *
 * - Fișierul se salvează în `env.uploadDir` cu numele `<ownerId>_<uuid>.<ext>` și se servește public
 *   la `/api/uploads/<nume>` (un `<img>` nu poate trimite token-ul; numele aleator nu se poate ghici).
 * - Tipul se verifică după primii octeți, nu după `Content-Type`. SVG nu e acceptat (poate conține script).
 * - Un fișier se șterge doar de către proprietarul lui: id-ul lui e în nume.
 */

export const UPLOADS_URL_PREFIX = "/api/uploads/";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const FILE_NAME_RE = new RegExp(`^(${UUID})_${UUID}\\.(jpg|png|gif|webp)$`);

export const UPLOAD_CONTENT_TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
} as const;

type ImageExt = keyof typeof UPLOAD_CONTENT_TYPES;

const startsWith = (buf: Buffer, bytes: number[], offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((byte, i) => buf[offset + i] === byte);

const ascii = (text: string) => [...text].map((ch) => ch.charCodeAt(0));

/** Tipul imaginii după semnătura din primii octeți, sau `null` dacă nu e JPEG / PNG / GIF / WebP. */
export function detectImageType(buf: Buffer): ImageExt | null {
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return "jpg";
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(buf, ascii("GIF87a")) || startsWith(buf, ascii("GIF89a"))) return "gif";
  if (startsWith(buf, ascii("RIFF")) && startsWith(buf, ascii("WEBP"), 8)) return "webp";
  return null;
}

/** Numele fișierului dintr-un URL de upload, dacă URL-ul are forma corectă. */
export function uploadFileName(url: string | null | undefined): string | null {
  if (!url || !url.startsWith(UPLOADS_URL_PREFIX)) return null;
  const name = url.slice(UPLOADS_URL_PREFIX.length);
  return FILE_NAME_RE.test(name) ? name : null;
}

/** `true` dacă numele are forma unui fișier încărcat (folosit și la servirea fișierelor). */
export function isUploadFileName(name: string): boolean {
  return FILE_NAME_RE.test(name);
}

export function contentTypeOf(name: string): string {
  const ext = path.extname(name).slice(1) as ImageExt;
  return UPLOAD_CONTENT_TYPES[ext];
}

export async function saveImage(ownerId: string, body: unknown): Promise<{ url: string }> {
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw badRequest("Send the image bytes as the request body, with an image/* Content-Type");
  }
  const ext = detectImageType(body);
  if (!ext) {
    throw new HttpError(415, "UNSUPPORTED_IMAGE", "Only JPEG, PNG, GIF and WebP images are accepted");
  }

  const name = `${ownerId}_${randomUUID()}.${ext}`;
  await mkdir(env.uploadDir, { recursive: true });
  await writeFile(path.join(env.uploadDir, name), body, { flag: "wx" });
  return { url: `${UPLOADS_URL_PREFIX}${name}` };
}

async function removeFile(name: string): Promise<void> {
  try {
    await unlink(path.join(env.uploadDir, name));
  } catch (err) {
    // Fișierul lipsă nu e o problemă; orice altă eroare doar o notăm, ca să nu stricăm cererea.
    if ((err as NodeJS.ErrnoException).code !== "ENOENT" && env.nodeEnv !== "test") {
      console.error(`Nu am putut șterge imaginea ${name}:`, err);
    }
  }
}

/**
 * Șterge imaginea de la `url` dacă e un upload al lui `ownerId`. URL-urile externe și
 * imaginile altor utilizatori se ignoră.
 */
export async function deleteOwnUpload(url: string | null | undefined, ownerId: string): Promise<void> {
  const name = uploadFileName(url);
  if (name && name.startsWith(`${ownerId}_`)) await removeFile(name);
}

/** Pentru update-uri: șterge imaginea veche doar dacă s-a schimbat. */
export async function deleteReplacedUpload(
  oldUrl: string | null | undefined,
  newUrl: string | null | undefined,
  ownerId: string,
): Promise<void> {
  if (oldUrl && oldUrl !== newUrl) await deleteOwnUpload(oldUrl, ownerId);
}

/** La ștergerea contului: toate imaginile încărcate de utilizator (inclusiv cele nefolosite). */
export async function deleteAllUploadsOf(ownerId: string): Promise<void> {
  let names: string[];
  try {
    names = await readdir(env.uploadDir);
  } catch {
    return;
  }
  await Promise.all(names.filter((n) => isUploadFileName(n) && n.startsWith(`${ownerId}_`)).map(removeFile));
}
