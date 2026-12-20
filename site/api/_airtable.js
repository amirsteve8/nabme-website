// Saves one row to Airtable. Creates a missing table or missing columns once, then saves again.
import { columns } from "./_schema.js";

export async function saveRecord(tableName, table, fields) {
  const r = await saveRecords(tableName, table, [fields]);
  return { ok: r.ok, id: r.ids[0] };
}

// Saves up to 10 rows in one request (Airtable's limit), with the same table and column setup as saveRecord.
export async function saveRecords(tableName, table, rows) {
  const token = process.env.AIRTABLE_TOKEN, base = process.env.AIRTABLE_BASE_ID;
  const api = `https://api.airtable.com/v0/${base}/${encodeURIComponent(tableName)}`;
  const headers = { Authorization: `Bearer ${token}`, "content-type": "application/json" };
  const save = () => fetch(api, { method: "POST", headers, body: JSON.stringify({ records: rows.map((fields) => ({ fields })), typecast: true }) });
  let res = await save();
  if (res.status === 404 || res.status === 403) {
    // A form added after setup: create its table once, then save again
    const made = await fetch(`https://api.airtable.com/v0/meta/bases/${base}/tables`, { method: "POST", headers, body: JSON.stringify({ name: tableName, fields: columns(table) }) });
    if (made.ok) res = await save();
    else console.error("Could not create table", tableName, made.status, await made.text());
  } else if (res.status === 422) {
    // A question added to an existing form: create the missing columns once, then save again
    const meta = `https://api.airtable.com/v0/meta/bases/${base}/tables`;
    const tables = await fetch(meta, { headers }).then((r) => r.json()).catch(() => ({}));
    const found = tables.tables?.find((t) => t.name === tableName);
    if (found) {
      const have = new Set(found.fields.map((f) => f.name));
      for (const col of columns(table).filter((c) => !have.has(c.name))) {
        const r = await fetch(`${meta}/${found.id}/fields`, { method: "POST", headers, body: JSON.stringify(col) });
        if (!r.ok) console.error("Could not add column", tableName, col.name, r.status, await r.text());
      }
      res = await save();
    }
  }
  if (!res.ok) { console.error("Airtable save failed", res.status, await res.text()); return { ok: false, ids: [] }; }
  return { ok: true, ids: ((await res.json()).records || []).map((r) => r.id) };
}

// Deletes rows by id, 10 per request. Used to undo a partly saved group before refunding it.
export async function deleteRecords(tableName, ids) {
  const token = process.env.AIRTABLE_TOKEN, base = process.env.AIRTABLE_BASE_ID;
  for (let i = 0; i < ids.length; i += 10) {
    const q = ids.slice(i, i + 10).map((id) => "records[]=" + encodeURIComponent(id)).join("&");
    const res = await fetch(`https://api.airtable.com/v0/${base}/${encodeURIComponent(tableName)}?${q}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) console.error("Airtable delete failed", tableName, res.status, await res.text());
  }
}

// True when a row already has this value. A column that doesn't exist yet counts as no match.
// Fetches one row by its record id, or null. Used for group links (record ids are long and random, so they work as the link code).
export async function getRecord(tableName, id) {
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) return null;
  const token = process.env.AIRTABLE_TOKEN, base = process.env.AIRTABLE_BASE_ID;
  const res = await fetch(`https://api.airtable.com/v0/${base}/${encodeURIComponent(tableName)}/${id}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  return (await res.json()).fields || {};
}

// Counts rows where a column equals a value (paged, 100 at a time). Returns null if Airtable can't be read.
export async function countRecords(tableName, column, value) {
  const token = process.env.AIRTABLE_TOKEN, base = process.env.AIRTABLE_BASE_ID;
  let n = 0, offset = "";
  do {
    const q = new URLSearchParams({ filterByFormula: `{${column}}='${value}'`, pageSize: "100", "fields[]": column });
    if (offset) q.set("offset", offset);
    const res = await fetch(`https://api.airtable.com/v0/${base}/${encodeURIComponent(tableName)}?${q}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 422) return 0;   // the column doesn't exist yet, so nothing has used a link
    if (!res.ok) return null;
    const data = await res.json();
    n += (data.records || []).length;
    offset = data.offset || "";
  } while (offset);
  return n;
}

export async function hasRecord(tableName, column, value) {
  const token = process.env.AIRTABLE_TOKEN, base = process.env.AIRTABLE_BASE_ID;
  const q = new URLSearchParams({ filterByFormula: `{${column}}='${value}'`, maxRecords: "1" });
  const res = await fetch(`https://api.airtable.com/v0/${base}/${encodeURIComponent(tableName)}?${q}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return false;
  return ((await res.json()).records || []).length > 0;
}
