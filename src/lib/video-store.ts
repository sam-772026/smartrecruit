import "server-only";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

/**
 * Local disk for the pilot demo. Milestone 5 swaps this for an encrypted S3 bucket in ap-southeast-2
 * with signed, short-lived URLs.
 */
const ROOT = path.resolve(process.env.VIDEO_DIR ?? "storage/videos");
export const MAX_VIDEO_BYTES = 60 * 1024 * 1024;
export const ALLOWED_TYPES = ["video/webm", "video/mp4", "video/quicktime"];

export async function saveVideoFile(workerId: string, data: Buffer, mimeType: string): Promise<string> {
  const ext = mimeType.includes("mp4") ? "mp4" : mimeType.includes("quicktime") ? "mov" : "webm";
  const rel = path.join(workerId.replace(/[^a-z0-9]/gi, ""), `${randomUUID()}.${ext}`);
  const full = path.join(ROOT, rel);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
  return rel;
}

function safe(rel: string): string {
  const full = path.resolve(ROOT, rel);
  if (!full.startsWith(ROOT + path.sep)) throw new Error("Bad path");
  return full;
}

export async function readVideoFile(rel: string): Promise<{ data: Buffer; size: number }> {
  const full = safe(rel);
  const s = await stat(full);
  return { data: await readFile(full), size: s.size };
}

export async function removeVideoFile(rel: string) {
  await rm(safe(rel), { force: true });
}
