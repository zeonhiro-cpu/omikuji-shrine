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
  const FX = window.OMIKUJI_EFFECTS;
  const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  function render() {
    $("rows").innerHTML = results.map((item, i) => `
      <div class="fortune-row" data-index="${i}">
        <label class="name-field">結果名称<input class="name-input" maxlength="20" value="${escapeHtml(item.name)}" aria-label="結果名称 ${i+1}"></label>
        <label class="prob-field">確率（%）<input class="prob-input" type="number" min="0" max="100" step="0.1" value="${(item.probability/10).toFixed(1)}" aria-label="確率 ${i+1}"></label>
        <label class="effect-field">演出<select class="effect-input" aria-label="演出 ${i+1}">${FX.modes.map(m => `<option value="${m.id}" ${item.effect === m.id ? "selected" : ""}>${m.label}</option>`).join("")}</select></label>
        <button type="button" class="delete-button" aria-label="削除 ${i+1}">削除</button>
        <label class="reward-field">配信特典（任意）<input class="reward-input" maxlength="100" placeholder="例：イラスト券、写真" value="${escapeHtml(item.reward || "")}" aria-label="配信特典 ${i+1}"></label>
        <img class="effect-thumb" src="${FX.get(item.effect).art || "miko-v6-normal1.webp"}" alt="${FX.get(item.effect).label}" width="58" height="58">
      </div>`).join("");
    $("rows").querySelectorAll(".fortune-row").forEach(row => {
      const i = Number(row.dataset.index);
      row.querySelector(".name-input").addEventListener("input", e => { results[i].name = e.target.value; validate(); });
      row.querySelector(".prob-input").addEventListener("input", e => {
        const n = Number(e.target.value);
        results[i].probability = e.target.value !== "" && e.target.validity.valid && Number.isFinite(n) ? Math.round(n * 10) : -1;
        validate();
      });
      row.querySelector(".effect-input").addEventListener("change", e => {
        results[i].effect = FX.normalize(e.target.value);
        const mode = FX.get(results[i].effect);
        row.querySelector(".effect-thumb").src = mode.art || "miko-v6-normal1.webp";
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
    const total = results.reduce((s, x) => s + (Number.isInteger(x.probability) ? x.probability : 0), 0);
    const namesOK = results.length > 0 && results.every(x => x.name.trim().length > 0);
    const valuesOK = results.every(x => Number.isInteger(x.probability) && x.probability >= 0 && x.probability <= 1000);
    $("total").textContent = (total / 10).toFixed(1) + "%";
    const rewardsOK = results.every(x => typeof x.reward === "string" && x.reward.length <= 100);
    const ok = total === 1000 && namesOK && valuesOK && rewardsOK;
    $("validation").textContent = ok ? "✓ 設定は正しいです" :
      !namesOK ? "結果名称を入力してください。" : !valuesOK ? "確率は0.0～100.0%で入力してください。" : !rewardsOK ? "配信特典は100文字以内にしてください。" : "合計を100.0%にしてください。";
    $("validation").className = "status " + (ok ? "success" : "error");
    $("save-button").disabled = !ok || saving;
    return ok;
  }
  async function load() {
    $("login-status").textContent = "設定を読み込んでいます…";
    const { data, error } = await client.from("app_settings").select("results").eq("id", 1).single();
    if (error) {
      $("login-status").textContent = "初期設定を読み込めません。READMEのSQL設定を確認してください。";
      return;
    }
    results = (data.results || []).map(x => ({...x, effect: FX.normalize(x.effect), reward: typeof x.reward === "string" ? x.reward : ""}));
    $("login-panel").hidden = true;
    $("settings-panel").hidden = false;
    render();
  }
  async function checkSession() {
    const { data } = await client.auth.getSession();
    if (data.session) await load();
  }
  $("login-button").addEventListener("click", async () => {
    $("login-status").textContent = "ログイン中…";
    const { error } = await client.auth.signInWithPassword({
      email: $("email").value.trim(), password: $("password").value
    });
    if (error) $("login-status").textContent = "ログインできませんでした。メールアドレスとパスワードを確認してください。";
    else await load();
  });
  $("logout-button").addEventListener("click", async () => {
    await client.auth.signOut();
    $("settings-panel").hidden = true;
    $("login-panel").hidden = false;
    $("password").value = "";
  });
  $("add-button").addEventListener("click", () => {
    if (results.length >= 20) { $("save-status").textContent = "結果は最大20件までです。"; return; }
    results.push({name:"新しい結果", probability:0, effect:"normal", reward:""}); render();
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
      results = clean;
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
  checkSession();
})();
