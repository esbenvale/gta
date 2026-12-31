import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ============ utils ============ */
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const rand=(a,b)=>a+Math.random()*(b-a);
const randi=(a,b)=>Math.floor(rand(a,b+1));
const pick=a=>a[Math.floor(Math.random()*a.length)];
const dist2=(ax,az,bx,bz)=>{const dx=ax-bx,dz=az-bz;return Math.hypot(dx,dz);};
function wrapAngle(a){while(a>Math.PI)a-=Math.PI*2;while(a<-Math.PI)a+=Math.PI*2;return a;}
function angleLerp(a,b,t){return a+wrapAngle(b-a)*clamp(t,0,1);}
function nearestLine(arr,v){let best=arr[0],bd=1e9;for(const x of arr){const d=Math.abs(x-v);if(d<bd){bd=d;best=x;}}return best;}
const V3=(x,y,z)=>new THREE.Vector3(x,y,z);

/* ============ audio (all synthesized) ============ */
const AudioSys={ctx:null,engine:null,engineGain:null,siren:null,sirenGain:null,skidGain:null,
 init(){ if(this.ctx)return; try{
   const C=new (window.AudioContext||window.webkitAudioContext)(); this.ctx=C;
   const master=C.createGain(); master.gain.value=.9; master.connect(C.destination); this.master=master;
   // engine
   const o=C.createOscillator(); o.type='sawtooth'; o.frequency.value=55;
   const f=C.createBiquadFilter(); f.type='lowpass'; f.frequency.value=420;
   const g=C.createGain(); g.gain.value=0; o.connect(f); f.connect(g); g.connect(master); o.start();
   this.engine=o; this.engineFilter=f; this.engineGain=g;
   const o2=C.createOscillator(); o2.type='square'; o2.frequency.value=28;
   const g2=C.createGain(); g2.gain.value=0; o2.connect(g2); g2.connect(master); o2.start();
   this.engine2=o2; this.engine2Gain=g2;
   // siren
   const s=C.createOscillator(); s.type='triangle'; s.frequency.value=820;
   const sg=C.createGain(); sg.gain.value=0; s.connect(sg); sg.connect(master); s.start();
   this.siren=s; this.sirenGain=sg;
   // skid noise
   const nb=this.noiseBuffer(); const ns=C.createBufferSource(); ns.buffer=nb; ns.loop=true;
   const nf=C.createBiquadFilter(); nf.type='bandpass'; nf.frequency.value=900; nf.Q.value=2;
   const ng=C.createGain(); ng.gain.value=0; ns.connect(nf); nf.connect(ng); ng.connect(master); ns.start();
   this.skidGain=ng;
   // helicopter rotor: looped noise chopped by a 12.5Hz LFO
   const hs=C.createBufferSource(); hs.buffer=nb; hs.loop=true;
   const hf=C.createBiquadFilter(); hf.type='lowpass'; hf.frequency.value=650;
   const hg=C.createGain(); hg.gain.value=0; hs.connect(hf); hf.connect(hg); hg.connect(master); hs.start();
   this.rotorGain=hg;
   const lfo=C.createOscillator(); lfo.frequency.value=12.5; const lg=C.createGain(); lg.gain.value=0;
   lfo.connect(lg); lg.connect(hg.gain); lfo.start(); this.rotorLfoGain=lg;
   const ws=C.createBufferSource(); ws.buffer=nb; ws.loop=true;
   const wf=C.createBiquadFilter(); wf.type='lowpass'; wf.frequency.value=420;
   const wg=C.createGain(); wg.gain.value=0; ws.connect(wf); wf.connect(wg); wg.connect(master); ws.start();
   this.waveGain=wg;
   const scrSrc=C.createBufferSource(); scrSrc.buffer=nb; scrSrc.loop=true;
   const scrFlt=C.createBiquadFilter(); scrFlt.type='bandpass'; scrFlt.frequency.value=920; scrFlt.Q.value=1.5;
   const scrGn=C.createGain(); scrGn.gain.value=0; scrSrc.connect(scrFlt); scrFlt.connect(scrGn); scrGn.connect(master); scrSrc.start();
   this.screechGain=scrGn;
 }catch(e){console.warn('audio',e);} },
 noiseBuffer(){ const C=this.ctx; const b=C.createBuffer(1,C.sampleRate,C.sampleRate); const d=b.getChannelData(0);
   for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1; return b; },
 burst(dur=.18,freq=1200,gain=.4,type='lowpass'){ if(!this.ctx)return; const C=this.ctx,t=C.currentTime;
   const s=C.createBufferSource(); s.buffer=this.noiseBuffer();
   const f=C.createBiquadFilter(); f.type=type; f.frequency.value=freq;
   const g=C.createGain(); g.gain.setValueAtTime(gain,t); g.gain.exponentialRampToValueAtTime(.001,t+dur);
   s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t+dur+.02); },
 tone(freq,dur=.15,gain=.18,type='sine,',slideTo=null,delay=0){ if(!this.ctx)return; const C=this.ctx,t=C.currentTime+delay;
   const o=C.createOscillator(); o.type=type.replace(',',''); o.frequency.setValueAtTime(freq,t);
   if(slideTo)o.frequency.exponentialRampToValueAtTime(slideTo,t+dur);
   const g=C.createGain(); g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(gain,t+.015);
   g.gain.exponentialRampToValueAtTime(.001,t+dur);
   o.connect(g); g.connect(this.master); o.start(t); o.stop(t+dur+.05); },
 punch(){this.burst(.12,300,.5); this.tone(90,0.14,.3,'sine,',45);},
 shot(){this.burst(.16,2600,.55,'highpass'); this.tone(160,.1,.3,'square,',50);},
 crash(big){this.burst(big?.5:.25,big?500:800,big?.8:.4); this.tone(big?70:100,.3,.4,'sine,',35);},
 cash(){this.tone(880,.09,.16,'sine,'); this.tone(1320,.16,.16,'sine,',null,.07);},
 sting(){[523,659,784,1046].forEach((f,i)=>this.tone(f,.32,.16,'triangle,',null,i*.11));},
 fail(){[392,330,262,196].forEach((f,i)=>this.tone(f,.28,.16,'triangle,',null,i*.13));},
 horn(){this.tone(370,.35,.18,'square,'); this.tone(466,.35,.18,'square,');},
 door(){this.burst(.08,500,.3); this.tone(140,.1,.2,'sine,',80);},
 updateEngine(speedF,inCar,handbrake,sirenNear,pitch=1){
   if(!this.ctx)return; const t=this.ctx.currentTime;
   const rpm=inCar?55+Math.abs(speedF)*4.2+Math.sin(performance.now()*.02)*3:0;
   this.engine.frequency.setTargetAtTime(rpm*pitch,t,.06);
   this.engine2.frequency.setTargetAtTime(rpm*.5*pitch,t,.06);
   this.engineFilter.frequency.setTargetAtTime((300+Math.abs(speedF)*22)*pitch,t,.1);
   this.engineGain.gain.setTargetAtTime(inCar?.07+Math.abs(speedF)*.0012:0,t,.08);
   this.engine2Gain.gain.setTargetAtTime(inCar?.05:0,t,.08);
   this.skidGain.gain.setTargetAtTime(handbrake&&inCar&&Math.abs(speedF)>9?.12:0,t,.08);
   const sw=Math.sin(performance.now()*.006)>0?960:690;
   this.siren.frequency.setTargetAtTime(sirenNear?sw:820,t,.03);
   this.sirenGain.gain.setTargetAtTime(sirenNear?.035:0,t,.15);
   this.waveVol(clamp((playerPos().x-150)/90,0,1)*0.055*(inCar?0.45:1));
 },
 heliVol(v){ if(!this.ctx||!this.rotorGain)return; const t=this.ctx.currentTime;
   this.rotorGain.gain.setTargetAtTime(v*.45,t,.12); this.rotorLfoGain.gain.setTargetAtTime(v*.55,t,.12); },
 step(run){ if(!this.ctx)return; this._stepAlt=!this._stepAlt; this.burst(.05,run?520:380,.1,'lowpass'); this.tone(this._stepAlt?175:145,.05,.05,'sine,'); },
 waveVol(v){ if(!this.ctx||!this.waveGain)return; this.waveGain.gain.setTargetAtTime(v,this.ctx.currentTime,.3); },
 screech(v){ if(!this.ctx||!this.screechGain)return; this.screechGain.gain.setTargetAtTime(clamp(v,0,1)*0.15,this.ctx.currentTime,.07); }
};

/* ============ renderer / scene ============ */
const IS_TOUCH=('ontouchstart' in window)||(window.matchMedia&&matchMedia('(pointer: coarse)').matches);
const container=$('game');
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,IS_TOUCH?1.6:2));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.22;
container.appendChild(renderer.domElement);

const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(0xf2a05c,0.0013);
const camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,0.1,2000);
camera.position.set(0,40,120);

const composer=new EffectComposer(renderer);
if(composer.renderTarget1){ composer.renderTarget1.samples=4; composer.renderTarget2.samples=4; }
composer.addPass(new RenderPass(scene,camera));
const bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),0.55,0.85,0.72);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// sky dome (sunset gradient shader)
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
 uniforms:{sunDir:{value:V3(-0.55,0.16,-0.75).normalize()}},
 vertexShader:`varying vec3 vW; void main(){ vW=normalize((modelMatrix*vec4(position,1.)).xyz); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec3 vW; uniform vec3 sunDir;
  void main(){ float h=clamp(vW.y,-0.1,1.0);
   vec3 top=vec3(0.16,0.20,0.40); vec3 mid=vec3(0.72,0.33,0.40); vec3 hor=vec3(1.0,0.68,0.30);
   vec3 c=mix(hor,mid,smoothstep(0.0,0.22,h)); c=mix(c,top,smoothstep(0.18,0.75,h));
   float s=max(dot(normalize(vW),sunDir),0.0);
   c+=vec3(1.0,0.55,0.22)*pow(s,90.0)*1.4 + vec3(1.0,0.7,0.35)*pow(s,8.0)*0.28;
   gl_FragColor=vec4(c,1.0);}`});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(950,24,16),skyMat));

const hemi=new THREE.HemisphereLight(0xffc79a,0x3a2b4a,0.95); scene.add(hemi);
const sunDirV=V3(-0.55,0.34,-0.75).normalize();
const sun=new THREE.DirectionalLight(0xffa85e,3.1);
sun.castShadow=true; sun.shadow.mapSize.set(IS_TOUCH?2048:4096,IS_TOUCH?2048:4096);
sun.shadow.camera.left=-95; sun.shadow.camera.right=95; sun.shadow.camera.top=95; sun.shadow.camera.bottom=-95;
sun.shadow.camera.near=10; sun.shadow.camera.far=340; sun.shadow.bias=-0.0006;
scene.add(sun); scene.add(sun.target);
const amb=new THREE.AmbientLight(0x604a7a,0.5); scene.add(amb);
// image-based lighting: tiny procedural sunset equirect -> PMREM (makes clearcoat/glass/metal reflect the sky)
{ const envTex=canvasTex(512,256,(g,w,h)=>{ const gr=g.createLinearGradient(0,0,0,h);
   gr.addColorStop(0,'#2b2350'); gr.addColorStop(.42,'#7a4a8c'); gr.addColorStop(.6,'#e8834f'); gr.addColorStop(.7,'#ffb35c'); gr.addColorStop(.78,'#4a3040'); gr.addColorStop(1,'#14100e');
   g.fillStyle=gr; g.fillRect(0,0,w,h);
   const sg=g.createRadialGradient(w*.72,h*.66,2,w*.72,h*.66,70);
   sg.addColorStop(0,'rgba(255,240,200,1)'); sg.addColorStop(.25,'rgba(255,180,90,.85)'); sg.addColorStop(1,'rgba(255,150,60,0)');
   g.fillStyle=sg; g.fillRect(0,0,w,h); });
  envTex.mapping=THREE.EquirectangularReflectionMapping;
  const _pm=new THREE.PMREMGenerator(renderer); scene.environment=_pm.fromEquirectangular(envTex).texture; }

/* ============ textures (procedural canvas) ============ */
function canvasTex(w,h,draw,rx=1,ry=1){ const c=document.createElement('canvas'); c.width=w;c.height=h;
 const g=c.getContext('2d'); draw(g,w,h);
 const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx,ry);
 t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t; }
function facadeTextures(base,lit){
 const cols=7,rows=14,wins=[];
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){ const on=Math.random()<lit;
   wins.push({x,y,on,col:pick(['#ffd98a','#ffb35c','#aee6ff','#fff3c4','#ff9d5c'])}); }
 const map=canvasTex(256,512,(g,w,h)=>{ g.fillStyle=base; g.fillRect(0,0,w,h);
   for(let i=0;i<42;i++){ g.fillStyle=`rgba(20,16,12,${rand(.03,.1)})`; g.fillRect(rand(0,w),rand(0,h*.4),rand(2,7),rand(40,210)); }
   for(let i=0;i<520;i++){ g.fillStyle=`rgba(0,0,0,${Math.random()*.05})`; g.fillRect(rand(0,w),rand(0,h),rand(2,9),rand(2,9)); }
   const cw=w/cols,ch=h/rows;
   for(const wn of wins){ const px=wn.x*cw,py=wn.y*ch;
     g.fillStyle='#17130f'; g.fillRect(px+3,py+4,cw-6,ch-8);
     g.fillStyle=wn.on?wn.col:pick(['#1e2a38','#263646','#18222e']); g.fillRect(px+6,py+7,cw-12,ch-14);
     g.fillStyle='rgba(255,255,255,.16)'; g.fillRect(px+6,py+7,cw-12,3);
     if(!wn.on&&Math.random()<.16){ g.fillStyle='rgba(200,205,215,.45)'; g.fillRect(px+cw*.3,py+ch*.42,cw*.18,4); } }
   g.fillStyle='rgba(12,10,10,.88)'; g.fillRect(0,h-36,w,36);
   for(let x=8;x<w-24;x+=34){ g.fillStyle=Math.random()<.5?'#ffd98a':'#9fd8ff'; g.globalAlpha=.85; g.fillRect(x,h-30,26,21); g.globalAlpha=1; } });
 const emissive=canvasTex(256,512,(g,w,h)=>{ g.fillStyle='#000'; g.fillRect(0,0,w,h); const cw=w/cols,ch=h/rows;
   for(const wn of wins){ if(!wn.on)continue; g.fillStyle=wn.col; g.fillRect(wn.x*cw+6,wn.y*ch+7,cw-12,ch-14); }
   for(let x=8;x<w-24;x+=34){ g.fillStyle='#ffca7a'; g.globalAlpha=.9; g.fillRect(x,h-30,26,21); g.globalAlpha=1; } });
 return {map,emissive};
}
const facadeMats=[];
[['#8a7a68',.34],['#6e5a6d',.3],['#7d6a55',.4],['#5d6a78',.32],['#93826f',.38],['#6d4f5e',.28],['#a08b74',.44]].forEach(([b,l])=>{
 const t=facadeTextures(b,l);
 facadeMats.push(new THREE.MeshStandardMaterial({map:t.map,emissiveMap:t.emissive,emissive:0xffffff,emissiveIntensity:1.15,roughness:.85,metalness:.05,envMapIntensity:.35}));});
const roofMat=new THREE.MeshStandardMaterial({color:0x403a36,roughness:.95,envMapIntensity:.4});
const concreteMat=new THREE.MeshStandardMaterial({map:canvasTex(256,256,(g,w,h)=>{
 g.fillStyle='#9a958c'; g.fillRect(0,0,w,h);
 for(let i=0;i<1700;i++){ const v=randi(88,152); g.fillStyle=`rgba(${v},${v-4},${v-14},.3)`; g.fillRect(rand(0,w),rand(0,h),2,2); }
 g.strokeStyle='rgba(60,55,50,.55)'; g.lineWidth=3;
 for(let i=0;i<=4;i++){ g.beginPath(); g.moveTo(i*w/4,0); g.lineTo(i*w/4,h); g.stroke(); g.beginPath(); g.moveTo(0,i*h/4); g.lineTo(w,i*h/4); g.stroke(); } },3,3),roughness:.95,envMapIntensity:.3});
const asphaltTex=canvasTex(256,256,(g,w,h)=>{
 g.fillStyle='#26262a'; g.fillRect(0,0,w,h);
 for(let i=0;i<2600;i++){ const v=randi(45,108); g.fillStyle=`rgba(${v},${v},${v+5},.28)`; g.fillRect(rand(0,w),rand(0,h),2,2); }
 for(let i=0;i<9;i++){ g.fillStyle=`rgba(12,12,14,${rand(.12,.3)})`; g.beginPath(); g.ellipse(rand(0,w),rand(0,h),rand(14,44),rand(8,20),rand(0,3),0,7); g.fill(); }
 g.fillStyle='rgba(18,18,20,.35)'; g.fillRect(w*.2,0,w*.13,h); g.fillRect(w*.67,0,w*.13,h);
 g.fillStyle='#e8b93b'; g.fillRect(w/2-3,26,6,86);
 g.fillStyle='#dedbd2'; g.fillRect(7,0,4,h); g.fillRect(w-11,0,4,h);
},1,34);
function neonTexture(text,color){ return canvasTex(512,128,(g,w,h)=>{
 g.fillStyle='rgba(10,8,18,.92)'; g.fillRect(0,0,w,h);
 g.strokeStyle=color; g.lineWidth=5; g.strokeRect(8,8,w-16,h-16);
 g.font='900 58px Arial'; g.textAlign='center'; g.textBaseline='middle';
 g.shadowColor=color; g.shadowBlur=26; g.fillStyle=color; g.fillText(text,w/2,h/2+2);
 g.shadowBlur=0; g.fillStyle='#fff'; g.globalAlpha=.75; g.fillText(text,w/2,h/2+2);
});}
function glowTexture(inner='rgba(255,255,255,1)',outer='rgba(255,255,255,0)'){ return canvasTex(128,128,(g,w,h)=>{
 const gr=g.createRadialGradient(64,64,2,64,64,62); gr.addColorStop(0,inner); gr.addColorStop(1,outer);
 g.fillStyle=gr; g.fillRect(0,0,w,h);});}
const glowTex=glowTexture();
const smokeTex=(()=>{const t=glowTexture('rgba(255,255,255,.85)','rgba(255,255,255,0)');return t;})();
function cloudTexture(){ return canvasTex(256,128,(g)=>{
 for(let i=0;i<26;i++){ const x=rand(30,226),y=rand(45,85),r=rand(16,42);
  const gr=g.createRadialGradient(x,y,1,x,y,r); gr.addColorStop(0,'rgba(255,230,210,.75)'); gr.addColorStop(1,'rgba(255,230,210,0)');
  g.fillStyle=gr; g.beginPath(); g.arc(x,y,r,0,7); g.fill(); }});}
const waterTex=canvasTex(256,256,(g,w,h)=>{ g.fillStyle='#16617f'; g.fillRect(0,0,w,h);
 for(let i=0;i<160;i++){ g.strokeStyle=`rgba(255,220,170,${rand(.05,.3)})`; g.lineWidth=rand(1,2.4);
  const x=rand(0,w),y=rand(0,h); g.beginPath(); g.moveTo(x,y); g.lineTo(x+rand(8,30),y+rand(-2,2)); g.stroke(); }},10,26);

/* ============ world layout ============ */
const RX=[-198,-154,-110,-66,-22,22,66,110,154,198,222];
const RZ=[-198,-154,-110,-66,-22,22,66,110,154,198];
const RXC=RX.slice(0,10);
const colliders=[]; // {minX,maxX,minZ,maxZ,mesh}
const blockCenters=[-176,-132,-88,-44,0,44,88,132,176];
const shootMeshes=[]; // buildings etc for raycast
const matCache={};
function stdMat(color,rough=.85,metal=0){ const k=color+'_'+rough+'_'+metal;
 if(!matCache[k]) matCache[k]=new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal,envMapIntensity:.55}); return matCache[k]; }

function addBox(parent,w,h,d,x,y,z,mat,shadow=true){ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
 m.position.set(x,y,z); if(shadow){m.castShadow=true;m.receiveShadow=true;} parent.add(m); return m; }
function addCollider(cx,cz,hw,hd,mesh){ const c={minX:cx-hw,maxX:cx+hw,minZ:cz-hd,maxZ:cz+hd,mesh}; colliders.push(c); return c; }

