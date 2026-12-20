// Registration details for people whose Summit fee was already paid outside the website checkout
// (an earlier payment link, a check, an invoice, or a group payment where someone's details never came through).
// Same form as /summit/register, no payment step. Every row is saved with Status "Verify payment" so NABME
// can match it to the payment before marking it Paid.
import { saveAll, readOrder, soloRow, groupRows, val } from "./summit-pay.js";
import { subscribe } from "./_mailerlite.js";

const TABLE = "Summit Registrations";
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export async function POST(request) {
  if (!process.env.AIRTABLE_TOKEN || !process.env.AIRTABLE_BASE_ID) return json({ ok: false, error: "This form isn't available right now." }, 503);
  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: "Could not read the form." }, 400); }
  if ((form.get("company_website") || "").toString().trim()) return json({ ok: false, error: "Could not read the form." }, 400);   // spam trap
  const order = readOrder(form);
  if (order.error) return json({ ok: false, error: order.error }, 400);
  if (!val(form, "paid_by")) return json({ ok: false, error: "Please tell us who paid for this registration." }, 400);

  const pay = { "Page": (form.get("_page") || "").toString().slice(0, 200), "Submitted at": new Date().toISOString(), "Status": "Verify payment",
    "Paid by": val(form, "paid_by").slice(0, 300), "Payment details": val(form, "pay_ref").slice(0, 2000) };
  if (!pay["Payment details"]) delete pay["Payment details"];
  const rows = order.group ? groupRows(form, null, null, order.list, { ...pay }) : [soloRow(form, null, null, { ...pay, "Registration type": "Individual" })];
  try {
    if (!(await saveAll(rows))) return json({ ok: false, error: "We couldn't save your registration. Please try again." }, 502);
  } catch (err) {
    console.error("Already-paid registration error", err);
    return json({ ok: false, error: "We couldn't save your registration. Please try again." }, 502);
  }
  if (order.group) {
    await subscribe(TABLE, form);
    for (const a of order.list) await subscribe(TABLE, { name: a.name, email: a.email, org: val(form, "org"), city: val(form, "city") });
  } else await subscribe(TABLE, form);
  return json({ ok: true, people: order.people });
}
