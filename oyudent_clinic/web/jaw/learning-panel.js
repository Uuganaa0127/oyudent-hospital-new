"use strict";

// The two checkboxes share a page-local choice. A fresh page always starts off.
const LearningSession = (() => {
  const panels = [];
  let enabled = false;
  function attach(toggle, update) {
    toggle.checked = enabled;
    panels.push({toggle, update});
    toggle.onchange = () => {
      enabled = toggle.checked;
      for (const panel of panels) {
        panel.toggle.checked = enabled;
        panel.update();
      }
      if (!enabled) JawEngine.releaseLearning?.();
    };
  }
  return {attach, get enabled() { return enabled; }};
})();

function createLearningPanel({root, ids, names, review, beforeApply, rebuild}) {
  const inputs = ids.map(id => document.getElementById(id));
  const values = () => inputs.map(input => input.valueAsNumber);
  const guard = ids[0] === "shellTrim";
  const title = guard ? "Design learning" : "Case learning";
  const label = document.createElement("label");
  label.className = "learnToggle";
  const toggle = document.createElement("input");
  toggle.type = "checkbox";
  toggle.id = root.id + "Toggle";
  toggle.autocomplete = "off";
  label.append(toggle, "Local ML suggestions");
  const details = document.createElement("details");
  details.hidden = true;
  details.innerHTML = `<summary></summary>
    <p class="learnInfo"></p><p class="learnAdvice" role="status"></p>
    <div class="actions">
      <button type="button" class="learnApply"></button>
      <button type="button" class="learnUndo">Undo suggestion</button>
      <button type="button" class="learnSave"></button>
    </div>
    <p class="learnNote"></p>
    <div class="actions">
      <button type="button" class="learnForget">Forget case</button>
      <button type="button" class="learnClear">Clear group</button>
    </div>`;
  root.replaceChildren(label, details);
  root.hidden = false;
  const find = select => details.querySelector(select);
  const summary = find("summary"), info = find(".learnInfo"), advice = find(".learnAdvice");
  const apply = find(".learnApply"), undo = find(".learnUndo"), save = find(".learnSave");
  const forget = find(".learnForget"), clear = find(".learnClear"), note = find(".learnNote");
  let ctx, result, count, error, busy, previous, applied, ticket = 0;
  let confirmTimer, createContext, unsubscribe;
  const equal = (a,b) => a.every((v,k) => v === b[k]);
  function round(value, i) {
    if (value === null) return null;
    const control = inputs[i].cloneNode();
    control.valueAsNumber = value;
    return control.valueAsNumber;
  }
  function cancelClear() {
    clearTimeout(confirmTimer);
    clear.textContent = "Clear group";
    confirmTimer = null;
  }
  function refresh() {
    if (!ctx) return;
    const demo = ctx.scope.startsWith("demo:");
    const status = busy ? "Working…" : error ? "Unavailable" : count + (count === 1 ? " case" : " cases");
    const ready = result?.values && !result.saved;
    summary.textContent = title + " · " + (demo ? "Demo" : "Local") + " · " + status +
      (ready ? " · Suggestion" : "");
    info.textContent = demo ? "Practice only. Demo choices disappear on reload." :
      "Saves settings, numeric features and a case fingerprint in this browser. No scan files or names.";
    const now = values();
    const match = result?.values && result.values.every((v,k) => v === null || v === now[k]);
    const saved = result?.saved;
    const block = review();
    save.hidden = false;
    save.textContent = saved ? (match ? "Settings learned" : "Update reviewed settings") : "Learn reviewed settings";
    save.disabled = !!(busy || error || block || (saved && match));
    forget.hidden = !saved || busy;
    clear.hidden = busy || (!count && !error);
    apply.hidden = busy || !result?.values || match;
    apply.textContent = saved ? "Restore saved" : "Apply suggestion";
    undo.hidden = busy || !previous || !equal(now, applied);
    note.textContent = block || "Review the result before saving. Suggestions reflect your preferences only.";
    if (busy || error) {
      advice.textContent = error || "Checking local examples…";
      return;
    }
    const {checked,accepted} = result.score;
    const check = checked >= 4 ? " Across " + checked + " past cases, predictions matched your choices more closely than defaults for " +
      accepted.filter(Boolean).length + " of 3 settings." : "";
    if (result.values) {
      const source = saved ? "Saved for this case" :
        (checked < 4 ? "Early estimate" : "Suggested") + " from " + result.support + (result.support === 1 ? " case" : " cases");
      const parts = result.values.map((v,k) => v === null ? null :
        names[k] + " " + Number(v.toFixed(2)) + (guard || k ? " mm" : ""));
      advice.textContent = source + " · " + parts.filter(Boolean).join(" · ") + "." + check;
      if (!saved && accepted.includes(false)) advice.textContent += " Other controls stay unchanged.";
    } else if (result.held) {
      advice.textContent = "Kept current settings. Predictions did not beat defaults." + check;
    } else {
      advice.textContent = count ? "No similar cases yet." : "Learn " + names.join(", ").toLowerCase() + " for similar cases.";
    }
  }

  async function run(task) {
    if (!ctx) return;
    const active = ++ticket;
    busy = true;
    result = error = null;
    cancelClear();
    refresh();
    try {
      const rows = await task();
      if (ticket !== active) return;
      count = rows.length;
      result = CaseLearning.advise(ctx, rows);
      if (result.values) result.values = result.values.map(round);
    } catch (ex) {
      if (ticket !== active) return;
      error = ex.message;
    }
    busy = false;
    refresh();
  }

  async function update() {
    const active = ++ticket;
    unsubscribe?.();
    unsubscribe = null;
    previous = applied = ctx = result = error = null;
    busy = false;
    count = 0;
    cancelClear();
    details.hidden = true;
    summary.textContent = info.textContent = advice.textContent = note.textContent = "";
    if (!LearningSession.enabled || !createContext) {
      details.open = false;
      return;
    }
    try {
      if (!JawEngine.available) throw Error("Enable WebAssembly for local learning.");
      const next = await createContext();
      if (active !== ticket) return;
      ctx = next;
      details.hidden = false;
      if (!ctx.scope.startsWith("demo:")) {
        unsubscribe = LearningStore.subscribe(scope => {
          if (ctx?.scope === scope) run(() => LearningStore.read(scope));
        });
      }
      await run(() => LearningStore.read(ctx.scope));
    } catch (ex) {
      if (active !== ticket) return;
      details.hidden = false;
      summary.textContent = title + " · Unavailable";
      info.textContent = ex.message;
      advice.textContent = note.textContent = "";
      for (const button of details.querySelectorAll("button")) button.hidden = true;
    }
  }
  function set(factory) {
    createContext = factory;
    return update();
  }
  function change(target, restoring) {
    if (!ctx || !target || busy) return;
    const block = beforeApply();
    if (block) { note.textContent = block; return; }
    previous = restoring ? null : values();
    target.forEach((v,i) => { if (v !== null) inputs[i].valueAsNumber = v; });
    applied = values();
    rebuild();
    refresh();
  }
  apply.onclick = () => change(result?.values, false);
  undo.onclick = () => change(previous, true);
  save.onclick = () => {
    if (!ctx || busy || error || review()) return;
    const row = ctx.row(values());
    run(() => LearningStore.save(ctx.scope, row));
  };
  forget.onclick = () => run(() => LearningStore.remove(ctx.scope, ctx.id));
  clear.onclick = () => {
    if (!ctx || busy) return;
    if (confirmTimer) return run(() => LearningStore.clear(ctx.scope));
    clear.textContent = "Confirm clear group";
    confirmTimer = setTimeout(cancelClear, 5000);
  };
  LearningSession.attach(toggle, update);
  return {set, refresh};
}
