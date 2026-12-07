// Runs hourly. If a lead is still "new" after REMIND_HOURS (default 4) during
// business hours (7am to 7pm Pacific), email (and text) the owner once.
import nodemailer from "nodemailer";
import { getStore } from "@netlify/blobs";

export default async () => {
  try {
    const { SMTP_USER, SMTP_PASS, NOTIFY_TO, TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM, NOTIFY_SMS } = process.env;
    const hr = Number(new Date().toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hour12: false })) % 24;
    if (hr < 7 || hr >= 19) return new Response("after hours");
    const hours = Number(process.env.REMIND_HOURS || 4);
    const store = getStore("leads");
    const { blobs } = await store.list();
    const late = [];
    for (const b of blobs) {
      const l = await store.get(b.key, { type: "json" });
      if (l && l.status === "new" && !l.remindedAt && Date.now() - new Date(l.at).getTime() > hours * 3600e3) late.push(l);
    }
    if (!late.length) return new Response("none");
    const lines = late.map(l => `${l.name || "No name"}  ${l.phone || l.email || ""}  (${l.kind})`);
    if (SMTP_USER && SMTP_PASS && NOTIFY_TO) {
      const t = nodemailer.createTransport({ service: "gmail", auth: { user: SMTP_USER, pass: SMTP_PASS } });
      await t.sendMail({ from: `"PowerSmart website" <${SMTP_USER}>`, to: NOTIFY_TO, subject: `Still waiting: ${late.length} lead${late.length > 1 ? "s" : ""} not contacted yet`, text: `These people have been waiting more than ${hours} hours:\n\n${lines.join("\n")}\n\nOpen the lead list to update their status.` });
    }
    if (TWILIO_SID && TWILIO_TOKEN && TWILIO_FROM && NOTIFY_SMS) {
      const auth = Buffer.from(TWILIO_SID + ":" + TWILIO_TOKEN).toString("base64");
      for (const to of NOTIFY_SMS.split(",").map(x => x.trim()).filter(Boolean)) {
        await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, { method: "POST", headers: { Authorization: "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ To: to, From: TWILIO_FROM, Body: `PowerSmart: ${late.length} lead(s) still waiting for a call. ${lines[0]}` }).toString() });
      }
    }
    for (const l of late) { l.remindedAt = new Date().toISOString(); await store.setJSON(String(l.id), l); }
    return new Response("reminded " + late.length);
  } catch (e) { console.error("reminder failed", e && e.message); return new Response("failed"); }
};
export const config = { schedule: "0 * * * *" };
