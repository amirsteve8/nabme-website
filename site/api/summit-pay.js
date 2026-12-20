// Summit registration checkout. Rows reach Airtable only after PayPal confirms the payment was captured.
// One person ($100), or a group of 2-25 paid together ($100 each, no discount) where every attendee gets their own row.
// Needs PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET in Vercel (PAYPAL_ENV=sandbox for test mode), plus the Airtable variables.
//   GET  -> { ready, clientId } for the PayPal buttons
//   POST _action=create  -> checks the form, opens a PayPal order for the right number of tickets
//   POST _action=capture -> takes the payment, confirms it, then saves the registration(s)
import { TABLES } from "./_schema.js";
import { saveRecords, deleteRecords, hasRecord } from "./_airtable.js";
import { subscribe } from "./_mailerlite.js";

const TABLE = "Summit Registrations";
const PRICE = 100, CURRENCY = "USD", MARKER = "nabme-summit-2027";
const GROUP_MIN = 2, GROUP_MAX = 25;
const REQUIRED = ["name", "email", "city", "org", "level", "role", "years", "attended_2026", "days", "shirt"];
const GROUP_REQUIRED = ["name", "email", "city", "org"];   // the group contact
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const base = () => process.env.PAYPAL_ENV === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
const ready = () => !!(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET && process.env.AIRTABLE_TOKEN && process.env.AIRTABLE_BASE_ID);
const help = "email bmecsummit@nabme.org";
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const val = (form, key) => form.getAll(key).map((v) => v.toString().trim()).filter(Boolean).join(", ");
const money = (n) => (n * PRICE).toFixed(2);