const cloudSprites=[];
const awningMats=[0xb03a3a,0x2a6b8a,0x3a8a5c,0xd8d3c3].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:.8,envMapIntensity:.4}));
function buildCity(){
 const world=new THREE.Group(); scene.add(world);
 // base ground
 const base=new THREE.Mesh(new THREE.PlaneGeometry(1600,1600),stdMat(0x4a5a42,.95));
 base.rotation.x=-Math.PI/2; base.position.y=-0.25; base.receiveShadow=true; world.add(base);
 // city slab
 const slab=new THREE.Mesh(new THREE.BoxGeometry(470,0.25,470),stdMat(0x8f8b84,.95));
 slab.position.set(4,-0.12,0); slab.receiveShadow=true; world.add(slab);
 // sand + water east
 const sand=new THREE.Mesh(new THREE.PlaneGeometry(75,900),stdMat(0xd9b77c,.95));
 sand.rotation.x=-Math.PI/2; sand.position.set(248,-0.02,0); sand.receiveShadow=true; world.add(sand);
 const waterMat=new THREE.MeshStandardMaterial({map:waterTex,color:0xa8d4ea,roughness:.3,metalness:.05,transparent:true,opacity:.95,emissive:0x17506e,emissiveIntensity:.5});
 const water=new THREE.Mesh(new THREE.PlaneGeometry(430,900),waterMat);
 water.rotation.x=-Math.PI/2; water.position.set(485,-0.05,0); world.add(water);
 world.userData.waterTex=waterTex;
 // distant hills + skyline silhouettes
 for(let i=0;i<26;i++){ const a=(i/26)*Math.PI*2+rand(-.06,.06); if(Math.cos(a)>0.55) continue;
   const r=rand(520,680), hh=rand(50,150);
   const hill=new THREE.Mesh(new THREE.ConeGeometry(rand(90,190),hh,11),stdMat(0x67506e,1));
   hill.position.set(Math.cos(a)*r,hh/2-12,Math.sin(a)*r); hill.rotation.y=rand(0,3); hill.scale.set(1,1,rand(.55,.85)); world.add(hill); }
 for(let i=0;i<40;i++){ const a=rand(0,Math.PI*2), r=rand(430,560), hh=rand(30,110);
   if(Math.cos(a)>0.42) continue; // keep skyline out of the ocean
   const b=new THREE.Mesh(new THREE.BoxGeometry(rand(18,34),hh,rand(18,34)),pick(facadeMats));
   b.position.set(Math.cos(a)*r,hh/2,Math.sin(a)*r); world.add(b); }

 // roads: vertical (along Z)
 for(const rx of RX){
   const geo=new THREE.PlaneGeometry(11,470); geo.rotateX(-Math.PI/2);
   const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:asphaltTex,roughness:.55,metalness:.04,envMapIntensity:0.5}));
   m.position.set(rx,0.045,0); m.receiveShadow=true; world.add(m);
 }
 // horizontal (along X) — texture clone rotated via geometry
 const asphaltTexH=asphaltTex.clone(); asphaltTexH.needsUpdate=true;
 for(const rz of RZ){
   const geo=new THREE.PlaneGeometry(11,470); geo.rotateX(-Math.PI/2); geo.rotateY(Math.PI/2);
   const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:asphaltTexH,roughness:.55,metalness:.04,envMapIntensity:0.5}));
   m.position.set(rx0(rz),0.05,rz); m.receiveShadow=true; world.add(m);
 }
 function rx0(){return 4;}
 // puddle decals: sky-reflective patches left after the rain (soft-edge alpha mask)
 { const puddleTex=canvasTex(128,128,(g)=>{ const gr=g.createRadialGradient(64,64,4,64,64,62);
     gr.addColorStop(0,'#ffffff'); gr.addColorStop(.65,'#909090'); gr.addColorStop(1,'#000000');
     g.fillStyle=gr; g.fillRect(0,0,128,128); });
   const puddleMat=new THREE.MeshStandardMaterial({color:0x86aec8,roughness:.04,metalness:.85,transparent:true,opacity:.9,envMapIntensity:1.6,
     alphaMap:puddleTex,emissive:0x2c4258,emissiveIntensity:.3,polygonOffset:true,polygonOffsetFactor:-2,depthWrite:false});
   const puddleGeo=new THREE.CircleGeometry(1,20); puddleGeo.rotateX(-Math.PI/2);
   for(let i=0;i<115;i++){ let x,z;
     if(Math.random()<.5){ x=pick(RXC)+rand(-3.6,3.6); z=rand(-215,215); }
     else { z=pick(RZ)+rand(-3.6,3.6); x=rand(-215,240); }
     const sx=rand(1,2.6), sz=rand(.7,1.8);
     const m=new THREE.Mesh(puddleGeo,puddleMat); m.position.set(x,0.075,z); m.scale.set(sx,1,sz); m.rotation.y=rand(0,3); world.add(m);
     puddles.push({x,z,r:Math.max(sx,sz)}); } }

 // sidewalk blocks + buildings
 const parkBlocks=new Set(['-176,-176','176,176','-44,132','132,-176','0,176']);
 for(const bx of blockCenters) for(const bz of blockCenters){
   const key=bx+','+bz;
   const sw=addBox(world,34,0.22,34,bx,0.08,bz,concreteMat,false); sw.receiveShadow=true;
   if(['44,44','-44,-44','-132,-88','-176,-88'].includes(key)) continue; // special blocks (parks fall through with nb=0)
   const nb = parkBlocks.has(key)?0:randi(2,4);
   const downtown=clamp(1-Math.hypot(bx,bz)/280,0,1);
   for(let i=0;i<nb;i++){
     const ox=(i%2?8:-8)+rand(-1.5,1.5), oz=(i<2?-8:8)+rand(-1.5,1.5);
     const w=rand(10.5,13.5), d=rand(10.5,13.5);
     const h=rand(11,26)+downtown*rand(10,38);
     const mat=pick(facadeMats);
     const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),[mat,mat,roofMat,roofMat,mat,mat]);
     b.position.set(bx+ox,h/2+0.18,bz+oz); b.castShadow=true; b.receiveShadow=true; world.add(b);
     addCollider(bx+ox,bz+oz,w/2,d/2,b); shootMeshes.push(b);
     if(Math.random()<0.45){ const aw=new THREE.Mesh(new THREE.BoxGeometry(w*0.7,0.08,1.6),pick(awningMats));
       const face=randi(0,3), ay=3.4;
       if(face===0)aw.position.set(bx+ox,ay,bz+oz+d/2+0.75);
       else if(face===1){ aw.position.set(bx+ox,ay,bz+oz-d/2-0.75); aw.rotation.y=Math.PI; }
       else if(face===2){ aw.position.set(bx+ox+w/2+0.75,ay,bz+oz); aw.rotation.y=Math.PI/2; }
       else { aw.position.set(bx+ox-w/2-0.75,ay,bz+oz); aw.rotation.y=-Math.PI/2; }
       aw.rotateX(0.35); aw.castShadow=true; world.add(aw); }
     // rooftop clutter
     addBox(world,w*rand(.3,.5),rand(1,2.2),d*rand(.3,.5),bx+ox+rand(-2,2),h+0.9,bz+oz+rand(-2,2),stdMat(0x55504e,.9),false);
     if(h>26){ const ant=new THREE.Mesh(new THREE.CylinderGeometry(.06,.1,rand(3,6),6),stdMat(0x2c2c30,.6,.5));
       ant.position.set(bx+ox+rand(-w/4,w/4),h+2.2,bz+oz+rand(-d/4,d/4)); world.add(ant); }
     else if(Math.random()<.16){ const wt=new THREE.Group(); wt.position.set(bx+ox+rand(-2,2),h+0.2,bz+oz+rand(-2,2));
       const tank=new THREE.Mesh(new THREE.CylinderGeometry(1.3,1.45,2.4,10),stdMat(0x6e5540,.9)); tank.position.y=2.2; tank.castShadow=true; wt.add(tank);
       const cone=new THREE.Mesh(new THREE.ConeGeometry(1.55,1.1,10),stdMat(0x4a3b2e,.9)); cone.position.y=3.95; wt.add(cone);
       for(const [lx,lz] of [[-1,-1],[1,-1],[-1,1],[1,1]]){ const leg=new THREE.Mesh(new THREE.BoxGeometry(.14,1.2,.14),stdMat(0x3a3a3e,.8)); leg.position.set(lx,0.6,lz); wt.add(leg); }
       world.add(wt); }
     // neon sign on some
     if(Math.random()<0.3){
       const words=['HOTEL','NEON','24H MART','PAWN','DINER','XO CLUB','LIQUOR','HOTEL AZUL','TACOS','PAWN ★'];
       const col=pick(['#ff2e88','#22d3ee','#ffd23e','#7CFC00','#ff7a3d']);
       const sign=new THREE.Mesh(new THREE.PlaneGeometry(rand(5,8),1.5),
         new THREE.MeshStandardMaterial({map:neonTexture(pick(words),col),emissive:0xffffff,emissiveMap:null,emissiveIntensity:1}));
       sign.material.emissiveMap=sign.material.map; sign.material.color.set(0x111111);
       const face=pick([0,1,2,3]);
       if(face===0){sign.position.set(bx+ox,h*rand(.5,.8),bz+oz+d/2+0.08);}
       else if(face===1){sign.position.set(bx+ox,h*rand(.5,.8),bz+oz-d/2-0.08); sign.rotation.y=Math.PI;}
       else if(face===2){sign.position.set(bx+ox+w/2+0.08,h*rand(.5,.8),bz+oz); sign.rotation.y=Math.PI/2;}
       else {sign.position.set(bx+ox-w/2-0.08,h*rand(.5,.8),bz+oz); sign.rotation.y=-Math.PI/2;}
       world.add(sign);
     }
   }
   if(parkBlocks.has(key)){ // park trees + benches
     for(let i=0;i<7;i++) makeTree(world,bx+rand(-13,13),bz+rand(-13,13));
     for(let i=0;i<3;i++){ const bench=addBox(world,2.4,.5,.7,bx+rand(-10,10),.45,bz+rand(-10,10),stdMat(0x6b4a2f,.9)); bench.rotation.y=rand(0,3); }
   }
 }
 buildGarage(world); buildHospital(world); buildMotel(world); buildWarehouse(world); buildBeach(world,parkBlocks);
 // streetlights at intersections
 for(const rx of RXC) for(const rz of RZ){ if(Math.random()<0.45) continue;
   makeStreetlight(world,rx+6.5,rz+6.5,Math.atan2(-6,-6)); }
 // palms along shore & scattered
 for(let z=-215;z<218;z+=rand(7,12)){ makePalm(world,212+rand(-2,2),z+rand(-3,3)); makePalm(world,233+rand(-2,2),z+rand(-4,4)); }
 for(let i=0;i<26;i++) makePalm(world,nearestLine(RXC,rand(-200,200))+pick([-8.5,8.5]),nearestLine(RZ,rand(-200,200))+pick([-8.5,8.5]));
 // clouds
 for(let i=0;i<14;i++){ const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:cloudTexture(),transparent:true,opacity:rand(.3,.6),depthWrite:false,fog:false}));
   sp.position.set(rand(-520,520),rand(110,190),rand(-520,520)); sp.scale.set(rand(120,240),rand(38,66),1); world.add(sp); cloudSprites.push(sp); }
 // visible golden-hour sun glow low in the WNW sky
 const sunGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xffb35c,transparent:true,opacity:.75,depthWrite:false,fog:false,blending:THREE.AdditiveBlending}));
 sunGlow.position.copy(sunDirV).multiplyScalar(850); sunGlow.scale.set(340,340,1); world.add(sunGlow);
 return world;
}
function makeStreetlight(world,x,z,ry){
 const g=new THREE.Group(); g.position.set(x,0,z); g.rotation.y=ry+Math.PI; world.add(g);
 const pole=new THREE.Mesh(new THREE.CylinderGeometry(.09,.12,5.6,8),stdMat(0x3a3f45,.6,.6));
 pole.position.y=2.8; pole.castShadow=true; g.add(pole);
 const arm=addBox(g,1.6,.12,.12,0.7,5.55,0,stdMat(0x3a3f45,.6,.6),false);
 const bulbMat=new THREE.MeshStandardMaterial({color:0xffca7a,emissive:0xffb35c,emissiveIntensity:3.2});
 addBox(g,.7,.14,.3,1.35,5.45,0,bulbMat,false);
 const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xffbf70,transparent:true,opacity:.5,depthWrite:false}));
 glow.position.set(1.35,5.35,0); glow.scale.set(3.2,3.2,1); g.add(glow);
 const pool=new THREE.Mesh(new THREE.CircleGeometry(3.4,18),new THREE.MeshBasicMaterial({color:0xffb35c,transparent:true,opacity:.13,blending:THREE.AdditiveBlending,depthWrite:false}));
 pool.rotation.x=-Math.PI/2; pool.position.set(1.35,0.06,0); g.add(pool);
}
function makeTree(world,x,z){
 const g=new THREE.Group(); g.position.set(x,0,z); world.add(g);
 const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.16,.26,2.6,7),stdMat(0x5d4230,.95));
 trunk.position.y=1.3; trunk.castShadow=true; g.add(trunk);
 const fm=stdMat(pick([0x3e7a3a,0x4c8a3f,0x356b34]),.95);
 for(let i=0;i<3;i++){ const s=new THREE.Mesh(new THREE.SphereGeometry(rand(1.5,2.3),8,6),fm);
   s.position.set(rand(-.8,.8),3.1+rand(0,1.1),rand(-.8,.8)); s.castShadow=true; g.add(s); }
 addCollider(x,z,.35,.35,trunk);
}
const palmCrowns=[];
function makePalm(world,x,z){
 const g=new THREE.Group(); g.position.set(x,0,z); g.rotation.y=rand(0,6.3); world.add(g);
 const lean=rand(.06,.2);
 const trunkMat=stdMat(0x8a6b4a,.95);
 let px=0,pz=0;
 { const trunkGeos=[];
   for(let i=0;i<5;i++){ const sg=new THREE.CylinderGeometry(.16-.015*i,.19-.015*i,1.5,7);
     sg.rotateZ(-lean); px+=Math.sin(lean)*1.4; sg.translate(px,0.7+i*1.35,0); trunkGeos.push(sg); }
   const trunk=new THREE.Mesh(mergeGeometries(trunkGeos),trunkMat); trunk.castShadow=true; g.add(trunk); }
 const topY=7.2;
 const crown=new THREE.Group(); crown.position.set(px,topY,0); g.add(crown); palmCrowns.push({g:crown,ph:rand(0,6.28)});
 { const frondGeos=[];
   for(let i=0;i<5;i++){ const fg=new THREE.ConeGeometry(.55,4.4,4); const a=(i/5)*Math.PI*2;
     fg.rotateZ(Math.cos(a)*1.25); fg.rotateX(-Math.sin(a)*1.25);
     fg.translate(Math.cos(a)*1.7,0.5,Math.sin(a)*1.7); frondGeos.push(fg); }
   const fronds=new THREE.Mesh(mergeGeometries(frondGeos),stdMat(0x3f8a44,.95)); fronds.castShadow=true; crown.add(fronds);
   const nutGeos=[];
   for(let i=0;i<3;i++){ const ng=new THREE.SphereGeometry(.24,7,6); ng.translate(rand(-.3,.3),-.2,rand(-.3,.3)); nutGeos.push(ng); }
   crown.add(new THREE.Mesh(mergeGeometries(nutGeos),stdMat(0x6b4a2f,.95))); }
 addCollider(x,z,.4,.4,trunkMat?g:null);
}
function neonSign(parent,text,color,w=9,h=1.9){
 const tex=neonTexture(text,color);
 const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),
   new THREE.MeshStandardMaterial({map:tex,color:0x222222,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:1.15}));
 parent.add(m); return m;
}
function buildGarage(world){
 const g=new THREE.Group(); g.position.set(52,0,44); world.add(g);
 const body=addBox(g,15,6.5,20,0,3.25,0,stdMat(0x74655a,.85)); shootMeshes.push(body);
 addCollider(52,44,7.5,10,body);
 addBox(g,16,1,21,0,0.5,0,stdMat(0x4a423c,.9),false);
 const door=addBox(g,.3,4.4,10,-7.6,2.2,0,stdMat(0x2e3a42,.5,.5),false);
 addBox(g,16,.5,21,0,6.6,0,stdMat(0x9a8d7d,.8),false);
 for(let i=0;i<4;i++) addBox(g,.18,1.7,2.4,-7.62,4.6,-7.5+i*5,stdMat(0x3a4a5a,.3,.4),false);
 for(let i=0;i<3;i++) addBox(g,3.4,1.7,.18,-4+i*4.5,4.6,10.08,stdMat(0x39505e,.3,.4),false);
 const sign=neonSign(g,"DOM'S GARAGE",'#22d3ee',11,2.2); sign.position.set(-7.85,5.4,0); sign.rotation.y=-Math.PI/2;
 const sign2=neonSign(g,'REPAIRS ★ 24H','#ff2e88',8,1.6); sign2.position.set(0,7.1,10.1);
 // parking bay lines
 const lineMat=stdMat(0xffd23e,.8);
 for(let i=0;i<4;i++) addBox(world,.25,.06,7,33+i*3.2,.16,44,lineMat,false);
 // cones
 for(let i=0;i<5;i++){ const cone=new THREE.Mesh(new THREE.ConeGeometry(.32,.8,9),stdMat(0xff6a2a,.8));
   cone.position.set(30+rand(0,8),0.58,38+rand(0,12)); cone.castShadow=true; world.add(cone); }
 // crates & tires
 for(let i=0;i<4;i++) addBox(world,1.2,1.2,1.2,40+rand(0,3),0.8,52+rand(0,3),stdMat(0x7a5c38,.9));
 for(let i=0;i<3;i++){ const t=new THREE.Mesh(new THREE.TorusGeometry(.45,.2,8,14),stdMat(0x1c1c1e,.9));
   t.position.set(41.5,0.6+i*0.42,50); t.rotation.x=Math.PI/2; world.add(t); }
}
function buildHospital(world){
 const g=new THREE.Group(); g.position.set(-52,0,-44); world.add(g);
 const body=addBox(g,16,11,18,0,5.5,0,stdMat(0xe8e2d4,.8)); shootMeshes.push(body);
 addCollider(-52,-44,8,9,body);
 const sign=neonSign(g,'HOSPITAL +','#ff5252',9,1.9); sign.position.set(8.1,8.6,0); sign.rotation.y=Math.PI/2;
 const crossMat=new THREE.MeshStandardMaterial({color:0xff3b30,emissive:0xff3b30,emissiveIntensity:1.6});
 addBox(g,.3,3,1.1,8.1,6,0,crossMat,false); addBox(g,.3,1.1,3,8.1,6,0,crossMat,false);
}
function buildMotel(world){
 const g=new THREE.Group(); g.position.set(-140,0,-88); world.add(g);
 const body=addBox(g,20,7,12,0,3.5,0,stdMat(0x9a7a5e,.85)); shootMeshes.push(body);
 addCollider(-140,-88,10,6,body);
 const sign=neonSign(g,'MOTEL AZUL','#22d3ee',12,2.2); sign.position.set(0,6.2,6.1);
 for(let i=0;i<5;i++) addBox(g,3,3.4,.2,-7+i*3.4,1.9,6.05,stdMat(0x24313f,.4,.3),false);
}
function buildWarehouse(world){
 const g=new THREE.Group(); g.position.set(-184,0,-88); world.add(g);
 const body=addBox(g,18,9,26,0,4.5,0,stdMat(0x6d6a63,.9)); shootMeshes.push(body);
 addCollider(-184,-88,9,13,body);
 const sign=neonSign(g,'DOCKSIDE WAREHOUSE','#ffd23e',13,2); sign.position.set(9.1,7,0); sign.rotation.y=Math.PI/2;
 addBox(g,.4,6,9,9.1,3,0,stdMat(0x39424a,.5,.5),false);
}
function buildBeach(world){
 // beach hut
 const hut=new THREE.Group(); hut.position.set(206,0,118); world.add(hut);
 addBox(hut,5,3,4,0,1.5,0,stdMat(0x3fa8a0,.85));
 const roof=addBox(hut,6,.3,5,0,3.2,0,stdMat(0xc2185b,.85),false); roof.rotation.z=.12;
 const sign=neonSign(hut,'BEACH HUT','#ff2e88',4.4,1.1); sign.position.set(-2.56,2,0); sign.rotation.y=-Math.PI/2;
 addCollider(206,118,2.6,2.1,hut);
 // pier + lighthouse
 const pier=new THREE.Group(); world.add(pier);
 addBox(pier,95,.5,5,258,1.4,-176,stdMat(0x7a5c38,.95),false);
 for(let x=218;x<300;x+=9) for(let zz of [-178.2,-173.8]) addBox(pier,.5,2.6,.5,x,0.1,zz,stdMat(0x5d4230,.95),false);
 const lh=new THREE.Group(); lh.position.set(302,0,-176); pier.add(lh);
 const tower=new THREE.Mesh(new THREE.CylinderGeometry(2.2,3,13,12),stdMat(0xf0ead8,.8));
 tower.position.y=8; tower.castShadow=true; lh.add(tower);
 const band=new THREE.Mesh(new THREE.CylinderGeometry(2.45,2.6,2.2,12),stdMat(0xd63a2a,.8));
 band.position.y=10.5; lh.add(band);
 const lampMat=new THREE.MeshStandardMaterial({color:0xffe9a0,emissive:0xffd76a,emissiveIntensity:4});
 const lamp=new THREE.Mesh(new THREE.CylinderGeometry(1.7,1.7,1.8,10),lampMat); lamp.position.y=15.4; lh.add(lamp);
 const lglow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xffd76a,transparent:true,opacity:.7,depthWrite:false}));
 lglow.position.y=15.4; lglow.scale.set(16,16,1); lh.add(lglow);
 const beam=new THREE.Mesh(new THREE.ConeGeometry(3.2,60,10,1,true),
   new THREE.MeshBasicMaterial({color:0xffe9a0,transparent:true,opacity:.10,depthWrite:false,side:THREE.DoubleSide,fog:false}));
 beam.position.set(28,15.4,0); beam.rotation.z=Math.PI/2; lh.add(beam);
 pier.userData.lighthouse=lh; pier.userData.beam=beam;
 world.userData.pier=pier;
 // umbrellas
 for(const [ux,uz] of [[212,60],[214,96],[210,-40],[216,-120],[211,150],[213,-80]]){
   const pole=new THREE.Mesh(new THREE.CylinderGeometry(.06,.06,2.4,6),stdMat(0xdddddd,.7));
   pole.position.set(ux,1.2,uz); world.add(pole);
   const um=new THREE.Mesh(new THREE.ConeGeometry(1.9,.7,9),stdMat(pick([0xff2e88,0xffb35c,0x22d3ee,0xff5252]),.8));
   um.position.set(ux,2.5,uz); um.castShadow=true; world.add(um); }
}
function resolveCollisions(pos,r){
 let hit=false;
 for(const c of colliders){
   if(pos.x>c.minX-r&&pos.x<c.maxX+r&&pos.z>c.minZ-r&&pos.z<c.maxZ+r){
     const dl=pos.x-(c.minX-r), dr=(c.maxX+r)-pos.x, dn=pos.z-(c.minZ-r), df=(c.maxZ+r)-pos.z;
     const m=Math.min(dl,dr,dn,df);
     if(m===dl)pos.x=c.minX-r; else if(m===dr)pos.x=c.maxX+r; else if(m===dn)pos.z=c.minZ-r; else pos.z=c.maxZ+r;
     hit=true;
   }
 }
 pos.x=clamp(pos.x,-252,315); pos.z=clamp(pos.z,-252,252);
 return hit;
}

/* ============ people ============ */
const SKINS=[0xf2c49b,0xe0ac84,0xc68642,0x8d5524,0xffdbac,0x6b4423];
function part(w,h,d,color){ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),stdMat(color,.9)); m.castShadow=true; return m; }
const _capCache={}; const _handGeo=new THREE.SphereGeometry(.092,8,7);
function capPart(r,len,color){ const k=r+'_'+len; if(!_capCache[k])_capCache[k]=new THREE.CapsuleGeometry(r,len,3,10);
 const m=new THREE.Mesh(_capCache[k],stdMat(color,.88)); m.castShadow=true; return m; }
function makePerson(o={}){
 const shirt=o.shirt??pick([0xc2185b,0x2470c2,0xe8a33d,0x2e8b57,0xeeeeee,0x333344,0xff6a2a,0x7a4fd0]);
 const pants=o.pants??pick([0x2b3440,0x3a2f28,0x1f2a44,0x555560,0x222222]);
 const skin=o.skin??pick(SKINS); const hairC=o.hair??pick([0x1a120b,0x3a2415,0x8a6b3a,0x111111,0xcccccc,0xb03030]);
 const g=new THREE.Group();
 const pelvis=new THREE.Group(); pelvis.position.y=0.98; g.add(pelvis);
 const hips=capPart(.165,.18,pants); hips.rotation.z=Math.PI/2; hips.scale.set(1,1,1.15); hips.position.y=-.05; pelvis.add(hips);
 const torsoG=new THREE.Group(); torsoG.position.y=0.08; pelvis.add(torsoG);
 const torso=capPart(.205,.3,shirt); torso.scale.set(1.15,1,.72); torso.position.y=0.34; torsoG.add(torso);
 if(o.vest){ const v=capPart(.225,.22,0x22242a); v.scale.set(1.15,1,.76); v.position.y=0.3; torsoG.add(v); }
 const headG=new THREE.Group(); headG.position.y=0.72; torsoG.add(headG);
 const neck=new THREE.Mesh(new THREE.CylinderGeometry(.07,.085,.16,8),stdMat(skin,.8));
 neck.position.y=0.02; headG.add(neck);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.215,12,10),stdMat(skin,.72));
 head.scale.set(.94,1.08,.98); head.position.y=0.2; head.castShadow=true; headG.add(head);
 if(!o.cap&&!o.copHat){ const hairStyle=o.hairStyle??randi(0,2);
   const hair=new THREE.Mesh(new THREE.SphereGeometry(.228,10,7,0,Math.PI*2,0,Math.PI*0.55),stdMat(hairC,.95));
   hair.scale.set(1.02,.95,1.02); hair.position.set(0,.245,-.02); headG.add(hair);
   if(hairStyle===1){ const bun=new THREE.Mesh(new THREE.SphereGeometry(.095,8,7),stdMat(hairC,.95)); bun.position.set(0,.4,-.14); headG.add(bun); }
   else if(hairStyle===2){ const back=capPart(.115,.2,hairC); back.position.set(0,.1,-.155); back.rotation.x=.12; headG.add(back); } }
 if(o.cap){ const cap=new THREE.Mesh(new THREE.CylinderGeometry(.24,.25,.12,10),stdMat(o.cap,.9));
   cap.position.y=0.4; headG.add(cap);
   const brim=part(.34,.05,.26,o.cap); brim.position.set(0,0.36,0.26); headG.add(brim); }
 if(o.copHat){ const hat=new THREE.Mesh(new THREE.CylinderGeometry(.2,.23,.16,10),stdMat(0x1c2a4a,.8));
   hat.position.y=0.42; headG.add(hat);
   const brim=part(.3,.04,.2,0x11131c); brim.position.set(0,0.37,0.24); headG.add(brim); }
 function arm(side){ // side -1 left(+x?) just mirrored
   const sh=new THREE.Group(); sh.position.set(side*0.35,0.6,0); torsoG.add(sh);
   const up=capPart(.09,.38,shirt); up.position.y=-0.27; sh.add(up);
   const el=new THREE.Group(); el.position.y=-0.54; sh.add(el);
   const fo=capPart(.072,.34,skin); fo.position.y=-0.24; el.add(fo);
   const hand=new THREE.Mesh(_handGeo,stdMat(skin,.8)); hand.scale.set(.85,1.15,.9); hand.position.y=-0.52; hand.castShadow=true; el.add(hand);
   return {sh,el,hand};
 }
 function leg(side){
   const hip=new THREE.Group(); hip.position.set(side*0.16,-0.12,0); pelvis.add(hip);
   const th=capPart(.105,.3,pants); th.position.y=-0.25; hip.add(th);
   const kn=new THREE.Group(); kn.position.y=-0.5; hip.add(kn);
   const sn=capPart(.082,.3,pants); sn.position.y=-0.23; kn.add(sn);
   const shoe=part(.19,.13,.3,o.shoes??0x222226); shoe.position.set(0,-0.47,0.05); kn.add(shoe);
   return {hip,kn};
 }
 const aL=arm(-1),aR=arm(1),lL=leg(-1),lR=leg(1);
 g.scale.setScalar(0.9);
 return {group:g,pelvis,torsoG,headG,shL:aL.sh,elL:aL.el,shR:aR.sh,elR:aR.el,hipL:lL.hip,kneeL:lL.kn,hipR:lR.hip,kneeR:lR.kn,handR:aR};
}
function animPerson(P,opts){
 // opts: {speed, phase(ref obj p), mode:'walk'|'idle'|'sit'|'punch'|'aim'|'dead'|'flee', punchT}
 const j=P;
 if(opts.mode==='dead'){ j.shL.rotation.set(.3,0,.9); j.shR.rotation.set(-.4,0,-1.1); j.elL.rotation.x=-.4; j.elR.rotation.x=-.2;
   j.hipL.rotation.x=.15; j.hipR.rotation.x=-.1; j.kneeL.rotation.x=.3; j.kneeR.rotation.x=.15; P.group.rotation.x=lerp(P.group.rotation.x,-Math.PI/2,opts.dt?Math.min(1,opts.dt*7):1); return; }
 P.group.rotation.x=lerp(P.group.rotation.x,0,.25);
 if(opts.mode==='sit'){
   j.hipL.rotation.x=j.hipR.rotation.x=-1.5; j.kneeL.rotation.x=j.kneeR.rotation.x=1.42;
   j.shL.rotation.x=-0.95; j.shR.rotation.x=-0.95; j.shL.rotation.z=0.25; j.shR.rotation.z=-0.25;
   j.elL.rotation.x=-0.35; j.elR.rotation.x=-0.35; j.torsoG.rotation.x=0.06; j.torsoG.rotation.z=0; j.torsoG.rotation.y=0; return;
 }
 if(opts.dodgeK!==undefined){
   const k=clamp(opts.dodgeK,0,1);
   P.group.rotation.x=k>=0.99?0:-k*Math.PI*2;
   P.group.position.y=(opts.baseY||0)+Math.sin(k*Math.PI)*0.28;
   j.hipL.rotation.x=-0.9; j.hipR.rotation.x=-0.7; j.kneeL.rotation.x=1.6; j.kneeR.rotation.x=1.5;
   j.shL.rotation.x=-0.6; j.shR.rotation.x=-0.6; j.elL.rotation.x=-1.2; j.elR.rotation.x=-1.2;
   j.torsoG.rotation.z=0; j.torsoG.rotation.y=0; j.pelvis.position.y=0.98;
   return;
 }
 j.shL.rotation.z=lerp(j.shL.rotation.z,0.09,.3); j.shR.rotation.z=lerp(j.shR.rotation.z,-0.09,.3);
 const dk=opts.dt?Math.min(1,1-Math.exp(-opts.dt*13)):0.4;
 const sp=opts.speed||0;
 if(sp>0.05){
   const ph=opts.phase||0, amp=clamp(sp*0.09,.18,.85);
   const s=Math.sin(ph), c=Math.cos(ph);
   j.hipL.rotation.x=lerp(j.hipL.rotation.x,s*amp,dk); j.hipR.rotation.x=lerp(j.hipR.rotation.x,-s*amp,dk);
   j.kneeL.rotation.x=lerp(j.kneeL.rotation.x,Math.max(0,-c)*amp*1.1+0.08,dk); j.kneeR.rotation.x=lerp(j.kneeR.rotation.x,Math.max(0,c)*amp*1.1+0.08,dk);
   if(opts.mode!=='aim'){ j.shL.rotation.x=lerp(j.shL.rotation.x,-s*amp*.75,dk); j.shR.rotation.x=lerp(j.shR.rotation.x,s*amp*.75,dk); }
   j.elL.rotation.x=lerp(j.elL.rotation.x,-0.35-Math.abs(c)*0.3,dk); j.elR.rotation.x=lerp(j.elR.rotation.x,-0.35-Math.abs(s)*0.3,dk);
   j.torsoG.rotation.x=lerp(j.torsoG.rotation.x, sp>6?0.3:0.08,.2);
   P.group.position.y=(opts.baseY||0)+Math.abs(Math.sin(ph))*0.06*clamp(sp/5,0,1.4);
 } else {
   const t=performance.now()*.0012;
   j.hipL.rotation.x=lerp(j.hipL.rotation.x,0,.3); j.hipR.rotation.x=lerp(j.hipR.rotation.x,0,.3);
   j.kneeL.rotation.x=lerp(j.kneeL.rotation.x,0.05,.3); j.kneeR.rotation.x=lerp(j.kneeR.rotation.x,0.05,.3);
   j.shL.rotation.x=lerp(j.shL.rotation.x,Math.sin(t)*.05,.3); j.shR.rotation.x=lerp(j.shR.rotation.x,Math.cos(t)*.05,.3);
   j.elL.rotation.x=-0.18; j.elR.rotation.x=-0.18;
   j.torsoG.rotation.x=lerp(j.torsoG.rotation.x,0.02,.3);
   j.torsoG.scale.y=1+Math.sin(t*1.4)*0.012;
   P.group.position.y=(opts.baseY||0);
 }
 // turn lean, landing crouch, hurt stagger
 if(P._prevYaw!==undefined&&opts.dt){ const _yr=wrapAngle(P.group.rotation.y-P._prevYaw)/Math.max(opts.dt,.001);
   P._lean=lerp(P._lean||0,clamp(-_yr*0.09,-0.2,0.2),dk); }
 P._prevYaw=P.group.rotation.y;
 j.torsoG.rotation.z=(P._lean||0);
 if(!(opts.mode==='punch'||opts.punchT>0)) j.torsoG.rotation.y=lerp(j.torsoG.rotation.y,0,0.35);
 if(opts.land>0){ const lk=Math.sin(clamp(opts.land,0,1)*Math.PI);
   j.pelvis.position.y=0.98-0.15*lk; j.hipL.rotation.x+=0.7*lk; j.hipR.rotation.x+=0.7*lk;
   j.kneeL.rotation.x+=1.0*lk; j.kneeR.rotation.x+=1.0*lk; j.torsoG.rotation.x+=0.22*lk; }
 else j.pelvis.position.y=0.98;
 if(opts.hurtT>0){ const hk=clamp(opts.hurtT,0,1);
   j.torsoG.rotation.x-=0.38*hk; j.shL.rotation.x-=0.6*hk; j.shR.rotation.x-=0.6*hk; j.headG.rotation.x=-0.28*hk; }
 else j.headG.rotation.x=0;
 if(opts.mode==='block'){
   j.shL.rotation.set(-0.7,0,0.3); j.elL.rotation.x=-1.9;
   j.shR.rotation.set(-0.7,0,-0.3); j.elR.rotation.x=-1.9; j.torsoG.rotation.x=0.14;
 } else if(opts.mode==='punch'||opts.punchT>0){
   const k=clamp(opts.punchT,.01,1); const side=opts.punchSide||1;
   if(side>0){ j.shR.rotation.x=-1.45*k; j.elR.rotation.x=-0.08*k-0.2; j.torsoG.rotation.y=-0.35*k; }
   else { j.shL.rotation.x=-1.45*k; j.elL.rotation.x=-0.08*k-0.2; j.torsoG.rotation.y=0.35*k; }
   j.torsoG.rotation.x=0.12*k;
 } else if(opts.mode==='aim'){
   j.shR.rotation.x=-1.5; j.elR.rotation.x=-0.12;
   j.shL.rotation.x=-1.25; j.elL.rotation.x=-0.55; j.shL.rotation.z=0.35;
   j.torsoG.rotation.y=0.18;
 } else { j.torsoG.rotation.y=lerp(j.torsoG.rotation.y,0,.25); }
}

