(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const root = document.documentElement;
  const reduceMQ = matchMedia("(prefers-reduced-motion: reduce)");
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };
  const motionOff = () => reduceMQ.matches || root.classList.contains("motion-off");
  if (store.get("nabme-motion") === "off") root.classList.add("motion-off");

  // ---------- Header shadow (rAF-throttled) ----------
  const header = $(".header");
  let ticking = false;
  addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { header && header.classList.toggle("is-scrolled", scrollY > 40); ticking = false; });
  }, { passive: true });

  // ---------- Desktop dropdowns (hover via CSS; click + keyboard here) ----------
  const items = $$(".nav__item");
  const closeAll = (except) => items.forEach((it) => {
    if (it === except) return;
    it.classList.remove("is-open");
    const b = $(".nav__top", it); b && b.setAttribute("aria-expanded", "false");
  });
  items.forEach((it) => {
    const btn = $("button.nav__top", it);
    if (!btn) return;
    btn.addEventListener("click", () => {
      const open = !it.classList.contains("is-open");
      closeAll(it);
      it.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
    });
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".nav__item")) closeAll(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = items.find((i) => i.classList.contains("is-open"));
    if (open) { closeAll(); $(".nav__top", open).focus(); }
    closeMenu(true);
  });

  // ---------- Mobile menu ----------
  const burger = $(".burger");
  const mnav = $(".mnav");
  function closeMenu(focus) {
    if (!document.body.classList.contains("menu-open")) return;
    document.body.classList.remove("menu-open");
    burger.setAttribute("aria-expanded", "false");
    burger.setAttribute("aria-label", "Open menu");
    mnav.setAttribute("aria-hidden", "true");
    mnav.inert = true;
    if (focus) burger.focus();
  }
  if (burger && mnav) {
    mnav.inert = true;
    burger.addEventListener("click", () => {
      if (document.body.classList.contains("menu-open")) return closeMenu(true);
      document.body.classList.add("menu-open");
      burger.setAttribute("aria-expanded", "true");
      burger.setAttribute("aria-label", "Close menu");
      mnav.setAttribute("aria-hidden", "false");
      mnav.inert = false;
      setTimeout(() => { const f = $("summary, a", mnav); f && f.focus(); }, 50);
    });
    matchMedia("(min-width: 1181px)").addEventListener("change", (m) => m.matches && closeMenu(false));
  }

  // ---------- Count-up numbers (once, when seen) ----------
  const fmt = (n, dec) => n.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const counters = $$("[data-count]");
  const runCount = (el) => {
    const end = parseFloat(el.dataset.count), dec = parseInt(el.dataset.dec || "0", 10);
    const pre = el.dataset.prefix || "", suf = el.dataset.suffix || "";
    const plain = el.dataset.plain === "true"; // years: no thousands separator
    const show = (v) => { el.textContent = pre + (plain ? v.toFixed(dec) : fmt(v, dec)) + suf; };
    if (motionOff()) return show(end);
    const start = parseFloat(el.dataset.from || "0"), dur = 1400, t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4);
      show(start + (end - start) * e);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  if (counters.length) {
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { runCount(en.target); io.unobserve(en.target); }
    }), { threshold: 0.5 });
    counters.forEach((c) => io.observe(c));
  }

  // ---------- Countdown to the Summit ----------
  $$("[data-countdown]").forEach((el) => {
    const target = new Date(el.dataset.countdown).getTime();
    const parts = { d: $("[data-d]", el), h: $("[data-h]", el), m: $("[data-m]", el), s: $("[data-s]", el) };
    const tick = () => {
      let diff = Math.max(0, target - Date.now());
      const d = Math.floor(diff / 864e5); diff -= d * 864e5;
      const h = Math.floor(diff / 36e5); diff -= h * 36e5;
      const m = Math.floor(diff / 6e4); diff -= m * 6e4;
      const s = Math.floor(diff / 1e3);
      parts.d.textContent = d; parts.h.textContent = String(h).padStart(2, "0");
      parts.m.textContent = String(m).padStart(2, "0"); parts.s.textContent = String(s).padStart(2, "0");
    };
    tick();
    setInterval(() => { if (!document.hidden) tick(); }, 1000);
  });

  // ---------- Quote carousel ----------
  $$("[data-carousel]").forEach((car) => {
    const slides = $$(".qslide", car), dots = $(".qdots", car);
    let i = 0, timer = 0, hovering = false, visible = false;
    const go = (n) => {
      i = (n + slides.length) % slides.length;
      slides.forEach((s, k) => { s.classList.toggle("is-active", k === i); s.setAttribute("aria-hidden", String(k !== i)); s.inert = k !== i; });
      $$("button", dots).forEach((b, k) => b.setAttribute("aria-current", String(k === i)));
    };
    slides.forEach((_, k) => {
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("aria-label", `Show quote ${k + 1} of ${slides.length}`);
      b.addEventListener("click", () => { go(k); restart(); });
      dots.appendChild(b);
    });
    $("[data-prev]", car).addEventListener("click", () => { go(i - 1); restart(); });
    $("[data-next]", car).addEventListener("click", () => { go(i + 1); restart(); });
    const restart = () => {
      clearInterval(timer);
      if (motionOff() || hovering || !visible) return;
      timer = setInterval(() => { if (!document.hidden) go(i + 1); }, 7000);
    };
    car.addEventListener("pointerenter", () => { hovering = true; restart(); });
    car.addEventListener("pointerleave", () => { hovering = false; restart(); });
    car.addEventListener("focusin", () => { hovering = true; restart(); });
    car.addEventListener("focusout", () => { hovering = false; restart(); });
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; restart(); }).observe(car);
    go(0);
  });

  // ---------- Hero video: muted loop that alternates clips, pausable ----------
  const vid = $(".vhero video");
  const vbtn = $("[data-video-toggle]");
  if (vid) {
    const clips = (vid.dataset.clips || "").split(",").map((s) => s.trim()).filter(Boolean);
    let clip = 0, userPaused = false, onScreen = true;
    const setIcon = () => {
      if (!vbtn) return;
      const playing = !vid.paused;
      vbtn.setAttribute("aria-label", playing ? "Pause background video" : "Play background video");
      vbtn.innerHTML = playing ? '<i class="ph ph-pause"></i>' : '<i class="ph ph-play"></i>';
    };
    const load = (n) => { vid.src = clips[n]; vid.load(); };
    const sync = () => {
      if (userPaused || motionOff() || !onScreen || document.hidden) vid.pause();
      else vid.play().catch(() => {});
      setIcon();
    };
    vid.addEventListener("canplay", () => { vid.classList.add("is-ready"); sync(); });
    vid.addEventListener("ended", () => { clip = (clip + 1) % clips.length; load(clip); });
    vid.addEventListener("error", () => { // clip missing: try the next one, otherwise keep the poster photo
      if (clips.length > 1 && clip < clips.length - 1) { clip++; load(clip); }
      else if (vbtn) vbtn.hidden = true;
    });
    vid.addEventListener("play", setIcon); vid.addEventListener("pause", setIcon);
    if (clips.length) load(0);
    vbtn && vbtn.addEventListener("click", () => { userPaused = !vid.paused; sync(); if (!userPaused) vid.play().catch(() => {}); });
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); }).observe(vid);
    document.addEventListener("visibilitychange", sync);
    new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["class"] });
  }

  // ---------- Full film dialog ----------
  const film = $("#film");
  if (film) {
    const frame = $("iframe", film);
    $$("[data-film]").forEach((b) => b.addEventListener("click", () => { frame.src = frame.dataset.src; film.showModal(); }));
    film.addEventListener("close", () => { frame.src = "about:blank"; });
    $$("[data-close]", film).forEach((b) => b.addEventListener("click", () => film.close()));
    film.addEventListener("click", (e) => { if (e.target === film) film.close(); });
  }

  // ---------- Forms (front end only until connected to NABME's email tool / CRM) ----------
  const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
  const words = (t) => (t.trim().match(/\S+/g) || []).length;
  $$("textarea[data-max-words]").forEach((ta) => { // live word counter under the box
    const out = document.createElement("span");
    out.className = "word-count"; out.setAttribute("aria-live", "polite");
    ta.insertAdjacentElement("afterend", out);
    const upd = () => { const n = words(ta.value), max = +ta.dataset.maxWords, min = +(ta.dataset.minWords || 0); out.textContent = `${n} / ${min ? min + "–" : ""}${max} words`; out.classList.toggle("is-over", n > max); };
    ta.addEventListener("input", upd); upd();
  });
  const validateField = (field) => {
    if (field.hasAttribute("data-required-group")) { // a set of checkboxes where at least one must be ticked
      const ok = $$("input[type=checkbox], input[type=radio]", field).some((b) => b.checked);
      field.classList.toggle("is-invalid", !ok);
      return ok;
    }
    const input = $("input, select, textarea", field);
    if (!input) return true;
    if (input.dataset.maxWords) { // word-limited answers (proposal bio, session description)
      const n = words(input.value), max = +input.dataset.maxWords, min = +(input.dataset.minWords || 0);
      const ok = n > 0 && n <= max && n >= min;
      const err = $(".err", field);
      if (err) err.textContent = !n ? "This field is required." : n > max ? `Please keep this to ${max} words (now ${n}).` : `Please write at least ${min} words (now ${n}).`;
      field.classList.toggle("is-invalid", !ok);
      input.setAttribute("aria-invalid", String(!ok));
      return ok;
    }
    let ok = true;
    if (input.type === "checkbox") ok = !input.required || input.checked;
    else if (input.required && !input.value.trim()) ok = false;
    else if (input.type === "email" && input.value.trim() && !emailOk(input.value)) ok = false;
    else if (input.type === "url" && input.value.trim() && !/^https?:\/\/\S+\.\S+/.test(input.value.trim())) ok = false;
    field.classList.toggle("is-invalid", !ok);
    input.setAttribute("aria-invalid", String(!ok));
    return ok;
  };
  const validateScope = (scope) => {
    const fields = $$(".field", scope).filter((f) => !f.closest("[hidden]"));
    const bad = fields.filter((f) => !validateField(f));
    if (bad.length) { const inp = $("input, select, textarea", bad[0]); inp && inp.focus(); }
    return !bad.length;
  };
  $$(".field input, .field select, .field textarea").forEach((inp) => {
    inp.addEventListener("input", () => { const f = inp.closest(".field"); f.classList.contains("is-invalid") && validateField(f); });
    inp.addEventListener("blur", () => { const f = inp.closest(".field"); inp.value && validateField(f); });
  });

  // Multi-step forms
  $$("[data-steps]").forEach((wrap) => {
    const form = $("form", wrap), panels = $$(".step-panel", wrap), bar = $(".progress i", wrap);
    const label = $("[data-step-label]", wrap), count = $("[data-step-count]", wrap);
    const key = wrap.dataset.save ? "nabme-form-" + wrap.dataset.save : null;
    let i = 0;
    const show = (n) => {
      i = n;
      panels.forEach((p, k) => { p.hidden = k !== i; });
      if (bar) bar.style.setProperty("--p", ((i + 1) / panels.length) * 100 + "%");
      if (label) label.textContent = panels[i].dataset.title || "";
      if (count) count.textContent = `Step ${i + 1} of ${panels.length}`;
      const first = $("input, select, textarea", panels[i]);
      if (n > 0 && first) first.focus({ preventScroll: true });
      wrap.scrollIntoView({ block: "start", behavior: motionOff() ? "auto" : "smooth" });
    };
    if (key) { // restore saved progress
      try { const saved = JSON.parse(store.get(key) || "{}"); Object.entries(saved).forEach(([name, val]) => {
        $$(`[name="${CSS.escape(name)}"]`, form).forEach((el) => { if (el.type === "checkbox" || el.type === "radio") el.checked = [].concat(val).includes(el.value); else if (el.type !== "file") el.value = val; });
      }); } catch {}
      form.addEventListener("input", () => {
        const data = {};
        new FormData(form).forEach((v, k) => { if (v instanceof File) return; data[k] = data[k] ? [].concat(data[k], v) : v; });
        store.set(key, JSON.stringify(data));
      });
    }
    $$("[data-next]", wrap).forEach((b) => b.addEventListener("click", () => { if (validateScope(panels[i])) show(Math.min(i + 1, panels.length - 1)); }));
    $$("[data-back]", wrap).forEach((b) => b.addEventListener("click", () => show(Math.max(i - 1, 0))));
    show(0);
  });

  // Sliding photo strips: only run while on screen
  $$("[data-strip]").forEach((el) => {
    new IntersectionObserver(([e]) => el.classList.toggle("is-paused", !e.isIntersecting)).observe(el);
  });

  // "Other" role: reveal a text box to type it in
  $$("select[data-other]").forEach((sel) => {
    const box = $(`[data-other-for="${sel.id}"]`), inp = box && $("input", box);
    if (!box) return;
    const sync = () => { const on = sel.value === "Other"; box.hidden = !on; inp.required = on && sel.required; if (!on) box.classList.remove("is-invalid"); };
    sel.addEventListener("change", () => { sync(); if (!box.hidden) inp.focus(); });
    sync();
  });

  // Sends a form to /api/submit, which saves it in NABME's Airtable base.
  // Until Airtable is connected the server answers 503 "not configured", and the form shows success as before.
  const sendForm = async (form, table, extra = {}) => {
    const data = new FormData(form);
    data.set("_table", table);
    data.set("_page", location.pathname);
    Object.entries(extra).forEach(([k, v]) => data.set(k, v));
    try {
      const res = await fetch(form.dataset.endpoint || "/api/submit", { method: "POST", body: data });
      if (res.ok) return { ok: true };
      const body = await res.json().catch(() => ({}));
      if (res.status === 503 && body.configured === false) return { ok: true, preview: true };
      return { ok: false, error: body.error };
    } catch { return { ok: false }; }
  };
  const addTrap = (form) => { // hidden field people never see; bots fill it in
    const trap = document.createElement("input");
    Object.assign(trap, { type: "text", name: "company_website", tabIndex: -1, autocomplete: "off" });
    trap.setAttribute("aria-hidden", "true");
    trap.style.cssText = "position:absolute;left:-9999px;width:1px;height:1px;opacity:0";
    form.appendChild(trap);
  };
  const tooBig = (form) => $$('input[type="file"][data-max-mb]', form).find((inp) => inp.files[0] && inp.files[0].size > inp.dataset.maxMb * 1048576);

  // Paid checkout: the form is checked first, then PayPal takes the payment, and the server saves the registration only after it's confirmed
  const loadPayPal = (id) => window.paypal ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(id)}&currency=USD&intent=capture&components=buttons&disable-funding=paylater,venmo`;
    s.onload = ok; s.onerror = no; document.head.appendChild(s);
  });
  const payCall = async (form, action, extra = {}) => {
    const data = new FormData(form);
    data.set("_action", action); data.set("_page", location.pathname);
    Object.entries(extra).forEach(([k, v]) => data.set(k, v));
    const res = await fetch(form.dataset.pay, { method: "POST", body: data });
    return res.json().catch(() => ({ ok: false }));
  };
  const showPayment = async (form, wrap, note) => {
    const btn = $("button[type=submit]", form), step = $(".pay-step", form), grid = $(".form-grid", form);
    const label = btn.innerHTML;
    btn.disabled = true; btn.textContent = "One moment…";
    const reset = () => { btn.disabled = false; btn.innerHTML = label; };
    try {
      if (!form.dataset.payReady) {
        const cfg = await fetch(form.dataset.pay).then((r) => r.json());
        if (!cfg.ready) throw new Error("not ready");
        await loadPayPal(cfg.clientId);
        await window.paypal.Buttons({
          style: { layout: "vertical", color: "gold", shape: "rect", label: "pay" },
          createOrder: async () => {
            note.textContent = "";
            const r = await payCall(form, "create");
            if (!r.ok) throw new Error(r.error || "");
            return r.id;
          },
          onApprove: async (d, actions) => {
            step.classList.add("is-working");
            const r = await payCall(form, "capture", { orderID: d.orderID });
            step.classList.remove("is-working");
            if (r.retry) { note.textContent = r.error; return actions.restart(); }
            if (!r.ok) { note.textContent = r.error || "The payment didn't go through. Please email bmecsummit@nabme.org."; return; }
            const saveKey = form.closest("[data-save]")?.dataset.save;
            if (saveKey) try { localStorage.removeItem("nabme-form-" + saveKey); } catch {}
            wrap.classList.add("is-done");
            const s = $(".success", wrap); if (s) { s.setAttribute("tabindex", "-1"); s.focus(); s.scrollIntoView({ block: "center" }); }
          },
          onCancel: () => { note.textContent = "Payment canceled. You are not registered until the payment is complete."; },
          onError: (err) => { note.textContent = (err && err.message && !/^[A-Z_]+$/.test(err.message) && err.message.length < 200 ? err.message + " " : "We couldn't start the payment. ") + "Please try again, or email bmecsummit@nabme.org."; },
        }).render($(".pay-buttons", form));
        form.dataset.payReady = "1";
        $(".pay-edit", form).addEventListener("click", () => { step.hidden = true; btn.hidden = false; grid.inert = false; note.textContent = ""; });
      }
      reset(); btn.hidden = true; step.hidden = false; grid.inert = true;
      step.scrollIntoView({ block: "center" });
    } catch {
      reset();
      note.textContent = "Online payment isn't available right now. Please try again shortly, or email bmecsummit@nabme.org.";
    }
  };

  // Summit group registration: one payment for 2-25 attendees, each with their own details
  $$("form[data-form]").forEach((form) => {
    const list = $("[data-attendees]", form), tpl = $("template[data-attendee-tpl]", form);
    if (!list || !tpl) return;
    const MIN = 2, price = +form.dataset.price || 100;
    const addBtn = $("[data-add-attendee]", form), total = $("[data-group-total]", form), payTitle = $(".pay-title", form);
    const success = $(".success p", form.closest(".form-wrap"));
    const soloSuccess = success ? success.textContent : "";
    const MAX = () => Math.min(+form.dataset.max || 25, 25);   // one form takes 25 people at most, even when a group has more seats left
    const isGroup = () => $('input[name="reg_type"]:checked', form)?.value === "group";
    const usd = (n) => "$" + (n * price).toLocaleString("en-US");
    const renumber = () => {
      const cards = $$("[data-attendee]", list);
      cards.forEach((card, k) => {
        $("[data-num]", card).textContent = k + 1;
        $$("[name], [id], [for], [aria-describedby]", card).forEach((el) => ["name", "id", "for", "aria-describedby"].forEach((a) => {
          const v = el.getAttribute(a); if (v) el.setAttribute(a, v.replace(/(^|-)a\d+_/, `$1a${k + 1}_`));
        }));
        $("[data-remove]", card).hidden = cards.length <= MIN;
      });
      const n = cards.length;
      addBtn.disabled = n >= MAX();
      addBtn.textContent = n >= MAX() ? (+form.dataset.max <= 25 ? `Your group has ${MAX()} paid ${MAX() === 1 ? "seat" : "seats"} left` : form.dataset.max ? `That's the most for one form. Submit these ${MAX()}, then open your link again for the rest` : `Groups are limited to ${MAX()} people`) : "+ Add another attendee";
      if (total) total.innerHTML = `${n} attendees × ${usd(1)} = <b>${usd(n)}</b>`;
      if (payTitle) payTitle.textContent = isGroup() ? `Pay ${usd(n)} to register all ${n} attendees` : `Pay ${usd(1)} to complete your registration`;
      if (success && form.dataset.pay) success.textContent = isGroup() ? `Your payment of ${usd(n)} is complete and all ${n} attendees are registered. PayPal is emailing your receipt, and each attendee will get Summit updates by email.` : soloSuccess;
    };
    const add = (focus) => {
      const n = $$("[data-attendee]", list).length + 1;
      list.insertAdjacentHTML("beforeend", tpl.innerHTML.replaceAll("__N__", n));
      renumber();
      if (focus) $("input", list.lastElementChild).focus();
    };
    list.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove]");
      if (btn && $$("[data-attendee]", list).length > MIN) { list.removeChild(btn.closest("[data-attendee]")); renumber(); }
    });
    const recheck = (e) => { const f = e.target.closest(".field"); if (f && f.classList.contains("is-invalid")) validateField(f); };
    list.addEventListener("input", recheck);
    list.addEventListener("change", recheck);
    addBtn.addEventListener("click", () => add(true));
    const setMode = () => {
      const group = isGroup();
      if (group && !$("[data-attendee]", list)) { add(false); add(false); }
      $$("[data-only]", form).forEach((el) => {
        const off = el.dataset.only !== (group ? "group" : "solo");
        el.hidden = off;
        $$("input, select, textarea", el).forEach((i) => { i.disabled = off; });
      });
      $$("[data-solo-text]", form.closest(".form-wrap")).forEach((el) => { el.textContent = group ? el.dataset.groupText : el.dataset.soloText; });
      renumber();
      // switching after the PayPal step opened sends people back to edit, so the amount always matches the form
      if ($(".pay-step", form) && !$(".pay-step", form).hidden) $(".pay-edit", form)?.click();
    };
    $$('input[name="reg_type"]', form).forEach((r) => r.addEventListener("change", setMode));
    form.addEventListener("seats", setMode);
    setMode();
  });

  // Already-paid page: a group link (?g=) sets how many people can register; without one it's one person only
  $$("form[data-seats]").forEach((form) => {
    const info = $("[data-seat-info]", form.closest(".form-wrap"));
    const groupOpt = $('input[name="reg_type"][value="group"]', form), soloOpt = $('input[name="reg_type"][value="solo"]', form);
    const code = new URLSearchParams(location.search).get("g") || "";
    const say = (html, bad) => { info.innerHTML = html; info.hidden = false; info.classList.toggle("is-bad", !!bad); };
    const pick = (group) => { (group ? groupOpt : soloOpt).checked = true; form.dispatchEvent(new Event("seats")); };
    if (!code) {
      groupOpt.closest("label").hidden = true; groupOpt.disabled = true; pick(false);
      say("This form is for one person. <b>Registering a group that already paid?</b> Use the link NABME sent your group, or email bmecsummit@nabme.org.");
      return;
    }
    form.insertAdjacentHTML("afterbegin", `<input type="hidden" name="g" value="${code.replace(/[^A-Za-z0-9]/g, "")}">`);
    say("Checking your group's seats…");
    fetch("/api/summit-paid?g=" + encodeURIComponent(code)).then((r) => r.json()).then((d) => {
      if (!d.ok) { form.hidden = true; say(d.error || "This group link isn't valid. Please email bmecsummit@nabme.org.", true); return; }
      const who = d.name ? `<b>${d.name.replace(/[<>&]/g, "")}</b>` : "Your group";
      if (d.left <= 0) { form.hidden = true; say(`${who} paid for ${d.seats} ${d.seats === 1 ? "seat" : "seats"}, and all of them are registered. Need to make a change? Email bmecsummit@nabme.org.`, true); return; }
      form.dataset.max = d.left;
      const paidBy = $('[name="paid_by"]', form);
      if (paidBy && d.name) { paidBy.value = d.name; paidBy.readOnly = true; }
      say(`${who} paid for ${d.seats} ${d.seats === 1 ? "seat" : "seats"}. <b>${d.left} ${d.left === 1 ? "is" : "are"} left to register.</b>${d.used ? ` ${d.used} already registered.` : ""}`);
      if (d.left < 2) { groupOpt.closest("label").hidden = true; groupOpt.disabled = true; pick(false); }
      else pick(true);
    }).catch(() => say("We couldn't check your group's seats. Please refresh the page.", true));
  });

  // Submit handling for every NABME form
  $$("form[data-form]").forEach((form) => {
    form.noValidate = true;
    addTrap(form);
    const wrap = form.closest(".form-wrap");
    const note = document.createElement("p");
    note.className = "form-error"; note.setAttribute("role", "alert");
    const btnRow = $("button[type=submit]", form)?.parentElement;
    (btnRow || form).appendChild(note);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      note.textContent = "";
      if (!validateScope(form)) return;
      const big = tooBig(form);
      if (big) { note.textContent = "That file is larger than 4 MB. Please choose a smaller file."; big.focus(); return; }
      if (form.dataset.pay) { showPayment(form, wrap, note); return; }
      const btn = $("button[type=submit]", form);
      const label = btn ? btn.innerHTML : "";
      if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
      const result = await sendForm(form, form.dataset.form || "Contact Messages");
      if (btn) { btn.disabled = false; btn.innerHTML = label; }
      if (!result.ok) {
        note.textContent = /@nabme\.org/.test(result.error || "") ? result.error : (result.error ? result.error + " " : "We couldn't send this. ") + (/try again/i.test(result.error || "") ? "" : "Please try again, or email info@nabme.org.");
        return;
      }
      const saveKey = form.closest("[data-save]")?.dataset.save;
      if (saveKey) try { localStorage.removeItem("nabme-form-" + saveKey); } catch {}
      if (form.dataset.redirect) { location.href = form.dataset.redirect; return; } // e.g. Donate continues to PayPal
      if (wrap) { wrap.classList.add("is-done"); const s = $(".success", wrap); s && s.setAttribute("tabindex", "-1"); s && s.focus(); }
    });
  });

  // Inline signups (newsletter, notify me)
  $$("form[data-inline]").forEach((form) => {
    form.noValidate = true;
    const msg = $(".inline-msg", form.parentElement) || form.nextElementSibling;
    const email = $('input[type="email"]', form);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!emailOk(email.value)) {
        email.setAttribute("aria-invalid", "true");
        if (msg) { msg.textContent = email.value ? "That email looks incomplete. Check it and try again." : "Enter your email address."; msg.classList.add("is-error"); }
        email.focus();
        return;
      }
      email.removeAttribute("aria-invalid");
      const btn = $("button", form); const label = btn.innerHTML; btn.disabled = true; btn.textContent = "Adding…";
      sendForm(form, form.dataset.table || "Newsletter", { source: form.dataset.source || "" }).then((result) => {
        if (!result.ok) {
          btn.disabled = false; btn.innerHTML = label;
          if (msg) { msg.textContent = "We couldn't add you just now. Please try again."; msg.classList.add("is-error"); }
          return;
        }
        btn.textContent = form.dataset.done || "You're on the list";
        email.readOnly = true;
        if (msg) { msg.classList.remove("is-error"); msg.textContent = form.dataset.thanks || "Thanks. Watch your inbox for NABME news."; }
        store.set("nabme-subscribed", "1");
      });
    });
  });
  $$("form[data-inline]").forEach(addTrap);

  // ---------- Job board: approved listings from Airtable ----------
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const applyLink = (apply) => {
    const v = (apply || "").trim();
    if (/^https?:\/\/\S+$/i.test(v)) return v;
    if (/^www\.\S+\.\S+$/i.test(v)) return "https://" + v;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "mailto:" + v;
    return null;
  };
  const longDate = (d) => { const t = new Date(d + "T12:00:00"); return isNaN(t) ? d : t.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }); };
  const jobCard = (job) => {
    const card = el("article", "job");
    const head = el("div", "job__head");
    if (job.logo && /^https:\/\//.test(job.logo)) { const img = el("img", "job__logo"); img.src = job.logo; img.alt = ""; img.loading = "lazy"; head.appendChild(img); }
    const title = el("div", "job__title");
    title.append(el("h3", "", job.title), el("p", "", [job.org, job.location].filter(Boolean).join(" · ")));
    head.appendChild(title); card.appendChild(head);
    const meta = el("ul", "job__meta");
    [job.category, job.type, job.remote, job.grades, job.salary].filter(Boolean).forEach((m) => meta.appendChild(el("li", "", m)));
    card.appendChild(meta);
    const more = el("details", "job__more");
    more.appendChild(el("summary", "", "View details"));
    more.appendChild(el("p", "job__desc", job.desc));
    if (job.deadline) more.appendChild(el("p", "job__deadline", "Apply by " + longDate(job.deadline)));
    const href = applyLink(job.apply);
    if (href) { const a = el("a", "btn btn--red", "Apply"); a.href = href; if (href.startsWith("http")) { a.target = "_blank"; a.rel = "noopener nofollow"; } more.appendChild(a); }
    else if (job.apply) more.appendChild(el("p", "job__apply", "How to apply: " + job.apply));
    card.appendChild(more);
    return card;
  };
  const inState = (job, state) => {
    const where = job.location + " " + job.remote;
    if (state === "DC") return /\b(DC|D\.C\.)(?![a-z])/i.test(where);
    if (state === "Maryland") return /\b(Maryland|MD)\b/.test(where);
    if (state === "Virginia") return /(?<!West )\b(Virginia|VA)\b/.test(where);
    if (state === "Remote") return /remote/i.test(job.remote) || /remote/i.test(job.location);
    return true;
  };
  const plain = (t) => (t || "").replace(/\u2060/g, "");   // the site adds invisible word joiners around dashes in number ranges
  const inGrade = (job, grade) => { const g = plain(job.grades), want = plain(grade); return g === want || (g === "K–12" && ["K–5", "6–8", "9–12"].includes(want)); };
  const jobList = $("[data-jobs-list]"), jobLatest = $("[data-jobs-latest]");
  if (jobList || jobLatest) {
    const host = jobList || jobLatest, empty = host.parentElement.querySelector("[data-jobs-empty]");
    fetch("/api/jobs").then((r) => r.ok ? r.json() : Promise.reject()).then(({ jobs }) => {
      if (!jobs.length) return;
      empty && (empty.hidden = true);
      if (jobLatest) { jobs.slice(0, 6).forEach((j) => jobLatest.appendChild(jobCard(j))); return; }
      const form = $("[data-jobsearch]"), out = $("[data-jobs-msg]");
      const draw = () => {
        const k = $("#j-k").value.trim().toLowerCase(), role = $("#j-r").value, grade = $("#j-g").value, state = $("#j-s").value;
        const hits = jobs.filter((j) => (!k || [j.title, j.org, j.location, j.desc, j.category].join(" ").toLowerCase().includes(k))
          && (role === "All roles" || plain(j.category) === plain(role)) && (grade === "All grades" || inGrade(j, grade)) && (state === "All states" || inState(j, state)));
        jobList.replaceChildren(...hits.map(jobCard));
        out.textContent = hits.length === jobs.length ? "" : hits.length ? `${hits.length} of ${jobs.length} open positions` : "No openings match that search. Try fewer filters.";
      };
      form.addEventListener("submit", (e) => { e.preventDefault(); draw(); });
      form.addEventListener("input", draw);
      draw();
    }).catch(() => { const out = $("[data-jobs-msg]"); out && (out.textContent = "We couldn't load the latest jobs. Please refresh the page."); });
  }

  // ---------- One newsletter pop-up: after 30s or on exit intent, desktop only ----------
  const pop = $("#newsletter-pop");
  if (pop && innerWidth >= 900 && !store.get("nabme-subscribed")) {
    const last = parseInt(store.get("nabme-pop") || "0", 10);
    if (Date.now() - last > 14 * 864e5) {
      let shown = false;
      const show = () => { if (shown || document.querySelector("dialog[open]")) return; shown = true; store.set("nabme-pop", String(Date.now())); pop.showModal(); };
      const t = setTimeout(show, 30000);
      document.addEventListener("mouseout", (e) => { if (!e.relatedTarget && e.clientY <= 0) { clearTimeout(t); show(); } });
      $$("[data-close]", pop).forEach((b) => b.addEventListener("click", () => pop.close()));
      pop.addEventListener("click", (e) => { if (e.target === pop) pop.close(); });
    }
  }

  // ---------- Pause motion toggle ----------
  $$(".motion-toggle").forEach((b) => {
    const label = () => { const off = root.classList.contains("motion-off"); b.textContent = off ? "Play motion" : "Pause motion"; b.setAttribute("aria-pressed", String(off)); };
    label();
    b.addEventListener("click", () => { root.classList.toggle("motion-off"); store.set("nabme-motion", root.classList.contains("motion-off") ? "off" : "on"); label(); });
  });

  // ---------- Year ----------
  $$("[data-year]").forEach((el) => { el.textContent = new Date().getFullYear(); });
})();
