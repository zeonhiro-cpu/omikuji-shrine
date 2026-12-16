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
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase) throw new Error("接続設定がありません");
    const client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const { data, error } = await client.from("app_settings").select("results").eq("id", 1).single();
    if (error || !data || !validConfig(data.results)) throw new Error("設定取得失敗");
    results = data.results;
  }
  let busy = false;
  let audio;
  function chime(notes) {
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      notes.forEach((hz,i) => {
        const o=audio.createOscillator(), g=audio.createGain(), t=audio.currentTime+i*.15;
        o.type="sine"; o.frequency.value=hz; g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(.12,t+.025); g.gain.exponentialRampToValueAtTime(.0001,t+.65); o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t+.7);
      });
    } catch(e) {}
  }
  function choose() {
    const total = results.reduce((s, x) => s + x.probability, 0);
    if (total !== 1000) return results[0];
    const random = new Uint32Array(1);
    do { crypto.getRandomValues(random); } while (random[0] >= 4294967000);
    let point = random[0] % 1000;
    for (const item of results) {
      if (point < item.probability) return item;
      point -= item.probability;
    }
    return results[results.length - 1];
  }
  async function draw() {
    if (busy) return;
    busy = true;
    $("draw-button").disabled = true;
    $("load-error").textContent = "";
    chime([880,1320]);
    try { await loadSettings(); } catch(e) {
      show("home"); $("load-error").textContent = "設定を取得できません。通信を確認してもう一度お試しください。";
      busy=false; $("draw-button").disabled=false; return;
    }
    $("draw-art").src = "miko-draw.webp";
    $("draw-art").classList.add("ringing");
    $("draw-title").textContent = "運勢を占っています…";
    show("drawing");
    chime([660,880,660,1100]);
    await new Promise(resolve => setTimeout(resolve, 2100));
    $("draw-art").classList.remove("ringing");
    $("draw-art").src = "miko-paper.webp";
    $("draw-title").textContent = "おみくじを開いています…";
    await new Promise(resolve => setTimeout(resolve, 1100));
    const result = choose();
    const premium = result.effect === "premium";
    const special = result.effect === "special";
    $("result-art").src = premium ? "miko-great.webp" : "miko-paper.webp";
    $("result").classList.toggle("special-luck", special);
    $("result").classList.toggle("premium-luck", premium);
    $("result").querySelector(".result-sparkle").textContent = premium ? "✦ ✨ ✦ ✨ ✦" : special ? "🌸 ✦ 🌸" : "✦ ◇ ✦";
    $("result").querySelector(".result-mascot span").textContent = premium ? "特別なご縁におめでとうございます！" : "おめでとうございます♪";
    $("result-name").textContent = result.name;
    $("result-message").textContent = messages[result.name] || "今日もあなたに、よいご縁がありますように。";
    $("result").classList.toggle("great-luck", premium);
    show("result");
    chime(premium ? [523,659,784,1047,1319,1568,2093] : special ? [784,988,1175,1568] : [660,880]);
    busy=false;
    $("draw-button").disabled = false;
  }
  $("draw-button").addEventListener("click", draw);
  $("again-button").addEventListener("click", draw);
  $("home-button").addEventListener("click", () => show("home"));

})();
