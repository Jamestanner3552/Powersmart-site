// Private lead list API. Needs env var LEADS_PASSWORD. Data lives in Netlify Blobs.
import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";

const json = (code, obj) => new Response(JSON.stringify(obj), { status: code, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
function authed(req) {
  const pw = process.env.LEADS_PASSWORD || "";
  if (pw.length < 6) return false;
  const got = req.headers.get("x-leads-key") || "";
  const a = crypto.createHash("sha256").update(pw).digest(), b = crypto.createHash("sha256").update(got).digest();
  return crypto.timingSafeEqual(a, b);
}
const STATUSES = ["new", "called", "quoted", "won", "lost"];

export default async (req) => {
  try {
    if (!authed(req)) return json(401, { error: "Wrong password" });
    const store = getStore("leads");
    if (req.method === "GET") {
      const { blobs } = await store.list();
      const leads = (await Promise.all(blobs.map(b => store.get(b.key, { type: "json" })))).filter(Boolean);
      leads.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      return json(200, { leads });
    }
    if (req.method === "POST") {
      const { id, status, note } = await req.json();
      if (!id) return json(400, { error: "Missing id" });
      const lead = await store.get(String(id), { type: "json" });
      if (!lead) return json(404, { error: "Not found" });
      if (status !== undefined) { if (!STATUSES.includes(status)) return json(400, { error: "Bad status" }); lead.status = status; }
      if (note !== undefined) lead.note = String(note).slice(0, 2000);
      lead.updatedAt = new Date().toISOString();
      await store.setJSON(String(id), lead);
      return json(200, { lead });
    }
    return json(405, { error: "Method not allowed" });
  } catch (e) {
    console.error("leads error", e && e.message);
    return json(500, { error: "Something went wrong" });
  }
};
export const config = { path: "/api/leads" };
