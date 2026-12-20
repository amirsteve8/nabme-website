// Registration details for people whose Summit fee was already paid outside the website checkout
// (an earlier payment link, a check, an invoice, or a group payment where someone's details never came through).
// Same form as /summit/register, no payment step. Every row is saved with Status "Verify payment" so NABME
// can match it to the payment before marking it Paid.
import { saveAll, readOrder, soloRow, groupRows, val } from "./summit-pay.js";
import { subscribe } from "./_mailerlite.js";
import { getRecord, countRecords } from "./_airtable.js";

const TABLE = "Summit Registrations";
const LINKS = "Group Links";   // one row per group: Group name + Seats paid. The row's record id is the ?g= code in its link.
const help = "Please email bmecsummit@nabme.org.";
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// Looks up a group link: { name, seats, used, left } or { error }
async function seatsFor(code) {
  const row = await getRecord(LINKS, code);
  if (!row) return { error: `This group link isn't valid. ${help}` };
  const seats = Math.floor(Number(row["Seats paid"]) || 0);
  const used = await countRecords(TABLE, "Group link", code);
  if (used === null) return { error: "We couldn't check your group's seats. Please try again in a minute." };
  return { name: (row["Group name"] || "").toString().trim(), seats, used, left: Math.max(0, seats - used) };
}

// GET ?g=recXXXX -> how many seats the group has left, for the page to show before anyone fills it out
export async function GET(request) {
  const code = new URL(request.url).searchParams.get("g") || "";
  if (!process.env.AIRTABLE_TOKEN || !process.env.AIRTABLE_BASE_ID) return json({ ok: false, error: "This form isn't available right now." }, 503);
  const s = await seatsFor(code);
  if (s.error) return json({ ok: false, error: s.error }, 404);
  return json({ ok: true, name: s.name, seats: s.seats, used: s.used, left: s.left });
}

export async function POST(request) {
  if (!process.env.AIRTABLE_TOKEN || !process.env.AIRTABLE_BASE_ID) return json({ ok: false, error: "This form isn't available right now." }, 503);
  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: "Could not read the form." }, 400); }
  if ((form.get("company_website") || "").toString().trim()) return json({ ok: false, error: "Could not read the form." }, 400);   // spam trap
  const order = readOrder(form);
  if (order.error) return json({ ok: false, error: order.error }, 400);
  if (!val(form, "paid_by")) return json({ ok: false, error: "Please tell us who paid for this registration." }, 400);

  // Without a group link only one person can register. With one, never more people than the seats left on it.
  const code = val(form, "g");
  let seats = null;
  if (code) {
    seats = await seatsFor(code);
    if (seats.error) return json({ ok: false, error: seats.error }, 400);
    if (order.people > seats.left) return json({ ok: false, error: seats.left === 0
      ? `All ${seats.seats} seats paid for by ${seats.name || "your group"} are already registered. ${help}`
      : `Your group has ${seats.left} of ${seats.seats} paid seats left, so you can register up to ${seats.left} ${seats.left === 1 ? "person" : "people"}. ${help}` }, 400);
  } else if (order.group) return json({ ok: false, error: `Group registrations need the link NABME sent your group. ${help}` }, 400);

  const pay = { "Page": (form.get("_page") || "").toString().slice(0, 200), "Submitted at": new Date().toISOString(), "Status": "Verify payment",
    "Paid by": val(form, "paid_by").slice(0, 300), "Payment details": val(form, "pay_ref").slice(0, 2000) };
  if (!pay["Payment details"]) delete pay["Payment details"];
  if (code) { pay["Group link"] = code; if (seats.name) pay["Paid by"] = seats.name; }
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
