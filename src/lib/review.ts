/**
 * Opens ops review tasks. Called wherever something needs a person: a worker adds a check, the
 * scorer flags an interview, or a video can't be assessed. Safe to call twice for the same thing.
 */
import type { PrismaClient } from "@prisma/client";
import { dueAt, type TaskKind } from "./ops";

export async function openTask(db: PrismaClient, kind: TaskKind, subjectId: string, workerId: string, reason: string, now = new Date()) {
  const existing = await db.reviewTask.findFirst({ where: { kind, subjectId, status: "OPEN" } });
  if (existing) return existing;
  return db.reviewTask.create({ data: { kind, subjectId, workerId, reason, createdAt: now, dueAt: dueAt(kind, now) } });
}
