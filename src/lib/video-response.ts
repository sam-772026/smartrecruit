import "server-only";
import { NextResponse } from "next/server";
import { readVideoFile } from "./video-store";

/** Streams a stored clip, honouring Range requests so phones can seek. Never cached. */
export async function videoResponse(req: Request, filePath: string, mimeType: string | null) {
  const { data, size } = await readVideoFile(filePath);
  const headers = { "Content-Type": mimeType ?? "video/webm", "Accept-Ranges": "bytes", "Cache-Control": "private, no-store" };
  const m = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (m) {
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    return new NextResponse(new Uint8Array(data.subarray(start, end + 1)), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new NextResponse(new Uint8Array(data), { headers: { ...headers, "Content-Length": String(size) } });
}
