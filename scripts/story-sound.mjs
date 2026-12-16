// Original 120 BPM cue. Pipe the 48 kHz mono float output to ffmpeg.
const rate=48000, mix=new Float32Array(14*rate),tau=Math.PI*2;
let seed=63;
const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1);
function sound(start,length,fn){
 const n=Math.round(start*rate);
 for(let i=0;i<length*rate&&n+i<mix.length;i++){
  const t=i/rate;
  mix[n+i]+=fn(t)*Math.min(1,(length-t)*100);
 }
}
function note(start,midi,amp,decay){
 const w=tau*440*2**((midi-69)/12);
 sound(start,decay*5,t=>amp*Math.min(1,t*240)*Math.exp(-t/decay)*
  (Math.sin(t*w)+.32*Math.sin(t*w*2.006)*Math.exp(-7*t)+.13*Math.sin(t*w*3.99)*Math.exp(-14*t)));
}
const chords=[[50,57,61,66],[47,54,57,62],[43,50,57,59],[45,52,59,62],[47,54,57,62],[43,50,57,59],[50,57,61,66]];
chords.forEach(([bass,...upper],bar)=>{
 const a=bar*2;
 note(a,bass,.13,.47);note(a,bass-12,.14,.43);
 if(bar!==3&&bar!==6)note(a+1.25,bass-5,.11,.25);
 for(const d of bar===3||bar===6?[0]:[.25,1,1.75])upper.forEach((v,j)=>note(a+d+j*.018,v,.052,d===0?.55:.18));
});
[74,78,81,null,78,null,76,74,73,null,74,78,81,null,78,null,79,83,null,81,78,null,76,null].forEach((m,i)=>{if(m)note(.04+i*.25,m,.088,.2)});
for(let i=0;i<=24;i++){
 if(i>=12&&i<15)continue;
 if(i%2===0)sound(i*.5,.26,t=>.21*Math.sin(tau*(57*t+1.85*(1-Math.exp(-38*t))))*Math.exp(-16*t));
 else sound(i*.5,.11,t=>.086*noise()*Math.exp(-32*t));
 if(i<24)sound(i*.5+.25,.055,t=>.034*noise()*Math.exp(-65*t));
}
for(const at of [4.5,5.5])note(at,88,.083,.07);
for(const at of [6.495,6.522,6.598,6.638]){
 sound(at,.09,t=>(noise()*.35+.23*Math.sin(tau*(at<6.55?1390:920)*t)+.19*Math.sin(tau*238*t))*Math.exp(-66*t));
}
for(const [i,m] of [74,78,81,86,null,null,81,78,79,null,78,76,74,71,69,73,74].entries())if(m)note(7.5+i*.25,m,.09,.23);
[74,78,81,86].forEach((m,i)=>note(12+i*.09,m,.072,.5));
for(let i=0;i<mix.length;i++)mix[i]=Math.tanh(mix[i]*1.5)*Math.min(1,(mix.length-i)/18000);
process.stdout.write(Buffer.from(mix.buffer));