/* ============ cars ============ */
const CAR_SPECS={
 sedan:{len:4.5,w:1.92,max:37,accel:16,label:'ARGUS SEDAN',steer:1},
 sports:{len:4.3,w:1.95,max:49,accel:25,label:'COMET SPORTS',steer:1.18},
 suv:{len:4.9,w:2.05,max:34,accel:15,label:'PATRIOT SUV',steer:0.88},
 taxi:{len:4.5,w:1.92,max:36,accel:16,label:'CITY CAB',steer:1},
 police:{len:4.6,w:1.95,max:42,accel:21,label:'LCPD CRUISER',steer:1.06},
 truck:{len:6.6,w:2.2,max:30,accel:12,label:'HAULER TRUCK',steer:0.72},
 muscle:{len:4.7,w:2.0,max:43,accel:21,label:'SABRE MUSCLE',steer:1.08},
};
const KIT_STYLES=[{name:'STOCK',parts:[]},{name:'STREET',parts:['spoiler','skirts']},
 {name:'OFFROAD',parts:['bullbar','rooflights','roofbox']},{name:'RACER',parts:['spoiler','scoop','skirts']},
 {name:'HAULER',parts:['roofbox','bullbar','skirts']}];
const allCars=[];
function createCar(kind,color,x,z,angle,opts={}){
 const sp=CAR_SPECS[kind];
 const g=new THREE.Group(); g.position.set(x,0,z); g.rotation.y=angle; g.rotation.order='YXZ'; scene.add(g);
 const bodyMat=new THREE.MeshPhysicalMaterial({color,roughness:.32,metalness:.25,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:1.25});
 const darkMat=stdMat(0x181a1e,.6,.3);
 const glassMat=new THREE.MeshStandardMaterial({color:0x121a26,roughness:.1,metalness:.75,transparent:true,opacity:.8,envMapIntensity:1.3});
 const chromeMat=stdMat(0xc8ccd4,.28,.85);
 const L=sp.len,W=sp.w;
 const proc=new THREE.Group(); proc.name='procBody'; g.add(proc); // procedural visuals (replaced by GLB on sports cars)
 const rbox=(parent,w,h,d,px,py,pz,mat,shadow=true)=>{ const m=new THREE.Mesh(new RoundedBoxGeometry(w,h,d,2,Math.min(.05,h*.3)),mat);
   m.position.set(px,py,pz); if(shadow){m.castShadow=true;m.receiveShadow=true;} parent.add(m); return m; };
 const beltY=kind==='suv'?1.26:kind==='truck'?1.04:kind==='muscle'?1.0:kind==='sports'?0.9:0.92;
 const roofY=kind==='suv'?1.8:kind==='truck'?1.98:kind==='sports'?1.3:kind==='muscle'?1.36:1.46;
 const deckY=kind==='suv'?1.26:kind==='sports'?0.96:kind==='muscle'?1.0:0.98;
 const bev=.055;
 function profileMesh(pts,width,mat){
   const sh=new THREE.Shape(); sh.moveTo(pts[0][0],pts[0][1]);
   for(let i=1;i<pts.length;i++) sh.lineTo(pts[i][0],pts[i][1]);
   sh.closePath();
   const geo=new THREE.ExtrudeGeometry(sh,{depth:Math.max(.1,width-bev*2),bevelEnabled:true,bevelThickness:bev,bevelSize:bev,bevelSegments:2,steps:1});
   geo.translate(0,0,-(width-bev*2)/2); geo.rotateY(-Math.PI/2);
   const m=new THREE.Mesh(geo,mat); m.castShadow=true; m.receiveShadow=true; proc.add(m); return m;
 }
 let bodyPts,cabPts;
 if(kind==='suv'){
   bodyPts=[[-L/2,.58],[-L/2,1.18],[-L/2+.18,beltY],[L/2-.65,beltY-.08],[L/2-.12,.82],[L/2,.52],[L/2-.3,.34],[-L/2+.3,.34]];
   cabPts=[[L*.3,beltY-.03],[L*.22,roofY-.06],[-L*.42,roofY-.06],[-L*.47,beltY-.03]];
 } else if(kind==='truck'){
   bodyPts=[[L/2-2.25,.42],[L/2-2.25,1.0],[L/2-.95,beltY+.01],[L/2-.18,.78],[L/2,.5],[L/2-.28,.32],[L/2-2.05,.32]];
   cabPts=[[L/2-.5,beltY-.02],[L/2-.78,roofY-.05],[L/2-2.0,roofY-.05],[L/2-2.08,beltY-.02]];
 } else if(kind==='sports'){
   bodyPts=[[-L/2,.5],[-L/2,.78],[-L/2+.45,deckY-.03],[L*.08,beltY-.05],[L/2-.55,.64],[L/2-.08,.48],[L/2,.36],[L/2-.4,.26],[-L/2+.3,.26]];
   cabPts=[[L*.13,beltY-.05],[L*.0,roofY-.07],[-L*.3,roofY-.09],[-L*.44,beltY-.05]];
 } else if(kind==='muscle'){
   bodyPts=[[-L/2,.52],[-L/2,.9],[-L/2+.4,deckY],[L*.02,beltY-.03],[L/2-.55,.84],[L/2-.1,.56],[L/2,.42],[L/2-.35,.3],[-L/2+.3,.3]];
   cabPts=[[L*.1,beltY-.05],[L*.0,roofY-.06],[-L*.2,roofY-.05],[-L*.42,beltY-.05]];
 } else {
   bodyPts=[[-L/2,.48],[-L/2,.8],[-L/2+.5,beltY-.07],[L*.16,beltY],[L/2-.65,beltY-.17],[L/2-.12,.6],[L/2-.02,.42],[L/2-.3,.28],[-L/2+.28,.28]];
   cabPts=[[L*.16,beltY-.05],[L*.02,roofY-.07],[-L*.26,roofY-.07],[-L*.4,beltY-.05]];
 }
 const body=profileMesh(bodyPts,W,bodyMat);
 const cab=profileMesh(cabPts,W*.86,glassMat);
 const roofLen=kind==='suv'?L*.62:kind==='truck'?1.25:kind==='sports'?L*.3:kind==='muscle'?L*.26:L*.34;
 const roofC=kind==='truck'?L/2-1.38:kind==='suv'?-L*.1:kind==='sports'?-L*.15:kind==='muscle'?-L*.1:-L*.12;
 rbox(proc,W*.82,.1,roofLen,0,roofY+.01,roofC,bodyMat,false);
 if(kind==='truck'){ rbox(proc,W,1.55,L*.52,0,1.18,-L*.22,stdMat(0xd8d5cc,.55,.15));
   rbox(proc,W*.96,.14,L*.5,0,2.0,-L*.22,darkMat,false); }
 addBox(proc,W*.9,.34,L*.92,0,.3,0,darkMat,false); // underbody shadow block
 const headMat=new THREE.MeshStandardMaterial({color:0xfff2c0,emissive:0xffdf8a,emissiveIntensity:2.6});
 const tailMat=new THREE.MeshStandardMaterial({color:0x7a0d0d,emissive:0xff2222,emissiveIntensity:1.4});
 rbox(proc,W*.98,.3,.24,0,.46,L/2+.03,darkMat,false);
 rbox(proc,W*.98,.3,.24,0,.46,-L/2-.03,darkMat,false);
 if(kind==='muscle'){ rbox(proc,W*.86,.13,.06,0,.8,-L/2-.06,tailMat,false);
   rbox(proc,W*.5,.16,.06,-W*.28,.68,L/2+.08,headMat,false); rbox(proc,W*.5,.16,.06,W*.28,.68,L/2+.08,headMat,false); }
 else { rbox(proc,.44,.15,.06,-W*.31,.74,L/2+.08,headMat,false); rbox(proc,.44,.15,.06,W*.31,.74,L/2+.08,headMat,false);
   rbox(proc,.46,.13,.06,-W*.32,.78,-L/2-.08,tailMat,false); rbox(proc,.46,.13,.06,W*.32,.78,-L/2-.08,tailMat,false); }
 if(kind!=='sports'&&kind!=='muscle') rbox(proc,W*.56,.2,.06,0,.64,L/2+.12,darkMat,false);
 addBox(proc,.62,.22,.04,0,.5,-L/2-.17,stdMat(0xe8e4da,.6),false); // plate
 const exh=new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,.3,8),chromeMat);
 exh.rotation.x=Math.PI/2; exh.position.set(W*.32,.3,-L/2-.08); proc.add(exh);
 if(kind==='sports'){ const exh2=exh.clone(); exh2.position.x=-W*.32; proc.add(exh2); }
 for(const sgn of [-1,1]){ const mz=kind==='truck'?L/2-.7:L*.14;
   addBox(proc,.05,.07,.14,sgn*(W/2+.06),beltY+.22,mz,darkMat,false);
   rbox(proc,.07,.13,.18,sgn*(W/2+.11),beltY+.26,mz,darkMat,false); }
 if(kind!=='truck'){ for(const sgn of [-1,1]) addBox(proc,.03,.05,L*.66,sgn*(W/2-.015),beltY-.24,-L*.02,chromeMat,false); }
 if(kind==='sports'){ rbox(proc,W*.9,.06,.4,0,deckY+.05,-L/2+.28,darkMat,false); }
 // ---- kitbash parts (toggle with applyKit) ----
 const kitParts={};
 { const kp=(name,fn)=>{ const grp=new THREE.Group(); fn(grp); grp.visible=false; g.add(grp); kitParts[name]=grp; };
   kp('spoiler',grp=>{ rbox(grp,W*.94,.07,.5,0,deckY+.36,-L/2+.4,darkMat,false);
     addBox(grp,.09,.34,.14,-W*.34,deckY+.16,-L/2+.4,darkMat,false); addBox(grp,.09,.34,.14,W*.34,deckY+.16,-L/2+.4,darkMat,false); });
   kp('skirts',grp=>{ addBox(grp,.09,.2,L*.62,-(W/2+.02),.3,0,darkMat,false); addBox(grp,.09,.2,L*.62,W/2+.02,.3,0,darkMat,false); });
   kp('scoop',grp=>{ const sy=kind==='sports'?beltY-.02:beltY+.03; rbox(grp,.66,.15,1.0,0,sy,L/2-1.15,darkMat,false); addBox(grp,.48,.05,.55,0,sy+.09,L/2-1.15,chromeMat,false); });
   kp('bullbar',grp=>{ addBox(grp,.1,.62,.1,-.52,.55,L/2+.32,chromeMat,false); addBox(grp,.1,.62,.1,.52,.55,L/2+.32,chromeMat,false);
     addBox(grp,1.16,.1,.1,0,.74,L/2+.32,chromeMat,false); addBox(grp,1.16,.09,.09,0,.4,L/2+.32,chromeMat,false); });
   kp('roofbox',grp=>{ const ry=roofY+.26;
     rbox(grp,W*.62,.34,L*.36,0,ry,roofC,darkMat,false); addBox(grp,W*.64,.07,L*.38,0,ry+.19,roofC,chromeMat,false); });
   kp('rooflights',grp=>{ const ry=roofY+.13; const flz=kind==='truck'?L/2-.95:kind==='suv'?L*.24:kind==='sports'?L*.06:L*.1;
     const barW=kind==='truck'?W*.8:W*.7;
     rbox(grp,barW,.1,.18,0,ry,flz,darkMat,false);
     const lm2=new THREE.MeshStandardMaterial({color:0xfff2c0,emissive:0xffdf8a,emissiveIntensity:2.4});
     for(let i=-1.5;i<=1.5;i++) addBox(grp,.2,.14,.06,i*barW*.22,ry,flz+.1,lm2,false); });
 }
 // wheels: torus tire + rim + 5 spokes, spinning groups on steer pivots
 const r=kind==='suv'||kind==='truck'?0.42:0.35;
 if(!createCar._wcache)createCar._wcache={};
 let wc=createCar._wcache['w'+r];
 if(!wc){ wc={ tire:new THREE.TorusGeometry(r-.1,.115,10,22), rim:new THREE.CylinderGeometry(r*.58,r*.58,.16,14),
   spoke:new THREE.BoxGeometry(.07,r*1.08,.1), hub:new THREE.CylinderGeometry(r*.2,r*.2,.2,10) };
   wc.tire.rotateY(Math.PI/2); wc.rim.rotateZ(Math.PI/2); wc.hub.rotateZ(Math.PI/2); createCar._wcache['w'+r]=wc; }
 const tireMat=stdMat(0x131315,.95); const hubMat=stdMat(0xb9bec6,.32,.85); const darkRim=stdMat(0x2a2c30,.5,.6);
 const spinWheels=[],frontPivots=[],wheelPivots=[];
 const wzF=L/2-(kind==='truck'?1.1:0.95), wzR=-L/2+(kind==='truck'?1.2:0.95);
 for(const [wx,wz,front] of [[-W/2-0.02,wzF,1],[W/2+0.02,wzF,1],[-W/2-0.02,wzR,0],[W/2+0.02,wzR,0]]){
   const pivot=new THREE.Group(); pivot.position.set(wx,r,wz); proc.add(pivot); wheelPivots.push({pivot,baseY:r,phase:rand(0,6.28)});
   const spinG=new THREE.Group(); pivot.add(spinG);
   const tire=new THREE.Mesh(wc.tire,tireMat); tire.castShadow=true; spinG.add(tire);
   const rimM=new THREE.Mesh(wc.rim,darkRim); rimM.castShadow=true; spinG.add(rimM);
   for(let i=0;i<5;i++){ const spk=new THREE.Mesh(wc.spoke,hubMat); spk.rotation.x=i*Math.PI*2/5; spinG.add(spk); }
   const hub=new THREE.Mesh(wc.hub,hubMat); spinG.add(hub);
   spinWheels.push(spinG);
   if(front) frontPivots.push(pivot);
 }
 let lightbarMats=null, taxiSign=null;
 if(kind==='taxi'){ const tm=new THREE.MeshStandardMaterial({color:0xffe9a0,emissive:0xffca55,emissiveIntensity:1.6});
   taxiSign=rbox(g,.9,.32,.4,0,roofY+.22,roofC,tm,false); }
 if(kind==='police'){
   for(const sgn of [-1,1]) addBox(g,.04,.3,L*.44,sgn*(W/2+.01),.84,-L*.02,stdMat(0x14161c,.4,.4),false);
   const redM=new THREE.MeshStandardMaterial({color:0xff2222,emissive:0xff2222,emissiveIntensity:3});
   const blueM=new THREE.MeshStandardMaterial({color:0x2255ff,emissive:0x2255ff,emissiveIntensity:3});
   rbox(g,.58,.18,.36,-.31,roofY+.13,roofC,redM,false); rbox(g,.58,.18,.36,.31,roofY+.13,roofC,blueM,false);
   lightbarMats={redM,blueM};
   const pl=new THREE.PointLight(0xff3344,0,26,1.6); pl.position.y=2; g.add(pl);
   g.userData.policeLight=pl;
   const tex=neonTexture('POLICE','#ffffff');
   for(const sgn of [-1,1]){ const pl2=new THREE.Mesh(new THREE.PlaneGeometry(2.2,.55),
     new THREE.MeshStandardMaterial({map:tex,color:0xdddddd}));
     pl2.position.set(sgn*(W/2+.045),.82,0); pl2.rotation.y=sgn*Math.PI/2; g.add(pl2); }
 }
 const car={group:g,kind,spec:sp,label:sp.label,health:100,speed:0,vel:new THREE.Vector3(),
   spinWheels,frontPivots,headMat,tailMat,lightbarMats,bodyMesh:body,
   isTraffic:!!opts.traffic,isPolice:kind==='police',driver:null,
   waypoint:null,headingSnap:angle,cruise:opts.cruise||rand(9,13.5),
   stuckT:0,reverseT:0,hitCd:0,alarmT:0,dead:false,targetFlag:false,wreckT:0,
   radius:Math.max(W/2+0.25,L*0.30),kitParts,kitIndex:0,wheelPivots,taxiSign,_pitch:0,_roll:0,_bounce:0,_spinVel:0,_prevSpeed:0,_suspSeed:rand(0,20),
   _paintMat:bodyMat,_procBody:proc,_glb:false};
 body.userData.car=car; cab.userData.car=car;
 g.traverse(m=>{ if(m.isMesh){ m.userData.carRef=car; }});
 allCars.push(car);
 if(opts.driver){
   const dp=makePerson(opts.driverCop?{shirt:0x22304d,pants:0x1c2638,copHat:true}:{});
   dp.group.position.set(-W*0.24,-0.42,0.15); dp.group.rotation.y=0;
   animPerson(dp,{mode:'sit'}); g.add(dp.group);
   car.driver=dp;
 }
 const _kitIdx=opts.kit!==undefined?opts.kit:(kind==='police'?0:(Math.random()<0.3?randi(1,KIT_STYLES.length-1):0));
 applyKit(car,_kitIdx);
 if(kind==='sports'){ if(_ferrariScene)applyFerrari(car); else _glbPending.push(car); }
 return car;
}
function removeCar(car){
 scene.remove(car.group);
 const i=allCars.indexOf(car); if(i>=0)allCars.splice(i,1);
}
function applyKit(car,idx){
 const st=KIT_STYLES[((idx%KIT_STYLES.length)+KIT_STYLES.length)%KIT_STYLES.length];
 car.kitIndex=KIT_STYLES.indexOf(st);
 for(const k in car.kitParts) car.kitParts[k].visible=st.parts.includes(k);
 if(car.taxiSign) car.taxiSign.visible=!st.parts.includes('roofbox');
}
/* ============ real Ferrari model (three.js examples GLB, draco-compressed) ============ */
const _glbPending=[];
let _ferrariScene=null;
function applyFerrari(car){
 if(!_ferrariScene||car._glb||!car._procBody)return;
 const model=_ferrariScene.clone(true);
 model.traverse(m=>{ if(m.isMesh){ m.castShadow=true; m.receiveShadow=false;
   const mats=Array.isArray(m.material)?m.material:(m.material?[m.material]:[]);
   let changed=false; const nm=mats.map(mt=>{ if(mt&&mt.name==='Body_Color'){changed=true;return car._paintMat;} return mt; });
   if(changed) m.material=nm.length===1?nm[0]:nm; }});
 const wrap=new THREE.Group(); wrap.name='ferrariWrap';
 const box=new THREE.Box3().setFromObject(model); const size=new THREE.Vector3(); box.getSize(size);
 const s=(car.spec.len*1.04)/Math.max(size.z,.001);
 model.position.set(-(box.min.x+box.max.x)/2,-box.min.y,-(box.min.z+box.max.z)/2);
 wrap.add(model); wrap.scale.setScalar(s); wrap.rotation.y=Math.PI; // model nose faces -Z; game forward is +Z
 car.group.add(wrap);
 car.group.remove(car._procBody); car._procBody=null;
 car.group.updateMatrixWorld(true);
 const spins=[],fronts=[],wpivs=[];
 for(const wn of ['wheel_fl','wheel_fr','wheel_rl','wheel_rr']){
   const node=wrap.getObjectByName(wn); if(!node)continue;
   const wp=new THREE.Vector3(); node.getWorldPosition(wp);
   const local=car.group.worldToLocal(wp.clone());
   const steer=new THREE.Group(); steer.position.copy(local); car.group.add(steer);
   const spinG=new THREE.Group(); steer.add(spinG);
   car.group.updateMatrixWorld(true);
   spinG.attach(node);
   spins.push(spinG); wpivs.push({pivot:steer,baseY:local.y,phase:rand(0,6.28)});
   if(wn.indexOf('_f')>0) fronts.push(steer);
 }
 const lm=(x,y,z,mat,w2,h2)=>{ const m=new THREE.Mesh(new RoundedBoxGeometry(w2,h2,.07,2,.03),mat);
   m.position.set(x,y,z); car.group.add(m); return m; };
 lm(-.66,.6,car.spec.len/2-.02,car.headMat,.5,.12); lm(.66,.6,car.spec.len/2-.02,car.headMat,.5,.12);
 lm(-.68,.74,-car.spec.len/2+.06,car.tailMat,.52,.12); lm(.68,.74,-car.spec.len/2+.06,car.tailMat,.52,.12);
 if(spins.length){ car.spinWheels=spins; car.frontPivots=fronts; car.wheelPivots=wpivs; }
 const _badKit=['bullbar','roofbox','rooflights'].some(k=>car.kitParts[k]&&car.kitParts[k].visible);
 if(_badKit) applyKit(car,Math.random()<0.5?1:3); // offroad gear doesn't belong on the Ferrari - remap to a street kit
 if(car.kitParts.scoop) car.kitParts.scoop.position.y-=0.12;
 if(car.kitParts.spoiler) car.kitParts.spoiler.position.y-=0.04;
 if(car===player.inCar&&playerPerson) playerPerson.group.position.y-=0.2;
 if(car.driver&&car.driver!==playerPerson){ car.driver.group.position.y-=0.18; car.driver.group.scale.setScalar(car.driver.group.scale.x*0.94); }
 car._glb=true;
 car.group.traverse(o=>{ o.userData.carRef=car; });
}
{ const _drc=new DRACOLoader(); _drc.setDecoderPath('vendor/three/addons/libs/draco/gltf/');
  const _gltf=new GLTFLoader(); _gltf.setDRACOLoader(_drc);
  _gltf.load('assets/ferrari.glb',gltf=>{ _ferrariScene=gltf.scene; window.__ferrariReady=true;
    for(const c of _glbPending)applyFerrari(c); _glbPending.length=0; },
   undefined,err=>console.warn('[Neon Leonida] ferrari.glb failed to load - using procedural sports car',err)); }
function tryKitbash(){
 const car=player.inCar;
 if(!car){ toast('Kitbashing: get in a car, stop, then press K',2000); return; }
 const p=car.group.position;
 if(Math.abs(carSpeedF(car))>2){ toast('Stop the car to kitbash',1500); return; }
 const _seq=car._glb?[0,1,3]:[0,1,2,3,4]; const ni=_seq[(_seq.indexOf(car.kitIndex||0)+1)%_seq.length]; applyKit(car,ni);
 const fp=p.clone(); fp.y=1.1; spawnSparks(fp,16,3);
 AudioSys.burst(.15,3000,.3,'highpass'); AudioSys.tone(1700,.12,.14,'square,',850); AudioSys.tone(230,.16,.18,'sine,',110);
 triggerSlowMo(0.7,0.5); toast(`KITBASH: ${KIT_STYLES[ni].name}`,2200);
}
function carForward(car){ const a=car.group.rotation.y; return V3(Math.sin(a),0,Math.cos(a)); }
function carSpeedF(car){ const f=carForward(car); return car.vel.dot(f); }

/* traffic routing */
function nextWaypoint(pos,headingSnap){
 const fx=Math.sin(headingSnap),fz=Math.cos(headingSnap);
 const px=Math.cos(headingSnap),pz=-Math.sin(headingSnap); // perp
 const perpOff=2.2;
 let perpCoord, nextCoord;
 if(Math.abs(fz)>Math.abs(fx)){ // moving along Z, perp is X
   perpCoord=nearestLine(RX,pos.x-px*perpOff);
   if(fz>0){ const cands=RZ.filter(z=>z>pos.z+3); nextCoord=cands.length?cands[0]:null; }
   else { const cands=RZ.filter(z=>z<pos.z-3); nextCoord=cands.length?cands[cands.length-1]:null; }
   if(nextCoord===null) return {point:V3(perpCoord+px*perpOff,0,pos.z-fz*60),heading:headingSnap+Math.PI};
   return {point:V3(perpCoord+px*perpOff,0,nextCoord+pz*0),heading:headingSnap};
 } else {
   perpCoord=nearestLine(RZ,pos.z-pz*perpOff);
   if(fx>0){ const cands=RX.filter(x=>x>pos.x+3); nextCoord=cands.length?cands[0]:null; }
   else { const cands=RX.filter(x=>x<pos.x-3); nextCoord=cands.length?cands[cands.length-1]:null; }
   if(nextCoord===null) return {point:V3(pos.x-fx*60,0,perpCoord+pz*perpOff),heading:headingSnap+Math.PI};
   return {point:V3(nextCoord,0,perpCoord+pz*perpOff),heading:headingSnap};
 }
}
function trafficChooseNext(car){
 const turn=pick([0,0,0,1,-1]); // mostly straight
 let nh=car.headingSnap;
 if(turn===1)nh+=Math.PI/2; else if(turn===-1)nh-=Math.PI/2;
 // bounds: avoid heading off east beach endlessly
 const pos=car.group.position;
 if(Math.abs(Math.sin(nh))>0.5){ if(nh>0&&pos.x>190)nh-=Math.PI; if(nh<0&&pos.x<-190)nh+=Math.PI; }
 if(Math.abs(Math.cos(nh))>0.5){ if(pos.z>190&&Math.cos(nh)>0)nh+=Math.PI; if(pos.z<-190&&Math.cos(nh)<0)nh+=Math.PI; }
 car.headingSnap=wrapAngle(nh);
 const nw=nextWaypoint(pos,car.headingSnap);
 car.waypoint=nw.point; car.headingSnap=nw.heading;
 try{ car.previewPoint=nextWaypoint(car.waypoint,car.headingSnap+pick([0,0,Math.PI/2,-Math.PI/2])).point; }catch(e){ car.previewPoint=null; }
}
function spawnTraffic(n){
 const kinds=['sedan','sedan','suv','taxi','muscle','truck','sports'];
 for(let i=0;i<n;i++){
   const alongZ=Math.random()<.5;
   const rx=pick(RXC), rz=pick(RZ);
   let x,z,ang;
   if(alongZ){ ang=pick([0,Math.PI]); const s=ang===0?1:-1; x=rx+2.2*s; z=rz+rand(14,20)*(s>0?1:-1)*pick([1,-1]); z=clamp(z,-200,200); if(Math.abs(z-rz)<12)z=rz+18*s; }
   else { ang=pick([Math.PI/2,-Math.PI/2]); const s=Math.sin(ang)>0?1:-1; z=rz+2.2*s; x=rx+rand(14,20)*s*pick([1,-1]); x=clamp(x,-200,205); if(Math.abs(x-rx)<12)x=rx+18*s; }
   const kind=pick(kinds);
   const car=createCar(kind,pick([0xc23b3b,0x3b6dc2,0xdddddd,0x333338,0x2e8b57,0xe8a33d,0x7a4fd0,0x222222]),x,z,ang,{traffic:true});
   car.headingSnap=ang;
   const nw=nextWaypoint(car.group.position,ang); car.waypoint=nw.point; car.headingSnap=nw.heading;
   // driver
   const dp=makePerson({}); dp.group.position.set(-car.spec.w*0.24,-0.42,0.15); animPerson(dp,{mode:'sit'});
   car.group.add(dp.group); car.driver=dp;
 }
}
function spawnParked(){
 const spots=[];
 for(let i=0;i<20;i++){
   const alongZ=Math.random()<.5; const rx=pick(RXC),rz=pick(RZ);
   const off=4.3*pick([-1,1]);
   let x,z,ang;
   if(alongZ){ x=rx+off; z=clamp(rz+rand(13,17)*pick([-1,1]),-205,205); ang=off>0?0:Math.PI; }
   else { z=rz+off; x=clamp(rx+rand(13,17)*pick([-1,1]),-205,200); ang=off>0?Math.PI/2:-Math.PI/2; }
   if(dist2(x,z,38,44)<14) continue;
   const kind=pick(['sedan','sedan','suv','sports','muscle','taxi']);
   createCar(kind,pick([0xb03838,0x38486b,0xcfcfcf,0x553355,0x9a7a2a,0x2a5d3a,0x1c1c22,0xe8e0cc]),x,z,ang);
 }
}

