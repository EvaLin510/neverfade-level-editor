// Copied from the game repository by scripts/copy-game-audio.mjs. Do not edit here.
const DATA = { config: {} };
// NO HUMAN SOUND OF ANY KIND, ever (user decision 2027-01-02): no voice, breath, cry,
// grunt, hum, choir, clap, whistle or heartbeat, for players, monsters or music.
// Every sound in the game, made here from noise, struck wood, skin and metal and
// strings, all heard in the same small clearing. No samples and no downloads, so
// nothing needs a licence. Pure functions: a recipe returns mono Float32Array at
// SoundBank.RATE and never touches the page (tests run it without a browser).
// To add a sound: add a line to SFX. To use a recorded file instead: give the
// line {src:'https://…'} or a data: address in place of make.
// A named function, so AudioEngine can run a copy of it in a background worker.
function makeSoundBank(){
 const RATE=24000,TAU=Math.PI*2,hz=midi=>440*2**((midi-69)/12);
 const silence=sec=>new Float32Array(Math.ceil(sec*RATE));
 // Seeded, so a sound is the same on every phone and in every test.
 const noiseFrom=seed=>{let a=seed>>>0;return()=>{a=a+0x6D2B79F5>>>0;let t=Math.imul(a^a>>>15,a|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/2147483648-1;};};
 const ease=(from,to,q)=>from*(to/from)**Math.min(1,Math.max(0,q));

 // --- Materials: each adds itself into `out` from `at` seconds on ---
 // Struck things ring at a few fixed ratios and die away: [ratio, level, seconds].
 const TINE=[[1,1,.62],[2.004,.16,.3],[3.01,.05,.16],[6.27,.17,.045]],WOOD=[[1,1,.032],[2.57,.5,.018],[4.9,.22,.009]],CLAY=[[1,1,.34],[2.41,.42,.17],[3.9,.2,.09],[5.3,.1,.05]],METAL=[[1,1,.42],[2.76,.5,.26],[5.4,.3,.15],[8.9,.14,.07]];
 function ring(out,at,f,gain,modes,stretch=1){
  const start=Math.round(at*RATE);
  for(const[ratio,level,sec]of modes){
   const w=TAU*f*ratio/RATE;if(w>2.9)continue;
   const fall=Math.exp(-1/(sec*stretch*RATE)),n=Math.min(out.length-start,Math.ceil(sec*stretch*RATE*7)),k=2*Math.cos(w);
   // A resonator: one multiply per sample instead of a sine.
   let y1=-Math.sin(w),y2=-Math.sin(2*w),e=gain*level;
   for(let i=0;i<n;i++){const y=k*y1-y2;y2=y1;y1=y;out[start+i]+=y*e*Math.min(1,i/24);e*=fall;}
  }
 }
 // Air and friction: noise through a moving band. shape(q) is the loudness, 0 to 1.
 function air(out,at,sec,gain,from,to,width,shape,seed=7,mid=null){
  const start=Math.round(at*RATE),n=Math.min(out.length-start,Math.ceil(sec*RATE)),next=noiseFrom(seed);let low=0,band=0;
  for(let i=0;i<n;i++){
   const q=i/n,f=mid===null?ease(from,to,q):q<.5?ease(from,mid,q*2):ease(mid,to,q*2-1),g=2*Math.sin(Math.PI*Math.min(f,RATE/6.5)/RATE);
   low+=g*band;const high=next()-low-width*band;band+=g*high;out[start+i]+=band*width*gain*shape(q);
  }
 }
 const puff=q=>Math.sin(Math.PI*Math.min(1,q))**2,burst=q=>Math.min(1,q*24)*(1-q)**3,swell=q=>q*q*(1-q)*6.75;
 // A drum skin: the pitch drops as the blow settles.
 function skin(out,at,from,to,sec,gain){
  const start=Math.round(at*RATE),n=Math.min(out.length-start,Math.ceil(sec*RATE*4));let p=0;
  for(let i=0;i<n;i++){const t=i/RATE;p+=TAU*(to+(from-to)*Math.exp(-t/.022))/RATE;const s=Math.sin(p);out[start+i]+=(s+.22*Math.sin(2.13*p)*Math.exp(-t/.05))*gain*Math.exp(-t/sec)*Math.min(1,i/30);}
  air(out,at,.03,gain*.55,1500,500,.9,burst,31);
 }
 // A clay flute: nearly a pure tone, with breath at the start and a late vibrato.
 function breath(out,at,sec,midi,gain,{to=midi,rise=.05,fall=.12,vibrato=1,seed=3}={}){
  const start=Math.round(at*RATE),n=Math.min(out.length-start,Math.ceil(sec*RATE)),next=noiseFrom(seed);let p=0,hiss=0;
  for(let i=0;i<n;i++){
   const t=i/RATE,left=sec-t,bend=to===midi?0:(to-midi)*Math.min(1,t/sec*1.4),shake=vibrato*.09*Math.sin(TAU*4.9*t)*Math.min(1,Math.max(0,t-.28)*3);
   p+=TAU*hz(midi+bend+shake)/RATE;hiss+=(next()-hiss)*.35;
   out[start+i]+=(Math.sin(p)+.07*Math.sin(2*p)+.1*Math.sin(3*p)+.03*Math.sin(5*p)+hiss*(.05+.22*Math.exp(-t/.035)))*gain*Math.min(1,t/rise)*Math.min(1,Math.max(0,left)/fall);
  }
 }
 // A gut string, plucked near the bridge with the thumb.
 function string(out,at,midi,gain,sec,soft=.5,seed=11){
  const start=Math.round(at*RATE),dull=Math.min(.5,Math.max(.16,.5-(midi-45)*.015)),period=RATE/hz(midi)-dull,size=Math.floor(period),part=period-size,line=new Float32Array(size+1),next=noiseFrom(seed),pick=Math.max(1,Math.round(size*.19));let s=0;
  for(let pass=0;pass<2;pass++)for(let i=0;i<=size;i++){s+=(next()-s)*(1-soft);if(pass)line[i]=s;}
  let mean=0;for(const v of line)mean+=v/line.length;
  for(let i=0;i<=size;i++)line[i]-=mean;
  const shaped=line.map((v,i)=>v-line[(i+pick)%(size+1)]),n=Math.min(out.length-start,Math.ceil(sec*RATE)),keep=Math.exp(-6.9/(sec*hz(midi)));let pos=0,last=0;
  for(let i=0;i<n;i++){
   const a=shaped[pos],b=shaped[(pos+1)%(size+1)],v=a*part+b*(1-part);shaped[pos]=(v*(1-dull)+last*dull)*keep;last=v;pos=(pos+1)%(size+1);
   out[start+i]+=a*gain*Math.min(1,(n-i)/400);
  }
 }
 // The clearing: a short soft echo baked into the sound, so playing it costs nothing.
 function clearing(out,wet=.16){
  const combs=[691,773,857,947].map(size=>({line:new Float32Array(size),i:0,dull:0})),pass=[229,83].map(size=>({line:new Float32Array(size),i:0}));
  for(let n=0;n<out.length;n++){
   let echo=0;for(const c of combs){const v=c.line[c.i];c.dull+=(v-c.dull)*.45;c.line[c.i]=out[n]+c.dull*.72;c.i=(c.i+1)%c.line.length;echo+=v;}
   echo*=.25;for(const a of pass){const v=a.line[a.i],x=echo-v*.5;a.line[a.i]=x;a.i=(a.i+1)%a.line.length;echo=v+x*.5;}
   out[n]+=echo*wet;
  }
  return out;
 }
 // Many tiny things at once: gravel, chips, oil, coins. modes says what they are made of.
 function grains(out,at,sec,gain,count,low,high,modes=WOOD,stretch=.4,seed=6,shape=q=>1-q){
  const next=noiseFrom(seed);
  for(let i=0;i<count;i++){const q=(next()+1)/2;ring(out,at+q*sec,low*(high/low)**((next()+1)/2),gain*shape(q)*(.35+.65*Math.abs(next())),modes,stretch);}
 }
 const bubble=(out,at,from,to,sec,gain)=>{const start=Math.round(at*RATE),n=Math.min(out.length-start,Math.round(sec*RATE));let p=0;for(let i=0;i<n;i++){const q=i/n;p+=TAU*ease(from,to,q)/RATE;out[start+i]+=Math.sin(p)*gain*Math.min(1,q*12)*(1-q)**1.4;}};
 // Starts at once and is gone: for anything your own hand does.
 const snap=q=>Math.min(1,q*18)*(1-q)**2.2;
 // A slap: what makes a blow read as a blow on a small speaker.
 const slap=(out,at,gain,bright=1700,sec=.03,seed=29)=>air(out,at,sec,gain*2.2,bright,bright*.55,1.1,burst,seed);

 // --- Damage ---
 // The edge of a blow: full at its first sample, gone in a few thousandths of a second.
 const crack=(out,at,gain,sec=.0022,seed=51)=>{const start=Math.round(at*RATE),next=noiseFrom(seed),fall=Math.exp(-1/(sec*RATE));let e=gain*(next()<0?-1:1)*1.3;for(let i=0;i<sec*RATE*7&&start+i<out.length;i++){out[start+i]+=i?next()*e:e;e*=fall;}};
 // The body giving way: a tone that falls through the range a phone can play.
 const punch=(out,at,from,to,fall,sec,gain)=>{const start=Math.round(at*RATE),n=Math.min(out.length-start,Math.ceil(sec*RATE*5));let p=0;for(let i=0;i<n;i++){const t=i/RATE;p+=TAU*(to+(from-to)*Math.exp(-t/fall))/RATE;out[start+i]+=Math.cos(p)*gain*Math.exp(-t/sec);}};
 // Noise that starts at full and dies by half every `half` seconds, darker as it goes.
 const tear=(out,at,from,to,half,gain,seed=52)=>{const sec=half*7;air(out,at,sec,gain*2,from,to,1,q=>2**(-q*7),seed);};
 // Driven hard, as a blow too loud for the ear: this is what makes it sound like harm.
 const drive=(out,hard)=>{let peak=0;for(const v of out)peak=Math.max(peak,Math.abs(v));for(let i=0;i<out.length;i++)out[i]=Math.tanh(out[i]/(peak||1)*hard);};
 // The edge goes on last, undriven, so it always stands out in front of the body.
 const blow=(sec,hard,build,edge=null,wet=0)=>{const out=silence(sec);build(out);drive(out,hard);if(edge)edge(out);return forPhone(wet?clearing(out,wet):out);};

 // Loudness as a phone speaker gives it: almost nothing below 450 Hz. Every effect is
 // brought to the same level there (the loudest 60 ms), pressed a little where its
 // peaks would clip, so the table's db is what the player really hears.
 function phoneLoudness(x){
  const w=TAU*450/RATE,alpha=Math.sin(w)/1.414,c=Math.cos(w),b0=(1+c)/2/(1+alpha),a1=-2*c/(1+alpha),a2=(1-alpha)/(1+alpha),size=Math.round(.06*RATE),past=new Float32Array(size);let sum=0,loud=0;
  const st=[[0,0,0,0],[0,0,0,0]];
  for(let i=0;i<x.length;i++){let v=x[i];for(const s of st){const y=b0*(v-2*s[0]+s[1])-a1*s[2]-a2*s[3];s[1]=s[0];s[0]=v;s[3]=s[2];s[2]=y;v=y;}const e=v*v;sum+=e-past[i%size];past[i%size]=e;loud=Math.max(loud,sum);}
  return Math.sqrt(loud/size);
 }
 const LOUD=.17;
 function forPhone(out){
  for(let pass=0;pass<2;pass++){
   let peak=0;for(const v of out)peak=Math.max(peak,Math.abs(v));
   const scale=Math.min(LOUD/(phoneLoudness(out)||1),2.4/(peak||1));
   for(let i=0;i<out.length;i++){const v=out[i]*scale,m=Math.abs(v);out[i]=m<.6?v:Math.sign(v)*(.6+.35*Math.tanh((m-.6)/.35));}
  }
  const tail=Math.min(out.length,720);for(let i=0;i<tail;i++)out[out.length-1-i]*=i/tail;
  return out;
 }
 // Instruments only: full-range loudness, so the players of a tune stay in balance.
 function even(out){
  const win=Math.round(.04*RATE);let low=0,sum=0,loud=0,peak=0;const q=new Float32Array(win);
  const k=1-Math.exp(-TAU*260/RATE);
  for(let i=0;i<out.length;i++){low+=(out[i]-low)*k;const h=out[i]-low*.8,e=h*h;sum+=e-q[i%win];q[i%win]=e;loud=Math.max(loud,sum);peak=Math.max(peak,Math.abs(out[i]));}
  const scale=Math.min(.25/Math.sqrt(loud/win||1),.95/(peak||1)),tail=Math.min(out.length,720);
  for(let i=0;i<out.length;i++)out[i]*=scale*Math.min(1,(out.length-1-i)/tail);
  return out;
 }
 const cook=(sec,build,wet)=>{const out=silence(sec);build(out);return even(clearing(out,wet));};
 const fx=(sec,build,wet=.1)=>{const out=silence(sec);build(out);return forPhone(clearing(out,wet));};
 const coins=(out,at,gain=1,count=9)=>grains(out,at,.34,gain,count,3100,6200,METAL,.22,17);
 const gravel=(out,at,sec,gain,count=14,seed=6)=>grains(out,at,sec,gain,count,900,3200,WOOD,.3,seed);
 const sizzle=(out,at,sec,gain,seed=73,shape=q=>Math.min(1,q*10)*(1-q)**1.2)=>{air(out,at,sec,gain,5000,4200,.8,shape,seed);grains(out,at,sec,gain*.7,Math.round(sec*70),2600,5200,WOOD,.16,seed+1,shape);};
 const bell=(out,at,f,gain,stretch=1)=>ring(out,at,f,gain,METAL,stretch);
 // Brass and buzzers: plain stacked harmonics, never a mouth's resonances.
 const brass=(out,at,sec,midi,gain,parts=[1,.8,.62,.5,.38,.28,.2,.14],shape=q=>Math.min(1,q*9)*Math.min(1,(1-q)*5))=>{const start=Math.round(at*RATE),n=Math.min(out.length-start,Math.round(sec*RATE));for(const detune of[-.06,.06]){const w=TAU*hz(midi+detune)/RATE;parts.forEach((level,k)=>{if(level&&w*(k+1)<2.8)for(let i=0;i<n;i++)out[start+i]+=Math.sin(w*(k+1)*i)*level*gain*.16*shape(i/n);});}};
 const horn=(out,at,sec,midi,gain)=>brass(out,at,sec,midi,gain);

 const loopOf=(sec,build,peakAt=.6)=>{const over=.5,out=silence(sec+over);build(out,sec);const n=sec*RATE,m=over*RATE;for(let i=0;i<m;i++)out[i]=out[i]*Math.sqrt(i/m)+out[n+i]*Math.sqrt(1-i/m);const loop=out.slice(0,n);let peak=0;for(const v of loop)peak=Math.max(peak,Math.abs(v));return loop.map(v=>v*peakAt/peak);};

 // A moment after the monster or the branch gives way, one pop for each thing that fell.
 const loot=count=>fx(.5+count*.068,o=>{for(let i=0;i<count;i++){const at=.11+i*.068,up=2**([0,2,4,7,9,12,14,16][i]/12);bubble(o,at,560*up,1300*up,.05,1);bell(o,at+.022,1760*up,.42,.3);slap(o,at+.05,.4,1300,.014);}if(count>3)grains(o,.11+count*.068,.3,.22,count*3,3200,6400,METAL,.15,count);},.1);

 // --- Effects by event name: what the thing itself sounds like, never a tune. Only the
 // signals (stage, level, star) have notes, and they are marked `tuned` ---
 // db: level beside the others, as heard on a phone. every: shortest gap in ms before
 // it may sound again. cut: a new sound of this group ends the last one. loop: sounds
 // until it is stopped. tuned: follows the music's key. duck: the music steps back for it.
 const SFX={
  // Menus
  'ui.tap':{db:-7,every:40,make:()=>fx(.09,o=>{ring(o,0,1900,1,WOOD,.6);slap(o,0,.5,3200,.008);},.03)},
  'ui.open':{db:-7,every:80,make:()=>fx(.3,o=>{air(o,0,.17,1,1300,3800,.7,puff,5);slap(o,.15,.5,2200,.02);},.05)},
  'ui.close':{db:-9,every:80,make:()=>fx(.24,o=>{air(o,0,.13,1,3600,1200,.7,puff,7);ring(o,.12,900,.5,WOOD);},.05)},
  'setting.on':{db:-5,every:60,make:()=>fx(.16,o=>{ring(o,0,1400,.8,WOOD);ring(o,.055,2300,1,WOOD);},.04)},
  'setting.off':{db:-7,every:60,make:()=>fx(.16,o=>{ring(o,0,2000,.8,WOOD);ring(o,.055,1100,1,WOOD);},.04)},
  'item.equip':{db:-5,every:150,make:()=>fx(.45,o=>{grains(o,0,.09,.7,12,1400,3000,WOOD,.3,8);bell(o,.1,2350,.5,.3);bell(o,.16,3100,.4,.3);},.08)},
  'item.store':{db:-6,every:120,make:()=>fx(.34,o=>{grains(o,0,.1,.6,14,1300,2800,WOOD,.25,9);ring(o,.11,520,1,WOOD,1.6);slap(o,.11,.6,1400);},.08)},
  'craft.done':{db:-3,every:200,make:()=>fx(.9,o=>{for(const[at,g]of[[0,.8],[.19,1]]){bell(o,at,1900,g,.45);slap(o,at,g*.7,3400,.012);}},.14)},
  'stat.up':{db:-6,every:120,make:()=>fx(.5,o=>{slap(o,0,.5,2600,.015);bell(o,.02,2640,.7,.5);},.12)},
  'skill.learn':{db:-3,every:200,make:()=>fx(.9,o=>{air(o,0,.2,.8,1400,3800,.6,puff,11);bell(o,.16,2200,.7,.7);grains(o,.18,.35,.35,16,3200,6000,METAL,.16,12);},.18)},
  'room.join':{db:-5,every:600,make:()=>fx(.7,o=>{for(const at of[0,.15])ring(o,at,620,1,WOOD,2);for(const at of[0,.15])slap(o,at,.7,1500);bell(o,.34,2100,.5,.6);},.16)},
  'room.leave':{db:-7,every:600,make:()=>fx(.5,o=>{air(o,0,.2,.6,1500,600,.6,puff,13);ring(o,.2,360,1,WOOD,3);slap(o,.2,.8,1100,.04);},.16)},
  'emote.pop':{db:-8,every:120,make:()=>fx(.18,o=>{bubble(o,0,500,1700,.07,1);slap(o,.06,.3,2600,.01);},.05)},

  // Attacks: what leaves your hand
  'attack.swing':{db:-10,every:90,cut:'hand',make:()=>fx(.13,o=>air(o,0,.11,1.3,2200,5200,.35,q=>q**1.5*(q>.8?(1-q)*5:1),5),0)},
  'attack.club':{db:-10,every:90,cut:'hand',make:()=>fx(.12,o=>air(o,0,.1,1.4,500,1700,.45,q=>q**1.5*(q>.8?(1-q)*5:1),9),0)},
  'attack.heavy':{db:-5,every:150,cut:'hand',make:()=>fx(.2,o=>{air(o,0,.165,1.3,700,5600,.4,q=>q*q*(q>.93?(1-q)*14:1),9);ring(o,.02,3900,.12,METAL,.3);},0)},
  'attack.bow':{db:-7,every:90,cut:'hand',make:()=>fx(.13,o=>{string(o,0,69,1.1,.06,.15);air(o,.004,.1,.9,5200,2400,.3,snap,13);},0)},
  'attack.elfbow':{db:-3,every:150,cut:'hand',make:()=>fx(.42,o=>{air(o,0,.12,.5,700,4200,.3,q=>q*q,10);string(o,.12,52,1.8,.16,.12);string(o,.12,64,1,.1,.1);air(o,.125,.26,1.4,6200,1500,.25,snap,13);},0)},
  'attack.dry':{db:-6,every:150,make:()=>fx(.2,o=>{string(o,0,50,1,.05,.3);ring(o,.01,760,.8,WOOD);},.03)},
  'attack.staff':{db:-9,every:90,cut:'hand',make:()=>fx(.12,o=>air(o,0,.1,1.2,1300,4200,.4,q=>q**1.5*(q>.8?(1-q)*5:1),17),0)},
  'attack.magic':{db:-3,every:150,cut:'hand',make:()=>fx(.6,o=>{air(o,0,.34,1,500,5600,.25,q=>q*q,19);grains(o,.05,.29,.35,26,1800,5600,METAL,.1,20,q=>q);air(o,.34,.22,1.1,5200,900,.35,snap,23);},.04)},

  // Blows: what arrives
  // Plain blows: one hard edge, one short body, silence. Each weapon has its own.
  'hit.blade':{db:0,every:45,cut:'hand',make:()=>blow(.12,3,o=>{crack(o,0,2);tear(o,0,6200,2200,.009,1.3,61);punch(o,0,1250,240,.008,.022,1.3);tear(o,.012,1500,700,.01,.8,62);ring(o,0,4300,.16,METAL,.09);})},
  'hit.club':{db:-1,every:45,cut:'hand',make:()=>blow(.11,2.5,o=>{punch(o,0,860,200,.008,.018,1.6);tear(o,0,2600,700,.009,1,63);ring(o,0,610,.6,WOOD,.7);},o=>crack(o,0,1.3,.0022))},
  'hit.staff':{db:-1,every:45,cut:'hand',make:()=>blow(.11,3,o=>{crack(o,0,1.8);punch(o,0,1500,420,.007,.018,1.2);ring(o,0,1150,1,WOOD,.8);tear(o,0,5200,2600,.008,.9,64);})},
  'hit.arrow':{db:-1,every:45,make:()=>blow(.1,3,o=>{crack(o,0,2.2,.0016);punch(o,0,1700,330,.006,.016,1.3);ring(o,.002,930,.8,WOOD,.7);})},
  'hit.bite':{db:-4,every:45,make:()=>blow(.11,3,o=>{crack(o,0,1.1);crack(o,.018,1.4,.002,54);tear(o,0,2800,1100,.01,1,65);punch(o,.018,760,260,.01,.018,1);})},
  // Skills: the same edge, then the body breaks. Lower, longer, driven twice as hard, and the music steps aside.
  'crit.blade':{db:4,every:60,cut:'hand',duck:true,make:()=>blow(.42,3.5,o=>{punch(o,0,1100,70,.018,.06,2.6);tear(o,0,4200,500,.016,1,66);tear(o,.045,1500,350,.022,.8,67);gravel(o,.06,.14,.2,10,30);},o=>{crack(o,0,3.2,.0035);crack(o,.03,1.3,.0025,55);for(const f of[2350,3120,4700])ring(o,0,f,.22,METAL,.22);},.03)},
  'crit.arrow':{db:4,every:60,duck:true,make:()=>blow(.34,3.5,o=>{punch(o,0,1700,95,.012,.048,2.5);tear(o,0,5200,800,.012,1,68);tear(o,.04,1900,380,.018,.7,69);},o=>{crack(o,0,3.4,.0028);crack(o,.034,1.2,.002,56);grains(o,.03,.12,.35,10,1500,4200,WOOD,.25,15);},.03)},
  'crit.magic':{db:4,every:60,duck:true,make:()=>blow(.34,3,o=>{punch(o,0,900,100,.02,.05,2.2);tear(o,0,3800,500,.02,1,70);},o=>{crack(o,0,2.8,.0035);for(const[t,g]of[[.028,1.3],[.05,1],[.081,.7]])crack(o,t,g,.0018,Math.round(t*1000));},.03)},
  'enemy.alert':{db:-9,every:1500,make:()=>fx(.3,o=>{grains(o,0,.2,.8,12,900,2600,WOOD,.3,31,()=>1);slap(o,.2,1,1500,.03);},.1)},
  // Small: the reward that falls is what should be heard.
  'enemy.down':{db:-11,every:70,make:()=>fx(.3,o=>{slap(o,0,1,900,.04,41);air(o,.02,.2,1,2000,500,.8,burst,42);gravel(o,.05,.14,.3,8,43);},.05)},
  // Loot is a reward: a bright pop for each thing, climbing as more of them fall in a row.
  'loot.one':{db:-4,every:60,make:()=>loot(1)},
  'loot.two':{db:-3,every:60,make:()=>loot(2)},
  'loot.three':{db:-2,every:60,make:()=>loot(3)},
  'loot.row':{db:-1,every:60,make:()=>loot(5)},
  'loot.hoard':{db:0,every:60,duck:true,make:()=>loot(8)},
  'boss.in':{db:0,every:2500,duck:true,make:()=>fx(1.7,o=>{for(const[at,g]of[[0,.8],[.42,.9],[.84,1.2]]){skin(o,at,130,48,.2,g);slap(o,at,g,800,.1,44);gravel(o,at+.03,.3,.5*g,18,45);}air(o,0,1.5,.7,260,700,.9,puff,43);brass(o,.84,.75,33,1.4);},.24)},
  'boss.down':{db:0,every:2500,duck:true,make:()=>fx(1.9,o=>{crack(o,0,1.5,.004);punch(o,0,500,60,.04,.16,1.4);skin(o,.7,150,50,.24,1.2);slap(o,.7,1.4,1100,.12);gravel(o,0,.7,.5,26,45);gravel(o,.75,.75,.6,40,46);},.24)},
  'wave':{db:-2,every:900,make:()=>fx(1.2,o=>{brass(o,0,.34,45,1);brass(o,.36,.6,50,1.1);for(const at of[0,.14,.28,.42])slap(o,at,.35,900,.05,49);},.2)},

  // You
  // Only the blow on cloth and armour; short and small (user decision 2027-01-02).
  'player.hurt':{db:-6,every:200,make:()=>fx(.12,o=>{slap(o,0,1.2,1100,.03,51);skin(o,0,260,120,.03,.7);ring(o,.002,1900,.1,METAL,.08);},0)},
  'player.down':{db:-2,every:900,duck:true,make:()=>fx(1.1,o=>{slap(o,0,1,1200,.05);for(const[at,g]of[[.22,1],[.4,.55]]){skin(o,at,170,70,.08,g);slap(o,at,g,900,.07);}grains(o,.24,.3,.35,12,1400,3600,METAL,.12,53);gravel(o,.26,.3,.3,16,54);},.16)},
  'player.revive':{db:-1,every:900,duck:true,make:()=>fx(1.2,o=>{grains(o,0,.45,.4,24,1600,5200,METAL,.14,55,q=>.2+.8*q);skin(o,.44,210,95,.07,.7);bell(o,.44,2100,.5,.6);grains(o,.45,.6,.3,26,2800,6200,METAL,.2,57);},.2)},
  'mate.down':{db:-4,every:900,make:()=>fx(.8,o=>{slap(o,0,.9,1000,.05);skin(o,.16,160,70,.08,.8);slap(o,.16,.8,900,.06);grains(o,.18,.24,.35,10,1400,3400,METAL,.12,58);},.24)},
  'player.jump':{db:-9,every:120,make:()=>fx(.2,o=>{slap(o,0,.35,1100,.02);air(o,.01,.14,1,700,2300,.6,puff,47);},.03)},
  'player.land':{db:-9,every:120,make:()=>fx(.2,o=>{slap(o,0,1,900,.04,53);gravel(o,.01,.09,.5,9,61);},.04)},
  'player.climb':{db:-13,every:180,make:()=>fx(.14,o=>{ring(o,0,560,1,WOOD,1.4);slap(o,0,.5,1400,.02,64);},.06)},
  'hp.low':{db:-9,every:700,make:()=>fx(.32,o=>{ring(o,0,920,.8,CLAY,.35);ring(o,0,1390,.35,CLAY,.3);slap(o,0,.3,1500,.012,65);},.06)},
  'potion':{db:-3,every:200,make:()=>fx(.8,o=>{bubble(o,0,700,1500,.03,1);slap(o,0,.6,2200,.012);for(let i=0;i<3;i++){bubble(o,.16+i*.15,320+i*40,900+i*90,.09,1);air(o,.16+i*.15,.07,.3,900,1500,.6,puff,66+i);}},.05)},

  // Work: gathering, carrying, cooking, serving
  'harvest.chop':{db:-4,every:620,make:()=>fx(.32,o=>{slap(o,0,1.3,2100,.03,59);ring(o,0,560,1,WOOD,2);ring(o,0,1180,.6,WOOD,1.4);grains(o,.03,.16,.4,12,1700,4200,WOOD,.3,60);},.1)},
  'harvest.done':{db:-5,every:200,make:()=>fx(.5,o=>{for(const[at,g]of[[0,.6],[.05,.8],[.09,1]])slap(o,at,g,2600,.014,67);grains(o,.1,.28,.45,34,2400,5400,WOOD,.18,68);},.08)},
  'item.pick':{db:-5,every:80,make:()=>fx(.2,o=>{grains(o,0,.06,.6,10,1200,2600,WOOD,.25,69);bubble(o,.05,420,1100,.08,.8);},.05)},
  'item.lift':{db:-4,every:120,make:()=>fx(.36,o=>{grains(o,0,.13,.5,9,420,900,WOOD,.6,70);air(o,0,.16,.5,900,1800,.6,puff,71);ring(o,.13,420,1,WOOD,2);slap(o,.13,.8,1200,.03);},.06)},
  'item.drop':{db:-6,every:80,make:()=>fx(.15,o=>{skin(o,0,200,85,.035,.9);slap(o,0,1.1,1000,.03);},.02)},
  'item.place':{db:-5,every:80,make:()=>fx(.24,o=>{ring(o,0,700,1,WOOD,1.8);ring(o,.035,820,.5,WOOD,1.4);slap(o,0,.7,1800,.02);},.06)},
  'item.trash':{db:-4,every:150,make:()=>fx(.6,o=>{slap(o,0,1,1500,.04);bell(o,0,720,.8,.3);bell(o,.13,960,.5,.28);grains(o,.02,.16,.4,10,1400,3400,METAL,.1,72);},.08)},
  'cook.add':{db:-4,every:120,make:()=>fx(.6,o=>{bubble(o,0,420,1000,.07,1);bubble(o,.06,600,1300,.05,.6);sizzle(o,.05,.48,.9,74);},.05)},
  'cook.start':{db:-2,every:200,make:()=>fx(1.5,o=>{air(o,0,.3,1.1,500,1500,.9,puff,75);sizzle(o,.15,1.25,1,76);},.06)},
  'cook.simmer':{db:-14,every:900,make:()=>fx(1,o=>{sizzle(o,0,.95,.8,77,q=>Math.sin(Math.PI*q));for(const[at,f]of[[.1,380],[.34,520],[.52,430],[.71,600]])bubble(o,at,f,f*2,.06,.7);},.05)},
  'cook.done':{db:0,every:200,duck:true,make:()=>fx(1.2,o=>{slap(o,0,.5,4200,.008);bell(o,0,2350,1,1);air(o,.06,.5,.35,5200,3600,.8,burst,78);},.1)},
  'cook.burnt':{db:-1,every:200,make:()=>fx(1.1,o=>{slap(o,0,1.2,900,.06);air(o,0,.95,1.5,5200,2400,.9,burst,79);gravel(o,.05,.5,.5,24,80);},.06)},
  'deliver.ok':{db:1,every:120,duck:true,make:()=>fx(1.1,o=>{bell(o,0,2500,.9,.7);slap(o,0,.4,4200,.008);coins(o,.12,.8,14);coins(o,.3,.6,8);},.1)},
  'deliver.wrong':{db:-1,every:200,make:()=>fx(.45,o=>{for(const at of[0,.2])brass(o,at,.14,50,1.2,[1,0,.5,0,.33,0,.25,0,.2],q=>Math.min(1,q*30)*Math.min(1,(1-q)*20));},.03)},
  'order.new':{db:-5,every:400,make:()=>fx(.6,o=>{grains(o,0,.14,.6,22,2200,3600,WOOD,.2,83,()=>1);air(o,.13,.06,1,2600,4400,.7,puff,84);bell(o,.2,2900,.5,.4);},.08)},
  'order.hurry':{db:-5,every:900,make:()=>fx(.5,o=>{for(let i=0;i<4;i++)ring(o,i*.11,i%2?2100:2700,1,WOOD,1.1);},.06)},
  'goal.star':{db:0,every:400,tuned:true,duck:true,make:()=>fx(1.3,o=>{[86,89,93].forEach((m,i)=>bell(o,i*.09,hz(m),.7,.9));grains(o,.2,.6,.25,26,3400,6600,METAL,.16,85);},.16)},

  // Skills
  // A chant: the breath taken, a hum that climbs for as long as the chant really lasts
  // (looped and stretched by the player), then the release, or the breath knocked out.
  'cast.start':{db:-2,every:200,make:()=>fx(.42,o=>{grains(o,0,.28,.5,26,900,5200,METAL,.1,87,q=>.15+.85*q*q);bubble(o,0,300,1500,.29,.35);slap(o,.285,.9,2700,.016);bell(o,.285,2350,.35,.25);skin(o,.285,210,100,.05,.7);},.08)},
  'cast.loop':{db:-10,loop:true,make:()=>forPhone(loopOf(2,(o,sec)=>{const turn=TAU/sec;for(const[f,g,pulse]of[[1174,.5,8],[1760,.35,11],[2640,.2,14]])for(let i=0;i<o.length;i++){const t=i/RATE;o[i]+=Math.sin(TAU*f*t)*g*(.45+.55*Math.sin(turn*pulse*t)**2)*.5;}grains(o,0,sec,.35,70,2200,6000,METAL,.1,89,()=>1);}))},
  'cast.release':{db:0,every:200,duck:true,make:()=>fx(.55,o=>{slap(o,0,1.7,2800,.014);air(o,0,.3,1.5,5200,800,.7,burst,90);skin(o,0,290,70,.13,1.2);grains(o,.03,.34,.3,24,3000,6200,METAL,.13,91);},.09)},
  'cast.break':{db:-3,every:200,make:()=>fx(.3,o=>{slap(o,0,1,1300,.02);air(o,0,.24,1.2,3600,420,.5,snap,92);ring(o,.03,330,.8,WOOD,2);},.03)},
  'buff.on':{db:0,every:200,duck:true,make:()=>fx(.72,o=>{air(o,0,.13,1.1,900,5200,.4,q=>q*q,89);slap(o,.125,1.5,2500,.018);skin(o,.125,260,105,.09,1);for(const f of[2100,2640])bell(o,.13,f,.3,.5);grains(o,.15,.42,.35,28,3000,6200,METAL,.14,90);},.1)},
  'heal':{db:-2,every:400,make:()=>fx(1.3,o=>{air(o,0,1,.5,1800,3400,.4,puff,91);for(let i=0;i<9;i++)bubble(o,.05+i*.09,700+i*110,1300+i*170,.09,.5);grains(o,.2,.9,.22,30,3200,6400,METAL,.18,92);},.2)},
  'summon.dog':{db:-2,every:400,make:()=>fx(.75,o=>{for(let i=0;i<7;i++){slap(o,i*.075,.5+i*.07,1100,.02,93+i);gravel(o,i*.075,.04,.35,4,93+i);}bell(o,.53,2500,.5,.16);slap(o,.53,1,1600,.03);},.14)},
  'summon.eagle':{db:-2,every:400,make:()=>fx(.95,o=>{for(const[at,g]of[[0,.7],[.17,.85],[.34,1]])air(o,at,.14,1.1*g,500,1100,.8,puff,95);air(o,.5,.34,1.2,3400,1500,.3,snap,94);bell(o,.5,3100,.25,.2);},.2)},
  'stealth':{db:-2,every:300,make:()=>fx(.56,o=>{air(o,0,.24,1.3,1200,5200,.3,q=>q*q*(q>.9?(1-q)*10:1),97);slap(o,.23,.9,3400,.012);air(o,.235,.28,.9,4200,500,.4,snap,98);grains(o,.24,.28,.22,18,3200,5800,METAL,.1,98);},.1)},
  'taunt':{db:1,every:400,duck:true,make:()=>fx(.72,o=>{for(const[at,g]of[[0,.7],[.13,.8],[.3,1.2]]){slap(o,at,1.7*g,2100,.02);bell(o,at,1150,.6*g,.28);bell(o,at,2650,.25*g,.2);skin(o,at,240,85,.07,g);}},.09)},
  'gate':{db:-2,every:400,make:()=>fx(1.3,o=>{air(o,0,1.1,1.2,500,2600,.25,q=>Math.sin(Math.PI*q)*(.6+.4*Math.sin(q*70)),101);skin(o,.55,140,60,.25,.8);grains(o,.5,.6,.2,20,2600,5600,METAL,.16,102);},.22)},
  'gate.use':{db:-2,every:300,make:()=>fx(.5,o=>{air(o,0,.34,1.4,400,700,.4,puff,104,4200);skin(o,.2,200,80,.07,.6);},.16)},
  'skill.fail':{db:-5,every:250,make:()=>fx(.26,o=>{ring(o,0,820,1,WOOD,.9);ring(o,.09,700,1,WOOD,.9);slap(o,0,.4,1500,.015);slap(o,.09,.4,1400,.015);},.03)},
  'skill.ready':{db:-9,every:300,make:()=>fx(.3,o=>{bell(o,0,3300,.7,.25);slap(o,0,.3,4200,.006);},.06)},

  // The campfire itself, for as long as you stand in its warmth (AudioEngine.ambient).
  'camp.fire':{db:-7,loop:true,make:()=>forPhone(VOICES.fire.make())},

  // The stage itself
  'stage.start':{db:-1,every:900,tuned:true,duck:true,make:()=>fx(1.7,o=>{for(const at of[0,.17,.34]){skin(o,at,210,90,.14,1);slap(o,at,.7,1300,.03);}horn(o,.34,.95,62,.9);horn(o,.34,.95,69,.7);},.2)},
  'stage.clear':{db:1,every:900,tuned:true,duck:true,make:()=>fx(2.6,o=>{for(const[at,m,len]of[[0,69,.13],[.14,69,.13],[.28,69,.13],[.42,74,.32],[.76,72,.18],[.95,74,1.1]]){horn(o,at,len,m,1);horn(o,at,len,m-5,.6);}for(const at of[.42,.95]){skin(o,at,190,80,.16,.9);air(o,at,.9,.5,5200,3800,.9,burst,105);}coins(o,1.1,.3,16);},.18)},
  'stage.fail':{db:-1,every:900,tuned:true,duck:true,make:()=>fx(2.2,o=>{[65,64,62].forEach((m,i)=>horn(o,i*.34,.3,m,.9));horn(o,1.02,.95,57,1);skin(o,1.02,120,55,.35,1);},.22)},
  'level.up':{db:1,every:600,tuned:true,duck:true,make:()=>fx(1.6,o=>{[62,69,74].forEach((m,i)=>horn(o,i*.1,i===2?.8:.1,m,1));bell(o,.2,hz(98),.4,1);grains(o,.22,.8,.3,34,3200,6600,METAL,.2,106);},.18)},
  'time.warn':{db:-1,every:900,duck:true,make:()=>fx(1.2,o=>{for(let i=0;i<8;i++)bell(o,i*.075,i%2?1750:1950,.7,.28);},.14)},
  'time.tick':{db:-5,every:500,make:()=>fx(.14,o=>{ring(o,0,2300,1,WOOD,1);ring(o,.0,3600,.5,WOOD);},.05)}
 };

 // --- Instruments: a note is pitched from the nearest of `keys`. hold: how much of the
 // written length it sounds for, where a player would stop it ---
 const GLASS=[[1,1,.8],[2.01,.3,.5],[3.03,.12,.3],[5.1,.08,.12]],BARS=[[1,1,.3],[3.93,.3,.08],[9.3,.1,.02]];
 const wash=(out,seed,tone,deepness,depth)=>{const next=noiseFrom(seed);let low=0,deep=0;for(let i=0;i<out.length;i++){low+=(next()-low)*tone;deep+=(low-deep)*deepness;const t=i/RATE;out[i]+=(low-deep)*(1-depth+depth*Math.sin(TAU*t/6)+depth*.5*Math.sin(TAU*t/2+1));}};
 const wind=(midi,{hiss=.05,third=.1,fifth=.03,vib=1,rise=.07}={})=>o=>{breath(o,0,2.8,midi,.6,{rise,fall:.2,vibrato:vib});const w=TAU*hz(midi)/RATE;for(let i=0;i<o.length-1;i++){const t=i/RATE,e=Math.min(1,t/.09)*Math.min(1,Math.max(0,2.8-t)/.2);o[i]+=(third*Math.sin(3*w*i)+fifth*Math.sin(5*w*i))*e;}if(hiss>.05)air(o,0,2.75,hiss,hz(midi)*1.5,hz(midi)*1.5,.5,q=>Math.min(1,q*30)*Math.min(1,(1-q)*8),midi);};
 const reeds=(midi,parts,rise,drift)=>o=>{const w=TAU*hz(midi)/RATE;for(let i=0;i<o.length;i++){const t=i/RATE,e=Math.min(1,t/rise)*Math.min(1,Math.max(0,2.8-t)/.25);let v=0;parts.forEach(([ratio,level],n)=>{v+=level*Math.sin(w*ratio*i+drift*Math.sin(TAU*(4.6+n*.13)*t))+level*.6*Math.sin(w*ratio*1.004*i);});o[i]+=v*e;}};
 const VOICES={
  kalimba:{keys:[62,69,76,83],make:midi=>cook(2.4,o=>{ring(o,0,hz(midi),1,TINE,1.25);air(o,0,.012,.25,1400,900,.9,burst,midi);},.2)},
  glass:{keys:[56,64,71,78,85],make:midi=>cook(2.6,o=>{ring(o,0,hz(midi),1,GLASS);ring(o,0,hz(midi)*1.003,.5,GLASS);},.26)},
  marimba:{keys:[52,60,68,76,84],make:midi=>cook(1.3,o=>{ring(o,0,hz(midi),1,BARS,1.3);air(o,0,.014,.3,900,500,.9,burst,midi);},.16)},
  epiano:{keys:[52,60,68,76,84],make:midi=>cook(2.2,o=>{const w=TAU*hz(midi)/RATE;for(let i=0;i<o.length;i++){const t=i/RATE;o[i]+=Math.sin(w*i+.9*Math.exp(-t/.5)*Math.sin(w*i)+.28*Math.exp(-t/.05)*Math.sin(14*w*i))*Math.exp(-t/.75)*(1+.12*Math.sin(TAU*4.2*t))*Math.min(1,i/40);}},.14)},
  gut:{keys:[45,52,59,66],hold:1.6,make:midi=>cook(2,o=>string(o,0,midi,1,3.2,.62,midi),.13)},
  lute:{keys:[59,66,73,80],make:midi=>cook(1.5,o=>{string(o,0,midi,1,2.2,.2,midi);ring(o,0,980,.1,WOOD);},.12)},
  flute:{keys:[61,67,73,79,85],hold:.92,make:midi=>cook(2.9,o=>breath(o,0,2.8,midi,.6,{rise:.07,fall:.2}),.24)},
  dizi:{keys:[66,73,80,86],hold:.9,make:midi=>cook(2.9,wind(midi,{third:.26,fifth:.16,rise:.035,hiss:.09}),.16)},
  ney:{keys:[66,73,80,86],hold:.96,make:midi=>cook(2.9,wind(midi,{third:.05,hiss:.4,rise:.1,vib:1.5}),.28)},
  reed:{keys:[58,65,72,79,85],hold:.95,make:midi=>cook(2.9,reeds(midi,[[1,1],[2,.55],[3,.4],[4,.22],[5,.16],[6,.1]],.05,.05),.14)},
  glow:{keys:[62,70,78,86],hold:1.05,make:midi=>cook(2.9,reeds(midi,[[1,1],[2.004,.3],[3.01,.22],[4.02,.14],[6.03,.07]],.1,0),.3)},
  bass:{keys:[36,43],hold:1.5,make:midi=>cook(1.4,o=>{const w=TAU*hz(midi)/RATE;for(let i=0;i<o.length;i++){const t=i/RATE;o[i]+=(Math.sin(w*i)+.55*Math.sin(2*w*i)*Math.exp(-t/.3)+.3*Math.sin(3*w*i)*Math.exp(-t/.14)+.12*Math.sin(5*w*i)*Math.exp(-t/.05))*Math.exp(-t/.55)*Math.min(1,i/90);}},.05)},
  dum:{keys:[0],make:()=>cook(.7,o=>skin(o,0,165,84,.13,1),.14)},
  tek:{keys:[0],make:()=>cook(.3,o=>{ring(o,0,430,1,WOOD,1.2);air(o,0,.05,.8,2100,1300,.7,burst,103);},.14)},
  seed:{keys:[0],make:()=>cook(.14,o=>air(o,0,.085,1,5200,4300,.8,q=>Math.sin(Math.PI*q**.6)**2,107),.04)},
  gong:{keys:[0],make:()=>cook(2.6,o=>{for(const[f,g]of[[310,1],[318,.7],[523,.5],[790,.35],[1130,.2]])ring(o,0,f,g,[[1,1,.7]]);},.2)},
  // Places: six seconds each, the seam hidden by folding the end into the start.
  fire:{keys:[0],loop:-18,make:()=>loopOf(6,(o,sec)=>{wash(o,109,.05,.02,.3);const next=noiseFrom(110);for(let t=.05;t<sec-.1;t+=.02+(next()+1)**3*.075){const g=.05+.5*((next()+1)/2)**4;ring(o,t,900+(next()+1)*1700,g,WOOD,.35);air(o,t,.012,g*.8,4000,2400,.8,burst,Math.round(t*999));}})},
  wind:{keys:[0],loop:-20,make:()=>loopOf(6,o=>{wash(o,113,.12,.03,.45);air(o,0,6.5,.16,700,760,.12,()=>1,114,1100);})},
  crickets:{keys:[0],loop:-31,make:()=>loopOf(6,(o,sec)=>{wash(o,115,.05,.02,.1);for(const[f,every,from]of[[4300,.75,.1],[4750,1.2,.4],[3900,1.5,.9]])for(let t=from;t<sec-.2;t+=every)for(let k=0;k<4;k++)air(o,t+k*.035,.026,2.4,f,f,.06,puff,Math.round(f+k));})},
  birds:{keys:[0],loop:-28,make:()=>loopOf(6,(o,sec)=>{wash(o,117,.04,.02,.1);const next=noiseFrom(118);for(let t=.3;t<sec-.5;t+=.9+(next()+1)*.45){const f=2400+(next()+1)*700,n=2+Math.round(next()+1);for(let k=0;k<n;k++)bubble(o,t+k*.11,f*(k%2?1.2:1),f*(k%2?.95:1.35),.075,.25);}})},
  lava:{keys:[0],loop:-20,make:()=>loopOf(6,(o,sec)=>{wash(o,119,.03,.01,.25);const next=noiseFrom(120);for(let t=.1;t<sec-.2;t+=.12+(next()+1)*.16){const f=150+(next()+1)*130;bubble(o,t,f,f*2.1,.09,.18);}})},
  drips:{keys:[0],loop:-22,make:()=>loopOf(6,(o,sec)=>{wash(o,121,.02,.008,.15);for(const[t,f]of[[.4,1300],[1.7,1750],[2.1,1500],[3.3,1180],[4.6,1900],[5.2,1420]])for(const[late,g]of[[0,.5],[.17,.2],[.34,.08]])bubble(o,t+late,f,f*1.35,.05,g);},.6)},
  hum:{keys:[0],loop:-27,make:()=>loopOf(6,o=>{for(let i=0;i<o.length;i++){const t=i/RATE;for(const[f,g,slow]of[[220,.4,3],[330,.3,2],[494,.2,6],[659,.14,1.5]])o[i]+=g*Math.sin(TAU*f*t)*(.6+.4*Math.sin(TAU*t/slow));}})}
 };
 // 'hit.body' is a sound; 'gut:52' is an instrument at a pitch.
 const render=id=>{const[player,pitch]=id.split(':');return SFX[id]?SFX[id].make():VOICES[player].make(Number(pitch));};
 return{RATE,SFX,VOICES,render,level:db=>10**(db/20)};
}
const SoundBank=makeSoundBank();
// The first tune written for this game, and the one every background plays unless the
// editor picks another (user decision 2027-01-02). Camp, stage, last minute and boss
// change who plays and how fast.
const HearthScore=(()=>{
 const CHORDS={Dm:[38,50,57,62,65],C:[36,48,55,60,64],G:[43,50,55,59,62],Am:[45,52,57,60,64],F:[41,53,57,60,65]};
 // 32 bars. Tune A twice over, tune B between, then four bars with no tune to breathe.
 const A=['Dm','C','G','Dm','Dm','C','Am','Dm'],B=['F','C','G','Dm','F','C','Am','Dm'],FORM=[...A,...A,...B,...A];
 // [midi, eighths]; 0 is a rest. Every bar adds up to 8.
 const TUNE_A=[
  [[69,2],[74,1],[76,1],[77,3],[76,1]],[[76,2],[72,2],[67,3],[0,1]],[[71,2],[74,1],[71,1],[69,2],[67,2]],[[69,6],[0,2]],
  [[69,2],[74,1],[76,1],[77,2],[81,2]],[[79,3],[76,1],[72,4]],[[76,2],[72,1],[74,1],[76,1],[74,1],[72,1],[69,1]],[[74,6],[0,2]]];
 const TUNE_B=[
  [[81,4],[77,2],[79,2]],[[76,5],[0,1],[72,1],[74,1]],[[74,3],[71,1],[74,2],[79,2]],[[77,2],[76,2],[74,3],[0,1]],
  [[81,3],[79,1],[77,2],[81,2]],[[79,4],[76,4]],[[72,2],[76,1],[74,1],[72,2],[69,2]],[[74,7],[0,1]]];
 // lift: louder by so many dB as a whole. trim brings it beside the other tunes' level.
 const SCENES={
  camp:{bpm:74,swing:.1,lift:5},
  stage:{bpm:98,swing:.06},
  urgent:{bpm:112,swing:.03},
  boss:{bpm:104,swing:0}
 };
 // A little late or soft, the same way every time a bar comes round in this pass.
 const jitter=(bar,n)=>{const v=Math.sin(bar*127.1+n*311.7)*43758.5453;return v-Math.floor(v)-.5;};
 function notes(scene,bar){
  const place=bar%32,pass=Math.floor(bar/32),part=place>>3,chord=CHORDS[FORM[place]],out=[],camp=scene==='camp',boss=scene==='boss',urgent=scene==='urgent';let n=0;
  const add=(voice,at,midi,len,db,pan=0)=>{n++;out.push({voice,at:Math.max(0,at+(at%2?SCENES[scene].swing:0)+jitter(bar,n)*.035),midi,len,db:db+(SCENES[scene].lift||0)+4+jitter(bar+.5,n)*2.4,pan});};
  // A second voice below the tune, always on a note of the chord.
  const under=midi=>{let d=3;while(!chord.some(tone=>(tone-midi+d)%12===0))d++;return midi-d;};
  // Who has the tune: in camp it comes and goes; in a stage it waits eight bars.
  const tune=part===2?TUNE_B[place%8]:TUNE_A[place%8],resting=place>=28||(part===0&&(pass%2===0||camp));
  if(!resting&&!(camp&&pass%2===1&&part===1)){let at=0;for(const[midi,len]of tune){if(midi){
   if(part===2)add('flute',at,midi,len,camp?-20:-17,.12);
   else{add('kalimba',at,midi,len,camp?-15:-13,.18);if(part===3&&len>=2)add('kalimba',at,under(midi),len,-21,.3);}
  }at+=len;}}
  // The strings walk through the chord; in camp only half as busy.
  const walk=boss?[1,2,1,3,1,2,1,4]:camp?[1,0,3,0,4,0,2,3]:[1,3,2,4,3,2,4,3];
  walk.forEach((tone,i)=>{if(tone&&!(camp&&(place+i)%7===6))add('gut',i,chord[tone],2,(i%4?-22:-19)+(camp?-1:0),-.28);});
  add('bass',0,chord[0],camp?6:3,camp?-21:-17);if(!camp)add('bass',boss?4:5,chord[0],2,-20);
  if(camp)return out;
  // Drums: a hand drum and a seed shaker. They thin out under the breathing bars.
  const quiet=place>=28&&!urgent&&!boss;
  for(const[at,db]of boss?[[0,-9],[1.5,-15],[3,-11],[4,-10],[6,-13],[7,-15]]:urgent?[[0,-10],[3,-14],[4,-11],[6,-15]]:[[0,-12],[3,-16],[5,-17]])add('dum',at,0,1,db-(quiet?4:0));
  if(!quiet)for(const[at,db]of boss?[[2,-15],[5,-17]]:urgent?[[2,-15],[6,-14],[7,-19]]:[[2,-18],[6,-17]])add('tek',at,0,1,db,.1);
  for(let i=0;i<8;i+=urgent?.5:1)add('seed',i,0,1,(i%2===0?-21:i%1?-28:-24)-(quiet?3:0),.34);
  if(place%8===7)for(const at of[6.5,7,7.5])add('dum',at,0,1,-19+at);
  return out;
 }
 // Each chapter of five stages sits in its own key, and camp is home.
 const keyOf=stageId=>({s2:2,s3:-2,s4:3}[String(stageId||'').slice(0,2)]||0);
 return{notes,keyOf,band:['kalimba','flute','gut','bass','dum','tek','seed'],barSec:scene=>8*30/SCENES[scene].bpm};
})();

// The other scores: an original tune made for each background picture, plus `night`. They
// play where the editor links them to a background (shared setting `backgrounds`). Music the
// user uploaded there is a file (config.tunes) and has no score. Camp, stage, last minute and boss play the same tune
// with other players and another pace. Pure data and functions, no sound.
//
// To add one: add an entry to THEMES and to the editor's published/music/index.json. Notes are letters with a length
// in eighths: a2 = A4 for two eighths; ' is an octave up, , an octave down, r a rest;
// every bar between | adds up to `meter` (8 unless given). Patterns have a place per eighth.
// trim: dB that bring every tune to the same loudness on a phone speaker.

const MusicScore=(()=>{
 const HOME='hearth';
 const THEMES={
  forest:{trim:-2,bpm:98,swing:.06,mode:'Dm',bed:'fire',lead:'kalimba',second:'flute',comp:'gut',walk:'13243243',dum:'x..x.x..',tek:'..x...x.',seed:'xoxoxoxo',
   chords:['Dm C G Dm Dm C Am Dm','F C G Dm F C Am Dm'],
   tunes:["a2 d'1 e'1 f'3 e'1|e'2 c'2 g3 r1|b2 d'1 b1 a2 g2|a6 r2|a2 d'1 e'1 f'2 a'2|g'3 e'1 c'4|e'2 c'1 d'1 e'1 d'1 c'1 a1|d'6 r2",
    "a'4 f'2 g'2|e'5 r1 c'1 d'1|d'3 b1 d'2 g'2|f'2 e'2 d'3 r1|a'3 g'1 f'2 a'2|g'4 e'4|c'2 e'1 d'1 c'2 a2|d'7 r1"]},
  night:{trim:1,bpm:90,swing:.05,mode:'Am',bed:'crickets',lead:'glass',second:'flute',comp:'gut',walk:'10324032',dum:'x....x..',tek:'....x...',seed:'o.x.o.x.',
   chords:['Am F C G Am F G Am','F G Em Am F G Am Am'],
   tunes:["e'3 d'1 c'2 a2|c'4 a2 f2|g3 a1 c'2 e'2|d'6 r2|e'3 d'1 c'2 e'2|f'3 e'1 c'2 a2|b2 d'2 g'3 f'1|e'6 r2",
    "a'3 g'1 f'4|g'3 f'1 d'4|e'3 g'1 b'2 g'2|a'6 r2|a'2 f'2 c''2 a'2|g'3 d'1 b2 d'2|c'2 b1 c'1 e'2 c'2|a6 r2"]},
  city:{trim:-2,bpm:86,swing:.3,mode:'Em',lead:'epiano',second:'flute',comp:'epiano',walk:'0.3.20.4',dum:'x..x..x.',tek:'..x...x.',seed:'xoxoxoxo',bassAt:'x..x..x.',
   chords:['Em7 Am7 D7 Gmaj7 Cmaj7 Am7 B7 Em7','Cmaj7 D7 Bm7 Em7 Cmaj7 D7 Em7 Em7'],
   tunes:["r1 b1 d'1 e'2 g'1 e'2|r1 c'1 e'1 g'2 e'1 c'2|r1 a1 c'1 d'2 f#'1 a'2|g'3 f#'1 d'2 b2|r1 e'1 g'1 b'2 a'1 g'2|r1 e'1 c'1 a2 c'1 e'2|d#'2 f#'2 a'2 f#'2|e'6 r2",
    "g'3 e'1 g'2 b'2|a'3 f#'1 d'4|f#'2 d'2 b2 d'2|e'6 r2|g'2 e'1 g'1 b'2 g'2|a'2 f#'1 a'1 d''2 a'2|b'3 a'1 g'2 e'2|e'6 r2"]},
  countryside:{bpm:108,swing:.12,mode:'Em',bed:'birds',lead:'flute',second:'kalimba',comp:'gut',walk:'1.3.2.4.',dum:'x...x...',tek:'..x...x.',seed:'.x.x.x.x',
   chords:['G C G D G C D G','C G Am D C G D G'],
   tunes:["d'2 b1 d'1 g'2 d'2|e'2 g'1 e'1 d'4|b2 d'1 b1 g2 b2|a6 r2|d'2 b1 d'1 g'2 a'2|g'2 e'1 g'1 c''2 g'2|f#'2 a'1 f#'1 d'2 f#'2|g'6 r2",
    "e'3 f#'1 g'2 e'2|d'4 b4|c'2 e'2 a'2 g'2|f#'6 r2|g'3 a'1 g'2 e'2|d'2 g'2 b'4|a'2 f#'2 d'2 e'1 f#'1|g'6 r2"]},
  volcano:{trim:-1,bpm:116,mode:'Am',bed:'lava',lead:'marimba',second:'flute',comp:'marimba',walk:'1.21.21.',dum:'x..x..xx',tek:'..x.xx..',seed:'xoxoxoxo',bassAt:'x..x..x.',
   chords:['Am Am G Am F G Am Am','F F G G C G E Am'],
   tunes:["a1 r1 c'1 d'1 r1 e'1 r1 d'1|e'1 r1 g'1 e'1 r1 d'1 c'2|d'1 r1 b1 d'1 r1 g'1 r1 d'1|e'4 r4|a'1 r1 g'1 e'1 r1 g'1 r1 a'1|b'1 r1 g'1 d'1 r1 b1 d'2|c'1 d'1 e'1 g'1 r1 e'1 d'1 c'1|a4 r4",
    "c''3 a'1 f'2 a'2|c''2 a'2 f'4|b'3 g'1 d'2 g'2|b'2 a'2 g'4|e'2 g'2 c''2 g'2|d'2 g'2 b'2 g'2|g#'2 b'2 e'2 b'2|a'6 r2"]},
  desert:{trim:2,bpm:88,mode:'Gm',bed:'wind',lead:'lute',second:'ney',comp:'gut',walk:'1..2.1.2',dum:'x...x...',tek:'.x.x..x.',seed:'..o...o.',
   chords:['D D Eb D Gm Cm Eb D','Gm Gm D D Cm Eb D D'],
   tunes:["d'3 eb'1 f#'2 eb'2|d'2 c'1 d'1 eb'2 d'2|bb2 d'1 c'1 bb2 g2|a6 r2|g'3 f#'1 eb'2 d'2|c'2 eb'1 d'1 c'4|bb1 c'1 d'1 eb'1 g'2 eb'2|d'6 r2",
    "bb'4 a'2 g'2|a'2 bb'1 a'1 g'4|f#'3 g'1 a'2 f#'2|d'6 r2|eb'3 g'1 c''2 bb'2|bb'1 c''1 bb'1 g'1 eb'2 g'2|a'3 f#'1 eb'2 f#'2|d'6 r2"]},
  snow:{bpm:78,mode:'Cm',bed:'wind',lead:'glass',second:'flute',secondShift:-12,comp:'glass',walk:'1...3...',dum:'x.......',seed:'x.o.x.o.',
   chords:['Eb Bb Cm Ab Eb Gm Ab Bb','Ab Bb Gm Cm Ab Bb Eb Eb'],
   tunes:["g'2 bb'2 eb''2 bb'2|f'2 bb'2 d''4|eb''2 c''2 g'2 c''2|ab'6 r2|g'2 bb'2 eb''2 g''2|f''2 d''2 bb'4|c''2 ab'2 eb'2 ab'2|bb'6 r2",
    "c''4 eb''2 c''2|d''4 bb'4|bb'2 d''2 g''2 d''2|eb''6 r2|ab'2 c''2 eb''2 c''2|f''2 d''2 bb'4|eb''2 bb'2 g'2 bb'2|eb''6 r2"]},
  ruins:{trim:2,bpm:84,mode:'C#m',bed:'hum',lead:'glow',second:'glass',comp:'glass',walk:'13243423',dum:'x...x...',seed:'..o...o.',
   chords:['C#m A E B C#m A F#m G#m','A B G#m C#m A B E E'],
   tunes:["g#'4 e'2 c#'2|e'4 a'4|b'3 g#'1 e'2 g#'2|f#'6 r2|g#'4 c#''2 b'2|a'4 e'2 c#'2|a'2 f#'2 c#'2 f#'2|d#'6 r2",
    "c#''3 b'1 a'4|b'3 a'1 f#'4|d#''2 b'2 g#'2 b'2|c#''6 r2|e''2 c#''2 a'2 c#''2|d#''2 b'2 f#'2 b'2|g#'2 b'2 e''4|e''4 r4"]},
  alien:{trim:1,bpm:94,mode:'Em',bed:'hum',lead:'glow',second:'epiano',comp:'epiano',walk:'1213.412',dum:'x.....x.',tek:'...x....',seed:'o.o.o.o.',bassAt:'x.x.x.x.',
   chords:['C D C D Eb F C C','Ab Bb Ab Bb Eb F D C'],
   tunes:["g'4 e'4|a'4 f#'2 d'2|e'4 b'4|a'6 r2|g'4 bb'4|a'2 c''2 f'4|e'2 g'2 b'2 f#'2|g'6 r2",
    "c''4 eb''4|d''4 bb'4|ab'2 c''2 eb''4|d''6 r2|g'4 bb'2 g'2|a'4 c''4|f#'2 a'2 d''2 a'2|g'6 r2"]},
  oldstreet:{trim:1,bpm:84,swing:.1,mode:'Am',lead:'lute',second:'dizi',comp:'gut',walk:'1.2.3.2.',dum:'x.....x.',tek:'..x...x.',seed:'o...o...',
   chords:['C Am Dm G C Am G C','F C Dm G F Em Am G'],
   tunes:["g2 a1 c'1 d'2 e'2|c'3 a1 g4|a2 c'1 d'1 f'2 d'2|d'6 r2|e'2 g'1 e'1 d'2 c'2|a2 c'1 a1 g2 e2|g2 d'1 e'1 d'2 a2|c'6 r2",
    "a'3 g'1 f'2 a'2|g'3 e'1 c'4|f'2 e'1 d'1 a2 d'2|g'6 r2|a'2 c''2 a'2 g'2|e'2 g'1 e'1 d'2 b2|c'2 e'2 d'2 c'2|d'4 g4"]},
  market:{trim:-2,bpm:126,swing:.08,mode:'Em',lead:'dizi',second:'lute',comp:'lute',walk:'1.3.2.3.',dum:'x..xx...',tek:'x.xx.xx.',seed:'.x.x.x.x',gong:true,
   chords:['G Em C D G Em D G','C G Am D C G D G'],
   tunes:["g1 a1 b1 d'1 e'2 d'2|b1 d'1 e'1 g'1 e'4|e'1 d'1 e'1 g'1 a'2 g'2|d'4 a2 r2|b'2 a'1 g'1 e'2 d'2|e'1 g'1 e'1 d'1 b2 e'2|a1 b1 d'1 e'1 d'2 a2|g'4 r2 d'1 d'1",
    "e'2 g'2 a'2 g'1 e'1|d'4 b2 d'2|c'1 d'1 e'1 a'1 g'2 e'2|d'6 r2|e'1 g'1 a'1 c''1 a'2 g'2|b'2 a'1 g'1 d'4|d'1 e'1 g'1 a'1 d''2 a'2|g'6 r2"]},
  wasteland:{trim:1,bpm:70,mode:'Cm',bed:'wind',lead:'reed',second:'glow',comp:'gut',walk:'1.....2.',dum:'x.......',gong:true,
   chords:['Cm Cm Ab Ab Fm Cm G G','Ab Bb Cm Cm Fm Ab G Cm'],
   tunes:["g'6 f'2|eb'6 r2|c'4 eb'4|d'2 c'6|ab4 c'4|g4 eb'4|d'6 b2|g4 r4","c''4 bb'2 ab'2|f'4 d'4|eb'4 g'4|c'6 r2|ab'4 f'4|eb'4 c'4|d'4 b4|c'6 r2"]},
  pyramid:{bpm:102,mode:'Am',bed:'wind',lead:'ney',second:'lute',comp:'gut',walk:'1.21.2.2',dum:'x..xx...',tek:'..x...x.',seed:'xoxoxoxo',bassAt:'x..xx...',
   chords:['E F E E Am F E E','Am G F E Am G F E'],
   tunes:["e'2 f'1 g#'1 a'2 g#'2|f'3 e'1 f'2 a'2|g#'2 f'1 e'1 d'2 e'2|b6 r2|c''2 b'1 a'1 e'2 a'2|a'2 g'1 f'1 c'4|d'1 e'1 f'1 g#'1 f'2 d'2|e'6 r2",
    "a'3 b'1 c''4|b'3 a'1 g'4|a'3 g'1 f'4|g#'2 b'2 e'4|c''2 e''2 c''2 a'2|b'2 d''2 b'2 g'2|a'2 c''2 a'2 f'2|e'6 r2"]},
  cave:{trim:4,bpm:74,mode:'Bm',bed:'drips',lead:'marimba',second:'glow',comp:'marimba',walk:'1...2...',dum:'x.....x.',seed:'....o...',
   chords:['Bm Bm G G Em Bm F#m F#m','G A Bm Bm Em G F# Bm'],
   tunes:["b2 r2 f#'2 r2|d'2 r2 b4|r2 d'2 g'2 r2|b4 r4|e'2 r2 b'2 g'2|f#'2 r2 d'4|r2 c#'2 a2 c#'2|f#4 r4",
    "g'3 f#'1 d'4|e'3 c#'1 a4|b2 d'2 f#'2 b'2|f#'6 r2|g'2 e'2 b4|d'2 g'2 b'4|a#'2 f#'2 c#'4|b6 r2"]},
  village:{bpm:92,meter:6,mode:'Dm',bed:'crickets',lead:'reed',second:'kalimba',comp:'gut',walk:'..3.4.',dum:'x.....',tek:'..x.x.',seed:'..o.o.',bassAt:'x.....',
   chords:['F C Dm Bb F Am Bb C','Bb C Am Dm Bb C F F'],
   tunes:["c'2 f'1 g'1 a'2|g'3 e'1 c'2|f'2 a'1 g'1 f'2|d'4 r2|c'2 f'1 g'1 a'2|c''3 a'1 e'2|bb'2 a'1 g'1 f'2|g'4 r2",
    "d''3 c''1 bb'2|c''3 bb'1 g'2|a'2 e'2 c''2|a'4 r2|bb'2 d''1 c''1 bb'2|g'2 bb'1 a'1 g'2|a'2 f'2 c'2|f'4 r2"]}
 };
 // pace: times the theme's own. lift: louder by so many dB.
 const MOODS={camp:{pace:.8,lift:3},stage:{pace:1,lift:0},urgent:{pace:1.15,lift:1},boss:{pace:1.06,lift:1}};
 const LETTERS={c:0,d:2,e:4,f:5,g:7,a:9,b:11},CHORDS={'':[0,4,7],m:[0,3,7],7:[0,4,7,10],m7:[0,3,7,10],maj7:[0,4,7,11]};
 const pitch=(letter,sign)=>LETTERS[letter.toLowerCase()]+(sign==='#'?1:sign==='b'?-1:0);
 // "Am7" -> the bass note, then the next four chord notes from D3 up.
 function chord(name){
  const[,letter,sign,kind]=name.match(/^([A-G])([#b]?)(.*)$/),root=(pitch(letter,sign)+12)%12,tones=CHORDS[kind].map(t=>(root+t)%12),out=[root<4?root+36:root+24+(root<8?12:12)];
  for(let midi=50;out.length<5;midi++)if(tones.includes(midi%12))out.push(midi);
  return out;
 }
 const tune=text=>text.split('|').map(bar=>bar.trim().split(' ').map(word=>{
  const[,letter,sign,octave,len]=word.match(/^([a-gr])([#b]?)([',]*)(\d)$/);
  return[letter==='r'?0:60+pitch(letter,sign)+[...octave].reduce((sum,mark)=>sum+(mark==="'"?12:-12),0),Number(len)];
 }));
 for(const theme of Object.values(THEMES)){
  theme.meter||=8;theme.swing||=0;
  const[a,b]=theme.chords.map(line=>line.split(' ').map(chord)),[tuneA,tuneB]=theme.tunes.map(tune);
  // 32 bars: a short entry, the tune, its answer, the tune in two voices, a breath.
  theme.bars=[...a.slice(0,4).map(c=>({c})),...a.map((c,i)=>({c,part:'a',tune:tuneA[i]})),...b.map((c,i)=>({c,part:'b',tune:tuneB[i]})),...a.map((c,i)=>({c,part:'again',tune:tuneA[i]})),...a.slice(4).map(c=>({c,rest:true}))];
 }
 // A little late or soft, the same way every time a bar comes round in this pass.
 const jitter=(bar,n)=>{const v=Math.sin(bar*127.1+n*311.7)*43758.5453;return v-Math.floor(v)-.5;};
 const SUSTAINED=new Set(['flute','dizi','ney','reed','glow']);
 // Everything one bar plays: {at, len} in eighths, voice, midi, db, pan.
 function notes(id,mood,bar){
  const theme=THEMES[id],{c:tones,part,tune:line,rest}=theme.bars[bar%32],pass=Math.floor(bar/32),camp=mood==='camp',boss=mood==='boss',urgent=mood==='urgent',size=theme.meter,out=[];let n=0;
  const add=(voice,at,midi,len,db,pan=0)=>{n++;out.push({voice,at:Math.max(0,at+(at%2===1?theme.swing:0)+jitter(bar,n)*.03),midi,len,db:db+MOODS[mood].lift+(theme.trim||0)+jitter(bar+.5,n)*2,pan});};
  // A second voice below the tune, always on a note of the chord.
  const under=midi=>{let d=3;while(!tones.some(tone=>(tone-midi+d)%12===0))d++;return midi-d;};
  if(line){
   // On every other round the two soloists trade places.
   const second=(part==='b')!==(pass%2===1&&part!=='again'),voice=second?theme.second:theme.lead,shift=second?theme.secondShift||0:0,db=SUSTAINED.has(voice)?-17:voice==='lute'?-9:-13;let at=0;
   for(const[midi,len]of line){
    if(midi){add(voice,at,midi+shift,len,db,second?.14:-.06);if(part==='again'&&len>=2)add(SUSTAINED.has(theme.second)?theme.lead:theme.second,at,under(midi),len,-21,.3);}
    at+=len;
   }
  }
  [...theme.walk].forEach((step,i)=>{const tone=Number(step)||0;if(tone&&!(camp&&i%4===3))add(theme.comp,i,tones[tone],2,(i%4?-21:-18)+(theme.comp===theme.lead?-3:0),-.28);});
  const bassAt=camp?'x':boss?'xx.xx.x.':theme.bassAt||'x...x...';
  [...bassAt].forEach((hit,i)=>{if(hit==='x'&&i<size)add('bass',i,tones[0],camp?size-2:2.4,i?-19:-16);});
  if(camp)return out;
  // Drums: x is a full stroke, o a soft one. They thin out under the breathing bars.
  const quiet=rest&&!urgent&&!boss?4:0,beat=(voice,pattern,db,pan)=>[...(pattern||'')].forEach((hit,i)=>{if(hit!=='.'&&i<size)add(voice,i,0,1,db-(hit==='o'?5:0)-(i?2:0)-quiet,pan);});
  beat('dum',boss?'x.xx.xx.':urgent?'x.x.x.x.':theme.dum,boss?-9:-11,0);
  if(!quiet)beat('tek',theme.tek,-16,.12);
  beat('seed',theme.seed,-20,.34);
  if(urgent)for(let i=.5;i<size;i++)add('seed',i,0,1,-25,.34);
  if(boss&&!theme.tek)beat('tek','..x...x.',-16,.12);
  if(theme.gong&&bar%8===0)add('gong',0,0,8,-17,.2);
  if(bar%8===7)for(const at of[size-1.5,size-1,size-.5])add('dum',at,0,1,-20+at*.8);
  return out;
 }
 const fileOf=id=>DATA.config?.tunes?.[id]||null,has=id=>id===HOME||Object.hasOwn(THEMES,id)||!!fileOf(id);
 // The editor's choice for this background; without one, the first tune.
 const tuneFor=background=>{const chosen=DATA.config?.backgrounds?.[background]?.music;return has(chosen)?chosen:HOME;};
 // Which instruments a tune needs, so only those are made and kept.
 const bandOf=id=>{if(fileOf(id))return[];if(id===HOME)return HearthScore.band;const t=THEMES[id];return[...new Set([t.lead,t.second,t.comp,'bass','dum','tek','seed',...(t.gong?['gong']:[]),...(t.bed?[t.bed]:[])])];};
 // Sounds with a pitch are made in D minor; this moves them into the tune's own key.
 const keyOf=(id,stageId)=>{if(fileOf(id))return 0;if(id===HOME)return HearthScore.keyOf(stageId);const[,letter,sign]=THEMES[id].mode.match(/^([A-G])([#b]?)/);return(pitch(letter,sign)-2+18)%12-6;};
 return{THEMES,MOODS,HOME,TUNES:[HOME,...Object.keys(THEMES)],tuneFor,fileOf,bandOf,keyOf,
  notes:(id,mood,bar)=>fileOf(id)?[]:id===HOME?HearthScore.notes(mood,bar):notes(id,mood,bar),
  barSec:(id,mood)=>fileOf(id)?2:id===HOME?HearthScore.barSec(mood):THEMES[id].meter*30/THEMES[id].bpm/MOODS[mood].pace,meter:id=>THEMES[id]?.meter||8,bed:id=>THEMES[id]?.bed||null};
})();
export { SoundBank, MusicScore };
