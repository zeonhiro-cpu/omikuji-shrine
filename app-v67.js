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
    $("app-scene").dataset.screen=id;
    if(typeof window.scrollTo==="function")window.scrollTo(0,0);
  }
  function validConfig(list) {
    return Array.isArray(list) && list.length > 0 &&
      list.every(x => typeof x.name === "string" && x.name.trim() && Number.isInteger(x.probability) && x.probability >= 0) &&
      list.reduce((sum, x) => sum + x.probability, 0) === 1000;
  }
  let client;
  async function loadSettings() {
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase) throw new Error("接続設定がありません");
    client ||= window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    const { data, error } = await client.from("app_settings").select("results").eq("id", 1).single();
    if (error || !data || !validConfig(data.results)) throw new Error("設定取得失敗");
    results = data.results;
  }
  let busy = false;
  let audio;
  let lastResultSource = null;
  let decodeStarted = false;
  const kinds = ["premium","special","normal","sad","very-sad"];
  const downloaded = new Map(kinds.map(kind => [kind,
    typeof window.fetch === "function"
      ? window.fetch("se-v63-" + kind + ".wav").then(r => r.ok ? r.arrayBuffer() : null).catch(() => null)
      : Promise.resolve(null)
  ]));
  const soundBuffers = new Map();

  // Start/resume the audio context inside the user's draw click (including iPhone).
  function prepareAudio() {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const resumed = audio.resume();
    if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
    if (!decodeStarted) {
      decodeStarted = true;
      for (const [kind, pending] of downloaded) {
        pending.then(bytes => {
          if (bytes && audio.decodeAudioData) {
            return audio.decodeAudioData(bytes.slice(0)).then(buffer => soundBuffers.set(kind, buffer));
          }
        }).catch(() => {});
      }
    }
  }
  function stopResultSound() {
    if (lastResultSource) {
      try { lastResultSource.stop(); } catch(e) {}
      lastResultSource = null;
    }
  }
  function playResultSound(kind, fallback) {
    try {
      const buffer = soundBuffers.get(kind);
      if (!audio || !buffer) {
        // If a very slow connection or browser restriction means the file is not ready,
        // use a distinctive synthesized cue instead of playing a late result sound.
        const cues = {
          premium: [523,659,784,1047],
          special: [784,988,1175,1568],
          normal: [523,659,784],
          sad: [110],
          "very-sad": [147,73]
        };
        chime(cues[kind] || fallback, kind === "premium" ? "triangle" : "sine", kind === "very-sad" ? .36 : .15);
        return;
      }
      stopResultSound();
      const source = audio.createBufferSource(), gain = audio.createGain();
      source.buffer = buffer;
      gain.gain.value = .72;
      source.connect(gain);
      gain.connect(audio.destination);
      lastResultSource = source;
      source.onended = () => {
        if(lastResultSource === source) lastResultSource = null;
        try { source.disconnect(); gain.disconnect(); } catch(e) {}
      };
      source.start();
    } catch(e) { chime(fallback); }
  }
  function chime(notes, type="sine", spacing=.15) {
    try {
      prepareAudio();
      notes.forEach((hz,i) => {
        const o=audio.createOscillator(), g=audio.createGain(), t=audio.currentTime+i*spacing;
        o.type=type; o.frequency.value=hz; g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(.12,t+.025); g.gain.exponentialRampToValueAtTime(.0001,t+.65); o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t+.7);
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
  // Focus on faces, charms, and cats in the original high-resolution result
  // images. Only side scenery is cropped by the portrait UI, never stretched.
  const focusPositions={"paper":"67%","special1":"35%","special2":"43%","premium":"46%","normal5":"47%","normal6":"47%","normal8":"50%","verysad2":"50%"};
  function frameResult(img,path){
    const key=path.replace(/^miko-v65-/,"").replace(/\.webp$/,"");
    img.style.objectPosition=(focusPositions[key]||"50%")+" 50%";
  }
  let shakeStop=()=>{},shakeSequence=0;
  function startShakeVideo(){
    const v=$("shake-video");
    if(typeof v.play!=="function")return;
    const sequence=++shakeSequence;v.muted=true;v.hidden=false;
    try{
      v.currentTime=0;
      const p=v.play();
      if(p&&typeof p.catch==="function")p.catch(()=>{if(sequence===shakeSequence)v.hidden=true;});
    }catch(e){v.hidden=true;}
  }
  function stopShakeVideo(){
    shakeSequence++;const v=$("shake-video");v.hidden=true;
    if(typeof v.pause==="function")v.pause();
    shakeStop();shakeStop=()=>{};
  }
  async function draw() {
    if (busy) return;
    busy = true;
    stopResultSound();
    $("draw-button").disabled = true;
    $("again-button").disabled = true;
    $("home-button").disabled = true;
    $("load-error").textContent = "";
    try { prepareAudio(); } catch(e) {}
    try { await loadSettings(); } catch(e) {
      show("home"); $("load-error").textContent = "設定を取得できません。通信を確認してもう一度お試しください。";
      busy=false; $("draw-button").disabled=false; $("again-button").disabled=false; $("home-button").disabled=false; return;
    }
    // Pick once from the freshly loaded settings. Start the HD image download
    // during the existing draw/suspense animation, without changing its timing.
    const result = choose();
    const selected = window.OMIKUJI_EFFECTS.resolve(result.effect);
    const resultArt = $("result-art");
    resultArt.src = selected.art;
    frameResult(resultArt,selected.art);
    resultArt.alt = "カシオレ巫女・" + selected.label;
    if (typeof resultArt.decode === "function") resultArt.decode().catch(() => {});
    $("draw-art").src = "miko-v67-box.webp";
    $("draw-art").alt = "おみくじ箱を両手で持って振るカシオレ巫女";
    $("draw-art").classList.add("ringing");
    $("doki-text").hidden = true;
    $("draw-note").textContent = "ガシャガシャ…願いをこめて";
    $("draw-title").textContent = "運勢を占っています…";
    show("drawing");
    const reduced=typeof window.matchMedia==="function"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(!reduced)startShakeVideo();
    shakeStop=window.OMIKUJI_RATTLE?window.OMIKUJI_RATTLE.play(audio):()=>{};
    await new Promise(resolve => setTimeout(resolve, 2100));
    stopShakeVideo();
    $("draw-art").classList.remove("ringing");
    $("draw-art").src = "miko-v67-doki.webp";
    $("draw-art").alt = "おみくじの紙を持ってドキドキしながら結果を待つカシオレ巫女";
    $("doki-text").hidden = false;
    $("draw-title").textContent = "確認中…";
    $("draw-note").textContent = "どんな運勢かな？";
    await new Promise(resolve => setTimeout(resolve, 1100));
    const effect = selected.kind;
    const modes = {
      normal: ["miko-v65-paper.webp", "✦ ◇ ✦", "今日も素敵な一日になりますように♪", [660,880]],
      special: ["miko-v65-special-old.webp", "🌸 ♡ 🌸", "素敵なご縁におめでとう♪", [784,988,1175,1568]],
      premium: ["miko-v65-premium-old.webp", "✦ ✨ ✦ ✨ ✦", "最高のご縁におめでとう！！", [523,659,784,1047,1319,1568,2093]],
      sad: ["miko-v65-sad-old.webp", "💧 ◇ 💧", "焦らず、ゆっくり過ごしてね。", [523,440,392]],
      "very-sad": ["miko-v65-very-sad-old.webp", "☔ 💧 ☔", "明日はきっといい日になりますように。", [440,349,294,262]]
    };
    const [, symbols, greeting, notes] = modes[effect];
    const reward = typeof result.reward === "string" ? result.reward.trim() : "";
    $("reward-name").textContent = reward;
    $("reward-card").hidden = !reward;
    $("app-scene").dataset.reward=reward?"yes":"none";
    $("result").className = "screen " + effect + "-luck";
    $("result").querySelector(".result-sparkle").textContent = symbols;
    $("result").querySelector(".result-mascot span").textContent = greeting;
    $("result-name").textContent = result.name;
    $("result-message").textContent = effect === "sad" ? "今日は無理せず、自分を大切に。" : effect === "very-sad" ? "うまくいかない日もあるよ。あたたかくして休んでね。" : messages[result.name] || "今日もあなたに、よいご縁がありますように。";
    $("doki-text").hidden = true;
    show("result");
    const layer = $("effect-particles");
    layer.replaceChildren();
    if (effect !== "normal") {
      const chars = effect === "premium" ? ["✦","✨","◆","🎊"] : effect === "special" ? ["🌸","♡","✧"] : ["💧","│"];
      for(let i=0;i<(effect === "premium" ? 45 : effect === "very-sad" ? 36 : 22);i++) {
        const el=document.createElement("span"); el.textContent=chars[i%chars.length]; el.style.left=Math.random()*100+"%"; el.style.animationDelay=Math.random()*2+"s"; el.style.animationDuration=2+Math.random()*2+"s"; layer.append(el);
      }
    }
    playResultSound(effect, notes);
    busy=false;
    $("draw-button").disabled = false;
    $("again-button").disabled=false;
    $("home-button").disabled=false;
  }
  $("draw-button").addEventListener("click", draw);
  $("again-button").addEventListener("click", draw);
  $("home-button").addEventListener("click", () => { stopResultSound(); show("home"); });

})();