/* ============ pedestrians ============ */
const peds=[];
function nearestNode(x,z){
 const rx=nearestLine(RXC,x), rz=nearestLine(RZ,z);
 const sx=x>=rx?7:-7, sz=z>=rz?7:-7;
 return {x:rx+sx,z:rz+sz,rx,rz,sx,sz};
}
function nodeNeighbors(n){
 const out=[];
 const xi=RXC.indexOf(n.rx), zi=RZ.indexOf(n.rz);
 if(xi>0)out.push({x:RXC[xi-1]+n.sx,z:n.z,rx:RXC[xi-1],rz:n.rz,sx:n.sx,sz:n.sz});
 if(xi<RXC.length-1)out.push({x:RXC[xi+1]+n.sx,z:n.z,rx:RXC[xi+1],rz:n.rz,sx:n.sx,sz:n.sz});
 if(zi>0)out.push({x:n.x,z:RZ[zi-1]+n.sz,rx:n.rx,rz:RZ[zi-1],sx:n.sx,sz:n.sz});
 if(zi<RZ.length-1)out.push({x:n.x,z:RZ[zi+1]+n.sz,rx:n.rx,rz:RZ[zi+1],sx:n.sx,sz:n.sz});
 return out;
}
const CROWD_SPOTS=[[29,29],[-15,-15],[73,-59],[-103,95],[36,50],[204,102],[-40,-36],[-124,-84],[-40,128],[8,168],[139,-169]];
function spawnPeds(n){
 for(let i=0;i<n;i++){
   const P=makePerson({});
   const rx=pick(RXC),rz=pick(RZ),sx=pick([-7,7]),sz=pick([-7,7]);
   const node={x:rx+sx,z:rz+sz,rx,rz,sx,sz};
   P.group.position.set(node.x,0.19,node.z);
   scene.add(P.group);
   let ped;
   if(Math.random()<0.45){ // crowd member: gathers & chats at a hotspot
     const spot=pick(CROWD_SPOTS);
     P.group.position.set(spot[0]+rand(-2,2),0.19,spot[1]+rand(-2,2));
     ped={person:P,node:nearestNode(spot[0],spot[1]),prev:null,target:null,phase:rand(0,6),
       speed:rand(1.2,1.9),state:'gather',timer:0,health:100,fleeDir:null,hitCd:0,
       anchor:{x:spot[0],z:spot[1]},gatherA:rand(0,6.28),gatherR:rand(0.5,3.2),shuffleT:rand(2,8)};
   } else {
     ped={person:P,node,prev:null,target:pick(nodeNeighbors(node)),phase:rand(0,6),
       speed:rand(1.3,2.1),state:'walk',timer:0,health:100,fleeDir:null,hitCd:0};
   }
   P.group.traverse(m=>{if(m.isMesh)m.userData.pedRef=ped;});
   peds.push(ped);
 }
}

/* ============ player ============ */
const playerPerson=makePerson({shirt:0xd63a2a,pants:0x24313f,cap:0x22242a,shoes:0xf0ead8});
playerPerson.group.position.set(30,0.19,36);
playerPerson.group.rotation.y=Math.atan2(52-30,44-36);
scene.add(playerPerson.group);
// gun in right hand (hidden unless pistol)
const gun=new THREE.Group();
{ const gm=stdMat(0x15171c,.4,.6); const b1=new THREE.Mesh(new THREE.BoxGeometry(.07,.13,.34),gm); b1.position.set(0,-.02,.12); gun.add(b1);
  const b2=new THREE.Mesh(new THREE.BoxGeometry(.06,.18,.09),stdMat(0x3a2a1a,.8)); b2.position.set(0,-.1,.02); b2.rotation.x=.3; gun.add(b2); }
gun.visible=false; playerPerson.elR.add(gun); gun.position.set(0,-0.52,0.06); gun.rotation.x=0;

const player={
 person:playerPerson, vy:0, grounded:true, facing:playerPerson.group.rotation.y,
 health:100, inCar:null, weapon:1, ammo:17, magSize:17, reloading:0,
 punchT:0, punchCd:0, shootCd:0, phase:0, hurtT:0, bust:0, dead:false,
};
const cam={yaw:Math.atan2(30-52,36-44)+Math.PI,pitch:0.32,dist:7.5,offsetYaw:0};
let camMode=0; // 0 chase/orbit 1 lowFront 2 side 3 hood

/* headlights for player car */
const headlight=new THREE.SpotLight(0xffe2a8,60,65,0.5,0.5,1.2);
scene.add(headlight); scene.add(headlight.target);

/* muzzle flash */
const muzzleLight=new THREE.PointLight(0xffb35c,0,14,1.8); scene.add(muzzleLight);
const muzzleSprite=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xffc36b,transparent:true,opacity:0,depthWrite:false}));
muzzleSprite.scale.set(1.1,1.1,1); scene.add(muzzleSprite);
const tracers=[];
for(let i=0;i<6;i++){ const geo=new THREE.BufferGeometry().setFromPoints([V3(0,0,0),V3(0,0,0)]);
 const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:0xffd76a,transparent:true,opacity:0}));
 line.frustumCulled=false; scene.add(line); tracers.push({line,t:0}); }

/* smoke particles */
const smokePool=[];
for(let i=0;i<70;i++){ const s=new THREE.Sprite(new THREE.SpriteMaterial({map:smokeTex,color:0x888888,transparent:true,opacity:0,depthWrite:false}));
 s.scale.set(1,1,1); scene.add(s); smokePool.push({s,life:0,max:1,vel:V3(0,0,0)}); }
const debrisPool=[];
{ const dg=new THREE.BoxGeometry(.16,.1,.22);
  for(let i=0;i<42;i++){ const m=new THREE.Mesh(dg,new THREE.MeshStandardMaterial({color:0x8a8f96,roughness:.6,metalness:.4}));
    m.visible=false; scene.add(m); debrisPool.push({m,life:0,vel:V3(0,0,0),rv:V3(0,0,0)}); } }
let debrisIdx=0;
function spawnDebris(pos,count=8,power=4){
 for(let i=0;i<count;i++){ const d=debrisPool[debrisIdx++%debrisPool.length];
  d.m.visible=true; d.m.position.set(pos.x+rand(-.4,.4),pos.y+rand(-.2,.3),pos.z+rand(-.4,.4));
  const a=rand(0,Math.PI*2), spp=rand(1,power);
  d.vel.set(Math.cos(a)*spp,rand(2,6),Math.sin(a)*spp); d.rv.set(rand(-8,8),rand(-8,8),rand(-8,8));
  d.life=rand(.7,1.4); const sc2=rand(.6,1.5); d.m.scale.set(sc2,sc2,sc2);
  d.m.material.color.set(pick([0x8a8f96,0x3a3d42,0xb9bec6,0x22242a])); } }
/* ---- skid marks: single-draw-call dynamic quad strip ---- */
const SKIDN=200;
const skidPos=new Float32Array(SKIDN*12), skidAlpha=new Float32Array(SKIDN*4);
const skidBirth=new Float32Array(SKIDN).fill(-99), skidStr=new Float32Array(SKIDN);
let skidHead=0;
const skidGeo=new THREE.BufferGeometry();
skidGeo.setAttribute('position',new THREE.BufferAttribute(skidPos,3));
skidGeo.setAttribute('aAlpha',new THREE.BufferAttribute(skidAlpha,1));
{ const _idx=[]; for(let i=0;i<SKIDN;i++){ const b=i*4; _idx.push(b,b+1,b+2,b,b+2,b+3); } skidGeo.setIndex(_idx); }
const skidMesh=new THREE.Mesh(skidGeo,new THREE.ShaderMaterial({transparent:true,depthWrite:false,
 vertexShader:'attribute float aAlpha; varying float vA; void main(){ vA=aAlpha; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
 fragmentShader:'varying float vA; void main(){ gl_FragColor=vec4(0.02,0.02,0.025,vA); }'}));
skidMesh.frustumCulled=false; skidMesh.renderOrder=2; scene.add(skidMesh);
function spawnSkid(x1,z1,x2,z2,strength){
 const i=skidHead; skidHead=(skidHead+1)%SKIDN;
 const dx=x2-x1,dz=z2-z1,l=Math.hypot(dx,dz)||1e-4,px=-dz/l*.16,pz=dx/l*.16,b=i*12;
 skidPos[b]=x1+px; skidPos[b+1]=0.035; skidPos[b+2]=z1+pz;
 skidPos[b+3]=x1-px; skidPos[b+4]=0.035; skidPos[b+5]=z1-pz;
 skidPos[b+6]=x2-px; skidPos[b+7]=0.035; skidPos[b+8]=z2-pz;
 skidPos[b+9]=x2+px; skidPos[b+10]=0.035; skidPos[b+11]=z2+pz;
 skidBirth[i]=G.gameTime; skidStr[i]=strength;
 skidGeo.attributes.position.needsUpdate=true;
}
function updateSkids(){
 let dirty=false; const now=G.gameTime;
 for(let i=0;i<SKIDN;i++){ const age=now-skidBirth[i]; if(age>=7||skidStr[i]<=0)continue;
   const a=skidStr[i]*0.52*Math.max(0,1-age/7), b=i*4;
   if(Math.abs(skidAlpha[b]-a)>0.004){ skidAlpha[b]=skidAlpha[b+1]=skidAlpha[b+2]=skidAlpha[b+3]=a; dirty=true; }
   if(age>6.9)skidStr[i]=0; }
 if(dirty)skidGeo.attributes.aAlpha.needsUpdate=true;
}
/* ---- impact scuff decals ---- */
const scuffPool=[];
{ const sg=new THREE.CircleGeometry(1,14);
 for(let i=0;i<22;i++){ const m=new THREE.Mesh(sg,new THREE.MeshBasicMaterial({color:0x0a0a0c,transparent:true,opacity:0,depthWrite:false}));
   m.rotation.x=-Math.PI/2; m.position.y=0.045; m.visible=false; m.renderOrder=3; scene.add(m); scuffPool.push({m,life:0}); } }
let scuffIdx=0;
function spawnScuff(pos,power){
 const s=scuffPool[scuffIdx++%scuffPool.length];
 s.m.visible=true; s.m.position.x=pos.x; s.m.position.z=pos.z; s.m.rotation.set(-Math.PI/2,0,rand(0,6.3));
 const sc=rand(1.1,2.2)*(0.6+power); s.m.scale.set(sc,sc*rand(.6,1),1);
 s.m.material.opacity=.5; s.life=9;
}
function updateScuffs(dt){ for(const s of scuffPool){ if(s.life<=0)continue; s.life-=dt;
  if(s.life<=0){ s.m.visible=false; continue; } s.m.material.opacity=Math.min(.5,s.life)*0.66; } }
const sparkPool=[];
for(let i=0;i<70;i++){ const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xffc36b,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));
 sp.scale.set(.3,.3,1); scene.add(sp); sparkPool.push({s:sp,life:0,max:1,vel:V3(0,0,0)}); }
let sparkIdx=0;
function spawnSparks(pos,count=10,power=3,normal=null){
 for(let i=0;i<count;i++){ const pt=sparkPool[sparkIdx++%sparkPool.length];
  pt.s.position.set(pos.x+rand(-.2,.2),pos.y+rand(-.1,.3),pos.z+rand(-.2,.2));
  if(normal){ const sp2=rand(.35,1.15)*power;
    pt.vel.set(normal.x*sp2+rand(-1,1)*power*.38,rand(1.2,3.4)+power*.28,normal.z*sp2+rand(-1,1)*power*.38); }
  else { const a=rand(0,Math.PI*2), spp=rand(1,power);
    pt.vel.set(Math.cos(a)*spp,rand(2,6),Math.sin(a)*spp); }
  pt.life=pt.max=rand(.35,1.05); pt.s.material.color.set(pick([0xffc36b,0xff8a3d,0xffe9a0]));
  pt.s.material.opacity=1; const sc=rand(.3,.65); pt.s.scale.set(sc,sc,1); }
}
let smokeIdx=0;
function spawnSmoke(pos,color,scale=1.6,rise=2.2){
 const p=smokePool[smokeIdx++%smokePool.length];
 p.s.position.copy(pos); p.s.position.x+=rand(-.2,.2); p.s.position.z+=rand(-.2,.2);
 p.s.material.color.set(color); p.life=p.max=rand(.7,1.5); p.scale=scale;
 p.vel.set(rand(-.4,.4),rise*rand(.7,1.3),rand(-.4,.4)); p.s.material.opacity=.55;
}

/* pickups */
const pickups=[];
const puddles=[]; // {x,z,r} — used for puddle spray particles
function spawnPickup(kind,x,z){
 const g=new THREE.Group(); g.position.set(x,0,z); scene.add(g);
 if(kind==='cash'){
   const box=addBox(g,.55,.4,.3,0,1,0,new THREE.MeshStandardMaterial({color:0x2eaa4d,emissive:0x1d7a36,emissiveIntensity:.7,roughness:.6}),false);
   addBox(g,.57,.12,.32,0,1,0,stdMat(0xe8e4da,.7),false);
 } else { // health
   const box=addBox(g,.6,.6,.6,0,1,0,stdMat(0xf0ead8,.6),false);
   const cm=new THREE.MeshStandardMaterial({color:0xff3b30,emissive:0xff3b30,emissiveIntensity:1.2});
   addBox(g,.42,.14,.05,0,1,.32,cm,false); addBox(g,.14,.42,.05,0,1,.32,cm,false);
 }
 pickups.push({group:g,kind,x,z,phase:rand(0,6),respawn:0});
}
function scatterPickups(){
 const spots=[[10,10],[-30,80],[90,-20],[-90,-60],[150,60],[-160,140],[60,170],[-40,-140],[180,-100],[20,-90],[-120,20],[130,140]];
 for(const [x,z] of spots) spawnPickup('cash',x,z);
 spawnPickup('health',-40,-40); spawnPickup('health',38,52); spawnPickup('health',200,110);
}

/* mission marker beacon */
const beacon=new THREE.Group(); scene.add(beacon);
const beamMat=new THREE.MeshBasicMaterial({color:0xffd23e,transparent:true,opacity:.20,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,fog:false});
const beam=new THREE.Mesh(new THREE.CylinderGeometry(1.1,1.1,34,18,1,true),beamMat); beam.position.y=17; beacon.add(beam);
const beam2=new THREE.Mesh(new THREE.CylinderGeometry(.45,.45,34,12,1,true),beamMat.clone()); beam2.material.opacity=.4; beam2.position.y=17; beacon.add(beam2);
const ringMesh=new THREE.Mesh(new THREE.RingGeometry(1.6,2.1,28),new THREE.MeshBasicMaterial({color:0xffd23e,transparent:true,opacity:.85,side:THREE.DoubleSide,depthWrite:false}));
ringMesh.rotation.x=-Math.PI/2; ringMesh.position.y=0.25; beacon.add(ringMesh);
const beaconDiamond=new THREE.Mesh(new THREE.OctahedronGeometry(.85),new THREE.MeshStandardMaterial({color:0xffd23e,emissive:0xffc21e,emissiveIntensity:1.6,roughness:.3}));
beaconDiamond.position.y=4.4; beacon.add(beaconDiamond);
beacon.visible=false;
const extraMarkers=[];
function makeMarker(color){
 const g=new THREE.Group();
 const bm=new THREE.MeshBasicMaterial({color,transparent:true,opacity:.18,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,fog:false});
 const b=new THREE.Mesh(new THREE.CylinderGeometry(1,1,26,14,1,true),bm); b.position.y=13; g.add(b);
 const d=new THREE.Mesh(new THREE.OctahedronGeometry(.7),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.5}));
 d.position.y=3.6; g.add(d); scene.add(g); extraMarkers.push(g); return g;
}
function clearExtraMarkers(){ for(const m of extraMarkers) scene.remove(m); extraMarkers.length=0; }

/* ============ game state ============ */
const G={mode:'title',money:500,heat:0,completed:new Set(),unlocked:0,freeRoam:false,
 missionIndex:-1,mission:null,stepIndex:0,stepTime:0,missionTime:0,cutscene:null,
 paused:false,time:18*60+42,started:false,gameTime:0,
 save(){ try{localStorage.setItem('neon-leonida-save',JSON.stringify({money:this.money,unlocked:this.unlocked,
   completed:[...this.completed],freeRoam:this.freeRoam}));}catch(e){} },
 loadSave(){ try{ const s=JSON.parse(localStorage.getItem('neon-leonida-save')); if(!s)return null;
   this.money=s.money??500; this.unlocked=s.unlocked??0; this.completed=new Set(s.completed||[]); this.freeRoam=!!s.freeRoam; return s; }catch(e){return null;} }
};
const SAVE0=G.loadSave();
let hasSave=!!SAVE0;
if(hasSave) $('continueBtn').classList.remove('hidden');

/* ============ input ============ */
const keys=new Set();
const touchInput={active:false,x:0,y:0,mag:0,gas:false,brake:false};
let dragging=false,dragMoved=0,lastMX=0,lastMY=0,aiming=false,downT=0;
let inputLocked=true; // title
addEventListener('keydown',e=>{
 if(['Space','ArrowUp','ArrowDown'].includes(e.code)) e.preventDefault();
 keys.add(e.code);
 if(!e.repeat&&['KeyW','KeyA','KeyS','KeyD'].includes(e.code)&&G.mode==='playing'&&!player.inCar){
   const _now=performance.now();
   if(player._lastTap&&player._lastTap.code===e.code&&_now-player._lastTap.t<280) tryDodge(e.code);
   player._lastTap={code:e.code,t:_now}; }
 if(G.mode!=='playing')return;
 if(inputLocked && !G.curanganSkip(e)){}
 if(e.code==='Enter'&&G.cutscene) skipCutscene();
 if(e.code==='KeyC'&&G.cutscene) skipCutscene();
 if(e.code==='KeyC'&&!G.cutscene){ camMode=(camMode+1)%4; toast([' CHASE CAM',' LOW TRACKING CAM',' SIDE DOLLY CAM',' HOOD CAM'][camMode],1400); }
 if(e.code==='KeyM'&&!G.cutscene){ toggleMissionMenu(); }
 if(e.code==='KeyH'){ toggleHelp(); }
 if(e.code==='Escape'){ if(!$('missionMenu').classList.contains('hidden'))toggleMissionMenu(false);
   else if(!$('helpOverlay').classList.contains('hidden'))toggleHelp(false); else togglePause(); }
 if(e.code==='Digit1') setWeapon(1);
 if(e.code==='Digit2') setWeapon(2);
 if(e.code==='KeyR') startReload();
 if(e.code==='KeyF') tryEnterExitCar();
 if(e.code==='KeyJ') doAttack();
 if(e.code==='KeyK') tryKitbash();
 if(e.code==='Enter'&&player.inCar) {}
});
addEventListener('keyup',e=>keys.delete(e.code));
G._skip=()=>false;
G.curanganSkip=()=>G._skip();
function syncCamOffset(){ if(player.inCar){ cam.offsetYaw=clamp(wrapAngle(cam.yaw-(player.inCar.group.rotation.y+Math.PI)),-2.6,2.6); } }
const cvs=renderer.domElement;
cvs.addEventListener('contextmenu',e=>e.preventDefault());
cvs.addEventListener('mousedown',e=>{
 if(G.cutscene){skipCutscene();return;}
 if(G.mode!=='playing'||inputLocked)return;
 dragging=true; dragMoved=0; lastMX=e.clientX; lastMY=e.clientY; downT=performance.now();
 if(e.button===2) aiming=true;
});
addEventListener('mousemove',e=>{
 if(!dragging)return;
 const dx=e.clientX-lastMX, dy=e.clientY-lastMY; lastMX=e.clientX; lastMY=e.clientY;
 dragMoved+=Math.abs(dx)+Math.abs(dy);
 cam.yaw-=dx*0.0045; cam.pitch=clamp(cam.pitch+dy*0.003,0.02,1.35); syncCamOffset();
});
addEventListener('mouseup',e=>{
 if(e.button===2) aiming=false;
 if(e.button===0&&dragging&&G.mode==='playing'&&!inputLocked){
   if(dragMoved<7&&performance.now()-downT<400) doAttack();
 }
 dragging=false;
});
cvs.addEventListener('wheel',e=>{ cam.dist=clamp(cam.dist+e.deltaY*0.01,player.inCar?5:3,player.inCar?14:10); },{passive:true});
// touch look
let touchLookId=null,ltX=0,ltY=0,touchMoved=0;
cvs.addEventListener('touchstart',e=>{
 for(const t of e.changedTouches){ if(touchLookId===null){touchLookId=t.identifier;ltX=t.clientX;ltY=t.clientY;touchMoved=0;} }
},{passive:true});
cvs.addEventListener('touchmove',e=>{
 for(const t of e.changedTouches){ if(t.identifier===touchLookId){
   const dx=t.clientX-ltX,dy=t.clientY-ltY; ltX=t.clientX;ltY=t.clientY; touchMoved+=Math.abs(dx)+Math.abs(dy);
   cam.yaw-=dx*0.0085; cam.pitch=clamp(cam.pitch+dy*0.005,0.02,1.35); syncCamOffset(); } }
},{passive:true});
cvs.addEventListener('touchend',e=>{
 for(const t of e.changedTouches){ if(t.identifier===touchLookId){ if(touchMoved<10&&G.mode==='playing'&&!inputLocked)doAttack(); touchLookId=null; } }
});
function setWeapon(w){ player.weapon=w; gun.visible=(w===2&&!player.inCar); }
function startReload(){ if(player.weapon!==2||player.reloading>0||player.ammo>=player.magSize)return; player.reloading=1.1; toast('RELOADING…',900); }

/* ============ HUD helpers ============ */
let toastTimer=null;
function toast(msg,ms=2200){ const t=$('toast'); t.textContent=msg; t.style.opacity=1;
 clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.style.opacity=0,ms); }
function bigText(title,sub='',color='gold',ms=2800){
 const b=$('bigText'); $('bigTitle').textContent=title; $('bigTitle').className=color;
 $('bigSub').textContent=sub; b.classList.remove('hidden');
 const bt=$('bigTitle'); bt.style.animation='none'; void bt.offsetWidth; bt.style.animation='';
 setTimeout(()=>b.classList.add('hidden'),ms);
}
function showSubtitle(speaker,text){ $('subtitle').classList.remove('hidden');
 $('subSpeaker').textContent=speaker; $('subText').textContent=text; }
function hideSubtitle(){ $('subtitle').classList.add('hidden'); }
function setLetterbox(on){ document.body.classList.toggle('cinematic',!!on); }
function fmtMoney(m){ return '$'+String(Math.floor(m)).padStart(8,'0'); }

/* ============ wanted / police ============ */
const policeCars=[];
function addHeat(n){ if(G.mode!=='playing')return;
 const before=Math.ceil(G.heat); G.heat=clamp(G.heat+n,0,5);
 const after=Math.ceil(G.heat);
 if(after>before&&after>=1){ toast('★ WANTED — lose the cops!',1800); }
}
function nearestPoliceDist(){
 let m=1e9; const pp=playerPos();
 for(const c of policeCars){ if(!c.group.parent)continue; const d=dist2(c.group.position.x,c.group.position.z,pp.x,pp.z); if(d<m)m=d; }
 return m;
}
function syncPolice(){
 const wantStars=Math.ceil(G.heat);
 const cap=Math.min(1+wantStars,4);
 while(policeCars.length<cap && G.gameTime>=(G._copGate||0)){
   const pp=playerPos();
   const a=rand(0,Math.PI*2), d=rand(70,100);
   let x=clamp(pp.x+Math.sin(a)*d,-210,215), z=clamp(pp.z+Math.cos(a)*d,-210,210);
   if(Math.random()<.5)x=nearestLine(RX,x)+2.2*pick([-1,1]); else z=nearestLine(RZ,z)+2.2*pick([-1,1]);
   const ang=Math.atan2(pp.x-x,pp.z-z);
   const car=createCar('police',0xf0f0f0,x,z,ang,{});
   const dp=makePerson({shirt:0x22304d,pants:0x1c2638,copHat:true});
   dp.group.position.set(-car.spec.w*0.24,-0.42,0.15); animPerson(dp,{mode:'sit'}); car.group.add(dp.group); car.driver=dp;
   car.isPoliceAI=true; car.cruise=30; car._copSlot=policeCars.length; policeCars.push(car);
   G._copGate=G.gameTime+1.3; // reinforcements roll in staggered, never a 4-car instant surround
 }
 for(let i=policeCars.length-1;i>=0;i--){ const c=policeCars[i];
   const dd=dist2(c.group.position.x,c.group.position.z,playerPos().x,playerPos().z);
   if(dd>175 || (G.heat<=0.05&&dd>55)){ removeCar(c); policeCars.splice(i,1); } }
}
function updatePoliceAI(car,dt){
 const pp=playerPos(); const p=car.group.position;
 const d=dist2(p.x,p.z,pp.x,pp.z);
 let pvx=0,pvz=0,pSpeed=0;
 const pHead=player.inCar?player.inCar.group.rotation.y:(playerPerson?playerPerson.group.rotation.y:car.group.rotation.y);
 if(player.inCar){ const f=carForward(player.inCar); pSpeed=carSpeedF(player.inCar); pvx=f.x*pSpeed; pvz=f.z*pSpeed; }
 else if(car._ppx!==undefined&&dt>0){ pvx=clamp((pp.x-car._ppx)/dt,-12,12); pvz=clamp((pp.z-car._ppz)/dt,-12,12); }
 car._ppx=pp.x; car._ppz=pp.z;
 // formation slot behind/beside the player (front stays open so you can always drive away)
 const slot=(car._copSlot||0)%4;
 const slotAng=pHead+Math.PI+[-0.55,0.55,-1.3,1.3][slot]+Math.sin(G.gameTime*0.35+slot*1.7)*0.18;
 const slotR=[13,13,16.5,16.5][slot];
 let tx=pp.x+Math.sin(slotAng)*slotR, tz=pp.z+Math.cos(slotAng)*slotR;
 // separation from other cruisers so they fan out instead of stacking/piling on you
 for(const o of policeCars){ if(o===car)continue;
   const dx=p.x-o.group.position.x, dz=p.z-o.group.position.z, od=Math.hypot(dx,dz);
   if(od<7&&od>0.01){ tx+=dx/od*(7-od)*1.6; tz+=dz/od*(7-od)*1.6; } }
 const lead=clamp(d/28,.25,1.1);
 const ix=pp.x+pvx*lead, iz=pp.z+pvz*lead;
 const blend=clamp((d-14)/30,0,1); // far: intercept course -> near: hold formation slot
 tx=ix+(tx-ix)*(1-blend); tz=iz+(tz-iz)*(1-blend);
 const desired=Math.atan2(tx-p.x,tz-p.z);
 const diff=wrapAngle(desired-car.group.rotation.y);
 car.group.rotation.y+=clamp(diff,-2.0*dt,2.0*dt);
 car._steerVis=lerp(car._steerVis||0,clamp(diff*1.2,-.5,.5),dt*6);
 // governed speed: match your pace when close (no ramming/pinning), stretch legs only when far behind
 const cruise=car.spec.max; let target;
 if(player.inCar){
   const pAbs=Math.abs(pSpeed);
   target=clamp(pAbs+(d>30?7:d>14?3:0.6),0,cruise*(d>65?1.14:0.995));
   if(pAbs>cruise) target=Math.min(cruise*1.06,pAbs*0.99+(d>45?4:0)); // flat-out in a faster car = you pull away
 } else {
   target=d>34?cruise:Math.max(0,(d-9)*1.35); // on foot: bleed speed into a 9m standoff ring - never blow through the pedestrian
 }
 const holdR=player.inCar?(Math.abs(pSpeed)<3?5.5:slotR):9.5;
 if(d<holdR&&(!player.inCar||Math.abs(pSpeed)<3)) target=0;
 if(Math.abs(diff)>1.05) target=Math.min(target,10);
 if(car.reverseT>0){ car.reverseT-=dt; car.speed=lerp(car.speed,-7,dt*4); }
 else car.speed=approach(car.speed,target,car.spec.accel*dt*(target>car.speed?1:(player.inCar?1.8:2.6)));
 if(Math.abs(car.speed)>1&&car.reverseT<=0) car.stuckT=0;
 else if(car.reverseT<=0){ car.stuckT+=dt; if(car.stuckT>1.5){ car.reverseT=0.9; car.stuckT=0; } }
 moveCarBody(car,dt);
 if(car.lightbarMats){ const ph=Math.sin(performance.now()*.02)>0;
   car.lightbarMats.redM.emissiveIntensity=ph?4:0.25; car.lightbarMats.blueM.emissiveIntensity=ph?0.25:4;
   if(car.group.userData.policeLight){ car.group.userData.policeLight.color.set(ph?0xff3344:0x3366ff);
     car.group.userData.policeLight.intensity=26; } }
}

