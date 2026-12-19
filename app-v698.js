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
  let lastResultSource = null, lastResultGain = null;
  let decodeContext = null;
  const kinds = ["premium","special","normal","sad","very-sad"];
  const downloaded = new Map(kinds.map(kind => [kind,
    typeof window.fetch === "function"
      ? window.fetch("se-v694-" + kind + ".mp3").then(r => r.ok ? r.arrayBuffer() : null).catch(() => null)
      : Promise.resolve(null)
  ]));
  const soundBuffers = new Map();

  // Recovery is shared between foreground events and the actual draw gesture.
  const audioRecovery = window.GAME_AUDIO_RECOVERY.create(() => {
    stopResultSound();
    shakeStop();
    shakeStop = () => {};
  });
  function prepareAudio() {
    const ticket = audioRecovery.unlock();
    if (!ticket) return null;
    const audio = ticket.context;
    if (decodeContext !== audio) {
      decodeContext = audio;
      for (const [kind, pending] of downloaded) {
        if (soundBuffers.has(kind)) continue;
        pending.then(bytes => {
          if (bytes && audio.state !== "closed" && audio.decodeAudioData) {
            return audio.decodeAudioData(bytes.slice(0)).then(buffer => soundBuffers.set(kind, buffer));
          }
        }).catch(() => {});
      }
    }
    return ticket;
  }
  function stopResultSound() {
    const source = lastResultSource, gain = lastResultGain;
    lastResultSource = null; lastResultGain = null;
    if (source) {
      try { source.stop(); } catch(e) {}
      try { source.disconnect(); } catch(e) {}
    }
    if (gain) { try { gain.disconnect(); } catch(e) {} }
  }
  // A short drum-shaped fallback only for a missing/not-yet-decoded recording.
  // Real result cues normally use the provided taiko sample and its edited variants.
  function fallbackDrum(kind, audio) {
    if (!audio || typeof audio.createBuffer !== "function") return null;
    const rate = audio.sampleRate || 44100;
    const patterns = {
      normal: [[0,112,.6],[.16,103,.85]],
      special: [[0,151,.37],[.19,139,.5],[.37,127,.64],[.565,105,.87]],
      premium: [[0,164,.28],[.165,152,.37],[.314,143,.43],[.445,135,.53],[.564,123,.61],[.67,115,.68],[.79,132,.7],[.925,98,1]],
      sad: [[0,92,.42],[.415,76,.58]],
      "very-sad": [[0,84,.48],[.61,65,.66]]
    };
    const hits = patterns[kind] || patterns.normal;
    const duration = hits[hits.length - 1][0] + (kind === "very-sad" ? 1.5 : kind === "sad" ? 1.1 : .95);
    const buffer = audio.createBuffer(1, Math.ceil(rate * duration), rate);
    const out = buffer.getChannelData(0);
    let seed = 0x6b39a0;
    const random = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1; };
    for (const [at, hz, level] of hits) {
      const start = Math.round(at * rate);
      let noiseLP = 0;
      for (let j = 0; start+j < out.length; j++) {
        const t = j/rate;
        const slow = kind === "sad" || kind === "very-sad" ? 1.35 : 1;
        const attack = Math.min(1,t/.003);
        const phase = 2*Math.PI*hz*(t+.002*(1-Math.exp(-t/.035)));
        const body = Math.sin(phase)*Math.exp(-t/(.16*slow)) +
          .50*Math.sin(phase*1.43)*Math.exp(-t/(.084*slow)) +
          .24*Math.sin(phase*2.83)*Math.exp(-t/.049);
        noiseLP += .13*(random()-noiseLP);
        const contact = noiseLP*Math.exp(-t/.012)*1.3;
        out[start+j] += level*attack*(body*.43+contact*.3);
      }
    }
    for(let i=0;i<out.length;i++)out[i]=Math.tanh(out[i])* .77;
    return buffer;
  }
  // Result-only volume boost: 0.84 was the previous setting. 1.68 = 2x.
  // Respect peak headroom for louder recordings, without changing the box rattle.
  const RESULT_GAIN = 1.68;
  const RESULT_PEAK_LIMIT = 0.90;
  function resultGain(buffer) {
    let peak = 0;
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const samples = buffer.getChannelData(ch);
      for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    }
    return peak > 0 ? Math.min(RESULT_GAIN, RESULT_PEAK_LIMIT / peak) : RESULT_GAIN;
  }
  async function playResultSound(kind, ticket) {
    try {
      const audio = await audioRecovery.ready(ticket);
      if (!audio || audioRecovery.current(ticket) !== audio) return;
      const buffer = soundBuffers.get(kind) || fallbackDrum(kind, audio);
      if (!buffer) return;
      stopResultSound();
      const source = audio.createBufferSource(), gain = audio.createGain();
      source.buffer = buffer;
      gain.gain.value = resultGain(buffer);
      source.connect(gain);
      gain.connect(audio.destination);
      lastResultSource = source; lastResultGain = gain;
      source.onended = () => {
        if(lastResultSource === source) { lastResultSource = null; lastResultGain = null; }
        try { source.disconnect(); gain.disconnect(); } catch(e) {}
      };
      source.start();
    } catch(e) { /* Result display remains usable even if audio is unavailable. */ }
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
  // All result images are displayed without cropping.
  function frameResult(img){img.style.objectPosition="50% 50%";}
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
    let audioTicket = null;
    try { audioTicket = prepareAudio(); } catch(e) {}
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
    $("draw-art").src = "miko-v68-box.webp";
    $("draw-art").alt = "おみくじ箱を両手で持って振るカシオレ巫女";
    $("doki-text").hidden = true;
    $("draw-note").textContent = "ガシャガシャ…願いをこめて";
    $("draw-title").textContent = "運勢を占っています…";
    const shakeAudio = await audioRecovery.ready(audioTicket);
    show("drawing");
    const reduced=typeof window.matchMedia==="function"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(!reduced)startShakeVideo();
    shakeStop=shakeAudio && audioRecovery.current(audioTicket) === shakeAudio && window.OMIKUJI_RATTLE?window.OMIKUJI_RATTLE.play(shakeAudio):()=>{};
    await new Promise(resolve => setTimeout(resolve, 2100));
    stopShakeVideo();
    $("draw-art").src = "miko-v67-doki.webp";
    $("draw-art").alt = "おみくじの紙を持ってドキドキしながら結果を待つカシオレ巫女";
    $("doki-text").hidden = false;
    $("draw-title").textContent = "確認中…";
    $("draw-note").textContent = "どんな運勢かな？";
    await new Promise(resolve => setTimeout(resolve, 1100));
    const effect = selected.kind;
    const modes = {
      normal: ["miko-v69-paper.webp", "✦ ◇ ✦", "今日も素敵な一日になりますように♪"],
      special: ["miko-v69-special-old.webp", "🌸 ♡ 🌸", "素敵なご縁におめでとう♪"],
      premium: ["miko-v69-premium-old.webp", "✦ ✨ ✦ ✨ ✦", "最高のご縁におめでとう！！"],
      sad: ["miko-v69-sad-old.webp", "💧 ◇ 💧", "焦らず、ゆっくり過ごしてね。"],
      "very-sad": ["miko-v69-very-sad-old.webp", "☔ 💧 ☔", "明日はきっといい日になりますように。"]
    };
    const [, symbols, greeting] = modes[effect];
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
    await playResultSound(effect, audioTicket);
    busy=false;
    $("draw-button").disabled = false;
    $("again-button").disabled=false;
    $("home-button").disabled=false;
  }
  // Keep one shared streaming mirror state across all three screens.
  // Mirror visual parents, not the video itself or any of the control buttons.
  let mirrored = false;
  const mirrorButtons = [$("home-mirror-button"), $("drawing-mirror-button"), $("mirror-button")];
  function updateMirror() {
    $("app-scene").dataset.mirrored = String(mirrored);
    $("result-display").dataset.mirrored = String(mirrored);
    for (const button of mirrorButtons) {
      button.setAttribute("aria-pressed", String(mirrored));
      button.textContent = mirrored ? "反転解除" : "左右反転";
    }
  }
  for (const button of mirrorButtons) {
    button.addEventListener("click", () => { mirrored = !mirrored; updateMirror(); });
  }
  updateMirror();

  $("draw-button").addEventListener("click", draw);
  $("again-button").addEventListener("click", draw);
  $("home-button").addEventListener("click", () => { stopResultSound(); show("home"); });

})();
