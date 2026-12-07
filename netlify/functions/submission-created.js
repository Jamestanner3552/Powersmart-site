// Branded form emails for this site. Netlify runs this automatically after every form submission.
//   - sends a designed alert to the business with call / email buttons
//   - sends the customer a confirmation (only when they left an email address)
//
// Needs these environment variables in Netlify (Site configuration > Environment variables):
//   SMTP_USER  the Gmail address that sends the mail
//   SMTP_PASS  a Gmail "app password" (not the normal password)
//   NOTIFY_TO  where new requests go (comma separated for more than one)
// If any are missing this does nothing, and Netlify's plain notification still works.

const nodemailer = require("nodemailer");

const SITE = {
  "leads": true,
  "outer": "#e6e8f2",
  "rule": "#e2e4ee",
  "soft": "#6a6e8e",
  "body": "#4a4f72",
  "footBg": "#232a78",
  "footInk": "#c1c7ee",
  "logoH": 64,
  "name": "PowerSmart Electric",
  "short": "PowerSmart",
  "tagline": "CA Lic. #1004991",
  "phone": "805-676-0559",
  "phoneLabel": "(805) 676-0559",
  "email": "",
  "navy": "#232a78",
  "accent": "#b3261e",
  "accentInk": "#ffffff",
  "kicker": "#b3261e",
  "headerBg": "#ffffff",
  "headerInk": "#232a78",
  "logo": "/email-logo.png",
  "labels": {
    "type": "Work needed",
    "city": "City",
    "message": "Message",
    "years": "Years of experience",
    "certifications": "Certifications",
    "resume": "Resume",
    "job": "Interested in",
    "detail": "Details"
  },
  "forms": {
    "*": {
      "title": "New estimate request",
      "headline": "type",
      "place": "city",
      "order": [
        "type",
        "city",
        "message",
        "detail"
      ],
      "confirm": null
    },
    "application": {
      "title": "New job application",
      "headline": "years",
      "place": "",
      "order": [
        "years",
        "certifications",
        "message",
        "resume"
      ],
      "labels": {
        "years": "Years of experience"
      },
      "youLabels": {},
      "confirm": {
        "subject": "We got your application",
        "headline": "thanks for applying.",
        "lead": "Your application is in and goes straight to the owner.",
        "steps": [
          [
            "We review it",
            "Your application goes straight to the owner."
          ],
          [
            "We follow up",
            "If it looks like a fit, we'll call or email you."
          ]
        ],
        "urgent": "Questions? Call (805) 676-0559."
      }
    },
    "assistant-lead": {
      "title": "New chat lead",
      "headline": "job",
      "place": "city",
      "order": [
        "job",
        "city",
        "detail"
      ],
      "confirm": null
    }
  }
};

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const human = k => k.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase());
const SKIP = new Set(["form-name", "company_url", "company", "bot-field", "subject", "ip", "user_agent", "referrer", "reference"]);
const digits = p => String(p || "").replace(/\D/g, "");
const isMail = v => /^\S+@\S+\.\S+$/.test(String(v || "").trim());
const pretty = p => { const n = digits(p).replace(/^1(?=\d{10}$)/, ""); return n.length === 10 ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}` : String(p); };
const tel = p => "tel:+" + digits(p).replace(/^1?(?=\d{10}$)/, "1");
const firstName = n => String(n || "").trim().split(/\s+/)[0];

function formCfg(d) { return Object.assign({}, SITE.forms["*"], SITE.forms[d["form-name"]] || {}); }

// pulls the person's details out of the submission. A field may hold a phone or an email.
function who(d, f) {
  const name = d[f.name || "name"] || "";
  let phone = d[f.phone || "phone"] || "", mail = d[f.email || "email"] || "";
  if (isMail(phone) && !mail) { mail = phone; phone = ""; }
  if (digits(phone).length < 7) { if (!mail && isMail(phone)) mail = phone; phone = digits(phone).length >= 7 ? phone : ""; }
  return { name, phone, mail: isMail(mail) ? mail.trim() : "", head: String(d[f.headline] || "").trim(), place: String(d[f.place] || "").trim() };
}

function fileLinks(v) {
  return (Array.isArray(v) ? v : [v]).filter(x => x && typeof x === "object" && (x.url || x.filename)).map(x => ({ name: x.filename || "file", url: x.url }));
}

function rows(d, f, mine) {
  const used = new Set([f.name || "name", f.phone || "phone", f.email || "email"]);
  const keys = Object.keys(d).filter(k => !SKIP.has(k) && !used.has(k) && d[k] !== "" && d[k] != null);
  const order = f.order || [];
  keys.sort((a, b) => { const x = order.indexOf(a), y = order.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); });
  return keys.map(k => {
    const label = (mine && f.youLabels && f.youLabels[k]) || (f.labels && f.labels[k]) || SITE.labels[k] || human(k);
    const v = d[k]; let html;
    if (typeof v === "object") {
      const files = fileLinks(v); if (!files.length) return "";
      html = files.map(x => x.url ? `<a href="${esc(x.url)}" style="color:${SITE.navy};font-weight:600">${esc(x.name)}</a>` : esc(x.name)).join("<br>");
    } else html = esc(v).replace(/\n/g, "<br>");
    return `<tr><td style="padding:14px 0;border-top:1px solid ${SITE.rule};vertical-align:top;width:34%;font:600 13px/1.4 Arial,sans-serif;color:${SITE.soft}">${esc(label)}</td><td style="padding:14px 0;border-top:1px solid ${SITE.rule};font:16px/1.5 Arial,sans-serif;color:${SITE.navy}">${html}</td></tr>`;
  }).join("");
}

function shell(base, preheader, inner) {
  const logo = base && SITE.logo ? `<img src="${base}${SITE.logo}" alt="${esc(SITE.name)}" height="${SITE.logoH}" style="display:block;height:${SITE.logoH}px;width:auto;border:0">` : `<b style="font:800 20px Arial,sans-serif;color:${SITE.headerInk}">${esc(SITE.name)}</b>`;
  return `<!doctype html><html><body style="margin:0;padding:0;background:${SITE.outer}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SITE.outer}"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:${SITE.headerBg};padding:22px 28px;border-bottom:5px solid ${SITE.accent}">${logo}</td></tr>