/* ============ police helicopter ============ */
let heli=null;
const _heliConeGeo=new THREE.ConeGeometry(3.2,26,18,1,true); _heliConeGeo.translate(0,-13,0);
const _heliConeMat=new THREE.MeshBasicMaterial({color:0xffe9b0,transparent:true,opacity:.07,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false});
function buildHelicopter(){
 const g=new THREE.Group();
 const bodyMat=new THREE.MeshStandardMaterial({color:0xe8e8ec,roughness:.35,metalness:.3,envMapIntensity:1});
 const darkMat2=new THREE.MeshStandardMaterial({color:0x23262c,roughness:.5,metalness:.4});
 const glassM=new THREE.MeshStandardMaterial({color:0x10161f,roughness:.08,metalness:.8,envMapIntensity:1.5});
 const fus=new THREE.Mesh(new THREE.SphereGeometry(1.35,18,14),bodyMat);
 fus.scale.set(.92,1,1.9); fus.position.y=1.6; fus.castShadow=true; g.add(fus);
 const stripe=new THREE.Mesh(new THREE.SphereGeometry(1.365,18,8,0,Math.PI*2,Math.PI*0.4,Math.PI*0.22),stdMat(0x1c2a4a,.5,.3));
 stripe.scale.set(.92,1,1.9); stripe.position.y=1.6; g.add(stripe);
 const glass=new THREE.Mesh(new THREE.SphereGeometry(1.18,16,12),glassM);
 glass.scale.set(.8,.78,1.05); glass.position.set(0,1.85,1.15); g.add(glass);
 const boom=new THREE.Mesh(new THREE.CylinderGeometry(.32,.14,4.6,10),bodyMat);
 boom.rotation.x=Math.PI/2-0.12; boom.position.set(0,1.95,-3.6); boom.castShadow=true; g.add(boom);
 const fin=new THREE.Mesh(new THREE.BoxGeometry(.08,1.1,1.2),darkMat2); fin.position.set(0,2.5,-5.7); g.add(fin);
 const tr=new THREE.Group(); tr.position.set(.14,2.5,-5.8);
 const tb1=new THREE.Mesh(new THREE.BoxGeometry(.04,1.7,.16),darkMat2); tr.add(tb1);
 const tb2=new THREE.Mesh(new THREE.BoxGeometry(.04,1.7,.16),darkMat2); tb2.rotation.x=Math.PI/2; tr.add(tb2); g.add(tr);
 const mast=new THREE.Mesh(new THREE.CylinderGeometry(.14,.18,.7,10),darkMat2); mast.position.y=3.0; g.add(mast);
 const rotor=new THREE.Group(); rotor.position.y=3.35;
 for(const a of [0,Math.PI/2]){ const bl=new THREE.Mesh(new THREE.BoxGeometry(11,.04,.34),darkMat2); bl.rotation.y=a; rotor.add(bl); }
 const disc=new THREE.Mesh(new THREE.CircleGeometry(5.6,24),new THREE.MeshBasicMaterial({color:0x0a0a0c,transparent:true,opacity:.16,side:THREE.DoubleSide,depthWrite:false}));
 disc.rotation.x=-Math.PI/2; rotor.add(disc); g.add(rotor);
 for(const sd of [-1,1]){ const skid=new THREE.Mesh(new THREE.CylinderGeometry(.06,.06,3.4,8),darkMat2);
   skid.rotation.x=Math.PI/2; skid.position.set(sd*.85,.25,.3); g.add(skid);
   for(const zz of [-.9,1.3]){ const strut=new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,1.1,6),darkMat2); strut.position.set(sd*.8,.8,zz); g.add(strut); } }
 const strobeR=new THREE.Mesh(new THREE.SphereGeometry(.1,8,6),new THREE.MeshStandardMaterial({color:0xff2222,emissive:0xff2222,emissiveIntensity:3}));
 strobeR.position.set(0,3.15,-5.7); g.add(strobeR);
 const strobeB=new THREE.Mesh(new THREE.SphereGeometry(.1,8,6),new THREE.MeshStandardMaterial({color:0x2255ff,emissive:0x2255ff,emissiveIntensity:3}));
 strobeB.position.set(0,.7,.3); g.add(strobeB);
 const sLight=new THREE.PointLight(0xff3344,0,36,1.8); sLight.position.set(0,2,0); g.add(sLight);
 const spot=new THREE.SpotLight(0xfff3d0,0,170,0.34,0.55,1.15); spot.position.set(0,1.1,1.2); g.add(spot);
 g.userData={rotor,tr,spot,strobeR,strobeB,sLight};
 return g;
}
function ensureHeli(){
 if(heli) return heli;
 const g=buildHelicopter(); g.visible=false; scene.add(g);
 const cone=new THREE.Mesh(_heliConeGeo,_heliConeMat); cone.visible=false; cone.frustumCulled=false; scene.add(cone);
 scene.add(g.userData.spot.target);
 heli={group:g,cone,rotor:g.userData.rotor,tr:g.userData.tr,spot:g.userData.spot,
   strobeR:g.userData.strobeR,strobeB:g.userData.strobeB,sLight:g.userData.sLight,
   active:false,leaving:false,pos:V3(150,40,-150),yaw:0,orbitA:0,spotT:V3(0,0,0)};
 return heli;
}
const _downV=new THREE.Vector3(0,-1,0);
function updateHeli(dt){
 const h=ensureHeli();
 const pp=playerPos();
 const want=G.mode==='playing'&&G.heat>=2.4;
 if(want&&!h.active){
   h.active=true; h.leaving=false; h.group.visible=true; h.cone.visible=true;
   const a=rand(0,Math.PI*2); h.orbitA=a;
   h.pos.set(pp.x+Math.sin(a)*95,32,pp.z+Math.cos(a)*95);
   h.spot.intensity=2600; h.spotT.copy(pp);
 }
 if(!h.active){ AudioSys.heliVol(0); return; }
 if(h.pos.y<26&&Math.random()<dt*9){ const _dw=V3(h.pos.x+rand(-2.5,2.5),0.5,h.pos.z+rand(-2.5,2.5)); spawnSmoke(_dw,0xcbb59a,2.6,0.8); }
 if(!want&&G.heat<1.2) h.leaving=true;
 if(h.leaving){
   const dx=h.pos.x-pp.x, dz=h.pos.z-pp.z, dl=Math.hypot(dx,dz)||1;
   h.pos.x+=dx/dl*34*dt; h.pos.z+=dz/dl*34*dt; h.pos.y+=9*dt;
   h.group.position.copy(h.pos); h.group.rotation.order='YXZ';
   h.group.rotation.y=h.yaw; h.group.rotation.x=h.leaving?0.12:0.05; h.group.rotation.z=0.1;
   h.rotor.rotation.y+=dt*38; h.tr.rotation.x+=dt*55;
   h.spot.intensity=0; h.cone.visible=false; h.sLight.intensity=0;
   AudioSys.heliVol(clamp(1.15-Math.hypot(h.pos.x-pp.x,h.pos.z-pp.z)/150,0,1)*0.1);
   if(Math.hypot(h.pos.x-pp.x,h.pos.z-pp.z)>230){ h.active=false; h.leaving=false; h.group.visible=false; AudioSys.heliVol(0); }
   return;
 }
 h.orbitA+=dt*0.16*(player.inCar?1.3:0.85);
 const downtown=clamp(1-Math.hypot(pp.x,pp.z)/280,0,1);
 const radius=30+Math.sin(G.gameTime*0.23)*6;
 const tx=pp.x+Math.sin(h.orbitA)*radius, tz=pp.z+Math.cos(h.orbitA)*radius;
 const ty=24+downtown*16+Math.sin(G.gameTime*0.4)*2.5;
 const kx=1-Math.exp(-dt*0.9), ky=1-Math.exp(-dt*1.4);
 h.pos.x+=(tx-h.pos.x)*kx; h.pos.z+=(tz-h.pos.z)*kx; h.pos.y+=(ty-h.pos.y)*ky;
 h.yaw=h.orbitA+Math.PI/2;
 h.group.position.copy(h.pos);
 h.group.rotation.order='YXZ';
 h.group.rotation.y=h.yaw;
 h.group.rotation.x=0.06+Math.sin(G.gameTime*0.9)*0.02;
 h.group.rotation.z=0.22+Math.sin(G.gameTime*0.7)*0.04;
 h.rotor.rotation.y+=dt*38; h.tr.rotation.x+=dt*55;
 h.spotT.lerp(pp,1-Math.exp(-dt*3.5));
 const sx=h.spotT.x+Math.sin(G.gameTime*0.9)*1.6, sz=h.spotT.z+Math.cos(G.gameTime*0.7)*1.6;
 h.spot.target.position.set(sx,0,sz);
 const from=_v1.set(h.pos.x,h.pos.y-1,h.pos.z);
 const dir=_v2.set(sx-from.x,-from.y,sz-from.z); const len=dir.length(); dir.normalize();
 h.cone.position.copy(from);
 h.cone.quaternion.setFromUnitVectors(_downV,dir);
 const wdt=len/26; h.cone.scale.set(wdt*2,wdt,wdt*2);
 h.cone.visible=true;
 const ph=Math.sin(performance.now()*.016)>0;
 h.strobeR.material.emissiveIntensity=ph?5:.3; h.strobeB.material.emissiveIntensity=ph?.3:5;
 h.sLight.color.set(ph?0xff3344:0x3366ff); h.sLight.intensity=34;
 AudioSys.heliVol(clamp(1.15-Math.hypot(h.pos.x-pp.x,h.pos.z-pp.z)/150,0,1)*0.22);
}
const _v1=new THREE.Vector3(), _v2=new THREE.Vector3();

function approach(v,target,maxDelta){ if(v<target)return Math.min(target,v+maxDelta); return Math.max(target,v-maxDelta); }

/* ============ car movement (shared) ============ */
function updateSuspensionKinematics(car,dt){
 const speedAbs=Math.abs(car.speed||0);
 const accel=(car.speed-(car._prevSpeed||car.speed))/Math.max(dt,0.001); car._prevSpeed=car.speed;
 car._bounce=(car._bounce||0)*Math.exp(-dt*2.8);
 if(car._spinVel){ car.group.rotation.y+=car._spinVel*dt; car._spinVel*=Math.exp(-dt*2.2); if(Math.abs(car._spinVel)<0.02)car._spinVel=0; }
 const targetPitch=clamp(-accel*0.0026,-0.05,0.075)+Math.sin(performance.now()*.028+(car._suspSeed||0))*car._bounce*0.07;
 const targetRoll=clamp((car._steerVis||0)*clamp(speedAbs/38,0,1)*0.15,-0.085,0.085);
 car._pitch=lerp(car._pitch||0,targetPitch,Math.min(1,dt*7));
 car._roll=lerp(car._roll||0,targetRoll,Math.min(1,dt*7));
 car.group.rotation.x=car._pitch; car.group.rotation.z=car._roll;
 if(car.wheelPivots){ const bump=clamp(speedAbs*0.0016,0,0.04);
   for(const w of car.wheelPivots){ const off=Math.sin((car.group.position.x+w.phase)*1.9+(car.group.position.z+w.phase*2)*1.3)*bump
     +Math.sin(performance.now()*.045+w.phase*7)*car._bounce*0.05;
     w.pivot.position.y=lerp(w.pivot.position.y,w.baseY+off,Math.min(1,dt*10)); } }
}
function crashRig(car,power,pos,normal=null){
 car._bounce=Math.min(1.2,(car._bounce||0)+power);
 car._spinVel=(car._spinVel||0)+(Math.random()<0.5?-1:1)*power*1.4;
 if(pos){ spawnSparks(pos,Math.round(10+power*28),2.5+power*6,normal); if(power>0.35)spawnDebris(pos,Math.round(4+power*10),2+power*5); if(power>0.3)spawnScuff(pos,power); }
 if(car===player.inCar){ shake(clamp(power*.5,.2,.8)); if(power>0.45)AudioSys.burst(.25,3200,.3,'highpass'); if(power>0.38)triggerSlowMo(1.3,0.32); }
}
function triggerSlowMo(dur=1.1,scale=0.35){
 if(G.mode!=='playing')return;
 slowmoT=Math.max(slowmoT,dur); slowmoScale=scale; setLetterbox(true);
}
function moveCarBody(car,dt){
 const f=carForward(car);
 car.group.position.addScaledVector(f,car.speed*dt);
 car.vel.copy(f).multiplyScalar(car.speed);
 resolveCollisions(car.group.position,car.radius*1.25);
 // wheels
 const spin=car.speed*dt/0.35;
 for(const w of car.spinWheels) w.rotation.x+=spin;
 const steerVis=clamp(wrapAngle((car._steerVis||0)),-.55,.55);
 for(const p of car.frontPivots) p.rotation.y=steerVis;
 updateSuspensionKinematics(car,dt);
 car.group.position.y=0.06+Math.sin(performance.now()*.01+car.group.position.x)*0.008*Math.min(1,Math.abs(car.speed)/20)+Math.abs(Math.sin(performance.now()*.03))*(car._bounce||0)*0.07;
 // damage smoke/fire
 if(car.health<45&&Math.random()<dt*(car.health<18?14:5)){
   const fp=car.group.position.clone().addScaledVector(f,car.spec.len/2-0.5); fp.y=1.1;
   spawnSmoke(fp,car.health<18?0x2a2a2a:0x9a9a9a,car.health<18?2.2:1.5,car.health<18?3.4:2.2);
 }
 if(car.health<18&&Math.random()<dt*8){
   const fp=car.group.position.clone().addScaledVector(f,car.spec.len/2-0.5); fp.y=1.15;
   spawnSmoke(fp,0xff7a26,1.1,3.8);
 }
}
function updateTrafficAI(car,dt){
 if(car.dead)return;
 const p=car.group.position;
 if(!car.waypoint) trafficChooseNext(car);
 const wp=car.waypoint;
 const d=dist2(p.x,p.z,wp.x,wp.z);
 if(d<6){ trafficChooseNext(car); }
 if(!car.previewPoint){ try{ car.previewPoint=nextWaypoint(wp,car.headingSnap+pick([0,0,Math.PI/2,-Math.PI/2])).point; }catch(e){} }
 let tx=wp.x,tz=wp.z;
 if(car.previewPoint&&d<20&&d>0.01){ const kk=(1-d/20)*0.7; tx=lerp(tx,car.previewPoint.x,kk); tz=lerp(tz,car.previewPoint.z,kk); }
 const desired=Math.atan2(tx-p.x,tz-p.z);
 const diff=wrapAngle(desired-car.group.rotation.y);
 car.group.rotation.y+=clamp(diff,-1.9*dt,1.9*dt);
 car._steerVis=lerp(car._steerVis||0,clamp(diff*1.4,-.5,.5),dt*8);
 let target=car.cruise;
 if(Math.abs(diff)>0.7)target=Math.min(target,5.5);
 // brake for obstacles ahead
 const f=carForward(car);
 const ahead=p.clone().addScaledVector(f,6); ahead.y=0;
 const pp=playerPos();
 if(car._beingEntered&&dist2(p.x,p.z,pp.x,pp.z)>9)car._beingEntered=false;
 if(dist2(ahead.x,ahead.z,pp.x,pp.z)<3.4&&!player.inCar) target=0;
 if(player.inCar&&dist2(ahead.x,ahead.z,player.inCar.group.position.x,player.inCar.group.position.z)<4.2) target=0;
 for(const ped of peds){ if(ped.state==='dead')continue;
   const pd=dist2(ahead.x,ahead.z,ped.person.group.position.x,ped.person.group.position.z);
   if(pd<2&&Math.abs(wrapAngle(Math.atan2(ped.person.group.position.x-p.x,ped.person.group.position.z-p.z)-car.group.rotation.y))<0.6){ target=0; break; } }
 for(const oc of allCars){ if(oc===car)continue;
   if(dist2(ahead.x,ahead.z,oc.group.position.x,oc.group.position.z)<3.6){ target=0; break; } }
 // if player is trying to steal this car, stop
 if(car._beingEntered) target=0;
 car.speed=approach(car.speed,target,(target>car.speed?9:18)*dt);
 moveCarBody(car,dt);
 if(car.tailMat) car.tailMat.emissiveIntensity=target<car.speed-0.5?3.2:1.4;
 car.hitCd=Math.max(0,car.hitCd-dt);
}

/* car-car & car-ped collisions */
function carCollisions(dt){
 for(const car of allCars){
   const p=car.group.position;
   // peds
   if(Math.abs(car.speed)>2.2){
     for(const ped of peds){ if(ped.state==='dead'||car.hitCd>0)continue;
       const pp=ped.person.group.position;
       if(dist2(p.x,p.z,pp.x,pp.z)<car.radius+0.55){
         hitPed(ped,Math.abs(car.speed)>7?70:30,true,car);
         car.hitCd=1.2; car.speed*=0.72;
         if(car===player.inCar){ addHeat(0.8); AudioSys.crash(false); shake(0.25); }
       } }
   }
   if(car.isPolice&&car.lightbarMats===null){}
 }
 // car vs car (only pairwise with smaller index to avoid double)
 for(let i=0;i<allCars.length;i++)for(let j=i+1;j<allCars.length;j++){
   const a=allCars[i],b=allCars[j]; const pa=a.group.position,pb=b.group.position;
   const d=dist2(pa.x,pa.z,pb.x,pb.z); const min=a.radius+b.radius;
   if(d<min&&d>0.001){
     const nx=(pb.x-pa.x)/d,nz=(pb.z-pa.z)/d,push=(min-d)/2;
     pa.x-=nx*push; pa.z-=nz*push; pb.x+=nx*push; pb.z+=nz*push;
     const rel=Math.abs(a.speed-b.speed);
     if(rel>3){
       const involvingPlayer=(a===player.inCar||b===player.inCar);
       const dmg=rel*1.6;
       damageCar(a,dmg*0.5); damageCar(b,dmg*0.5);
       if(rel>5){ const _mp=pa.clone().lerp(pb,.5); _mp.y=1; crashRig(a,clamp(rel/24,.2,.9),_mp,V3(nx,0,nz)); crashRig(b,clamp(rel/24,.2,.9),_mp,V3(-nx,0,-nz)); }
       a.speed*=0.55; b.speed*=0.55;
       if(involvingPlayer){ AudioSys.crash(rel>10); shake(clamp(rel*0.02,.15,.6));
         if(b.isPolice||a.isPolice)addHeat(0.35);
         const fp=pa.clone().lerp(pb,.5); fp.y=1;
         for(let k=0;k<3;k++)spawnSmoke(fp,0xffc36b,.7,2);
       }
       if(b.targetFlag&&b.health<=0)onTargetDestroyed(b);
       if(a.targetFlag&&a.health<=0)onTargetDestroyed(a);
     }
   }
 }
}
function damageCar(car,dmg){
 if(car.dead)return;
 car.health-=dmg;
 if(car.health<=0){ car.health=0; car.dead=true; car.speed=0; car._bounce=1;
   { const _ep=car.group.position.clone(); _ep.y=1.1; spawnSparks(_ep,26,5);
     for(let i=0;i<6;i++)spawnSmoke(_ep,0x2a2a2a,1.8,3);
     if(Math.abs(car.group.position.x-playerPos().x)<30&&Math.abs(car.group.position.z-playerPos().z)<30)triggerSlowMo(1.2,0.3); }
   if(car===player.inCar){ damagePlayer(6); toast(' CAR WRECKED — GET OUT [F]',2000); }
   if(car.targetFlag) onTargetDestroyed(car);
   AudioSys.crash(true);
 }
}
function hitPed(ped,dmg,byCar,car){
 if(ped.state==='dead')return;
 ped.health-=dmg;
 ped.state='dead'; ped.timer=0;
 ped.person.group.rotation.x=0; // animPerson 'dead' tips over
 animPerson(ped.person,{mode:'dead',dt:0.016});
 ped.deadAngle=ped.person.group.rotation.y;
 if(byCar){ ped.fleeDir=null; AudioSys.crash(false); }
 else { AudioSys.punch(); }
 if(dmg>=45){ ped.timer=0; }
 // drop cash sometimes
 if(Math.random()<.5){ const pp=ped.person.group.position; spawnCashAt(pp.x+rand(-1,1),pp.z+rand(-1,1)); }
}
function spawnCashAt(x,z){
 const pk=pickups.find(p=>p.kind==='cash'&&p.respawn>0);
 if(pk){ pk.respawn=0; pk.x=x; pk.z=z; pk.group.position.set(x,0,z); pk.group.visible=true; }
 else spawnPickup('cash',x,z);
}

/* ============ player helpers ============ */
function playerPos(){
 if(player.inCar) return player.inCar.group.position;
 return playerPerson.group.position;
}
let shakeAmt=0;
let timeScale=1, slowmoT=0, slowmoScale=1;
function shake(n){ shakeAmt=Math.max(shakeAmt,n); }
function damagePlayer(n){
 if(G.mode!=='playing'||player.dead)return;
 if(player.dodgeT>0.06)return; // dodge-roll i-frames
 if(player.blocking&&!player.inCar){ n*=0.3; AudioSys.burst(.07,420,.3); shake(.06); }
 player.health-=n; player.hurtT=0;
 if(player.health<=0){ player.health=0; onPlayerDown('WASTED','You flatlined in Leonida. Hospital bill: $150'); }
}
function onPlayerDown(title,sub){
 if(player.dead)return; player.dead=true;
 inputLocked=true;
 const w=$('wastedOverlay'); $('wastedText').textContent=title; $('wastedSub').textContent=sub;
 const wt=$('wastedText'); wt.style.animation='none'; void wt.offsetWidth; wt.style.animation='';
 w.classList.remove('hidden');
 AudioSys.fail();
 if(title==='WASTED'){ G.money=Math.max(0,G.money-150); }
 setLetterbox(true);
 setTimeout(()=>{
   w.classList.add('hidden'); setLetterbox(false);
   respawnPlayer();
   player.dead=false; inputLocked=false;
   if(G.missionIndex>=0){ toast('Mission restarted — you got this.',2500); restartCurrentMission(); }
 },3400);
}
function respawnPlayer(){
 // exit car if inside
 if(player.inCar) forceExitCar(true);
 player.health=100; player.bust=0; G.heat=0; player.ammo=player.magSize;
 playerPerson.group.rotation.x=0;
 playerPerson.group.position.set(30,0.19,36);
 player.facing=Math.atan2(52-30,44-36);
 cam.yaw=player.facing+Math.PI;
 for(const c of policeCars) removeCar(c); policeCars.length=0;
}
function nearestCar(maxD=3.8){
 const pp=playerPerson.group.position; let best=null,bd=maxD;
 for(const car of allCars){ if(car.dead)continue;
   const d=dist2(pp.x,pp.z,car.group.position.x,car.group.position.z);
   if(d<bd){bd=d;best=car;} }
 return best;
}
function forceExitCar(silent=false){
 const car=player.inCar; if(!car)return;
 player.inCar=null;
 scene.attach(playerPerson.group);
 const a=car.group.rotation.y;
 const side=V3(Math.cos(a),0,-Math.sin(a));
 const pp=car.group.position.clone().addScaledVector(side,-(car.spec.w/2+1.1));
 playerPerson.group.position.set(pp.x,0.19,pp.z);
 playerPerson.group.rotation.set(0,a,0);
 player.facing=a; player.vy=0;
 headlight.intensity=0;
 if(!silent)AudioSys.door();
}
function tryEnterExitCar(){
 if(inputLocked||player.dead)return;
 if(player.inCar){
   if(Math.abs(carSpeedF(player.inCar))>3.5){ toast('Slow down to get out!',1400); return; }
   const was=player.inCar; forceExitCar();
   toast(`Exited ${was.label}`,1200);
   // mission check handled in mission update (enter/exit states)
   return;
 }
 const c=nearestCar(4);
 if(!c)return;
 if(c.isTraffic){ c._beingEntered=true;
   if(Math.abs(c.speed)>3){ toast('Match its speed / wait for it to stop',1500); return; } }
 // eject driver
 if(c.driver&&c.driver!==playerPerson){
   scene.attach(c.driver.group);
   c.driver.group.rotation.set(0,c.group.rotation.y+Math.PI/2,0);
   const pp=c.group.position;
   c.driver.group.position.set(pp.x+rand(-2,2),0.19,pp.z+rand(2,3));
   // turn driver into a fleeing pedestrian
   const ped={person:c.driver,node:nearestNode(c.driver.group.position.x,c.driver.group.position.z),prev:null,
     target:null,phase:0,speed:4.2,state:'flee',timer:4,health:100,fleeDir:null,hitCd:0,exDriver:true};
   ped.target=ped.node;
   c.driver.group.traverse(m=>{if(m.isMesh)m.userData.pedRef=ped;});
   peds.push(ped);
   c.driver=null;
   addHeat(1); AudioSys.horn();
 }
 if(c.isPolice){ addHeat(1.2); toast(' You stole a cruiser!',2000); const _pi=policeCars.indexOf(c); if(_pi>=0)policeCars.splice(_pi,1); }
 else if(c.isTraffic||c._missionTarget){ if(!c._heatGiven){addHeat(0.8); c._heatGiven=true;} }
 c._beingEntered=false;
 player.inCar=c;
 c.isTraffic=false;
 if(c.driver===playerPerson){}
 // sit player into car
 c.group.add(playerPerson.group);
 playerPerson.group.position.set(-c.spec.w/2-0.55,-0.08,0.45); player._enterT=1;
 playerPerson.group.rotation.set(0,0,0);
 animPerson(playerPerson,{mode:'sit'});
 gun.visible=(player.weapon===2);
 AudioSys.door();
 toast(` ${c.label} — WASD to drive, F to exit`,2000);
 if(c===G._missionCarHint){}
 // mission enter-car events are polled each frame
}

