import { randomUUID } from "node:crypto";

export async function audit(tx, actor, action, target, detail = {}) {
  await tx.query(`INSERT INTO interior_calculator."AuditEvent" (id,"actorId",action,"targetId",detail)
    VALUES ($1,$2,$3,$4,$5)`, [randomUUID(), actor, action, target, detail]);
}
