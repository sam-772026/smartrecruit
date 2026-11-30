import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { audit, loadWorker, toMatchShift, toMatchWorker } from "@/lib/data";
import { checkEligibility } from "@/lib/compliance";
import { readVideoFile } from "@/lib/video-store";

/**
 * Who may watch a worker's video: the worker, RTO staff, and a facility that has booked the worker
 * or currently has an open shift the worker is eligible for (i.e. would see them on a shortlist).
 */
async function canView(kind: string, viewerId: string, workerId: string): Promise<boolean> {
  if (kind === "rto" || kind === "ops") return true;
  if (kind === "worker") return viewerId === workerId;
  if (kind !== "facility") return false;
  const booked = await db.booking.count({ where: { workerId, shift: { facilityId: viewerId } } });
  if (booked) return true;
  const [worker, shifts] = await Promise.all([
    loadWorker(workerId),
    db.shift.findMany({ where: { facilityId: viewerId, status: "OPEN", startsAt: { gt: new Date() } }, include: { facility: true } }),
  ]);
  if (!worker) return false;
  return shifts.some((sh) => checkEligibility(toMatchWorker(worker, viewerId), toMatchShift(sh)).length === 0);
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return new NextResponse("Unauthorised", { status: 401 });
  const { id } = await params;
  const v = await db.videoIntro.findUnique({ where: { id } });
  if (!v || !v.filePath || v.status === "DELETED") return new NextResponse("Not found", { status: 404 });
  if (!(await canView(s.kind, s.id, v.workerId))) return new NextResponse("Not found", { status: 404 });
  if (s.kind === "facility") await audit(`facility:${s.id}`, "video.viewed", `video:${v.id}`);

  const { data, size } = await readVideoFile(v.filePath);
  const headers = { "Content-Type": v.mimeType ?? "video/webm", "Accept-Ranges": "bytes", "Cache-Control": "private, no-store" };
  const range = req.headers.get("range");
  const m = range?.match(/bytes=(\d*)-(\d*)/);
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