/* ============ combat ============ */
const raycaster=new THREE.Raycaster();
function doAttack(){
 if(inputLocked||player.dead||G.mode!=='playing')return;
 if(player.inCar)return;
 if(player.punchCd>0)return;
 if(player.weapon===2){
   if(player.reloading>0)return;
   if(player.ammo<=0){ AudioSys.tone(500,.08,.2,'square,'); startReload(); return; }
   shoot();
 } else {
   punch();
 }
}
function punch(){
 player.punchCd=0.34; player.punchT=1;
 player.comboN=((player.comboT||0)>0)?(player.comboN||0)+1:0; player.comboT=0.95;
 player.punchSide=(player.comboN%2===0)?1:-1;
 const pp=playerPerson.group.position;
 const f=V3(Math.sin(player.facing),0,Math.cos(player.facing));
 AudioSys.burst(.06,900,.12);
 let hitSomething=false;
 // peds in front
 for(const ped of peds){ if(ped.state==='dead')continue;
   const gp=ped.person.group.position;
   const to=V3(gp.x-pp.x,0,gp.z-pp.z); const d=to.length();
   if(d<2.1&&to.normalize().dot(f)>0.45){
     hitPed(ped,34,false,null); hitSomething=true;
     ped.state='dead';
     ped.person.group.position.addScaledVector(f,0.8);
     addHeat(0.45); showHitmarker(); shake(.07); triggerSlowMo(0.09,0.18);
   } }
 // cars: dent / damage
 const c=nearestCar(2.6);
 if(c&&!hitSomething){ damageCar(c,4); AudioSys.crash(false); shake(.12); if(c.isPolice)addHeat(.3); showHitmarker(); hitSomething=true; }
}
function showHitmarker(){ const h=$('hitmarker'); h.classList.remove('hidden'); clearTimeout(h._t); h._t=setTimeout(()=>h.classList.add('hidden'),160); }
function shoot(){
 player.shootCd=0.17; player.ammo--;
 const pp=playerPos().clone(); pp.y+=1.45;
 const dir=V3(0,0,-1).applyQuaternion(camera.quaternion);
 raycaster.set(pp,dir); raycaster.far=160;
 const targets=[];
 for(const c of colliders) if(c.mesh)targets.push(c.mesh);
 for(const car of allCars)targets.push(car.group);
 for(const ped of peds)targets.push(ped.person.group);
 const hits=raycaster.intersectObjects(targets,true);
 let end=pp.clone().addScaledVector(dir,120);
 let hitCar=null,hitPedObj=null;
 if(hits.length){
   const h=hits[0]; end=h.point.clone();
   let o=h.object;
   while(o){ if(o.userData.carRef){hitCar=o.userData.carRef;break;} if(o.userData.pedRef){hitPedObj=o.userData.pedRef;break;} o=o.parent; }
   if(hitPedObj&&hitPedObj.state!=='dead'){ hitPed(hitPedObj,60,false,null); hitPedObj.state='dead'; addHeat(.7); showHitmarker(); }
   else if(hitCar){ damageCar(hitCar,13); spawnSparks(end,5,2.5); showHitmarker(); if(hitCar.isPolice)addHeat(.4); spawnSmoke(end,0xffc36b,.6,2.5);
     if(hitCar.targetFlag&&hitCar.health<=0)onTargetDestroyed(hitCar); }
 }
 if(hits.length&&!hitPedObj&&!hitCar)spawnSparks(end,3,1.6);
 // muzzle world pos
 const mpos=V3(0,-0.52,0.5); player.person.handR.el.localToWorld(mpos);
 muzzleLight.position.copy(mpos); muzzleLight.intensity=26;
 muzzleSprite.position.copy(mpos); muzzleSprite.material.opacity=.95;
 muzzleSprite.material.rotation=rand(0,6);
 const tr=tracers.find(t=>t.t<=0)||tracers[0];
 const posAttr=tr.line.geometry.attributes.position;
 posAttr.setXYZ(0,mpos.x,mpos.y,mpos.z); posAttr.setXYZ(1,end.x,end.y,end.z); posAttr.needsUpdate=true;
 tr.t=0.07; tr.line.material.opacity=.9;
 AudioSys.shot(); shake(.14);
 // witnesses
 let witnessed=false; const pp2=playerPos();
 for(const ped of peds){ if(ped.state!=='dead'&&dist2(ped.person.group.position.x,ped.person.group.position.z,pp2.x,pp2.z)<38){witnessed=true;break;} }
 if(nearestPoliceDist()<70)witnessed=true;
 if(witnessed&&!hitPedObj)addHeat(.35);
 if(player.ammo===0) setTimeout(()=>{ if(player.weapon===2)startReload(); },350);
}

/* ============ missions ============ */
const GARAGE={x:38,z:44}, SAFEHOUSE={x:-126,z:-88}, WAREHOUSE={x:-164,z:-88}, BEACHHUT={x:200,z:118};
const MISSIONS=[
 {name:'NEON WELCOME',reward:250,giver:'DOM',
  desc:'Meet Dom at his garage.',
  intro:[['DOM','You made it to Leonida, kid. City of neon and bad decisions.'],
         ['RICO','I didn\'t come back for the weather, Dom. I came back to work.'],
         ['DOM','Then work. First job\'s easy — walk to my garage and we\'ll talk business.']],
  steps:[
   {type:'goto',label:'Go to Dom\'s Garage',x:38,z:44,r:6},
   {type:'stay',label:'Meet Dom at the garage',x:38,z:44,r:6,dur:2},
  ]},
 {name:'WHEELMAN',reward:750,giver:'DOM',
  desc:'Steal the yellow Comet sports car downtown.',
  intro:[['DOM','See that yellow Comet downtown? Alarm\'s off, owner\'s at the diner. Bring it here — undented, preferably.'],
         ['RICO','Steal a car in broad daylight. You missed me, huh?']],
  setup(ms){ const car=createCar('sports',0xffc21e,117,26.2,Math.PI/2); car._missionTarget=true; ms.targetCar=car; return ms; },
  steps:[
   {type:'enterCar',label:'Steal the yellow Comet (marked)'},
   {type:'deliverCar',label:'Deliver the Comet to Dom\'s Garage',x:38,z:44,r:7},
  ]},
 {name:'THE HEAT',reward:1000,giver:'RICO',
  desc:'Pick up your contact, then lose the police.',
  intro:[['RICO','My contact\'s waiting by the motel alley. Pick him up — and Dom? The cops already know my name.'],
         ['DOM','Then drive like you don\'t. Lose them, then hit the safehouse.']],
  setup(ms){ return ms; },
  steps:[
   {type:'goto',label:'Pick up the contact (drive there)',x:-59,z:95,r:7,vehicle:true},
   {type:'evade',label:'LOSE THE POLICE ★'},
   {type:'goto',label:'Reach the motel safehouse',x:-126,z:-88,r:8,vehicle:true},
  ],
  onStepStart(i,ms){ if(MISSIONS[2].steps[i].type==='evade'){ G.heat=3; syncPolice(); toast(' HEAT INBOUND — shake them off!',2600);} }},
 {name:'PACKAGE RUN',reward:1500,giver:'DOM',
  desc:'Collect the package at Beach Hut, deliver to the docks — fast.',
  intro:[['DOM','Package\'s sitting at the beach hut. Docks warehouse needs it in ninety seconds. Don\'t be late, Rico.'],
         ['RICO','Ninety seconds? I\'ve done worse before breakfast.']],
  setup(ms){ const g=new THREE.Group(); g.position.set(BEACHHUT.x,0,BEACHHUT.z); scene.add(g);
    const box=addBox(g,.8,.6,.8,0,1,0,new THREE.MeshStandardMaterial({color:0x8a6b3a,emissive:0x5d4216,emissiveIntensity:.6,roughness:.7}),false);
    const dot=new THREE.Mesh(new THREE.OctahedronGeometry(.4),new THREE.MeshStandardMaterial({color:0xffd23e,emissive:0xffc21e,emissiveIntensity:2}));
    dot.position.y=2.2; g.add(dot); ms.pickup=g; ms.pickupDot=dot; return ms; },
  steps:[
   {type:'collect',label:'Collect the package at Beach Hut',x:BEACHHUT.x,z:BEACHHUT.z,r:4},
   {type:'deliver',label:'Deliver it to the Docks Warehouse — FAST',x:WAREHOUSE.x,z:WAREHOUSE.z,r:8,vehicle:true,time:95},
  ]},
 {name:'RIVAL TAKEDOWN',reward:2500,giver:'DOM',
  desc:'Wreck 3 black Patriot SUVs belonging to the rivals.',
  intro:[['DOM','Rival crew\'s been circling my turf in black Patriots. Three of them. Put them out of commission — permanently.'],
         ['RICO','Ramming speed it is.']],
  setup(ms){ ms.rivals=[]; ms.destroyed=0;
    const spots=[[66,60,0],[-110,-20,Math.PI/2],[-22,-110,Math.PI]];
    for(const [sx,sz,sa] of spots){ const car=createCar('suv',0x17181c,sx,sz,sa,{traffic:true,cruise:11});
      car.targetFlag=true; car.headingSnap=sa;
      const nw=nextWaypoint(car.group.position,sa); car.waypoint=nw.point;
      const dp=makePerson({}); dp.group.position.set(-car.spec.w*0.24,-0.42,0.15); animPerson(dp,{mode:'sit'}); car.group.add(dp.group); car.driver=dp;
      const mk=makeMarker(0xff3b30); mk.position.set(sx,0,sz); car._marker=mk;
      ms.rivals.push(car); }
    return ms; },
  steps:[ {type:'destroy',label:'Destroy the rival SUVs (marked red)',count:3,time:180} ]},
 {name:'KINGPIN\'S RUN',reward:5000,giver:'DOM',
  desc:'Take the red Comet and hit every checkpoint to the pier.',
  intro:[['DOM','Last job, Rico. My red Comet, six checkpoints, one pier. Run it clean and Leonida\'s yours.'],
         ['RICO','Then let\'s make some noise.']],
  setup(ms){ const car=createCar('sports',0xc21807,34,54,Math.PI/2); car._missionTarget=true; car._heatGiven=true; ms.targetCar=car; return ms; },
  steps:[
   {type:'enterCar',label:'Get in Dom\'s red Comet'},
   {type:'checkpoints',label:'Hit the checkpoints — GO!',time:150,points:[[110,22],[110,-154],[-66,-154],[-198,22],[-66,198],[120,198]]},
   {type:'goto',label:'Finish at the pier lighthouse!',x:218,z:-176,r:10,vehicle:true},
  ]},
];
let missionState={};
function cleanupMissionObjects(){
 clearExtraMarkers();
 if(missionState.targetCar){ const c=missionState.targetCar;
   if(player.inCar===c) forceExitCar(true);
   removeCar(c); }
 if(missionState.pickup){ scene.remove(missionState.pickup); }
 if(missionState.rivals){ for(const c of missionState.rivals){ if(player.inCar===c)forceExitCar(true); removeCar(c);} }
 missionState={};
}
function onTargetDestroyed(car){
 if(car._counted)return; car._counted=true;
 if(car._marker){ scene.remove(car._marker); car._marker=null; }
 if(G.mission&&G.mission.name==='RIVAL TAKEDOWN'){
   missionState.destroyed=(missionState.destroyed||0)+1;
   toast(` Rival wrecked ${missionState.destroyed}/3`,2200); AudioSys.sting();
 }
}
function startMission(idx,skipIntro=false){
 cleanupMissionObjects();
 G.missionIndex=idx; const mis=MISSIONS[idx]; G.mission=mis;
 missionState={}; missionState.idx=idx;
 if(mis.setup) mis.setup(missionState);
 G.stepIndex=0; G.missionTime=0;
 $('missionName').textContent=mis.name;
 beginStep(0);
 if(!skipIntro&&mis.intro&&mis.intro.length){
   startCutscene(mis.intro,mis.name);
 } else {
   inputLocked=false; setLetterbox(false);
 }
 updateMissionHUD();
 toast(` NEW MISSION: ${mis.name}`,2600);
}
function restartCurrentMission(){ if(G.missionIndex>=0) startMission(G.missionIndex); }
function beginStep(i){
 const mis=G.mission; if(!mis)return;
 G.stepIndex=i; G.stepTime=0;
 const step=mis.steps[i];
 missionState.timeLeft=step.time||0;
 if(mis.onStepStart) mis.onStepStart(i,missionState);
 if(step.type==='checkpoints') missionState.cpIndex=0;
 updateMissionHUD();
}
function completeMission(){
 const mis=G.mission; if(!mis)return;
 G.money+=mis.reward;
 G.completed.add(G.missionIndex);
 G.unlocked=Math.max(G.unlocked,G.missionIndex+1);
 G.save();
 bigText('MISSION PASSED',`+ $${mis.reward}  •  ${mis.name}`,'gold',3200);
 AudioSys.sting(); triggerSlowMo(1.0,0.45);
 const finishedIdx=G.missionIndex;
 G.mission=null; G.missionIndex=-1; beacon.visible=false;
 $('objectiveWrap').style.opacity=.0;
 setTimeout(()=>{
   $('objectiveWrap').style.opacity=1;
   if(finishedIdx>=MISSIONS.length-1&&!G.freeRoam){
     G.freeRoam=true; G.save();
     bigText(' KINGPIN OF LEONIDA','Free roam unlocked — press M to replay missions','gold',4200);
     toast(' Story complete! Free roam — cause some chaos.',4500);
   } else if(finishedIdx+1<MISSIONS.length){
     startMission(finishedIdx+1);
   } else {
     $('missionName').textContent='FREE ROAM'; $('objectiveText').textContent='Explore Leonida — press M for missions';
     $('objectiveDist').textContent='';
   }
 },3400);
}
function failMission(reason){
 if(!G.mission)return;
 bigText('MISSION FAILED',reason,'red',2800);
 AudioSys.fail();
 AudioSys.tone(160,.5,.25,'sawtooth,',60);
 G.mission=null; const idx=G.missionIndex; G.missionIndex=-1; beacon.visible=false;
 setTimeout(()=>{ if(idx>=0)startMission(idx); },3000);
}
function stepTargetPos(step){
 if(!step)return null;
 switch(step.type){
  case 'goto': case 'collect': case 'deliver': case 'stay': return {x:step.x,z:step.z};
  case 'enterCar': { const c=missionState.targetCar; return c?{x:c.group.position.x,z:c.group.position.z}:null; }
  case 'deliverCar': return {x:step.x,z:step.z};
  case 'destroy': { if(missionState.rivals){ const alive=missionState.rivals.find(c=>!c.dead); if(alive)return{x:alive.group.position.x,z:alive.group.position.z}; } return null; }
  case 'checkpoints': { const p=step.points[missionState.cpIndex||0]; return p?{x:p[0],z:p[1]}:null; }
  case 'evade': return null;
 }
 return null;
}
function updateMissionHUD(){
 const mis=G.mission;
 if(!mis){ $('objectiveWrap').style.opacity=0; return; }
 $('objectiveWrap').style.opacity=1;
 $('missionName').textContent=mis.name;
 const step=mis.steps[G.stepIndex];
 if(step)$('objectiveText').textContent=step.label;
}
function updateMission(dt){
 const mis=G.mission; if(!mis)return;
 const step=mis.steps[G.stepIndex]; if(!step)return;
 G.stepTime+=dt; G.missionTime+=dt;
 const pp=playerPos();
 // timer
 if(step.time){
   missionState.timeLeft-=dt;
   if(missionState.timeLeft<=0){ failMission('Time ran out.'); return; }
 }
 const advance=()=>{ if(G.stepIndex+1<mis.steps.length){ beginStep(G.stepIndex+1); AudioSys.cash(); } else completeMission(); };
 switch(step.type){
  case 'goto': { const d=dist2(pp.x,pp.z,step.x,step.z);
    if(step.vehicle&&!player.inCar){ /* still allow walk to marker but require vehicle to complete */ }
    if(d<step.r&&(!step.vehicle||player.inCar)) advance(); break; }
  case 'stay': { const d=dist2(pp.x,pp.z,step.x,step.z);
    if(d<step.r){ missionState.stayT=(missionState.stayT||0)+dt;
      $('objectiveText').textContent=`${step.label} … ${Math.max(0,step.dur-missionState.stayT).toFixed(1)}s`;
      if(missionState.stayT>=step.dur){ missionState.stayT=0; advance(); } }
    else missionState.stayT=0; break; }
  case 'enterCar': { const c=missionState.targetCar;
    if(c&&player.inCar===c){ AudioSys.cash(); advance(); } break; }
  case 'deliverCar': { const c=missionState.targetCar; const d=dist2(pp.x,pp.z,step.x,step.z);
    if(player.inCar===c&&d<step.r&&Math.abs(carSpeedF(c))<3) advance(); break; }
  case 'collect': { const d=dist2(pp.x,pp.z,step.x,step.z);
    if(d<step.r){ if(missionState.pickup){scene.remove(missionState.pickup); missionState.pickup=null;}
      AudioSys.cash(); toast(' Package secured!',2000); addHeat(.4); advance(); } break; }
  case 'deliver': { const d=dist2(pp.x,pp.z,step.x,step.z);
    if(player.inCar&&d<step.r) advance(); break; }
  case 'evade': { if(G.heat<=0.05){ toast('✓ Heat lost',1800); advance(); } break; }
  case 'destroy': { if((missionState.destroyed||0)>=step.count) advance(); break; }
  case 'checkpoints': { const p=step.points[missionState.cpIndex||0]; if(!p){advance();break;}
    const d=dist2(pp.x,pp.z,p[0],p[1]);
    if(player.inCar&&d<9){ missionState.cpIndex++; AudioSys.cash();
      toast(` Checkpoint ${missionState.cpIndex}/${step.points.length}`,1600);
      if(missionState.cpIndex>=step.points.length) advance(); }
    break; }
 }
 // rival markers follow
 if(missionState.rivals) for(const c of missionState.rivals){ if(c._marker) c._marker.position.set(c.group.position.x,0,c.group.position.z); }
 if(missionState.pickupDot){ missionState.pickupDot.rotation.y+=dt*3; missionState.pickupDot.position.y=2.2+Math.sin(performance.now()*.004)*0.25; }
 // beacon positioning
 const tp=stepTargetPos(step);
 if(tp){ beacon.visible=true; beacon.position.set(tp.x,0,tp.z);
   beaconDiamond.rotation.y+=dt*2.5; beaconDiamond.position.y=4.4+Math.sin(performance.now()*.005)*0.5;
   beam.rotation.y+=dt*.6; beam2.rotation.y-=dt*1.1;
   const s=1+Math.sin(performance.now()*.006)*0.18; ringMesh.scale.set(s,s,1);
   const d=dist2(pp.x,pp.z,tp.x,tp.z);
   $('objectiveDist').textContent=`${Math.round(d)}m`;
 } else { beacon.visible=false; $('objectiveDist').textContent=
   step.type==='evade'?`Nearest cop: ${Math.round(nearestPoliceDist())}m — keep moving!`:''; }
 // timer HUD
 if(step.time){ const tl=Math.max(0,missionState.timeLeft);
   $('missionTimer').textContent=` ${Math.floor(tl/60)}:${String(Math.floor(tl%60)).padStart(2,'0')}`;
   $('missionTimer').style.color=tl<15?'#ff5252':'#ffb35c';
 } else $('missionTimer').textContent='';
}

/* cutscenes */
function startCutscene(lines,title){
 G.cutscene={lines,idx:0,t:0,title};
 { const fb=$('fadeBlack'); if(fb){ fb.style.transition='none'; fb.style.opacity='1'; requestAnimationFrame(()=>{ fb.style.transition='opacity .55s ease'; fb.style.opacity='0'; }); } }
 inputLocked=true; setLetterbox(true); $('objectiveWrap').style.opacity=0;
 showSubtitle(lines[0][0],lines[0][1]);
 missionState.cutT=0;
}
function skipCutscene(){
 if(!G.cutscene)return;
 { const fb=$('fadeBlack'); if(fb){ fb.style.transition='none'; fb.style.opacity='1'; setTimeout(()=>{ fb.style.transition='opacity .4s ease'; fb.style.opacity='0'; },360); } }
 G.cutscene=null; inputLocked=false; hideSubtitle(); setLetterbox(player.dead); updateMissionHUD();
}
function updateCutscene(dt){
 if(!G.cutscene)return;
 const cs=G.cutscene; cs.t+=dt;
 if(cs.t>2.6){ cs.t=0; cs.idx++;
   if(cs.idx>=cs.lines.length){ skipCutscene(); toast(`${cs.title}`,2000); return; }
   showSubtitle(cs.lines[cs.idx][0],cs.lines[cs.idx][1]); }
 // cinematic camera orbit around player / objective
 const pp=playerPos().clone(); pp.y+=1.4;
 const t=performance.now()*.00025;
 const r=9.5-cs.t*0.9;
 const tx=pp.x+Math.sin(t)*r, tz=pp.z+Math.cos(t)*r;
 camera.position.lerp(V3(tx+Math.sin(performance.now()*.0013)*0.35,pp.y+2.4+Math.sin(t*2.1)*1.1+Math.sin(performance.now()*.0017)*0.22,tz+Math.cos(performance.now()*.0011)*0.35),1-Math.exp(-dt*2.6));
 camera.lookAt(pp.x,pp.y+0.3,pp.z);
}

/* ============ player car driving ============ */
let steerVis=0;
function updateDriving(dt){ // fixed-substep physics: CCD-lite via integration substeps
 const n=dt>0.02?Math.min(4,Math.ceil(dt/0.0167)):1;
 const h=dt/n;
 for(let i=0;i<n;i++)updateDrivingStep(h);
}
function updateDrivingStep(dt){
 const car=player.inCar;
 if(player._enterT>0){ player._enterT=Math.max(0,player._enterT-dt*2.6); const _k=1-player._enterT, _e=_k*_k*(3-2*_k);
   playerPerson.group.position.set(lerp(-car.spec.w/2-0.55,-car.spec.w*0.24,_e),lerp(-0.08,(car._glb?-0.62:-0.42),_e),lerp(0.45,0.12,_e)); }
 // inputs
 const fwdIn=(keys.has('KeyW')||keys.has('ArrowUp')||touchInput.gas)?1:0;
 const backIn=(keys.has('KeyS')||keys.has('ArrowDown')||touchInput.brake)?1:0;
 let steerIn=0;
 if(keys.has('KeyA')||keys.has('ArrowLeft'))steerIn+=1;
 if(keys.has('KeyD')||keys.has('ArrowRight'))steerIn-=1;
 if(touchInput.active&&player.inCar){ const _tx=Math.abs(touchInput.x)<0.12?0:touchInput.x; steerIn-=_tx; }
 const handbrake=keys.has('Space');
 const sp=car.spec;
 const f=carForward(car);
 // decompose velocity
 let vf=car.vel.dot(f);
 const right=V3(Math.cos(car.group.rotation.y),0,-Math.sin(car.group.rotation.y));
 let vr=car.vel.dot(right);
 // steering
 steerVis=lerp(steerVis,steerIn*0.55*(sp.steer||1)/(1+Math.abs(car.vel.length())*0.01),dt*8);
 const speedFactor=clamp(Math.abs(vf)/14,0,1);
 const turnRate=steerVis*(handbrake?2.6:1.5)*(0.45+0.55*speedFactor)*Math.sign(vf||1)*(Math.abs(vf)>0.4?1:0);
 car.group.rotation.y+=turnRate*dt*(handbrake?1.35:1);
 // recompute basis after turn
 const f2=carForward(car);
 const right2=V3(Math.cos(car.group.rotation.y),0,-Math.sin(car.group.rotation.y));
 vf=car.vel.dot(f2); vr=car.vel.dot(right2);
 // engine / brake
 if(car.dead){ vf=approach(vf,0,20*dt); }
 else if(fwdIn){ vf+=sp.accel*dt*(1-clamp(vf/sp.max,0,1)*0.75); }
 else if(backIn){ if(vf>1) vf-=26*dt; else vf-=sp.accel*0.55*dt*(1-clamp(-vf/11,0,1)); }
 else { vf-=vf*0.55*dt; if(Math.abs(vf)<0.15)vf=0; }
 // drag / rolling
 vf-=vf*0.012*Math.abs(vf)*dt*(handbrake?0:1);
 // lateral grip: saturating tire friction curve (grip falls off at high slip angles -> controllable slides)
 const latPre=Math.abs(vr);
 const gripBase=handbrake?2.2:11*(1+clamp(Math.abs(vf)/45,0,1)*0.18);
 const grip=gripBase/(1+latPre*0.085);
 car._slip=clamp(latPre/7,0,1)*(Math.abs(vf)>7?1:0.35);
 vr*=Math.exp(-grip*dt);
 { // skid marks from rear tires
   const _bx=car.group.position.x+f2.x*(-sp.len/2+0.9), _bz=car.group.position.z+f2.z*(-sp.len/2+0.9);
   const _hw=sp.w/2-0.18;
   const _lx=_bx+right2.x*_hw, _lz=_bz+right2.z*_hw, _rx=_bx-right2.x*_hw, _rz=_bz-right2.z*_hw;
   const burn=fwdIn&&!car.dead&&Math.abs(vf)<3.5;
   let _ss=clamp(car._slip*1.25,0,1);
   if(burn)_ss=Math.max(_ss,0.5);
   if(handbrake&&Math.abs(vf)>9)_ss=Math.max(_ss,0.75);
   if(_ss>0.25&&car._skidL){ spawnSkid(car._skidL.x,car._skidL.z,_lx,_lz,_ss); spawnSkid(car._skidR.x,car._skidR.z,_rx,_rz,_ss); }
   car._skidL={x:_lx,z:_lz}; car._skidR={x:_rx,z:_rz};
 }
 if(Math.abs(vr)>2.6&&Math.random()<dt*20){ const bp=car.group.position.clone().addScaledVector(f2,-car.spec.len/2+0.8); bp.y=.4;
   const rt=V3(Math.cos(car.group.rotation.y)*(vr>0?-1:1),0,-Math.sin(car.group.rotation.y)*(vr>0?-1:1)); bp.addScaledVector(rt,car.spec.w/2); spawnSmoke(bp,0xcfd4d8,.8,1.6); }
 vf=clamp(vf,-12,sp.max*(car.health<25?0.45:1));
 car.vel.copy(f2).multiplyScalar(vf).addScaledVector(right2,vr);
 car.speed=vf;
 const prevPos=car.group.position.clone();
 car.group.position.addScaledVector(car.vel,dt);
 const hitB=resolveCollisions(car.group.position,car.radius*1.25);
 if(hitB){
   const impact=Math.abs(vf);
   if(impact>6){ damageCar(car,impact*0.55); { const _fp=car.group.position.clone().addScaledVector(f2,car.spec.len/2); _fp.y=0.9; const _wn=car.vel.lengthSq()>0.2?car.vel.clone().normalize().multiplyScalar(-1):f2.clone().multiplyScalar(-1); crashRig(car,clamp(impact/24,.25,.95),_fp,_wn); } AudioSys.crash(impact>13); shake(clamp(impact*0.035,.2,.7)); damagePlayer(impact>17?7:0); }
   else if(impact>2.5){ AudioSys.crash(false); shake(.15); car._scrapeT=(car._scrapeT||0)-dt; if(car._scrapeT<=0){ car._scrapeT=.12; const sp4=car.group.position.clone().addScaledVector(f2,car.spec.len/2-.3); sp4.y=.7; spawnSparks(sp4,5,3); } }
   car.vel.multiplyScalar(0.25); car.speed*=0.3;
   resolveCollisions(car.group.position,car.radius*1.3);
 }
 // world bounds water
 if(car.group.position.x>262){ car.group.position.x=262; car.vel.x=Math.min(car.vel.x,0); }
 // wheels & visuals
 const spin=car.speed*dt/0.35;
 for(const w of car.spinWheels)w.rotation.x+=spin;
 for(const p of car.frontPivots)p.rotation.y=steerVis;
 if(Math.abs(car.speed)>16&&Math.abs(steerVis)>0.26&&Math.random()<dt*26){ const sd=steerVis>0?-1:1;
   const sp3=car.group.position.clone(); const rgt=V3(Math.cos(car.group.rotation.y)*sd,0,-Math.sin(car.group.rotation.y)*sd);
   sp3.addScaledVector(rgt,car.spec.w/2); sp3.addScaledVector(carForward(car),-car.spec.len/3); sp3.y=.45; spawnSparks(sp3,2,2.4); }
 if(car.tailMat)car.tailMat.emissiveIntensity=backIn?3.4:1.4;
 car._steerVis=steerVis;
 updateSuspensionKinematics(car,dt);
 car.group.position.y=0.06+Math.abs(Math.sin(performance.now()*.03))*(car._bounce||0)*0.07;
 if(Math.abs(vf)>9){ for(const pd of puddles){ if(dist2(car.group.position.x,car.group.position.z,pd.x,pd.z)<pd.r+1.2){
   if(Math.random()<dt*22){ const spp=car.group.position.clone(); spp.y=0.3; spp.x+=rand(-1,1); spp.z+=rand(-1,1); spawnSmoke(spp,0xcfe4ee,.7,1.7); } break; } } }
 // driver hands follow steering a touch
 playerPerson.shL.rotation.x=-0.95+steerVis*0.35;
 playerPerson.shR.rotation.x=-0.95-steerVis*0.35;
 // smoke already in moveCarBody? player car uses vel movement, do smoke here:
 if(car.health<45&&Math.random()<dt*(car.health<18?14:5)){
   const fp=car.group.position.clone().addScaledVector(f2,sp.len/2-0.5); fp.y=1.1;
   spawnSmoke(fp,car.health<18?0x222222:0x9a9a9a,car.health<18?2.2:1.5,car.health<18?3.4:2.2);
 }
 if(car.lightbarMats){ const ph=Math.sin(performance.now()*.02)>0;
   car.lightbarMats.redM.emissiveIntensity=ph?4:0.25; car.lightbarMats.blueM.emissiveIntensity=ph?0.25:4; }
 // headlight
 headlight.position.copy(car.group.position); headlight.position.y=1.1;
 headlight.target.position.copy(car.group.position).addScaledVector(f2,26); headlight.target.position.y=0.4;
 headlight.intensity=90;
 // engine sound handled in main loop
}