${inner}
<tr><td style="background:${SITE.footBg};padding:22px 28px;font:13px/1.6 Arial,sans-serif;color:${SITE.footInk}">${esc(SITE.name)}${SITE.tagline ? " &middot; " + esc(SITE.tagline) : ""}<br>${SITE.phone ? `<a href="${tel(SITE.phone)}" style="color:#ffffff">${esc(SITE.phoneLabel || pretty(SITE.phone))}</a>${SITE.email ? " &middot; " : ""}` : ""}${SITE.email ? `<a href="mailto:${SITE.email}" style="color:#ffffff">${SITE.email}</a>` : ""}</td></tr>
</table></td></tr></table></body></html>`;
}

const btn = (href, text, primary) => `<a href="${href}" style="display:inline-block;margin:0 10px 10px 0;padding:14px 26px;border-radius:999px;font:700 15px Arial,sans-serif;text-decoration:none;${primary ? `background:${SITE.accent};color:${SITE.accentInk}` : `background:${SITE.navy};color:#ffffff`}">${text}</a>`;

function ownerEmail(d, base, when) {
  const f = formCfg(d), w = who(d, f);
  const nm = w.name || "New request", fn = firstName(w.name) || "them";
  const buttons = [w.phone ? btn(tel(w.phone), "Call " + esc(fn), true) : "", w.mail ? btn("mailto:" + esc(w.mail) + "?subject=" + encodeURIComponent("Your request to " + SITE.name), "Email back", false) : ""].join("");
  const ref = d.reference ? ` &middot; Ref ${esc(d.reference)}` : "";
  const inner = `<tr><td style="padding:34px 28px 8px">
