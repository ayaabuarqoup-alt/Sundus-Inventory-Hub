import { Router } from "express";
import cookieParser from "cookie-parser";
import { SundusWorkspaceCommandBody } from "@workspace/api-zod";
import { tokenHash } from "@workspace/db";
import { transition, reconcile, type Command } from "@workspace/sundus-domain/workflow";
import { account, transaction, AuthError, fail } from "../lib/sundus-auth";
import { hydrate, mirror, scopedState, type Metadata } from "../lib/live-workspace";
import { commandSchema } from "../lib/live-command";
import staffSales from "./sundus-staff-sales";
import onlineSales from "./sundus-online-sales";
import preparation from "./sundus-preparation";
import { flowActive } from "../lib/preparation";
import manager from "./sundus-manager";

const router = Router();
router.use(cookieParser());
router.use((req, res, next) => {
  res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  if (req.method !== "GET") {
    const protocol = req.get("x-forwarded-proto")?.split(",")[0] || req.protocol;
    if (req.get("X-Sundus-Request") !== "1" || req.get("origin") !== `${protocol}://${req.get("host")}`
      || (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin")) {
      res.status(403).json({ error: "Request origin could not be verified." }); return;
    }
  }
  next();
});
router.use("/staff-sales", staffSales);
router.use("/preparation", preparation);
router.use(manager);
router.use(onlineSales);
router.all(["/", "/command"], async (req, res) => {
  if (!((req.path === "/" && req.method === "GET") || (req.path === "/command" && req.method === "POST"))) { res.sendStatus(405); return; }
  try {
    const envelope = req.method === "POST" ? SundusWorkspaceCommandBody.parse(req.body) : null;
    const parsed = envelope ? commandSchema.parse(envelope.command) : null;
    const result = await transaction(async db => {
      const { rows: [locked] } = await db.query("SELECT metadata,revision FROM sundus_live_state WHERE id=1 FOR UPDATE");
      if (!locked) fail(503, "Workspace migration is required.");
      const actor = (await account(db, req))!;
      if (!actor.legacy_user_id) fail(403, "Configured accounts only.");
      const loaded = await hydrate(db, locked.metadata as Metadata);
      const now = Date.now();
      const fresh = reconcile(loaded.state, now);
      let next = fresh;
      let error: string | undefined;
      let record;
      let duplicate = false;
      if (parsed && envelope) {
        const fingerprint = tokenHash(JSON.stringify(parsed));
        const previous = (await db.query("SELECT actor,fingerprint FROM sundus_live_requests WHERE request_id=$1", [envelope.requestId])).rows[0];
        if (previous) {
          if (previous.actor !== actor.id || previous.fingerprint !== fingerprint) fail(409, "Request identifier has already been used.");
          duplicate = true;
        } else {
          const command = { ...parsed, actor: actor.id } as Command;
          if (actor.role === "store_staff" && command.kind === "editOrder") fail(403,"Staff prepare and hand over orders; order edits require a manager.");
          if (command.kind === "act" && ["preparing","sent"].includes(command.action)
            && !["owner","store_manager","store_staff"].includes(actor.role)) fail(403, "Fulfillment is restricted to the assigned branch or owner.");
          if(command.kind==="act"&&command.action==="sent"){
            const line=fresh.records.find(r=>r.id===command.id);
            if(line&&actor.role!=="owner"&&loaded.storeIds[line.draft.store]!==Number(actor.store_id))fail(403,"Assigned branch only.");
            if(flowActive(loaded.meta,fresh,command.id,loaded.storeIds))
              fail(409,"Use the preparation page to confirm ready and hand over this entire branch portion.");
          }
          // Actors and branch edit scopes always derive from the authenticated DB account.
          if (command.kind === "editOrder") command.scope = actor.role.startsWith("store_")
            ? loaded.state.members!.find(m => m.id === actor.id)?.store : undefined;
          if (command.kind === "owner" && command.action === "user") {
            const old = loaded.state.members!.find(m => m.id === command.member.id);
            if (!old) fail(403, "Fixed accounts only. New accounts cannot be created.");
            // Login identifiers are immutable; use authenticated role/status controls.
            if (command.member.email !== old.email || command.member.phone !== old.phone) fail(400, "Login contact details cannot be changed here.");
          }
          if ((command.kind === "act" || command.kind === "editOrder" || command.kind === "owner" && command.action === "keep")
            && fresh.records.some(r => r.historical && (r.id === command.id || r.groupId === command.id))) fail(409, "Imported sales history is read-only.");
          const changed = transition(fresh, command, now);
          error = changed.error; record = changed.record;
          if (!error) {
            next = changed.state;
            await db.query("INSERT INTO sundus_live_requests(request_id,actor,fingerprint) VALUES($1,$2,$3)", [envelope.requestId, actor.id, fingerprint]);
          }
        }
      }
      const changed = JSON.stringify(next) !== JSON.stringify(loaded.state);
      if (changed) await mirror(db, loaded, next, actor, now);
      const state = scopedState(next, actor);
      return { state, actor: actor.id, now, revision: Number(locked.revision) + (changed ? 1 : 0), ...(error ? { error } : {}), ...(record && !duplicate ? { record: state.records.find(r=>r.id===record.id) } : {}) };
    });
    res.json(result);
  } catch (e) {
    if (e instanceof AuthError) { res.status(e.status).json({ error: e.message }); return; }
    if (e instanceof Error && e.name === "ZodError") { res.status(400).json({ error: "Invalid workspace command." }); return; }
    req.log.error("Workspace transaction failed");
    res.status(500).json({ error: "Workspace request failed. No partial changes were committed." });
  }
});
export default router;