/* ============ player on foot ============ */
/* ============ skeletal player (Xbot GLB + mixer locomotion, procedural fallback) ============ */
const skel={ready:false,wrap:null,mixer:null,actions:{},cur:'',bones:{},procMeshes:[],gun:null,probe:null};
const SKEL_YOFF=0.19, SKEL_YAW=0;
const _sq=new THREE.Quaternion(), _se=new THREE.Euler();
function skelBoneAdd(bone,x,y,z){ if(!bone)return; _se.set(x,y,z); _sq.setFromEuler(_se); bone.quaternion.multiply(_sq); }
function loadXbotPlayer(){
 const loader=new GLTFLoader();
 loader.load('assets/xbot.glb',gltf=>{
  try{
   const root=gltf.scene;
   let surfMesh=null;
   root.traverse(m=>{
     if(m.isMesh&&(m.name==='Beta_Joints'||(m.material&&m.material.name&&m.material.name.indexOf('Joints')>=0)))m.visible=false;
     if(m.isSkinnedMesh){ m.castShadow=true; m.frustumCulled=false; if(m.name==='Beta_Surface')surfMesh=m; }
   });
   if(!surfMesh){ root.traverse(m=>{ if(m.isSkinnedMesh&&!surfMesh)surfMesh=m; }); }
   if(!surfMesh)return;
   surfMesh.geometry.computeBoundingBox();
   const bb=surfMesh.geometry.boundingBox;
   const hgt=Math.max(0.5,bb.max.y-bb.min.y), sc=1.78/hgt;
   root.scale.setScalar(sc);
   root.position.y=-bb.min.y*sc;
   root.traverse(m=>{ if(m.isMesh&&m.material){ const ms=Array.isArray(m.material)?m.material:[m.material];
     for(const mt of ms){ if(mt&&mt.isMeshStandardMaterial){ mt.roughness=0.85; mt.envMapIntensity=0.35; } } } });
   if(surfMesh.material&&surfMesh.material.isMeshStandardMaterial){
     const _sm=surfMesh.material;
     _sm.onBeforeCompile=sh=>{
       sh.vertexShader=sh.vertexShader
         .replace('#include <common>','#include <common>\nvarying float vBy;')
         .replace('#include <begin_vertex>','#include <begin_vertex>\nvBy=position.y;');
       sh.fragmentShader=sh.fragmentShader
         .replace('#include <common>','#include <common>\nvarying float vBy;')
         .replace('#include <map_fragment>',`#include <map_fragment>
           vec3 _bc=mix(vec3(0.030,0.040,0.065),vec3(0.46,0.050,0.028),smoothstep(0.92,1.02,vBy));
           _bc=mix(_bc,vec3(0.68,0.36,0.20),smoothstep(1.40,1.47,vBy));
           diffuseColor.rgb=_bc;`);
     };
   }
   skel.wrap=new THREE.Group(); skel.wrap.visible=false; skel.wrap.add(root); scene.add(skel.wrap);
   skel.mixer=new THREE.AnimationMixer(root);
   for(const clip of gltf.animations){
     const nm=(clip.name||'').toLowerCase();
     const act=skel.mixer.clipAction(clip); act.setLoop(THREE.LoopRepeat,Infinity);
     if(nm==='idle')skel.actions.idle=act; else if(nm==='walk')skel.actions.walk=act; else if(nm==='run')skel.actions.run=act;
   }
   if(skel.actions.idle){ skel.actions.idle.play(); skel.cur='idle'; }
   const sk=surfMesh.skeleton;
   const B=frag=>{ if(!sk)return null; const want=frag.replace(/[:_]/g,'');
     return sk.bones.find(b=>b.name.replace(/[:_]/g,'').endsWith(want))||null; };
   skel.bones={ LArm:B('LeftArm'), RArm:B('RightArm'), LFArm:B('LeftForeArm'), RFArm:B('RightForeArm'),
     Spine:B('Spine2'), Spine1:B('Spine1'), Head:B('Head'),
     LLeg:B('LeftUpLeg'), RLeg:B('RightUpLeg'), LShin:B('LeftLeg'), RShin:B('RightLeg'), RHand:B('RightHand') };
   const gun=new THREE.Group();
   const gmat=new THREE.MeshStandardMaterial({color:0x17181c,roughness:.45,metalness:.6});
   const gb=new THREE.Mesh(new THREE.BoxGeometry(.055,.11,.3),gmat); gb.position.set(0,.02,.1); gun.add(gb);
   const gg=new THREE.Mesh(new THREE.BoxGeometry(.05,.16,.07),gmat); gg.position.set(0,-.08,.02); gun.add(gg);
   gun.visible=false; if(skel.bones.RHand)skel.bones.RHand.add(gun);
   skel.gun=gun;
   playerPerson.group.traverse(m=>{ if(m.isMesh)skel.procMeshes.push(m); });
   skel.ready=true; window.__skelReady=true;
  }catch(e){ console.warn('xbot load failed',e); }
 },undefined,err=>console.warn('xbot load error',err));
}
function updateSkelPlayer(dt){
 if(!skel.ready)return;
 const P=playerPerson;
 const onFoot=!player.inCar;
 const showSkel=onFoot&&G.mode==='playing';
 skel.wrap.visible=showSkel;
 for(const m of skel.procMeshes)m.visible=!showSkel;
 if(!showSkel)return;
 skel.wrap.position.copy(P.group.position);
 skel.wrap.position.y-=SKEL_YOFF;
 skel.wrap.quaternion.copy(P.group.quaternion);
 if(SKEL_YAW)skel.wrap.rotateY(SKEL_YAW);
 let target='idle', ts=1;
 const spd=player.grounded?(player._moving||0):0;
 if(player.dead)target='idle';
 else if(!player.grounded){ target='walk'; ts=0.65; }
 else if(spd>5.4){ target='run'; ts=clamp(spd/8.6,0.8,1.5); }
 else if(spd>0.4){ target='walk'; ts=clamp(spd/4.4,0.7,1.45); }
 if(skel.actions[target]&&target!==skel.cur){
   const nxt=skel.actions[target], prv=skel.actions[skel.cur];
   nxt.reset().setEffectiveWeight(1).setEffectiveTimeScale(ts).fadeIn(0.22).play();
   if(prv&&prv!==nxt)prv.fadeOut(0.22);
   skel.cur=target;
 } else if(skel.actions[skel.cur])skel.actions[skel.cur].setEffectiveTimeScale(ts);
 skel.mixer.update(dt);
 const B=skel.bones;
 if(player.grounded&&spd>6)skelBoneAdd(B.Spine,0.16*(spd-6)/3.5,0,0);
 if(player.grounded&&(player.landT||0)>0.02){ const lk=Math.sin(clamp(player.landT,0,1)*Math.PI);
   skelBoneAdd(B.LLeg,-0.65*lk,0,0); skelBoneAdd(B.RLeg,-0.65*lk,0,0);
   skelBoneAdd(B.LShin,0.9*lk,0,0); skelBoneAdd(B.RShin,0.9*lk,0,0);
   skelBoneAdd(B.Spine,0.2*lk,0,0); }
 if(player.hurtT<0.35){ const hk=1-player.hurtT/0.35;
   skelBoneAdd(B.Spine1,-0.32*hk,0,0); skelBoneAdd(B.Head,-0.24*hk,0,0); }
 const wantGun=onFoot&&player.weapon===2&&!player.dead;
 if(skel.gun)skel.gun.visible=!!wantGun;
 if(wantGun){ skelBoneAdd(B.RArm,0,1.45,0); skelBoneAdd(B.RFArm,0,0.12,0); skelBoneAdd(B.LArm,0,-1.1,0); skelBoneAdd(B.LFArm,0,-0.55,0); }
 if(player.blocking&&!player.inCar){ skelBoneAdd(B.LArm,0,-0.65,0); skelBoneAdd(B.RArm,0,0.65,0);
   skelBoneAdd(B.LFArm,0,-1.85,0); skelBoneAdd(B.RFArm,0,1.85,0); }
 else if(player.punchT>0.02){ const pk=clamp(player.punchT,0,1), side=player.punchSide||1;
   if(side>0){ skelBoneAdd(B.RArm,0,1.5*pk,0); skelBoneAdd(B.RFArm,0,0.25*pk,0); skelBoneAdd(B.Spine,0,-0.38*pk,0); }
   else { skelBoneAdd(B.LArm,0,-1.5*pk,0); skelBoneAdd(B.LFArm,0,-0.25*pk,0); skelBoneAdd(B.Spine,0,0.38*pk,0); } }
}
loadXbotPlayer();

function tryDodge(code){
 if(inputLocked||player.inCar||!player.grounded||(player.dodgeCd||0)>0)return;
 let ix=0,iz=0; if(code==='KeyW')iz=1; else if(code==='KeyS')iz=-1; else if(code==='KeyA')ix=-1; else if(code==='KeyD')ix=1;
 const sy=cam.yaw;
 const wx=Math.sin(sy)*(-iz)+Math.cos(sy)*ix, wz=Math.cos(sy)*(-iz)-Math.sin(sy)*ix;
 const l=Math.hypot(wx,wz)||1;
 player.dodgeDir={x:wx/l,z:wz/l}; player.dodgeT=0.38; player.dodgeCd=1.1;
 AudioSys.burst(.16,650,.25,'bandpass');
}
function updatePlayerFoot(dt){
 const P=playerPerson;
 // input dir relative to camera yaw
 let ix=0,iz=0;
 if(keys.has('KeyW')||keys.has('ArrowUp'))iz+=1;
 if(keys.has('KeyS')||keys.has('ArrowDown'))iz-=1;
 if(keys.has('KeyA')||keys.has('ArrowLeft'))ix-=1;
 if(keys.has('KeyD')||keys.has('ArrowRight'))ix+=1;
 let touchMag=0;
 if(touchInput.active){ const _m=Math.hypot(touchInput.x,touchInput.y); touchMag=_m>0.14?clamp((_m-0.14)/0.86,0,1):0; ix+=touchInput.x; iz+=-touchInput.y; }
 const len=Math.hypot(ix,iz);
 const sprint=keys.has('ShiftLeft')||keys.has('ShiftRight');
 const aimingNow=aiming&&player.weapon===2;
 let speed=aimingNow?2.6:(sprint?9.2:4.8);
 if(touchInput.active&&!aimingNow) speed=2.6+touchMag*6.6; // analog stick: gentle push = walk, full tilt = sprint
 if((len>0.01||player.dodgeT>0)&&!inputLocked){
   if(len>0.01){ ix/=len; iz/=len; }
   // camera yaw: forward on screen = direction camera looks projected
   const sy=cam.yaw;
   const wx=Math.sin(sy)*(-iz)+Math.cos(sy)*ix;
   const wz=Math.cos(sy)*(-iz)-Math.sin(sy)*ix;
   // note: cam.yaw defined so that camera sits behind player; forward = -(sin,cos) of yaw offset. handled by mapping below:
   let _mx=wx,_mz=wz,_sp=speed;
   if(player.dodgeT>0){ _mx=player.dodgeDir.x; _mz=player.dodgeDir.z; _sp=12.5; }
   const targetFace=Math.atan2(_mx,_mz);
   player.facing=angleLerp(player.facing,targetFace,dt*14);
   P.group.position.x+=_mx*_sp*dt;
   P.group.position.z+=_mz*_sp*dt;
   player.phase+=dt*_sp*2.4;
   { const _ps=Math.sin(player.phase); if(player._prevPS!==undefined&&Math.sign(_ps)!==Math.sign(player._prevPS)&&player.grounded&&player.dodgeT<=0)AudioSys.step(_sp>6.2); player._prevPS=_ps; }
   player._moving=_sp;
 } else { player._moving=0; }
 // facing while aiming = camera forward
 if(aimingNow){
   const cf=V3(0,0,-1).applyQuaternion(camera.quaternion); cf.y=0; cf.normalize();
   player.facing=angleLerp(player.facing,Math.atan2(cf.x,cf.z),dt*18);
 }
 // gravity / jump
 if(!player.grounded){ player.vy-=22*dt; P.group.position.y+=player.vy*dt;
   if(P.group.position.y<=0.19){ P.group.position.y=0.19; if(player.vy<-3){ player.landT=1; AudioSys.burst(.08,300,.25); } player.vy=0; player.grounded=true; } }
 else if(keys.has('Space')&&!inputLocked){ player.vy=8.2; player.grounded=false; P.group.position.y+=0.05; }
 // water block
 if(P.group.position.x>262)P.group.position.x=262;
 resolveCollisions(P.group.position,0.45);
 // keep y base (sidewalk 0.19 handled by anim base)
 // rotation
 P.group.rotation.y=player.facing;
 // animation
 player.punchT=Math.max(0,player.punchT-dt*3.2);
 player.dodgeT=Math.max(0,(player.dodgeT||0)-dt); player.dodgeCd=Math.max(0,(player.dodgeCd||0)-dt);
 player.comboT=Math.max(0,(player.comboT||0)-dt); player.landT=Math.max(0,(player.landT||0)-dt*2.4);
 const blockingNow=aiming&&player.weapon===1&&player.grounded&&!inputLocked&&player.dodgeT<=0;
 player.blocking=blockingNow;
 const mode=aimingNow?'aim':(blockingNow?'block':(player.punchT>0?'punch':'walk'));
 const preJumpY=P.group.position.y;
 animPerson(P,{speed:inputLocked?0:(player.grounded?player._moving:0),phase:player.phase,mode,punchT:player.punchT,punchSide:player.punchSide||1,baseY:0.19,dt,land:player.grounded?(player.landT||0):0,hurtT:player.hurtT<0.35?1-player.hurtT/0.35:0,dodgeK:player.dodgeT>0?1-player.dodgeT/0.38:undefined});
 if(!player.grounded){ P.hipL.rotation.x=0.5; P.hipR.rotation.x=-0.4; P.kneeL.rotation.x=0.8; P.kneeR.rotation.x=0.4;
   P.shL.rotation.x=-0.7; if(mode!=='aim')P.shR.rotation.x=0.6; }
 if(!player.grounded)P.group.position.y=preJumpY;
}
// NOTE movement mapping verified in tuning below via camYawForward()

/* ============ camera ============ */
function camYawForward(){
 // camera is positioned at player + (sin(yaw), , cos(yaw))*dist  -> looks toward -(sin,cos)
 return {x:-Math.sin(cam.yaw),z:-Math.cos(cam.yaw)};
}
function camCollide(focus,tp){ // shrink camera boom toward focus until clear of buildings
 const r=1.0;
 const minx=Math.min(focus.x,tp.x)-r,maxx=Math.max(focus.x,tp.x)+r,minz=Math.min(focus.z,tp.z)-r,maxz=Math.max(focus.z,tp.z)+r;
 let blocked=false;
 for(const c of colliders){ if(c.maxX<minx||c.minX>maxx||c.maxZ<minz||c.minZ>maxz)continue;
   if(tp.x>c.minX-r&&tp.x<c.maxX+r&&tp.z>c.minZ-r&&tp.z<c.maxZ+r){ blocked=true; break; } }
 if(!blocked)return tp;
 let lo=0,hi=1;
 for(let it=0;it<18;it++){ const mid=(lo+hi)*0.5;
   const x=focus.x+(tp.x-focus.x)*mid, z=focus.z+(tp.z-focus.z)*mid;
   let inside=false;
   for(const c of colliders){ if(c.maxX<minx||c.minX>maxx||c.maxZ<minz||c.minZ>maxz)continue;
     if(x>c.minX-r&&x<c.maxX+r&&z>c.minZ-r&&z<c.maxZ+r){ inside=true; break; } }
   if(inside)hi=mid; else lo=mid; }
 return V3(focus.x+(tp.x-focus.x)*lo,tp.y,focus.z+(tp.z-focus.z)*lo);
}
function updateCamera(dt){
 if(G.cutscene){ updateCutscene(dt); return; }
 const pp=playerPos().clone();
 let targetPos,lookAt;
 const inCar=!!player.inCar;
 if(inCar&&camMode===3){ // hood
   const car=player.inCar; const f=carForward(car);
   targetPos=car.group.position.clone().addScaledVector(f,2.4); targetPos.y=1.55;
   lookAt=targetPos.clone().addScaledVector(f,18); lookAt.y=1.2;
   targetPos=camCollide(pp,targetPos);
   camera.position.lerp(targetPos,0.55);
   camera.lookAt(lookAt);
   return;
 }
 if(inCar&&camMode===1){ // low front tracking
   const car=player.inCar; const a=car.group.rotation.y;
   const off=V3(Math.sin(a+2.5),0,Math.cos(a+2.5));
   targetPos=car.group.position.clone().addScaledVector(off,7.5); targetPos.y=1.1;
   lookAt=car.group.position.clone(); lookAt.y=1.2;
   targetPos=camCollide(pp,targetPos);
   camera.position.lerp(targetPos,1-Math.exp(-dt*3.2)); camera.lookAt(lookAt); return;
 }
 if(inCar&&camMode===2){ // side dolly
   const car=player.inCar; const a=car.group.rotation.y;
   const side=V3(Math.cos(a),0,-Math.sin(a));
   targetPos=car.group.position.clone().addScaledVector(side,side.x>0?-9:9*side.x); // place on -x side... simplified below
   targetPos=car.group.position.clone().addScaledVector(side,-9); targetPos.y=1.6;
   lookAt=car.group.position.clone(); lookAt.y=1.1;
   targetPos=camCollide(pp,targetPos);
   camera.position.lerp(targetPos,1-Math.exp(-dt*2.6)); camera.lookAt(lookAt); return;
 }
 // chase / orbit cam
 let desiredYaw;
 if(inCar){
   const carYaw=player.inCar.group.rotation.y;
   // yaw such that camera behind car: cam pos offset (sinYaw,cosYaw) should be -forward => yaw = carYaw+PI
   desiredYaw=carYaw+Math.PI+cam.offsetYaw;
   cam.yaw=angleLerp(cam.yaw,desiredYaw,1-Math.exp(-dt*(dragging?10:2.2)));
   if(!dragging)cam.offsetYaw*=Math.exp(-dt*1.2);
 } else {
   if(dragging) cam.offsetYaw=0;
   desiredYaw=cam.yaw;
 }
 const dist=aiming&&player.weapon===2&&!inCar?2.6:cam.dist;
 const focusY=inCar?1.5:1.6;
 const cx=pp.x+Math.sin(cam.yaw)*Math.cos(cam.pitch)*dist;
 const cz=pp.z+Math.cos(cam.yaw)*Math.cos(cam.pitch)*dist;
 const cy=pp.y+focusY+Math.sin(cam.pitch)*dist;
 targetPos=V3(cx,Math.max(cy,0.7),cz);
 // building avoidance: shrink boom toward focus until clear
 targetPos=camCollide(pp,targetPos);
 targetPos.y=Math.max(targetPos.y,0.7);
 const lerpK=inCar?1-Math.exp(-dt*7):1-Math.exp(-dt*14);
 camera.position.lerp(targetPos,lerpK);
 lookAt=pp.clone(); lookAt.y+=focusY;
 if(inCar&&player.inCar){ const _ld=player.inCar.vel.clone().multiplyScalar(0.09); _ld.y=0;
   const _ll=_ld.length(); if(_ll>3)_ld.multiplyScalar(3/_ll); lookAt.add(_ld); }
 if(aiming&&player.weapon===2&&!inCar){ const cf=V3(0,0,-1).applyQuaternion(camera.quaternion); lookAt.addScaledVector(cf,10); }
 // slight shoulder offset when aiming
 if(aiming&&player.weapon===2&&!inCar){
   const right=V3(Math.cos(cam.yaw),0,-Math.sin(cam.yaw));
   lookAt.addScaledVector(right,-0.55);
 }
 camera.lookAt(lookAt);
 // FOV kick at speed
 const targetFov=inCar?62+clamp(Math.abs(carSpeedF(player.inCar))*0.35,0,10):62;
 if(Math.abs(camera.fov-targetFov)>0.1){ camera.fov=lerp(camera.fov,targetFov,dt*3); camera.updateProjectionMatrix(); }
}

/* ============ peds update ============ */
function updatePeds(dt){
 for(const ped of peds){
   const P=ped.person; const gp=P.group.position;
   ped.hitCd=Math.max(0,(ped.hitCd||0)-dt);
   if(ped.state==='dead'){
     ped.timer+=dt;
     animPerson(P,{mode:'dead',dt,speed:0});
     if(ped.timer>4&&ped.health>0){ ped.state='walk'; ped.timer=0; P.group.rotation.x=0; P.group.position.y=0.19; }
     else if(ped.timer>9){ // respawn elsewhere
       ped.health=100; ped.state='walk'; ped.timer=0; P.group.rotation.x=0;
       ped.node=nearestNode(rand(-180,180),rand(-180,180)); ped.target=pick(nodeNeighbors(ped.node));
       gp.set(ped.node.x,0.19,ped.node.z);
     }
     continue;
   }
   // flee?
   let targetPos=null, spd=ped.speed, moveSpd=spd;
   const pp=playerPos();
   const distToPlayer=dist2(gp.x,gp.z,pp.x,pp.z);
   const playerSpeed=player.inCar?Math.abs(carSpeedF(player.inCar)):(player._moving||0);
   const threat=(playerSpeed>6&&distToPlayer<10)||ped.state==='flee';
   if(ped.state==='flee'){
     ped.timer-=dt; spd=4.6;
     const away=Math.atan2(gp.x-pp.x,gp.z-pp.z);
     targetPos={x:gp.x+Math.sin(away)*10,z:gp.z+Math.cos(away)*10};
     if(ped.timer<=0){ ped.state='walk'; ped.node=nearestNode(gp.x,gp.z); ped.target=pick(nodeNeighbors(ped.node)); }
   } else if(playerSpeed>7&&distToPlayer<9){ ped.state='flee'; ped.timer=2.2; }
   else if(ped.state==='gather'){
     ped.shuffleT-=dt; if(ped.shuffleT<=0){ ped.shuffleT=rand(3,9); ped.gatherA+=rand(-1,1); }
     const gx=ped.anchor.x+Math.cos(ped.gatherA)*ped.gatherR, gz=ped.anchor.z+Math.sin(ped.gatherA)*ped.gatherR;
     targetPos={x:gx,z:gz}; spd=ped.speed*0.75;
     if(dist2(gp.x,gp.z,gx,gz)<0.7){ moveSpd=0; const fa=Math.atan2(ped.anchor.x-gp.x,ped.anchor.z-gp.z); P.group.rotation.y=angleLerp(P.group.rotation.y,fa,dt*2.5); }
   }
   else {
     if(!ped.target)ped.target=pick(nodeNeighbors(ped.node));
     targetPos=ped.target;
     if(dist2(gp.x,gp.z,targetPos.x,targetPos.z)<1.2){
       ped.prev=ped.node; ped.node=ped.target;
       const opts=nodeNeighbors(ped.node).filter(n=>!ped.prev||n.x!==ped.prev.x||n.z!==ped.prev.z);
       ped.target=pick(opts.length?opts:nodeNeighbors(ped.node));
       targetPos=ped.target;
     }
   }
   if(targetPos){
     const dx=targetPos.x-gp.x,dz=targetPos.z-gp.z,d=Math.hypot(dx,dz);
     if(d>0.05){ const ang=Math.atan2(dx,dz);
       P.group.rotation.y=angleLerp(P.group.rotation.y,ang,dt*8);
       gp.x+=Math.sin(ang)*spd*dt; gp.z+=Math.cos(ang)*spd*dt;
       ped.phase+=dt*spd*2.5;
     }
   }
   resolveCollisions(gp,0.42);
   if(gp.x>250)gp.x=250;
   const _effSpd=(ped.state==='gather'&&moveSpd===0)?0:spd;
   animPerson(P,{speed:_effSpd,phase:ped.phase,mode:_effSpd>3?'flee':'walk',baseY:0.19});
   if(ped.state==='gather'&&_effSpd===0){ const gt=performance.now()*0.002+ped.phase*3;
     if(Math.sin(gt)>0.35){ P.shR.rotation.x=-0.75+Math.sin(gt*1.7)*0.3; P.elR.rotation.x=-0.8; }
     if(Math.sin(gt*0.6+2)>0.6){ P.shL.rotation.x=-0.5+Math.sin(gt)*0.2; P.elL.rotation.x=-0.9; } }
 }
}

