(() => {
  const cfg = window.OMIKUJI_CONFIG || {};
  const screens = ["home", "drawing", "result"];
  const defaultResults = [
    { name: "大吉", probability: 150 },
    { name: "中吉", probability: 250 },
    { name: "小吉", probability: 250 },
    { name: "吉", probability: 250 },
    { name: "末吉", probability: 100 }
  ];
  const messages = {
    "大吉": "願いごとに追い風が吹きそう。笑顔を忘れずに♪",
    "中吉": "うれしい出来事が待っているかも。焦らず一歩ずつ。",
    "小吉": "小さなしあわせを見つけられる一日になりそう。",
    "吉": "いつもの努力が実を結びそう。穏やかに過ごしてね。",
    "末吉": "これから運気が上向く予感。楽しみを大切に。",
    "凶": "今日は無理せず慎重に。休むことも大切なお守りです。"
  };
  let results = defaultResults;

  const $ = id => document.getElementById(id);
  function show(id) {
    screens.forEach(s => $(s).classList.toggle("active", s === id));
  }
  function validConfig(list) {
    return Array.isArray(list) && list.length > 0 &&
      list.every(x => typeof x.name === "string" && x.name.trim() && Number.isInteger(x.probability) && x.probability >= 0) &&
      list.reduce((sum, x) => sum + x.probability, 0) === 1000;
  }
  async function loadSettings() {
    if (!cfg.supabaseUrl || cfg.supabaseUrl.startsWith("YOUR_") ||
        !cfg.supabaseAnonKey || cfg.supabaseAnonKey.startsWith("YOUR_") ||
        !window.supabase) return;
    try {
      const client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
      const { data, error } = await client.from("app_settings").select("results").eq("id", 1).single();
      if (!error && data && validConfig(data.results)) results = data.results;
    } catch (e) { console.warn("設定の読み込みに失敗しました", e); }
  }
  function choose() {
    const total = results.reduce((s, x) => s + x.probability, 0);
    if (total !== 1000) return results[0];
    const random = new Uint32Array(1);
    crypto.getRandomValues(random);
    let point = random[0] % 1000;
    for (const item of results) {
      if (point < item.probability) return item;
      point -= item.probability;
    }
    return results[results.length - 1];
  }
  async function draw() {
    $("draw-button").disabled = true;
    show("drawing");
    await new Promise(resolve => setTimeout(resolve, 2100));
    const result = choose();
    $("result-name").textContent = result.name;
    $("result-message").textContent = messages[result.name] || "今日もあなたに、よいご縁がありますように。";
    show("result");
    $("draw-button").disabled = false;
  }
  $("draw-button").addEventListener("click", draw);
  $("again-button").addEventListener("click", draw);
  $("home-button").addEventListener("click", () => show("home"));
  loadSettings();
})();