<div style="font:700 13px Arial,sans-serif;color:${SITE.kicker}">${esc(f.title)}</div>
<h1 style="margin:8px 0 6px;font:800 30px/1.1 Arial,sans-serif;color:${SITE.navy}">${esc(nm)}${w.head ? " &middot; " + esc(w.head) : ""}</h1>
<div style="font:15px/1.5 Arial,sans-serif;color:${SITE.soft}">${w.place ? esc(w.place) + " &middot; " : ""}${esc(when)}${ref}</div></td></tr>
<tr><td style="padding:18px 28px 6px">${buttons}</td></tr>
<tr><td style="padding:6px 28px 30px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="padding:14px 0;border-top:1px solid ${SITE.rule};width:34%;font:600 13px Arial,sans-serif;color:${SITE.soft}">Phone</td><td style="padding:14px 0;border-top:1px solid ${SITE.rule};font:600 16px Arial,sans-serif">${w.phone ? `<a href="${tel(w.phone)}" style="color:${SITE.navy}">${esc(pretty(w.phone))}</a>` : "Not given"}</td></tr>
<tr><td style="padding:14px 0;border-top:1px solid ${SITE.rule};width:34%;font:600 13px Arial,sans-serif;color:${SITE.soft}">Email</td><td style="padding:14px 0;border-top:1px solid ${SITE.rule};font:16px Arial,sans-serif">${w.mail ? `<a href="mailto:${esc(w.mail)}" style="color:${SITE.navy}">${esc(w.mail)}</a>` : "Not given"}</td></tr>
${rows(d, f)}</table>
<p style="margin:18px 0 0;font:13px/1.5 Arial,sans-serif;color:${SITE.soft}">${w.mail ? `Reply to this email to write to ${esc(fn)} directly.` : `${esc(fn)} didn't leave an email, so call them.`}</p></td></tr>`;
  return shell(base, `${nm} ${w.phone ? "· " + pretty(w.phone) : ""} ${w.head ? "· " + w.head : ""}`, inner);
}

function customerEmail(d, base) {
  const f = formCfg(d), c = f.confirm, w = who(d, f), first = firstName(w.name);
  const steps = c.steps.map((s, i) => `<tr><td style="padding:0 16px 18px 0;vertical-align:top;width:34px"><div style="width:30px;height:30px;border-radius:50%;background:${SITE.accent};color:${SITE.accentInk};font:800 14px/30px Arial,sans-serif;text-align:center">${i + 1}</div></td><td style="padding:0 0 18px;vertical-align:top"><div style="font:700 16px Arial,sans-serif;color:${SITE.navy}">${esc(s[0])}</div><div style="font:15px/1.5 Arial,sans-serif;color:${SITE.body}">${esc(s[1])}</div></td></tr>`).join("");
  const mine = rows(d, f, true);
  const ref = d.reference ? `<p style="margin:14px 0 0;font:700 15px Arial,sans-serif;color:${SITE.navy}">Your reference number: ${esc(d.reference)}</p>` : "";
  const inner = `<tr><td style="padding:34px 28px 10px">
