(() => {
  const modes = [
    ["premium","最上級（猫と大喜び）","premium","miko-v65-premium.webp"],
    ["special","特別1（猫とハート）","special","miko-v65-special1.webp"],
    ["special2","特別2（猫を抱っこ）","special","miko-v65-special2.webp"],
    ["normal","通常（従来のおみくじ）","normal","miko-v65-paper.webp"],
    ["normal1","通常1（おみくじ）","normal","miko-v65-normal1.webp"],
    ["normal2","通常2（頬杖）","normal","miko-v65-normal2.webp"],
    ["normal3","通常3（ピース）","normal","miko-v65-normal3.webp"],
    ["normal4","通常4（お団子）","normal","miko-v65-normal4.webp"],
    ["normal5","通常5（狐のお面）","normal","miko-v65-normal5.webp"],
    ["normal6","通常6（和傘）","normal","miko-v65-normal6.webp"],
    ["normal7","通常7（マフラー）","normal","miko-v65-normal7.webp"],
    ["normal8","通常8（居眠り）","normal","miko-v65-normal8.webp"],
    ["normal-random","通常ランダム（1〜8）","normal",null],
    ["sad1","悲しい1（猫と涙目）","sad","miko-v65-sad1.webp"],
    ["sad2","悲しい2（しょんぼり）","sad","miko-v65-sad2.webp"],
    ["sad","悲しい（従来）","sad","miko-v65-sad-old.webp"],
    ["very-sad","大悲しい（涙・雨）","very-sad","miko-v65-very-sad-old.webp"],
    ["very-sad2","大悲しい2（泣き疲れ）","very-sad","miko-v65-verysad2.webp"],
    ["premium-old","最上級（従来）","premium","miko-v65-premium-old.webp"],
    ["special-old","特別（従来）","special","miko-v65-special-old.webp"]
  ].map(([id,label,kind,art]) => ({id,label,kind,art}));
  const byId = new Map(modes.map(x => [x.id,x]));
  const normalize = id => byId.has(id) ? id : "normal";
  const get = id => byId.get(normalize(id));
  const resolve = id => id === "normal-random" ? get("normal"+(1+Math.floor(Math.random()*8))) : get(id);
  window.OMIKUJI_EFFECTS = {modes, normalize, get, resolve};
})();
