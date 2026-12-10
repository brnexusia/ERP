import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

if (process.env.SEED_ORG_SLUG !== "pedro-ci") throw Error("Somente banco de CI.");
const db = new PrismaClient();
const suffix = Date.now();
const email = `seed-regression-${suffix}@example.test`;
const slug = `seed-regression-${suffix}`;
function runSeed(password, organizationName) {
  const child = spawnSync(process.execPath, ["prisma/seed.mjs"], {
    encoding: "utf8",
    env: { ...process.env, SEED_ADMIN_EMAIL: email, SEED_ADMIN_PASSWORD: password,
      SEED_ORG_NAME: organizationName, SEED_ORG_SLUG: slug },
  });
  assert.equal(child.status, 0, child.stderr);
}
try {
  runSeed("first-seed-ci-password", "Empresa nova");
  const org = await db.organization.findUniqueOrThrow({ where: { slug } });
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const member = await db.membership.findUniqueOrThrow({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
  });
  const originalHash = user.passwordHash;
  await db.organization.update({ where: { id: org.id },
    data: { name: "Empresa editada", status: "SUSPENDED" } });
  await db.user.update({ where: { id: user.id },
    data: { name: "Nome editado", status: "DISABLED" } });
  await db.membership.update({ where: { id: member.id }, data: { role: "VIEWER" } });
  runSeed("other-seed-ci-password", "Empresa original");
  const orgAgain = await db.organization.findUniqueOrThrow({ where: { slug } });
  const userAgain = await db.user.findUniqueOrThrow({ where: { email } });
  const memberAgain = await db.membership.findUniqueOrThrow({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
  });
  assert.equal(orgAgain.name, "Empresa editada");
  assert.equal(orgAgain.status, "SUSPENDED");
  assert.equal(userAgain.passwordHash, originalHash);
  assert.equal(userAgain.name, "Nome editado");
  assert.equal(userAgain.status, "DISABLED");
  assert.equal(memberAgain.role, "VIEWER");
  assert.equal(await db.user.count({ where: { email } }), 1);
  console.log("Seed repetido preservou senha, nome, status e perfil.");
} finally {
  await db.organization.deleteMany({ where: { slug } });
  await db.user.deleteMany({ where: { email } });
  await db.$disconnect();
}