<h1 style="margin:0 0 12px;font:800 30px/1.1 Arial,sans-serif;color:${SITE.navy}">${first ? esc(first) + ", " + esc(c.headline) : esc(c.headline[0].toUpperCase() + c.headline.slice(1))}</h1>
<p style="margin:0;font:16px/1.6 Arial,sans-serif;color:${SITE.body}">${esc(c.lead)}</p>${ref}</td></tr>
<tr><td style="padding:18px 28px 0"><div style="font:700 13px Arial,sans-serif;color:${SITE.kicker};margin-bottom:14px">What happens next</div><table role="presentation" cellpadding="0" cellspacing="0">${steps}</table></td></tr>
${SITE.phone ? `<tr><td style="padding:0 28px 8px">${btn(tel(SITE.phone), "Call " + esc(SITE.phoneLabel || pretty(SITE.phone)), true)}</td></tr>` : ""}
<tr><td style="padding:4px 28px 8px;font:14px/1.5 Arial,sans-serif;color:${SITE.body}">${esc(c.urgent)}</td></tr>
${mine ? `<tr><td style="padding:14px 28px 30px"><div style="font:700 13px Arial,sans-serif;color:${SITE.soft};margin-bottom:2px">What you sent us</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${mine}</table></td></tr>` : ""}`;
  return shell(base, c.lead, inner);
}

async function saveLead(event, d, f, w, payload) {
  try {
    const { connectLambda, getStore } = require("@netlify/blobs");
    connectLambda(event);
    const store = getStore("leads");
    const id = String(payload.id || Date.now());
    const fields = {};
    Object.keys(d).filter(k => !SKIP.has(k) && typeof d[k] !== "object" && d[k] !== "").forEach(k => { fields[(f.labels && f.labels[k]) || SITE.labels[k] || human(k)] = d[k]; });
    await store.setJSON(id, { id, at: payload.created_at || new Date().toISOString(), kind: f.title, name: w.name || "", phone: d.phone || "", email: w.mail || "", fields, status: "new", note: "" });
  } catch (e) { console.error("lead save failed", e && e.message); }
}
async function textOwner(d, f, w) {
  try {
    const { TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM, NOTIFY_SMS } = process.env;
    if (!TWILIO_SID || !TWILIO_TOKEN || !TWILIO_FROM || !NOTIFY_SMS) return;
    const body = [f.title, w.name || "New request", d.phone || w.mail || "", w.head || ""].filter(Boolean).join(" | ");
    const auth = Buffer.from(TWILIO_SID + ":" + TWILIO_TOKEN).toString("base64");
    for (const to of NOTIFY_SMS.split(",").map(x => x.trim()).filter(Boolean)) {
      await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
        method: "POST", headers: { Authorization: "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ To: to, From: TWILIO_FROM, Body: SITE.short + ": " + body }).toString()
      });
    }
  } catch (e) { console.error("sms failed", e && e.message); }
}

exports.handler = async event => {
  try {
    const { payload } = JSON.parse(event.body || "{}");
    if (!payload || !payload.data) return { statusCode: 200, body: "no data" };
    const d = Object.assign({ "form-name": payload.form_name }, payload.data);
    if (d.company_url || d.company) return { statusCode: 200, body: "spam" };
    if (SITE.leads) { const f0 = formCfg(d); await saveLead(event, d, f0, who(d, f0), payload); await textOwner(d, f0, who(d, f0)); }
    const { SMTP_USER, SMTP_PASS, NOTIFY_TO } = process.env;
    if (!SMTP_USER || !SMTP_PASS || !NOTIFY_TO) return { statusCode: 200, body: "email not configured" };
    const f = formCfg(d), w = who(d, f);
    const base = (process.env.SITE_URL || process.env.URL || "").replace(/\/$/, "");
    const when = new Date(payload.created_at || Date.now()).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }) + " PT";
    const t = nodemailer.createTransport({ service: "gmail", auth: { user: String(SMTP_USER).trim(), pass: String(SMTP_PASS).replace(/\s+/g, "") } });
    const subj = [f.title + ":", w.name || "New request", w.head ? "(" + w.head + ")" : ""].join(" ").trim();
    await t.sendMail({
      from: `"${SITE.short} website" <${SMTP_USER}>`, to: NOTIFY_TO,
      replyTo: w.mail ? `"${w.name || w.mail}" <${w.mail}>` : undefined,
      subject: subj,
      text: subj + "\n\n" + Object.keys(d).filter(k => !SKIP.has(k) && typeof d[k] !== "object" && d[k] !== "").map(k => `${(f.labels && f.labels[k]) || SITE.labels[k] || human(k)}: ${d[k]}`).join("\n"),
      html: ownerEmail(d, base, when)
    });
    if (w.mail && f.confirm) {
      await t.sendMail({
        from: `"${SITE.name}" <${SMTP_USER}>`, to: w.mail, replyTo: SITE.email || undefined,
        subject: `${f.confirm.subject}, ${SITE.name}`,
        text: `${f.confirm.lead}\n\n${f.confirm.urgent}`,
        html: customerEmail(d, base)
      });
    }
    return { statusCode: 200, body: "sent" };
  } catch (e) {
    console.error("email failed", e && e.message);
    return { statusCode: 200, body: "email failed" };
  }
};
module.exports.__render = { ownerEmail, customerEmail };
