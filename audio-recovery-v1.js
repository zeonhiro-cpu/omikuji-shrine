(() => {
  "use strict";
  // Web Audio recovery for foreground-only, user-triggered game cues.
  // An interruption invalidates the current draw's audio ticket. Never queue
  // a source in a non-running context or replay a cue when returning to a page.
  function create(onInterrupt = () => {}) {
    let context = null, epoch = 0, rebuild = false, pending = null;
    let wasRunning = false;
    const doc = typeof document === "undefined" ? null : document;
    const hidden = () => !!doc && (doc.hidden === true || doc.visibilityState === "hidden");
    function halt() { try { onInterrupt(); } catch (_) {} }
    function invalidate() {
      epoch++;
      rebuild = true;
      pending = null;
      halt();
    }
    function observe(ctx) {
      if (context !== ctx) return;
      const state = ctx.state;
      if (state === "running") wasRunning = true;
      else if (state === "interrupted" || state === "closed" ||
               (state === "suspended" && wasRunning)) invalidate();
    }
    function resume(ctx, force = false) {
      if (!ctx || ctx !== context || ctx.state === "closed" || hidden()) return Promise.resolve(false);
      if (ctx.state === "running" && !force) return Promise.resolve(true);
      if (pending && pending.context === ctx && !force) return pending.promise;
      const entry = { context: ctx, promise: null };
      let value;
      try { value = ctx.resume(); }
      catch (_) { if (context === ctx) rebuild = true; return Promise.resolve(false); }
      entry.promise = Promise.resolve(value).then(() => {
        if (context !== ctx) return false;
        if (ctx.state === "running") wasRunning = true;
        else rebuild = true;
        return ctx.state === "running" && !hidden();
      }, () => {
        if (context === ctx) rebuild = true;
        return false;
      }).finally(() => { if (pending === entry) pending = null; });
      pending = entry;
      return entry.promise;
    }
    function replace() {
      const old = context;
      context = null;
      pending = null;
      epoch++;
      halt();
      if (old && old.state !== "closed") {
        try { Promise.resolve(old.close()).catch(() => {}); } catch (_) {}
      }
      rebuild = false;
      wasRunning = false;
      try {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return null;
        const ctx = new Audio();
        context = ctx;
        wasRunning = ctx.state === "running";
        if (typeof ctx.addEventListener === "function") ctx.addEventListener("statechange", () => observe(ctx));
        else ctx.onstatechange = () => observe(ctx);
        return ctx;
      } catch (_) { rebuild = true; return null; }
    }
    // Call synchronously from the actual draw button click, not after fetch/await.
    // Rebuild after returning from background even if Safari reports "running":
    // some interrupted contexts can still be silent after resume().
    function unlock() {
      if (hidden()) return null;
      if (!context || rebuild || context.state === "interrupted" || context.state === "closed") replace();
      if (!context) return null;
      const ticket = { context, epoch };
      resume(context);
      return ticket;
    }
    function valid(ticket) {
      return !!ticket && ticket.context === context && ticket.epoch === epoch && !hidden();
    }
    function current(ticket) {
      return valid(ticket) && context.state === "running" ? context : null;
    }
    async function ready(ticket) {
      if (!valid(ticket)) return null;
      const active = current(ticket);
      if (active) return active;
      // Safari resume() can remain unresolved. Limit the wait so the draw
      // itself never hangs; the next real gesture will create a fresh context.
      await Promise.race([
        resume(ticket.context),
        new Promise(resolve => setTimeout(resolve, 250))
      ]);
      const restored = current(ticket);
      if (valid(ticket) && !restored) rebuild = true;
      return restored;
    }
    function background() { if (context) invalidate(); }
    function foreground() {
      if (!hidden() && context && context.state !== "closed") {
        // Attempt recovery now; the next tap will still rebuild after a
        // background event, and no old sound is restarted by this handler.
        resume(context, true);
      }
    }
    if (doc && typeof doc.addEventListener === "function") {
      doc.addEventListener("visibilitychange", () => hidden() ? background() : foreground());
    }
    if (typeof window.addEventListener === "function") {
      window.addEventListener("pagehide", background);
      window.addEventListener("pageshow", foreground);
      window.addEventListener("blur", background);
      window.addEventListener("focus", foreground);
    }
    return { unlock, ready, current };
  }
  const api = { create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.GAME_AUDIO_RECOVERY = api;
})();
