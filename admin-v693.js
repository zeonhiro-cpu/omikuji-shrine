(() => {
  const cfg = window.OMIKUJI_CONFIG || {};
  const $ = id => document.getElementById(id);
  const configured = cfg.supabaseUrl && !cfg.supabaseUrl.startsWith("YOUR_") &&
    cfg.supabaseAnonKey && !cfg.supabaseAnonKey.startsWith("YOUR_") && window.supabase;
  if (!configured) $("setup-warning").hidden = false;
  if (!configured) return;

  const client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  let results = [];
  let saving = false;
  let loggingIn = false;
  const ACCOUNT_DOMAIN = "@omikuji.example.com";
  const accountEmail = raw => {
    const value = raw.trim().toLowerCase();
    // Existing manager accounts retain their email-based login.
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return value;
    if (/^[a-z0-9][a-z0-9_-]{2,31}$/.test(value)) return value + ACCOUNT_DOMAIN;
    return null;
  };
  const FX = window.OMIKUJI_EFFECTS;
  const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  // All math uses tenths of one percent, so allocations sum to exactly 1000.
  // auto/fixed/invalid are draft-only labels; the database keeps its existing JSON format.
  const isUnits = n => Number.isInteger(n) && n >= 0 && n <= 1000;
  const formatUnits = n => isUnits(n) ? (n / 10).toFixed(1) : "";
  function allocate() {
    const automatic = results.filter(x => x.probMode === "auto");
    const fixed = results.filter(x => x.probMode !== "auto");
    const invalid = fixed.some(x => x.probMode === "invalid" || !isUnits(x.probability));
    const fixedTotal = fixed.reduce((sum, x) => sum + (isUnits(x.probability) ? x.probability : 0), 0);
    const canAllocate = !invalid && fixedTotal <= 1000;
    if (automatic.length) {
      if (canAllocate) {
        const remaining = 1000 - fixedTotal;
        const each = Math.floor(remaining / automatic.length);
        const remainder = remaining % automatic.length;
        // At most 0.1% difference; earlier rows receive the remainder.
        automatic.forEach((x, i) => { x.probability = each + (i < remainder ? 1 : 0); });
      } else automatic.forEach(x => { x.probability = null; });
    }
    const total = results.reduce((sum, x) => sum + (isUnits(x.probability) ? x.probability : 0), 0);
    return { autoCount: automatic.length, fixedTotal, invalid, canAllocate, total };
  }
  function syncProbabilities() {
    $("rows").querySelectorAll(".fortune-row").forEach(row => {
      const item = results[Number(row.dataset.index)];
      const input = row.querySelector(".prob-input");
      const badge = row.querySelector(".prob-mode");
      badge.textContent = item.probMode === "auto" ? "自動" : item.probMode === "invalid" ? "要確認" : "指定";
      badge.dataset.mode = item.probMode;
      input.dataset.mode = item.probMode;
      if (item.probMode === "auto") {
        const value = formatUnits(item.probability);
        input.placeholder = value === "" ? "自動" : value;
        // While an automatic input is focused, show its value as a placeholder
        // so the first keystroke never appends to the calculated number.
        if (document.activeElement !== input) input.value = value;
      } else {
        input.placeholder = "空欄＝自動";
        if (item.probMode === "fixed" && document.activeElement !== input) input.value = formatUnits(item.probability);
      }
    });
  }
  function setAllAutomatic() {
    results.forEach(x => { x.probMode = "auto"; x.probRaw = ""; x.probability = null; });
    render();
    $("save-status").textContent = "自動配分にしました。指定したい確率だけ入力し、保存してください。";
    $("save-status").className = "status";
  }
  function render() {
    allocate();
    $("rows").innerHTML = results.map((item, i) => `
      <div class="fortune-row" data-index="${i}">
        <label class="name-field">結果名称<input class="name-input" maxlength="20" value="${escapeHtml(item.name)}" aria-label="結果名称 ${i+1}"></label>
        <label class="prob-field">確率（%）<span class="prob-mode" data-mode="${item.probMode}">${item.probMode === "auto" ? "自動" : item.probMode === "invalid" ? "要確認" : "指定"}</span><input class="prob-input" type="number" inputmode="decimal" min="0" max="100" step="0.1" value="${escapeHtml(item.probMode === "invalid" ? item.probRaw || "" : formatUnits(item.probability))}" data-mode="${item.probMode}" placeholder="空欄＝自動" aria-label="確率 ${i+1}"></label>
        <label class="effect-field">演出<select class="effect-input" aria-label="演出 ${i+1}">${FX.modes.map(m => `<option value="${m.id}" ${item.effect === m.id ? "selected" : ""}>${m.label}</option>`).join("")}</select></label>
        <button type="button" class="delete-button" aria-label="削除 ${i+1}">削除</button>
        <label class="reward-field">配信特典（任意）<input class="reward-input" maxlength="100" placeholder="例：イラスト券、写真" value="${escapeHtml(item.reward || "")}" aria-label="配信特典 ${i+1}"></label>
        <img class="effect-thumb" src="${FX.get(item.effect).art || "miko-v69-normal1.webp"}" alt="${FX.get(item.effect).label}" width="58" height="58">
      </div>`).join("");
    $("rows").querySelectorAll(".fortune-row").forEach(row => {
      const i = Number(row.dataset.index);
      row.querySelector(".name-input").addEventListener("input", e => { results[i].name = e.target.value; validate(); });
      const probInput = row.querySelector(".prob-input");
      probInput.addEventListener("focus", () => {
        if (results[i].probMode === "auto") probInput.value = "";
      });
      probInput.addEventListener("input", e => {
        const value = e.target.value.trim();
        const n = Number(value), units = Math.round(n * 10);
        const valid = e.target.validity.valid && Number.isFinite(n) && isUnits(units) &&
          n >= 0 && n <= 100 && Math.abs(n * 10 - units) < 1e-7;
        if (value === "" && !e.target.validity.badInput) {
          results[i].probMode = "auto";
          results[i].probRaw = "";
          results[i].probability = null;
        } else if (valid) {
          results[i].probMode = "fixed";
          results[i].probRaw = value;
          results[i].probability = units;
        } else {
          results[i].probMode = "invalid";
          results[i].probRaw = value;
          results[i].probability = null;
        }
        validate();
      });
      probInput.addEventListener("blur", () => {
        const item = results[i];
        if (item.probMode !== "invalid") probInput.value = formatUnits(item.probability);
      });
      row.querySelector(".effect-input").addEventListener("change", e => {
        results[i].effect = FX.normalize(e.target.value);
        const mode = FX.get(results[i].effect);
        row.querySelector(".effect-thumb").src = mode.art || "miko-v69-normal1.webp";
        row.querySelector(".effect-thumb").alt = mode.label;
        validate();
      });
      row.querySelector(".reward-input").addEventListener("input", e => { results[i].reward = e.target.value; validate(); });
      row.querySelector(".delete-button").addEventListener("click", () => {
        results.splice(i, 1); render();
      });
    });
    validate();
  }
  function validate() {
    const allocation = allocate();
    syncProbabilities();
    const { total, fixedTotal, invalid, autoCount, canAllocate } = allocation;
    const namesOK = results.length > 0 && results.every(x => x.name.trim().length > 0);
    const valuesOK = !invalid && results.every(x => isUnits(x.probability));
    $("total").textContent = invalid ? "—" : (total / 10).toFixed(1) + "%";
    $("distribution-summary").textContent = invalid ? "入力を確認してください" :
      fixedTotal > 1000 ? "指定確率が100.0%を超えています" :
      "指定 " + (fixedTotal / 10).toFixed(1) + "% ／ 自動 " + autoCount + "件" +
      (autoCount && canAllocate ? "（残り " + ((1000 - fixedTotal) / 10).toFixed(1) + "%）" : "");
    const rewardsOK = results.every(x => typeof x.reward === "string" && x.reward.length <= 100);
    const ok = total === 1000 && namesOK && valuesOK && rewardsOK;
    $("validation").textContent = ok ? "✓ 設定は正しいです" :
      !namesOK ? "結果名称を入力してください。" :
      invalid ? "確率は0.0～100.0%の範囲で0.1%単位で入力してください。" :
      fixedTotal > 1000 ? "指定した確率の合計が100.0%を超えています。" :
      !valuesOK ? "確率を確認してください。" :
      !rewardsOK ? "配信特典は100文字以内にしてください。" :
      "合計を100.0%にするか、未指定にしたい項目を空欄にしてください。";
    $("validation").className = "status " + (ok ? "success" : "error");
    $("save-button").disabled = !ok || saving;
    $("auto-all-button").disabled = results.length === 0 || saving;
    return ok;
  }
  async function load() {
    $("login-status").textContent = "設定を読み込んでいます…";
    const { data, error } = await client.from("app_settings").select("results").eq("id", 1).single();
    if (error) {
      $("login-status").textContent = "初期設定を読み込めません。READMEのSQL設定を確認してください。";
      return;
    }
    results = (data.results || []).map(x => ({...x,
      effect: FX.normalize(x.effect), reward: typeof x.reward === "string" ? x.reward : "",
      probMode: isUnits(x.probability) ? "fixed" : "invalid",
      probRaw: isUnits(x.probability) ? formatUnits(x.probability) : ""
    }));
    $("login-panel").hidden = true;
    $("settings-panel").hidden = false;
    render();
  }
  async function verifyManager() {
    const { data: authData, error: authError } = await client.auth.getUser();
    const user = authData?.user;
    if (authError || !user?.id) {
      $("login-status").textContent = "ログイン状態を確認できません。もう一度ログインしてください。";
      return false;
    }
    // Membership records are read-only and RLS permits each user to see only their own record.
    const { data: membership, error } = await client.from("omikuji_admins")
      .select("user_id").eq("user_id", user.id).maybeSingle();
    if (error) {
      $("login-status").textContent = "管理者権限を確認できません。Supabaseの管理者設定を確認してください。";
      return false;
    }
    if (!membership || membership.user_id !== user.id) {
      await client.auth.signOut();
      $("login-status").textContent = "このアカウントには管理者権限がありません。";
      return false;
    }
    const email = String(user.email || "");
    $("account-display").textContent = "ログイン中：" + (email.endsWith(ACCOUNT_DOMAIN)
      ? email.slice(0, -ACCOUNT_DOMAIN.length) : email || "管理者");
    return true;
  }
  async function checkSession() {
    try {
      const { data, error } = await client.auth.getSession();
      if (!error && data?.session && await verifyManager()) await load();
    } catch(e) {
      $("login-status").textContent = "ログイン状態を確認できません。再試行してください。";
    }
  }
  $("login-form").addEventListener("submit", async e => {
    e.preventDefault();
    if (loggingIn) return;
    const email = accountEmail($("account-name").value);
    const password = $("password").value;
    if (!email || !password) {
      $("login-status").textContent = "アカウント名（半角英数字・_・-、3〜32文字）とパスワードを入力してください。";
      return;
    }
    loggingIn = true;
    $("login-button").disabled = true;
    $("login-status").textContent = "ログイン中…";
    try {
      const { error } = await client.auth.signInWithPassword({email, password});
      if (error) {
        $("login-status").textContent = "ログインできませんでした。アカウント名とパスワードを確認してください。";
        return;
      }
      if (await verifyManager()) {
        $("password").value = "";
        await load();
      }
    } catch(e) {
      $("login-status").textContent = "通信に失敗しました。もう一度お試しください。";
    } finally {
      loggingIn = false;
      $("login-button").disabled = false;
    }
  });
  $("logout-button").addEventListener("click", async () => {
    $("logout-button").disabled = true;
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      $("settings-panel").hidden = true;
      $("login-panel").hidden = false;
      $("password").value = "";
      $("account-display").textContent = "";
      $("login-status").textContent = "ログアウトしました。";
    } catch(e) {
      $("save-status").textContent = "ログアウトできませんでした。再試行してください。";
    } finally {
      $("logout-button").disabled = false;
    }
  });
  $("auto-all-button").addEventListener("click", () => { if (!saving) setAllAutomatic(); });
  $("add-button").addEventListener("click", () => {
    if (results.length >= 20) { $("save-status").textContent = "結果は最大20件までです。"; return; }
    results.push({name:"新しい結果", probability:null, probMode:"auto", probRaw:"", effect:"normal", reward:""}); render();
  });
  $("save-button").addEventListener("click", async () => {
    if (saving || !validate()) return;
    saving = true;
    $("save-button").disabled = true;
    const controls = $("settings-panel").querySelectorAll("input,select,button");
    controls.forEach(el => el.disabled = true);
    $("save-status").textContent = "保存しています…";
    const clean = results.map(x => ({name:x.name.trim(), probability:x.probability, effect:FX.normalize(x.effect), reward:x.reward.trim()}));
    try {
      const { data, error } = await client.from("app_settings").update({results:clean, updated_at:new Date().toISOString()}).eq("id", 1).select("results").single();
      if (error || !Array.isArray(data?.results) || data.results.length !== clean.length || !clean.every((row,i) => Object.keys(row).every(key => row[key] === data.results[i][key]))) throw new Error("保存内容を確認できません");
      results = clean.map((x,i) => ({...x, probMode: results[i].probMode, probRaw: formatUnits(x.probability)}));
      render();
      $("save-status").textContent = "保存しました。公開ページに反映されます。";
      $("save-status").className = "status success";
    } catch(e) {
      $("save-status").textContent = "保存を確認できませんでした。通信・管理者権限を確認して再試行してください。";
      $("save-status").className = "status error";
    } finally {
      saving = false;
      $("settings-panel").querySelectorAll("input,select,button").forEach(el => el.disabled = false);
      validate();
    }
  });
  $("login-button").disabled = true;
  checkSession().finally(() => { $("login-button").disabled = false; });
})();
