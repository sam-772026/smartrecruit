/** Snapshot the seeded database into demo/data.json for the in-browser demo. */
import { PrismaClient } from "@prisma/client";
import { writeFileSync } from "node:fs";
const db = new PrismaClient();
(async () => {
  const data = {
    seededAt: new Date().toISOString(),
    cohorts: await db.cohort.findMany(),
    workers: await db.worker.findMany({ include: { credentials: true, badges: true } }),
    facilities: await db.facility.findMany(),
    shifts: await db.shift.findMany(),
    bookings: await db.booking.findMany(),
    favourites: await db.favourite.findMany(),
    interviews: await db.interview.findMany(),
    videos: await db.videoIntro.findMany(),
    // Link hashes stay out of the demo; it opens the supervisor form directly.
    references: await db.placementReference.findMany({ omit: { tokenHash: true } }),
    notifications: await db.notification.findMany(),
    refresherSessions: await db.refresherSession.findMany(),
    refresherBookings: await db.refresherBooking.findMany(),
    reviewTasks: await db.reviewTask.findMany(),
    courses: await db.course.findMany({ orderBy: [{ kind: "asc" }, { title: "asc" }] }),
    courseEnrolments: await db.courseEnrolment.findMany(),
    upskillSettings: await db.upskillSettings.findMany(),
  };
  writeFileSync("demo/data.json", JSON.stringify(data, (k, v) => (k === "hourlyRate" || k === "placementHours" ? Number(v) : v)));
  await db.$disconnect();
})();
