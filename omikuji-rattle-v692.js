(() => {
  "use strict";
  // Original synthetic wooden-lot foley: dry, irregular stick-slip friction
  // and short diffuse contacts, following the existing 2.1-second arm motion.
  // No bell, melody, or long ringing oscillators.
  const duration=2.1;
  function samples(sr=44100){
    sr=Math.max(8000,Math.round(sr));
    const pcm=new Float32Array(Math.round(sr*duration));
    let seed=0xE42A7C93;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const noise=()=>2*random()-1;
    const clamp=(x,l=0,h=1)=>Math.min(h,Math.max(l,x));
    const tau=2*Math.PI;
    const alpha=(hz)=>1-Math.exp(-tau*Math.min(hz,sr*.44)/sr);
    // A normal box rotates back and forth 14 times in the same animation.
    // A continuous bed of overlapping slips is stronger between reversals.
    // Several lowpass stages are differenced for a broad, woody rasp rather
    // than electronic tones or high, tinny hiss.
    let low=0,mid=0,high=0,slow=0,grain=0,grainTarget=0,grainCounter=0;
    const aL=alpha(300),aM=alpha(1450),aH=alpha(3750),aS=alpha(38),aG=alpha(620);
    for(let i=0;i<pcm.length;i++){
      const t=i/sr,phase=(t-.11)*Math.PI/.137;
      const motion=Math.abs(Math.sin(phase));
      const edge=clamp(t/.075)*clamp((duration-.012-t)/.115);
      if(grainCounter--<=0){grainTarget=.20+random()*.92;grainCounter=Math.round(sr*(.0018+random()*.007));}
      grain+=aG*(grainTarget-grain);
      const w=noise();
      low+=aL*(w-low);mid+=aM*(w-mid);high+=aH*(w-high);slow+=aS*(noise()-slow);
      const rasp=(mid-low)*1.05+(high-mid)*.49;
      const rub=(low*.37+rasp*.94);
      pcm[i]+=edge*(.21+.79*Math.pow(motion,.65))*(.44+.45*grain+.8*slow)*rub*.38;
    }

    // Individual stick-slip drags. Their edges are uneven instead of sharing
    // an identical envelope, simulating wood sliding against wood.
    function scrape(at,len,level){
      const start=Math.round(at*sr),n=Math.round(len*sr);
      let lp=0,upper=0,rough=0;
      const a1=alpha(370+random()*360),a2=alpha(1800+random()*1500),aR=alpha(100+random()*310);
      let f=.65+random()*.5;
      for(let j=0;j<n;j++){
        const index=start+j;if(index<0||index>=pcm.length)continue;
        const u=j/n,w=noise();
        lp+=a1*(w-lp);upper+=a2*(w-upper);rough+=aR*(noise()-rough);
        const env=Math.pow(Math.sin(Math.PI*u),.8)*(.78+rough*1.4);
        pcm[index]+=level*env*(.77*(upper-lp)+.30*lp)*f;
      }
    }

    // A wooden stick contact excites broadband noise: the low "tok" dies
    // within milliseconds and the attack is a muted dry tick. Each contact
    // has a different random mode frequency and damping, with no sustained
    // tonal tail. This is a bank of very short impulse responses, not notes.
    function contact(at,level,heavy){
      const start=Math.round(at*sr);
      const n=Math.round(sr*(heavy?.030:.021));
      const f0=(heavy?240:390)+random()*(heavy?390:750);
      const f1=1100+random()*1450;
      const damping0=(heavy?.0055:.0034)*(0.6+random()*.8);
      const damping1=.0017+random()*.0025;
      const a=alpha(heavy?1900:3000),b=alpha(heavy?360:600);
      let bright=0,body=0;
      for(let j=0;j<n;j++){
        const index=start+j;if(index<0||index>=pcm.length)continue;
        const x=j/sr,w=noise(),attack=Math.min(1,x/.00038);
        bright+=a*(w-bright);body+=b*(w-body);
        const impulse=(bright-body)*Math.exp(-x/(heavy?.0032:.0019));
        const resonance=(.38*Math.sin(tau*f0*x)*Math.exp(-x/damping0)+
          .10*Math.sin(tau*f1*x)*Math.exp(-x/damping1))*(heavy?1.12:.75);
        pcm[index]+=level*attack*(1.15*impulse+resonance);
      }
    }

    // Linked but deliberately irregular clusters around the motion changes.
    for(let k=0;k<14;k++){
      const base=.11+k*.137;
      const effort=(.68+random()*.43)*(k===0?.8:k===13?.72:1);
      // A lot of fine rubbing across the travel interval, not evenly spaced beeps.
      for(let j=0;j<4+Math.floor(random()*3);j++){
        const t=base-.079+random()*.135;
        scrape(t,.016+random()*.036,effort*(.11+random()*.16));
      }
      const count=5+Math.floor(random()*6);
      contact(base+(random()-.5)*.018,effort*(.31+random()*.14),true);
      for(let j=0;j<count;j++){
        const t=base-.034+random()*.103;
        contact(t,effort*(.11+random()*.20),random()<.19);
      }
    }
    // First sticks beginning to move and a few settling against the box after
    // the final shake.
    scrape(.012,.08,.20);
    contact(1.951,.25,true);
    contact(1.979,.17,false);
    contact(2.013,.14,false);
    scrape(1.96,.073,.095);

    // Leveling rather than hard clipping; slight final taper prevents pops.
    let mean=0;for(const x of pcm)mean+=x;mean/=pcm.length;
    let peak=0;
    for(let i=0;i<pcm.length;i++){
      const t=i/sr,edge=clamp(t/.014)*clamp((duration-t)/.050);
      pcm[i]=Math.tanh((pcm[i]-mean)*1.38)*edge;
      peak=Math.max(peak,Math.abs(pcm[i]));
    }
    const gain=peak>0?.75/peak:1;
    for(let i=0;i<pcm.length;i++)pcm[i]*=gain;
    return pcm;
  }
  // The actual web app plays this buffer from the user-activated AudioContext;
  // the MP4 remains muted in-page, so the sound is never played twice.
  function play(audio){
    if(!audio||typeof audio.createBuffer!=="function")return ()=>{};
    let src,gain;
    try{
      const rate=audio.sampleRate||44100,pcm=samples(rate),buf=audio.createBuffer(1,pcm.length,rate);
      buf.getChannelData(0).set(pcm);src=audio.createBufferSource();gain=audio.createGain();
      src.buffer=buf;gain.gain.value=.84;src.connect(gain);gain.connect(audio.destination);
      let stopped=false;
      const cleanup=()=>{try{src.disconnect();gain.disconnect();}catch(e){}};
      src.onended=()=>{stopped=true;cleanup();};
      src.start();
      return ()=>{if(!stopped){stopped=true;try{src.stop();}catch(e){}cleanup();}};
    }catch(e){return ()=>{};}
  }
  const api={samples,play,duration};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else window.OMIKUJI_RATTLE=api;
})();