async function accessToken() {
  const auth = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(`${base()}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${auth}`, "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
  if (!res.ok) throw new Error(`PayPal login failed: ${res.status}`);
  return (await res.json()).access_token;
}

// Group attendees arrive as a1_name, a1_email, a1_days... in the order they were added
function attendees(form) {
  const nums = [...new Set([...form.keys()].map((k) => k.match(/^a(\d+)_name$/)?.[1]).filter(Boolean))].map(Number).sort((a, b) => a - b);
  return nums.map((n) => ({ name: val(form, `a${n}_name`), email: val(form, `a${n}_email`).toLowerCase(), role: val(form, `a${n}_role`),
    days: val(form, `a${n}_days`), shirt: val(form, `a${n}_shirt`), dietary: val(form, `a${n}_dietary`), access: val(form, `a${n}_access`) }));
}

// Returns { error } or { group, people }, where people is how many tickets are being bought
export function readOrder(form) {
  const group = form.get("reg_type") === "group";
  for (const key of group ? GROUP_REQUIRED : REQUIRED) if (!val(form, key)) return { error: "Please complete every required field." };
  if (!emailOk(val(form, "email"))) return { error: "Please enter a valid email address." };
  if (!group) return { group, people: 1 };
  const list = attendees(form);
  if (list.length < GROUP_MIN || list.length > GROUP_MAX) return { error: `A group registration is for ${GROUP_MIN} to ${GROUP_MAX} people.` };
  const seen = new Set();
  for (const [i, a] of list.entries()) {
    if (!a.name || !a.email || !a.role || !a.days || !a.shirt) return { error: `Please complete every required field for attendee ${i + 1}.` };
    if (!emailOk(a.email)) return { error: `Please check the email for attendee ${i + 1}.` };
    if (seen.has(a.email)) return { error: `Each attendee needs their own email address (attendee ${i + 1} repeats one).` };
    seen.add(a.email);
  }
  return { group, people: list.length, list };
}

function paymentFields(form, cap, order, extra) {
  return { "Page": (form.get("_page") || "").toString().slice(0, 200), "Submitted at": new Date().toISOString(), "Status": "Paid",
    "PayPal order ID": order.id, "PayPal capture ID": cap.id, "Amount paid": `$${money(1)} ${cap.amount.currency_code}`, "PayPal payer email": order.payer?.email_address || "", ...extra };
}

export function soloRow(form, cap, order, pay = paymentFields(form, cap, order, { "Registration type": "Individual" })) {
  const fields = { ...pay };
  for (const [key, column] of TABLES[TABLE].fields) {
    const v = val(form, key);
    if (v) fields[column] = v.slice(0, 10000);
  }
  return fields;
}

export function groupRows(form, cap, order, list, pay = null) {
  const contact = `${val(form, "name")} (${val(form, "org")})`;
  const shared = { "Registration type": "Group", "Group contact": contact, "Group contact email": val(form, "email"), "Group size": String(list.length),
    "School or organization": val(form, "org"), "City, State": val(form, "city"), "How they heard": val(form, "heard"), "Photo consent": val(form, "photo_consent") };
  return list.map((a) => {
    const row = (pay ? (x) => ({ ...pay, ...x }) : (x) => paymentFields(form, cap, order, x))({ ...shared, "Name": a.name, "Email": a.email, "Role": a.role, "Days attending": a.days, "T-shirt size": a.shirt,
      "Dietary needs": a.dietary, "Accessibility needs": a.access });
    if (a.email === val(form, "email").toLowerCase() && val(form, "phone")) row["Phone"] = val(form, "phone");
    for (const k of Object.keys(row)) if (row[k] === "") delete row[k];
    return row;
  });
}

async function createOrder(form, people) {
  const token = await accessToken();
  const total = money(people);
  const res = await fetch(`${base()}/v2/checkout/orders`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({
    intent: "CAPTURE",
    purchase_units: [{ custom_id: MARKER, description: `Black Male Educator Capital Summit 2027 registration${people > 1 ? ` (${people} people)` : ""}`,
      amount: { currency_code: CURRENCY, value: total, breakdown: { item_total: { currency_code: CURRENCY, value: total } } },
      items: [{ name: "Capital Summit 2027 registration", quantity: String(people), unit_amount: { currency_code: CURRENCY, value: money(1) }, category: "DIGITAL_GOODS" }] }],
    application_context: { brand_name: "NABME", shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW" },
  }) });
  if (!res.ok) { console.error("PayPal create order failed", res.status, await res.text()); return json({ ok: false, error: "We couldn't start the payment." }, 502); }
  return json({ ok: true, id: (await res.json()).id });
}

async function capture(orderId, token) {
  const call = () => fetch(`${base()}/v2/checkout/orders/${orderId}/capture`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json", "Prefer": "return=representation", "PayPal-Request-Id": `capture-${orderId}` } });
  try { const res = await call(); if (res.status < 500) return res; } catch (err) { console.error("PayPal capture network error", err); }
  return call();   // same request id, so PayPal can't charge twice
}

async function refund(cap, token) {
  const res = await fetch(`${base()}/v2/payments/captures/${cap.id}/refund`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json", "PayPal-Request-Id": `refund-${cap.id}` }, body: "{}" });
  if (!res.ok) console.error("PayPal refund failed", cap.id, res.status, await res.text());
  return res.ok;
}

// Saves every row (10 per request, each batch retried) or none: a partly saved group is removed again
export async function saveAll(rows) {
  const ids = [];
  for (let i = 0; i < rows.length; i += 10) {
    let done = false;
    for (let t = 0; t < 3 && !done; t++) {
      const r = await saveRecords(TABLE, TABLES[TABLE], rows.slice(i, i + 10)).catch(() => ({ ok: false, ids: [] }));
      if (r.ok) { ids.push(...r.ids); done = true; } else await new Promise((ok) => setTimeout(ok, 400 * (t + 1)));
    }
    if (!done) { if (ids.length) await deleteRecords(TABLE, ids).catch(() => {}); return false; }
  }
  return true;
}

async function captureAndSave(form, order) {
  const orderId = (form.get("orderID") || "").toString();
  if (!/^[A-Z0-9]{10,30}$/.test(orderId)) return json({ ok: false, error: "That payment couldn't be found." }, 400);
  const token = await accessToken();
  const res = await capture(orderId, token);
  const paid = await res.json().catch(() => ({}));
  if (!res.ok) {
    const issue = paid.details?.[0]?.issue;
    console.error("PayPal capture failed", orderId, res.status, issue);
    if (issue === "INSTRUMENT_DECLINED") return json({ ok: false, retry: true, error: "That card was declined. Please try another payment method." }, 402);
    return json({ ok: false, error: "The payment didn't go through, and you were not charged." }, 402);
  }
  const unit = paid.purchase_units?.[0], cap = unit?.payments?.captures?.[0];
  if (paid.status !== "COMPLETED" || cap?.status !== "COMPLETED") {
    console.error("PayPal payment not complete", orderId, paid.status, cap?.status);
    return json({ ok: false, error: `PayPal hasn't finished this payment, so your registration isn't complete yet. Please ${help} with reference ${orderId}.` }, 402);
  }
  if (cap.amount?.value !== money(order.people) || cap.amount?.currency_code !== CURRENCY || (cap.custom_id || unit.custom_id) !== MARKER) {
    console.error("PayPal payment does not match the Summit fee", orderId, cap.amount, cap.custom_id, order.people);
    return json({ ok: false, error: `That payment doesn't match the registration fee. Please ${help} with reference ${orderId}.` }, 402);
  }
  if (await hasRecord(TABLE, "PayPal order ID", orderId)) return json({ ok: true });   // a repeat of a payment that's already saved

  const rows = order.group ? groupRows(form, cap, paid, order.list) : [soloRow(form, cap, paid)];
  if (await saveAll(rows)) {
    if (order.group) {
      await subscribe(TABLE, form);   // the group contact
      for (const a of order.list) await subscribe(TABLE, { name: a.name, email: a.email, org: val(form, "org"), city: val(form, "city") });
    } else await subscribe(TABLE, form);
    return json({ ok: true, people: order.people });
  }
  // Paid but couldn't be recorded: give the money back rather than keep a payment with no registration
  console.error("Paid registration could not be saved", orderId, cap.id, order.people);
  const back = await refund(cap, token);
  return json({ ok: false, error: back ? "We couldn't save your registration, so your payment was refunded. Please try again." : `We received your payment but couldn't save your registration. Please ${help} with reference ${cap.id}.` }, 502);
}

export function GET() {
  return json({ ready: ready(), clientId: process.env.PAYPAL_CLIENT_ID || null });
}

export async function POST(request) {
  if (!ready()) return json({ ok: false, error: "Online payment isn't available right now." }, 503);
  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: "Could not read the form." }, 400); }
  if ((form.get("company_website") || "").toString().trim()) return json({ ok: false, error: "Could not read the form." }, 400);   // spam trap
  const order = readOrder(form);
  if (order.error) return json({ ok: false, error: order.error }, 400);
  try {
    const action = form.get("_action");
    if (action === "create") return await createOrder(form, order.people);
    if (action === "capture") return await captureAndSave(form, order);
    return json({ ok: false, error: "Unknown request." }, 400);
  } catch (err) {
    console.error("Summit checkout error", err);
    return json({ ok: false, error: `Something went wrong with the payment. If you were charged, please ${help}.` }, 502);
  }
}
