(() => {
  "use strict";
  // Original wooden fortune-stick rattle, synchronized with the 2.1 s video.
  const duration=2.1;
  function samples(sr=44100){
    const a=new Float32Array(Math.round(duration*sr));let seed=0xC451;
    const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    // Box reverses direction on each half-cycle; small clusters represent
    // individual wooden sticks hitting the inside, not a metal bell.
    for(let k=0;k<14;k++){
      const base=.11+k*.137;
      for(let j=0;j<4;j++){
        const t=base+j*.012+(rng()-.5)*.009,start=Math.round(t*sr);
        const level=(.28+.20*rng())*(j===0?1:.64), f1=520+1100*rng(), f2=1200+1300*rng();
        let low=0, tonePhase=rng()*Math.PI*2;
        for(let i=0;i<Math.min(Math.round(.061*sr),a.length-start);i++){
          const s=i/sr,w=2*rng()-1;low+=.26*(w-low);
          const attack=Math.min(1,s/.0013);
          const dry=(.95*(w-low)+.65*Math.sin(2*Math.PI*f1*s+tonePhase)+.26*Math.sin(2*Math.PI*f2*s))*Math.exp(-s/.0095);
          const body=.55*Math.sin(2*Math.PI*(165+40*j)*s)*Math.exp(-s/.019);
          a[start+i]+=level*attack*(dry+body);
        }
      }
    }
    let peak=0;for(let i=0;i<a.length;i++){a[i]=Math.tanh(a[i]);peak=Math.max(peak,Math.abs(a[i]));}
    if(peak>.84)for(let i=0;i<a.length;i++)a[i]*=.84/peak;
    return a;
  }
  function play(audio){
    if(!audio||typeof audio.createBuffer!=="function") return ()=>{};
    let src,g;
    try{
      const hz=audio.sampleRate||44100,pcm=samples(hz),buf=audio.createBuffer(1,pcm.length,hz);
      buf.getChannelData(0).set(pcm);src=audio.createBufferSource();g=audio.createGain();
      src.buffer=buf;g.gain.value=.84;src.connect(g);g.connect(audio.destination);
      let stopped=false;
      const clean=()=>{try{src.disconnect();g.disconnect();}catch(e){}};
      src.onended=()=>{stopped=true;clean();};src.start();
      return ()=>{if(!stopped){stopped=true;try{src.stop();}catch(e){}clean();}};
    }catch(e){return ()=>{};}
  }
  const api={samples,play,duration};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else window.OMIKUJI_RATTLE=api;
})();
