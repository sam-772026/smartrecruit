/**
 * Staff accounts from the server's command line, for the first admin and for getting back in.
 *   npm run -s staff -- add <email> "<Full name>" [--admin]   prints a temporary password
 *   npm run -s staff -- reset <email>                         new temporary password, signs them out
 *   npm run -s staff -- off <email> | on <email>              switch an account off or back on
 *   npm run -s staff -- list
 * On the server: deploy/compose.sh exec app npm run -s staff -- list
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword, normaliseEmail, tempPassword, validEmail } from "../src/lib/staff-auth";

const db = new PrismaClient();
const log = (actor: string, action: string, subject: string, detail?: object) => db.auditEvent.create({ data: { actor, action, subject, detail, staffName: "Server command line" } });

function show(name: string, email: string, password: string) {
  console.log(`\n  Sign in at your CareMatch web address with:\n    Email:              ${email}\n    Temporary password: ${password}\n\n  ${name} will be asked to choose their own password straight away.\n`);
}

async function main() {
  const [cmd, rawEmail, ...rest] = process.argv.slice(2);
  const email = normaliseEmail(rawEmail ?? "");
  if (cmd === "list") {
    const all = await db.staffUser.findMany({ orderBy: { name: "asc" } });
    if (!all.length) console.log("No staff accounts yet. Add one with: npm run -s staff -- add you@example.com \"Your Name\" --admin");
    for (const u of all) console.log(`${u.active ? "on " : "OFF"}  ${u.isAdmin ? "admin" : "staff"}  ${u.email}  ${u.name}`);
    return;
  }
  if (!validEmail(email)) throw new Error("Give an email address, e.g. npm run -s staff -- add you@example.com \"Your Name\" --admin");
  const user = await db.staffUser.findUnique({ where: { email } });

  if (cmd === "add") {
    const name = rest.filter((a) => !a.startsWith("--")).join(" ").trim();
    if (name.length < 2) throw new Error('Give their name in quotes after the email, e.g. "Sam Lee".');
    if (user) throw new Error(`${email} already has an account. To get back in, use: reset ${email}`);
    const password = tempPassword();
    const isAdmin = rest.includes("--admin");
    const u = await db.staffUser.create({ data: { email, name, isAdmin, passwordHash: await hashPassword(password), mustChangePassword: true } });
    await log("cli", "staff.added", `staff:${u.id}`, { name, email, isAdmin });
    console.log(`Added ${name}${isAdmin ? " as an admin" : ""}.`);
    show(name, email, password);
  } else if (cmd === "reset") {
    if (!user) throw new Error(`No account for ${email}. Check the spelling with: list`);
    const password = tempPassword();
    await db.staffUser.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), mustChangePassword: true, failedSignIns: 0, lockedUntil: null, active: true } });
    await db.staffSession.deleteMany({ where: { staffId: user.id } });
    await log("cli", "staff.password-reset", `staff:${user.id}`, { name: user.name });
    console.log(`Reset ${user.name}'s password and signed them out everywhere.`);
    show(user.name, email, password);
  } else if (cmd === "off" || cmd === "on") {
    if (!user) throw new Error(`No account for ${email}.`);
    await db.staffUser.update({ where: { id: user.id }, data: { active: cmd === "on" } });
    if (cmd === "off") await db.staffSession.deleteMany({ where: { staffId: user.id } });
    await log("cli", cmd === "on" ? "staff.reactivated" : "staff.deactivated", `staff:${user.id}`, { name: user.name });
    console.log(`${user.name}'s account is now ${cmd === "on" ? "on" : "off"}.`);
  } else {
    throw new Error("Use one of: add, reset, off, on, list");
  }
}

main()
  .catch((e) => { console.error(`\n  ${e instanceof Error ? e.message : e}\n`); process.exitCode = 1; })
  .finally(() => db.$disconnect());