/* ============ pickups / fx update ============ */
function updatePickupsFx(dt){
 const pp=playerPos();
 for(const pk of pickups){
   if(pk.respawn>0){ pk.respawn-=dt; if(pk.respawn<=0)pk.group.visible=true; continue; }
   pk.group.rotation.y+=dt*1.8;
   pk.group.position.y=Math.sin(performance.now()*.003+pk.phase)*0.18;
   const d=dist2(pp.x,pp.z,pk.x,pk.z);
   const inVeh=!!player.inCar;
   if(d<(inVeh?3:1.7)){
     if(pk.kind==='cash'){ G.money+=50; AudioSys.cash(); toast(' +$50',1300); }
     else { player.health=Math.min(100,player.health+45); AudioSys.cash(); toast('+ + Health',1300); }
     pk.respawn=25; pk.group.visible=false;
   }
 }
 // garage repair / hospital heal
 if(player.inCar){
   const c=player.inCar;
   if(dist2(c.group.position.x,c.group.position.z,GARAGE.x,GARAGE.z)<8&&Math.abs(carSpeedF(c))<2&&!c.dead){
     if(c.health<100){ c.health=Math.min(100,c.health+dt*30); if(Math.random()<dt*6)spawnSmoke(c.group.position.clone().setY(1.2),0xffd76a,.7,2); }
   }
 }
 if(!player.inCar&&dist2(pp.x,pp.z,-40,-40)<8){ player.health=Math.min(100,player.health+dt*25); }
 // smoke pool
 for(const p of smokePool){ if(p.life<=0)continue; p.life-=dt;
   p.s.position.addScaledVector(p.vel,dt);
   const k=1-p.life/p.max;
   const sc=p.scale*(0.5+k*1.8); p.s.scale.set(sc,sc,1);
   p.s.material.opacity=0.5*(1-k);
   if(p.life<=0)p.s.material.opacity=0;
 }
 // sparks (gravity + ground bounce)
 updateSkids(); updateScuffs(dt);
 for(const d of debrisPool){ if(d.life<=0)continue; d.life-=dt;
   if(d.life<=0){ d.m.visible=false; continue; }
   d.vel.y-=14*dt; d.m.position.addScaledVector(d.vel,dt);
   if(d.m.position.y<0.08){ d.m.position.y=0.08; d.vel.y*=-0.35; d.vel.x*=0.7; d.vel.z*=0.7; }
   d.m.rotation.x+=d.rv.x*dt; d.m.rotation.y+=d.rv.y*dt; d.m.rotation.z+=d.rv.z*dt; }
 for(const p of sparkPool){ if(p.life<=0)continue; p.life-=dt; p.vel.y-=9*dt;
   p.s.position.addScaledVector(p.vel,dt);
   if(p.s.position.y<0.08){ p.s.position.y=0.08; p.vel.y*=-0.35; p.vel.x*=0.7; p.vel.z*=0.7; }
   p.s.material.opacity=Math.max(0,p.life/p.max); if(p.life<=0)p.s.material.opacity=0; }
 // tracers + muzzle
 for(const t of tracers){ if(t.t>0){ t.t-=dt; t.line.material.opacity=Math.max(0,t.t/0.07)*0.9; } }
 muzzleLight.intensity*=Math.exp(-dt*30);
 muzzleSprite.material.opacity*=Math.exp(-dt*26);
 // water anim
 if(worldGroup&&worldGroup.userData.waterTex){ worldGroup.userData.waterTex.offset.y+=dt*0.03; worldGroup.userData.waterTex.offset.x+=dt*0.008; }
 for(const pc of palmCrowns){ pc.g.rotation.z=Math.sin(G.gameTime*0.9+pc.ph)*0.035; pc.g.rotation.x=Math.cos(G.gameTime*0.7+pc.ph)*0.028; }
 for(const cs of cloudSprites){ cs.position.x+=dt*1.1; if(cs.position.x>560)cs.position.x=-560; }
 // lighthouse beam sweep
 if(worldGroup&&worldGroup.userData.pier){ const lh=worldGroup.userData.pier.userData.lighthouse;
   if(lh)lh.rotation.y=performance.now()*.00012; }
}

/* ============ wanted decay / bust ============ */
function updateWanted(dt){
 if(player.dead)return;
 if(G.heat>0){
   const nd=nearestPoliceDist();
   let decay=0.015;
   if(nd>60)decay=0.3; else if(nd>38)decay=0.14; else if(nd>26)decay=0.05;
   if(player.inCar&&Math.abs(carSpeedF(player.inCar))>18&&nd>50)decay=0.38;
   if(heli&&heli.active&&!heli.leaving)decay*=0.55; // eyes in the sky slow your escape
   G.heat=Math.max(0,G.heat-decay*dt);
   if(G.heat===0){ toast('✓ You lost the heat',1600); }
 }
 // bust meter
 const pp=playerPos(); const nd=nearestPoliceDist();
 const speedNow=player.inCar?Math.abs(carSpeedF(player.inCar)):(player._moving||0);
 if(G.heat>0.2&&nd<6.2&&speedNow<2.2&&!inputLocked){ player.bust+=dt/2.4; }
 else player.bust=Math.max(0,player.bust-dt*0.5);
 if(player.bust>=1){ player.bust=0; onPlayerDown('BUSTED','The Leonida PD finally caught you. Bail: $200'); G.money=Math.max(0,G.money-50); }
}

/* ============ HUD update ============ */
const mm=$('minimap').getContext('2d');
function drawMinimap(){
 const W=190,H=190,cx=W/2,cy=H/2,scale=0.62;
 const pp=playerPos();
 mm.clearRect(0,0,W,H);
 mm.fillStyle='#27313a'; mm.fillRect(0,0,W,H);
 const mx=x=>(x-pp.x)*scale+cx, mz=z=>(z-pp.z)*scale+cy;
 // water east
 mm.fillStyle='#175d7d'; mm.fillRect(mx(232),0,W,mz(300)-mz(-300));
 // sand strip
 mm.fillStyle='#8a7a55'; mm.fillRect(mx(218),0,mx(232)-mx(218),H);
 // roads
 mm.strokeStyle='#454e58'; mm.lineWidth=11*scale;
 for(const rx of RXC){ mm.beginPath(); mm.moveTo(mx(rx),mz(-225)); mm.lineTo(mx(rx),mz(225)); mm.stroke(); }
 mm.beginPath();
 for(const rz of RZ){ mm.moveTo(mx(-225),mz(rz)); mm.lineTo(mx(225),mz(rz)); }
 mm.strokeStyle='#3d454f'; mm.stroke();
 // blocks hint (parks green)
 mm.fillStyle='rgba(60,110,60,.55)';
 for(const [bx,bz] of [[36,36],[36,36]]){}
 // garage blip green; hospital red cross dot
 function blip(x,z,color,r=5,shape='circle'){
   const X=mx(x),Y=mz(z); if(X<-10||X>W+10||Y<-10||Y>H+10)return;
   mm.fillStyle=color;
   if(shape==='diamond'){ mm.save(); mm.translate(X,Y); mm.rotate(Math.PI/4); mm.fillRect(-r*.7,-r*.7,r*1.4,r*1.4); mm.restore(); }
   else { mm.beginPath(); mm.arc(X,Y,r,0,7); mm.fill(); }
 }
 blip(GARAGE.x,GARAGE.z,'#3fae4d',6);
 blip(-40,-40,'#ff5252',5);
 // pickups cash dots (visible ones near)
 for(const pk of pickups){ if(pk.respawn<=0&&pk.kind==='cash') blip(pk.x,pk.z,'#7ee787',3); }
 // mission target
 const mis=G.mission;
 if(mis){ const step=mis.steps[G.stepIndex]; const tp=stepTargetPos(step);
   if(tp)blip(tp.x,tp.z,'#ffd23e',7,'diamond'); }
 if(missionState.rivals)for(const c of missionState.rivals){ if(!c.dead)blip(c.group.position.x,c.group.position.z,'#ff3b30',6); }
 // police flashing
 const flash=Math.sin(performance.now()*.012)>0;
 for(const c of policeCars)blip(c.group.position.x,c.group.position.z,flash?'#ff3b30':'#3b82f6',6);
 // player personal marker handled by arrow
 // player arrow (north up; world +Z = down on map)
 mm.save(); mm.translate(cx,cy);
 const a=player.inCar?player.inCar.group.rotation.y:player.facing;
 mm.rotate(Math.PI-a);
 mm.fillStyle='#ffffff'; mm.strokeStyle='#000'; mm.lineWidth=1.5;
 mm.beginPath(); mm.moveTo(0,-10); mm.lineTo(6,8); mm.lineTo(0,4); mm.lineTo(-6,8); mm.closePath(); mm.fill(); mm.stroke();
 mm.restore();
}
let hudLast={};
function updateHUD(){
 // stars
 const stars=Math.ceil(G.heat);
 const starEls=document.querySelectorAll('#stars .star');
 starEls.forEach((s,i)=>s.classList.toggle('on',i<stars));
 const moneyStr=fmtMoney(G.money);
 if(hudLast.money!==moneyStr){ $('money').textContent=moneyStr; hudLast.money=moneyStr; }
 // health
 $('healthBar').style.width=clamp(player.health,0,100)+'%';
 $('healthBar').classList.toggle('low',player.health<30);
 // weapon
 $('weaponName').textContent=player.inCar?'—':(player.weapon===2?'PISTOL':'FISTS');
 $('ammo').textContent=!player.inCar&&player.weapon===2?(player.reloading>0?'···':player.ammo+' / ∞'):'';
 $('crosshair').classList.toggle('hidden',player.inCar||player.weapon!==2||player.dead);
 // speedo
 if(player.inCar){ $('speedo').classList.remove('hidden');
   $('speedNum').textContent=Math.round(Math.abs(carSpeedF(player.inCar))*2.237);
   $('carName').textContent=player.inCar.label;
   $('carHealthBar').style.width=clamp(player.inCar.health,0,100)+'%';
   $('carHealthBar').style.background=player.inCar.health<30?'#ff5252':'';
 } else $('speedo').classList.add('hidden');
 // bust
 $('bustWrap').classList.toggle('hidden',player.bust<=0.02);
 if(player.bust>0.02)$('bustBar').style.width=(player.bust*100)+'%';
 // clock
 const hh=Math.floor(G.time/60)%24, mn=Math.floor(G.time%60);
 $('clock').innerHTML=`${String(hh).padStart(2,'0')}:${String(mn).padStart(2,'0')} <span>• LEONIDA</span>`;
 // hint
 let hint='';
 if(!inputLocked&&!player.dead){
   if(player.inCar){ const c=player.inCar;
     if(c.dead)hint='<b>F</b> Get out — this ride is wrecked';
     else if(dist2(c.group.position.x,c.group.position.z,GARAGE.x,GARAGE.z)<8)hint=' Parking in Dom\'s garage repairs your car';
     else hint='<b>SPACE</b> Handbrake &nbsp;•&nbsp; <b>F</b> Exit &nbsp;•&nbsp; <b>C</b> Cinematic cam';
   } else {
     const c=nearestCar(4);
     if(c)hint=`<b>F</b> ${c.isTraffic?'Steal the '+c.label:'Drive the '+c.label}`;
     else if(!player.inCar&&player.weapon===1)hint='<b>WASD</b> Move • <b>SHIFT</b> Sprint • <b>CLICK</b> Punch • <b>2</b> Pistol';
     else hint='<b>RMB</b> Aim • <b>CLICK</b> Shoot • <b>R</b> Reload';
     if(dist2(playerPos().x,playerPos().z,38,44)<9)hint=' Dom\'s Garage — repairs &amp; missions [M]';
   }
 }
 if(hudLast.hint!==hint){ $('hint').innerHTML=hint; hudLast.hint=hint; }
 // touch buttons relabel by context (GAS/BRAKE pedals while driving)
 { const _ic=!!player.inCar;
   $('btnAtk').textContent=_ic?'GAS':'HIT';
   $('btnJump').textContent=_ic?'BRAKE':'JUMP';
   $('btnAct').textContent=_ic?'EXIT':'CAR';
   $('btnAim').classList.toggle('hidden',_ic);
   $('btnKit').classList.toggle('hidden',!_ic); }
 drawMinimap();
}

/* ============ menus ============ */
function togglePause(force){
 const p=$('pauseOverlay');
 const show=force!==undefined?force:p.classList.contains('hidden');
 p.classList.toggle('hidden',!show);
 G.paused=show; inputLocked=show||$('missionMenu').classList.contains('hidden')===false;
 if(!show&&$('missionMenu').classList.contains('hidden')&&$('helpOverlay').classList.contains('hidden'))inputLocked=false;
 $('pauseInfo').textContent=`${fmtMoney(G.money)} • ★${Math.ceil(G.heat)} • ${G.completed.size}/${MISSIONS.length} missions done`;
}
function toggleMissionMenu(force){
 const m=$('missionMenu');
 const show=force!==undefined?force:m.classList.contains('hidden');
 if(show){ buildMissionList(); inputLocked=true; }
 m.classList.toggle('hidden',!show);
 if(!show)inputLocked=false;
}
function buildMissionList(){
 const list=$('missionList'); list.innerHTML='';
 MISSIONS.forEach((ms,i)=>{
   const card=document.createElement('div'); card.className='missionCard';
   const done=G.completed.has(i);
   card.innerHTML=`<div><div class="mName">${i+1}. ${ms.name} ${done?'<span class="mDone">✓ DONE</span>':''}</div><div class="mDesc">${ms.desc}</div></div><div class="mReward">$${ms.reward}</div>`;
   card.onclick=()=>{ toggleMissionMenu(false); if(player.inCar&&Math.abs(carSpeedF(player.inCar))>2)forceExitCar(true);
     // clear wanted when starting from menu for fairness on replays? keep heat for THE HEAT handled by setup
     startMission(i); };
   list.appendChild(card);
 });
}
function toggleHelp(force){
 const h=$('helpOverlay');
 const show=force!==undefined?force:h.classList.contains('hidden');
 h.classList.toggle('hidden',!show);
 if(show)inputLocked=true; else if(!$('missionMenu').classList.contains('hidden')===false){}
 if(!show&&$('missionMenu').classList.contains('hidden')&&$('pauseOverlay').classList.contains('hidden'))inputLocked=false;
}
$('resumeBtn').onclick=()=>togglePause(false);
$('restartMissionBtn').onclick=()=>{ togglePause(false); if(player.inCar)forceExitCar(true); restartCurrentMission(); };
$('missionsBtn2').onclick=()=>{ togglePause(false); toggleMissionMenu(true); };
$('newGameBtn').onclick=()=>{ localStorage.removeItem('neon-leonida-save'); location.reload(); };
$('closeMissionsBtn').onclick=()=>toggleMissionMenu(false);
$('closeHelpBtn').onclick=()=>toggleHelp(false);

/* ============ touch controls ============ */
if('ontouchstart' in window){ $('touchUI').classList.remove('hidden'); }
(function(){
 const base=$('joyBase'), nub=$('joyNub'); let joyId=null, mouseJoy=false;
 function setJoy(t){
   const r=base.getBoundingClientRect(); const cx=r.left+r.width/2, cy=r.top+r.height/2;
   let dx=t.clientX-cx, dy=t.clientY-cy; const max=40, m=Math.hypot(dx,dy);
   if(m>max){ dx*=max/m; dy*=max/m; }
   nub.style.left=(40+dx)+'px'; nub.style.top=(40+dy)+'px';
   touchInput.active=true; touchInput.x=dx/max; touchInput.y=dy/max;
   touchInput.mag=clamp(Math.hypot(dx,dy)/max,0,1);
   touchInput.gas=dy<-20; touchInput.brake=dy>28;
 }
 function endJoy(){ joyId=null; touchInput.active=false; touchInput.x=touchInput.y=touchInput.mag=0;
   touchInput.gas=false; touchInput.brake=false; nub.style.left='40px'; nub.style.top='40px'; }
 base.addEventListener('touchstart',e=>{ e.preventDefault();
   for(const t of e.changedTouches){ if(joyId===null){ joyId=t.identifier; setJoy(t); } } },{passive:false});
 addEventListener('touchmove',e=>{ if(joyId===null)return;
   for(const t of e.changedTouches){ if(t.identifier===joyId){ setJoy(t); e.preventDefault(); } } },{passive:false});
 const _joyEnd=e=>{ for(const t of e.changedTouches){ if(t.identifier===joyId)endJoy(); } };
 addEventListener('touchend',_joyEnd); addEventListener('touchcancel',_joyEnd);
 // mouse fallback so the stick also works with a mouse (hybrid devices / testing)
 base.addEventListener('mousedown',e=>{ mouseJoy=true; setJoy(e); e.preventDefault(); });
 addEventListener('mousemove',e=>{ if(mouseJoy)setJoy(e); });
 addEventListener('mouseup',()=>{ if(mouseJoy){ mouseJoy=false; endJoy(); } });
 const bindBtn=(id,down,up)=>{ const b=$(id); if(!b)return;
   b.addEventListener('touchstart',e=>{ e.preventDefault(); down(); },{passive:false});
   b.addEventListener('touchend',e=>{ e.preventDefault(); if(up)up(); },{passive:false});
   b.addEventListener('touchcancel',()=>{ if(up)up(); });
   b.addEventListener('mousedown',e=>{ e.preventDefault(); down(); });
   b.addEventListener('mouseup',()=>{ if(up)up(); }); };
 bindBtn('btnAct',()=>tryEnterExitCar());
 bindBtn('btnAtk',()=>{ if(player.inCar){ touchInput.gas=true; } else doAttack(); },()=>{ touchInput.gas=false; });
 bindBtn('btnJump',()=>{ if(player.inCar){ touchInput.brake=true; } else keys.add('Space'); },()=>{ touchInput.brake=false; keys.delete('Space'); });
 bindBtn('btnAim',()=>{ if(!player.inCar){ if(player.weapon!==2)setWeapon(2); aiming=true; } },()=>{ aiming=false; });
 bindBtn('btnKit',()=>tryKitbash());
})();

/* ============ build world & populate ============ */
const worldGroup=buildCity();
spawnTraffic(22);
spawnParked();
// player's starter car at garage
const starterCar=createCar('sports',0xc23b3b,34,30,Math.PI/2);
// Dom NPC standing at garage (static idle, waves arms via idle anim)
const domPerson=makePerson({shirt:0x22242a,pants:0x1a1a1e,shoes:0xf0ead8});
domPerson.group.position.set(40,0.19,40); domPerson.group.rotation.y=Math.atan2(30-40,30-40);
scene.add(domPerson.group);
spawnPeds(78);
scatterPickups();
beacon.visible=false;

/* title attract camera + intro */
let titleT=0;
function updateTitleCamera(dt){
 titleT+=dt;
 const t=titleT*0.05;
 const r=150;
 const tx=Math.sin(t)*r, tz=Math.cos(t)*r;
 camera.position.set(tx,42+Math.sin(titleT*0.13)*10,tz);
 camera.lookAt(0,14,0);
}
function startGame(continueSave){
 AudioSys.init();
 if(AudioSys.ctx&&AudioSys.ctx.state==='suspended')AudioSys.ctx.resume();
 $('titleScreen').classList.add('hidden');
 $('hud').classList.remove('hidden');
 G.mode='playing'; G.started=true;
 setWeapon(1);
 if(continueSave&&hasSave){
   const idx=Math.min(G.unlocked,MISSIONS.length-1);
   if(G.freeRoam){ inputLocked=false; $('missionName').textContent='FREE ROAM';
     $('objectiveText').textContent='Explore Leonida — press M for missions'; $('objectiveDist').textContent=''; }
   else startMission(idx);
 } else {
   G.money=500; G.completed.clear(); G.unlocked=0; G.freeRoam=false;
   startMission(0);
 }
 cam.yaw=player.facing+Math.PI; cam.pitch=0.28; cam.dist=inCarCamDist();
 toast(' Welcome to Leonida — follow the yellow beacon',3500);
}
function inCarCamDist(){ return player.inCar?9:7.5; }
$('startBtn').onclick=()=>startGame(false);
$('continueBtn').onclick=()=>startGame(true);

/* ============ main loop ============ */
const clock=new THREE.Clock();
let fpsAcc=0,fpsN=0,fpsT=0;
function animate(){
 requestAnimationFrame(animate);
 const rawDt=clock.getDelta();
 if(slowmoT>0){ slowmoT-=rawDt; if(slowmoT<=0)setLetterbox(!!G.cutscene); }
 timeScale=lerp(timeScale,slowmoT>0?slowmoScale:1,Math.min(1,rawDt*9));
 { const _sm=slowmoT>0; if(_sm!==(animate._sm||false)){ animate._sm=_sm; document.body.classList.toggle('slowmo',_sm); } }
 const dt=Math.min(rawDt,0.05)*timeScale;
 const tNow=performance.now();
 // sun shadow follows player
 const fp=playerPos();
 sun.position.copy(fp).addScaledVector(sunDirV,160);
 sun.target.position.copy(fp);
 sun.target.updateMatrixWorld();
 // sky sun dir uniform update
 skyMat.uniforms.sunDir.value.copy(sunDirV);
 if(G.mode==='title'){ updateTitleCamera(dt); composer.render(); return; }
 if(G.paused||inputLocked&&G.cutscene){ /* still render & cutscene cam */ }
 const playing=!G.paused&&!$('missionMenu').classList.contains('hidden')&&!$('helpOverlay').classList.contains('hidden')&&!player.dead;
 const simActive=G.mode==='playing'&&!G.paused&&$('missionMenu').classList.contains('hidden')&&$('helpOverlay').classList.contains('hidden');
 if(simActive){
   G.gameTime+=dt;
   G.time+=dt*0.5; // game minutes: 1 min per 2 sec
   // timers
   player.punchCd=Math.max(0,player.punchCd-dt);
   player.shootCd=Math.max(0,player.shootCd-dt);
   if(player.reloading>0){ player.reloading-=dt; if(player.reloading<=0){ player.ammo=player.magSize; AudioSys.tone(700,.08,.15,'square,'); } }
   player.hurtT+=dt;
   if(player.hurtT>6&&player.health>0&&player.health<100)player.health=Math.min(100,player.health+dt*3.5);
   // touch driving gas/brake from joystick
   if(player.inCar){ if(!inputLocked)updateDriving(dt); }
   else { updatePlayerFoot(dt); }
   updateSkelPlayer(dt);
   // AIm traffic only when playing (also move during cutscene for life, but freeze player input above)
   for(const car of allCars){ if(car===player.inCar)continue;
     if(car.isPoliceAI)updatePoliceAI(car,dt);
     else if(car.isTraffic&&!car.dead)updateTrafficAI(car,dt);
     else if(!car.dead&&car.speed!==0){ car.speed=approach(car.speed,0,10*dt); moveCarBody(car,dt); }
     // police/target flagged cars driven by traffic flag above
     if(car.targetFlag&&!car.dead&&(car.isTraffic)){} // handled
   }
   // rival cars: ensure they use traffic AI even though traffic flag set in setup
   updatePeds(dt);
   updatePickupsFx(dt);
   carCollisions(dt);
   syncPolice();
   updateHeli(dt);
   updateWanted(dt);
   if(!G.cutscene)updateMission(dt);
   // Dom idle wave occasionally
   animPerson(domPerson,{speed:0,phase:0,mode:'idle'});
   domPerson.shR.rotation.x=-2.7+Math.sin(tNow*0.006)*0.5; // wave override small periods
   if(Math.sin(tNow*0.0004)<-0.8)domPerson.shR.rotation.x=-0.2;
   // weapon visibility
   gun.visible=player.weapon===2&&!player.inCar?true:(player.weapon===2&&player.inCar?false:gun.visible);
   if(player.inCar)gun.visible=false; else gun.visible=(player.weapon===2);
   // camera offsetYaw decay handled in updateCamera
   // engine/siren audio
   const sirenNear=nearestPoliceDist()<85&&G.heat>0;
   AudioSys.updateEngine(player.inCar?carSpeedF(player.inCar):0,!!player.inCar,keys.has('Space')&&!!player.inCar,sirenNear,player.inCar?({sports:1.3,muscle:1.15,police:1.05,suv:.9,truck:.72}[player.inCar.kind]||1):1);
   AudioSys.screech(player.inCar?clamp((player.inCar._slip||0)*1.2,0,1):0);
 } else {
   AudioSys.updateEngine(0,false,false,false);
 }
 updateCamera(dt);
 const _fovT=player.inCar?62+clamp(Math.abs(carSpeedF(player.inCar))/49,0,1)*11:62;
 if(Math.abs(camera.fov-_fovT)>0.05){ camera.fov=lerp(camera.fov,_fovT,Math.min(1,rawDt*3)); camera.updateProjectionMatrix(); }
 if(simActive)updateHUD();
 // camera shake
 if(shakeAmt>0.001){ camera.position.x+=rand(-shakeAmt,shakeAmt)*0.35; camera.position.y+=rand(-shakeAmt,shakeAmt)*0.25;
   shakeAmt*=Math.exp(-dt*7); }
 // perf guard: drop bloom if struggling
 fpsAcc+=rawDt; fpsN++; fpsT+=rawDt;
 if(fpsT>4){ const fps=fpsN/Math.max(fpsAcc,0.001);
   if(fps<26&&bloom.strength>0.05){ bloom.strength=0.05; renderer.setPixelRatio(1); composer.setPixelRatio(1); renderer.setSize(innerWidth,innerHeight); composer.setSize(innerWidth,innerHeight); }
   fpsAcc=0;fpsN=0;fpsT=0; }
 composer.render();
}
addEventListener('resize',()=>{
 camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
 renderer.setSize(innerWidth,innerHeight); composer.setSize(innerWidth,innerHeight);
});
window.addEventListener('error',e=>{ const b=$('errBox'); b.classList.remove('hidden');
 b.textContent='⚠ Something hit a snag: '+(e.message||'error')+' — try refreshing.'; });

// modding / console handle: NEON_LEONIDA.startMission(3), .player, .G, .allCars ...
window.NEON_LEONIDA={G,player,playerPerson,allCars,peds,policeCars,missions:MISSIONS,startMission,addHeat,tryEnterExitCar,damageCar,cam,tryKitbash,applyKit,triggerSlowMo,spawnSparks,syncPolice,updatePoliceAI,updateWanted,getHeli:()=>heli,updateHeli,animPerson,crashRig,spawnDebris,camCollide,spawnSkid,skidGeo,getSkel:()=>skel,updateSkelPlayer};

// initial camera for title
camera.position.set(120,50,140);
animate();
