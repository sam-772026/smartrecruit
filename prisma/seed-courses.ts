/**
 * Production-safe seed for the course catalogue: `npm run db:seed-courses`.
 *
 * Adds any starting course that isn't there yet (matched by title) and the default free-training
 * settings row if it's missing. It never deletes or changes existing rows, so prices, hidden courses
 * and thresholds the RTO has edited are kept, and it is safe to run on every deploy.
 */
import { PrismaClient } from "@prisma/client";
import { COURSES } from "./courses";

const db = new PrismaClient();

async function main() {
  let added = 0;
  for (const c of COURSES) {
    const existing = await db.course.findFirst({ where: { title: c.title }, select: { id: true } });
    if (existing) continue;
    await db.course.create({ data: c });
    added++;
  }
  await db.upskillSettings.upsert({ where: { id: "default" }, create: { id: "default" }, update: {} });
  console.log(`Courses: ${added} added, ${COURSES.length - added} already there. Free-training settings checked.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
