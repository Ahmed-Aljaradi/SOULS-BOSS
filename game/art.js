import { activeBossCut, FLOOR, HEIGHT, WIDTH, moves } from './combat.js';
import { clamp, rng } from './learning.js';
import { poseSheets } from './poses.js';
import { actionPoses } from './action-poses.js';
import { FireArt, paintPlatforms } from './arena-art.js';

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const canvas = (width, height) => Object.assign(document.createElement('canvas'), {width, height});
const ink = (ctx, x, y, w, h, color) => { ctx.fillStyle=color; ctx.fillRect(x,y,w,h); };
const image = source => Object.assign(new Image(), {src:source});

export const graphicsPresets = Object.freeze({
  low: {scale:.58, particles:112, density:.35, dust:12, fog:0, glow:false, trails:0, fire:.50, smoke:0},
  medium: {scale:.75, particles:256, density:.60, dust:28, fog:1, glow:true, trails:1, fire:.68, smoke:1},
  high: {scale:.90, particles:512, density:.82, dust:48, fog:2, glow:true, trails:2, fire:.84, smoke:2},
  ultra: {scale:1, particles:960, density:1, dust:64, fog:2, glow:true, trails:2, fire:1, smoke:3}
});

const particleStyles = {
  jump:['#a4bfd4',9],doubleJump:['#a7cfe3',17],land:['#aea0a7',15],dash:['#81b5db',14],
  bossHit:['#f3c483',20],playerHit:['#db516e',17],parry:['#ffd394',57],deflect:['#a8cde1',15],
  critical:['#fff0ac',64],postureBreak:['#ecb058',39],phase:['#da526a',47],shock:['#c18577',33],
  fireTell:['#ed8854',18],fireCast:['#ff9a56',18],fireImpact:['#ffc065',42],
  drop:['#c8afaa',9],heal:['#ead08c',22],victory:['#e9b574',82],defeat:['#d06375',31]
};
const burstTypes = new Set(['swing','bossSwing','shock','parry','deflect','postureBreak','critical','phase','fireImpact','victory','defeat']);
const restingPlayer = {x:715,y:0,vx:0,grounded:true,facing:1};
const restingBoss = {x:1062,y:0,facing:-1,phase:1};

function halo(width,height,color) {
  const bitmap = canvas(width,height);
  const ctx = bitmap.getContext('2d');
  ctx.scale(1,height/width);
  const radius = width/2;
  const g = ctx.createRadialGradient(radius,radius,0,radius,radius,radius);
  g.addColorStop(0,color);
  g.addColorStop(.42,color);
  g.addColorStop(1,'transparent');
  ink(ctx,0,0,width,width,g);
  return bitmap;
}

function vignette() {
  const layer = canvas(WIDTH,HEIGHT);
  const ctx = layer.getContext('2d');
  const shade = ctx.createRadialGradient(765,455,340,765,455,835);
  shade.addColorStop(0,'#08091200');
  shade.addColorStop(.74,'#08091212');
  shade.addColorStop(1,'#02030cba');
  ink(ctx,0,0,WIDTH,HEIGHT,shade);
  const floorFade = ctx.createLinearGradient(0,730,0,HEIGHT);
  floorFade.addColorStop(0,'transparent');
  floorFade.addColorStop(1,'#0b0712bb');
  ink(ctx,0,730,WIDTH,170,floorFade);
  return layer;
}

function stroke(ctx,points,color,weight) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i=1;i<points.length;i++) ctx.lineTo(...points[i]);
  ctx.strokeStyle=color;
  ctx.lineWidth=weight;
  ctx.stroke();
}

const select = (frames, progress) => frames[Math.min(frames.length-1,Math.floor(clamp(progress,0,1)*frames.length))];
const idle = (time, frames) => frames[Math.round((1-Math.cos(time*2.5))*(frames.length-1)/2)];
const playerRun = [16,17,18,19,20,21,22,23];
const bossWalk = [16,17,18,19,20,21,22,23];

function playerFrame(e,time,stride,ending) {
  if (ending?.kind==='defeat') return select([14,29,7,15],ending.elapsed/.64);
  if (ending?.kind==='victory') return select([12,13,27],ending.elapsed/.46);
  if (e.hit && e.stun > .09) return select([14,29],1-e.hit/.145);
  if (e.parryPose) return e.parryPose>.18 ? 13 : e.parryPose>.065 ? 'parryRecover' : 12;
  if (e.parry || e.block) return 12;
  const a=e.action;
  if (a?.type==='dash') return a.t<.145 ? 8 : 'dashExit';
  if (a?.type==='heal') return select([0,24,26,25,24],a.t/.9);
  if (a?.spec) {
    const t=a.t-a.spec.wind;
    const strong=a.type!=='light';
    if (a.aerialAim === 'up') return t<0 ? 9 : t<a.spec.live ? 13 : 5;
    if (a.aerialAim === 'down') return t<0 ? 5 : t<a.spec.live ? 31 : 6;
    if (t<0) return select(strong ? [12,9,30] : e.combo===1 ? [11,'slashReady',9] : [24,'slashReady',9],a.t/a.spec.wind);
    if (t<a.spec.live) return strong ? 31 : 10;
    if (strong) return select([31,11,12,24],(t-a.spec.live)/.23);
    return select(e.combo===2 ? [11,7,24] : [11,24],(t-a.spec.live)/.18);
  }
  if (!e.grounded) {
    if (e.rising>.11) return e.jumps===2 && e.y>36 ? 'jumpTuck' : 'jumpRise';
    return e.vy>65 ? 4 : e.vy>-45 ? 'jumpTuck' : 6;
  }
  if (e.landed>.04) return e.landed>.10 ? 7 : 'landRecover';
  if (e.turning>.05) return 28;
  if (Math.abs(e.vx)>25) return playerRun[Math.floor(stride/19)%playerRun.length];
  return idle(time,[0,24,25]);
}

function bossFrame(e,time,stride,ending) {
  if (ending?.kind==='victory') return select([13,30,14,15,31],ending.elapsed/.86);
  if (e.broken) return e.broken > 1.13 ? 13 : 14;
  if (e.phaseTime) return select([13,30,'phaseGuard',28,29,24],1-e.phaseTime/(e.phase===3?.97:.79));
  if (e.stun) return e.stun>.24 ? 'staggerBreak' : 13;
  const a=e.action;
  if (!a && e.hit) return 13;
  if (!a) return e.move ? bossWalk[Math.floor(stride/14)%bossWalk.length] : idle(time,[0,24,25]);
  const t=a.t-a.wind;
  const wind=a.t/a.wind;
  if (a.vault && t<0) return wind<.25 ? 7 : 10;
  if (a.spec.guard) return select([0,12,12,12,24],a.t/(a.wind+a.spec.live+.22));
  if (a.spec.pose==='slam') {
    if (t<0) return a.spec.fire === 'leap' ? select([7,11,10,10],wind) : select([11,7,10,10],wind);
    return select([8,11,'swingRecover',6,24],t/.55);
  }
  if (a.spec.pose==='abyss' || a.spec.pose==='overhead') {
    if (t<0) return select([24,'windLift',7,28,'fallingBlade'],wind);
    return select([8,11,'swingRecover',6,24],t/.52);
  }
  if (a.spec.pose==='thrust') {
    if (t<0) return select([24,'thrustReady',26],wind);
    return select([9,27,6,24],t/.48);
  }
  if (t<0) return select([24,4,4,7],wind);
  if (activeBossCut(a)>=0) return 5;
  if (a.spec.cuts?.some(cut=>cut>t)) return (t+.1)% .34 < .17 ? 6 : 4;
  return select([6,'swingRecover',11,24],(t-(a.spec.cuts?.at(-1) ?? 0))/.56);
}

function frontSlices(bitmap) {
  const layer=canvas(WIDTH,HEIGHT);
  const ctx=layer.getContext('2d');
  ctx.drawImage(bitmap,0,0,WIDTH,HEIGHT);
  const fade=ctx.createLinearGradient(0,0,WIDTH,0);
  for(const [x,color] of [[0,'#ffffffff'],[.061,'#ffffffff'],[.155,'#ffffff00'],[.86,'#ffffff00'],[.965,'#ffffffff'],[1,'#ffffffff']]) fade.addColorStop(x,color);
  ctx.globalCompositeOperation='destination-in';
  ink(ctx,0,0,WIDTH,HEIGHT,fade);
  return layer;
}

export class ArenaArt {
  constructor(element) {
    this.element=element;
    this.ctx=element.getContext('2d',{alpha:false});
    this.back=image('assets/cathedral.webp');
    this.fireArt=new FireArt();
    this.sheets=Object.fromEntries(Object.entries(poseSheets).map(([key,sheet])=>{
      const action=actionPoses[key];
      return [key,{...sheet,bitmap:image(sheet.path),action:action && {...action,bitmap:image(action.path)}}];
    }));
    const paintings=[this.back,...Object.values(this.sheets).flatMap(sheet=>
      sheet.action ? [sheet.bitmap,sheet.action.bitmap] : [sheet.bitmap])];
    this.imagesReady=Promise.all([this.fireArt.ready,...paintings.map(bitmap=>bitmap.decode())])
      .then(()=>{
        this.paintBackdrop();
        this.resizeBackdrop();
      });
    this.fog=halo(610,85,'#8a82912c');
    this.shadow=halo(150,27,'#07040cd9');
    this.playerGlow=halo(220,180,'#6686a82e');
    this.bossGlow=halo(350,270,'#aa38531e');
    this.clashGlow=halo(350,350,'#ef9c422b');
    this.moonGlow=halo(510,380,'#a4a3d22b');
    this.particles=[];
    this.particlePool=[];
    this.bursts=[];
    this.burstPool=[];
    this.playerView={};
    this.bossView={};
    this.projectileViews=new WeakMap();
    this.visibleShots=[];
    this.slashes=new Map();
    this.shake=0;
    this.parallax=0;
    this.motion={player:{x:0,stride:0,lean:0,stretch:0},boss:{x:0,stride:0,lean:0,stretch:0}};
    const random=rng(6178);
    this.dust=Array.from({length:64},()=>[random()*WIDTH,random()*HEIGHT,random()*1.9+.35,random()*23+6,random()]);
    this.setQuality('ultra');
  }

  setQuality(name) {
    const quality=graphicsPresets[name];
    if (!quality || quality===this.quality) return;
    this.quality=quality;
    this.element.width=Math.round(WIDTH*quality.scale);
    this.element.height=Math.round(HEIGHT*quality.scale);
    this.ctx.setTransform(this.element.width/WIDTH,0,0,this.element.height/HEIGHT,0,0);
    if (this.backdrop) this.resizeBackdrop();
    while (this.particles.length>quality.particles) this.particlePool.push(this.particles.pop());
  }

  resetEffects() {
    while (this.particles.length) this.particlePool.push(this.particles.pop());
    while (this.bursts.length) this.burstPool.push(this.bursts.pop());
    this.shake=0;
    this.parallax=0;
    for (const track of Object.values(this.motion)) track.x=track.stride=track.lean=track.stretch=0;
  }

  paintBackdrop() {
    this.farLayer=canvas(WIDTH+46,HEIGHT);
    const far=this.farLayer.getContext('2d',{alpha:false});
    far.drawImage(this.back,0,0,WIDTH+46,HEIGHT);
    far.globalAlpha=.60;
    far.drawImage(this.moonGlow,866,37);
    this.nearLayer=frontSlices(this.back);
    this.arenaLayer=canvas(WIDTH,HEIGHT);
    const arena=this.arenaLayer.getContext('2d');
    arena.drawImage(this.farLayer,-23,0);
    const seam=arena.createLinearGradient(0,FLOOR-115,0,FLOOR);
    seam.addColorStop(0,'transparent');
    seam.addColorStop(1,'#fff');
    arena.globalCompositeOperation='destination-in';
    ink(arena,0,0,WIDTH,HEIGHT,seam);
    arena.globalCompositeOperation='source-over';
    arena.drawImage(paintPlatforms(),0,0);
    arena.drawImage(vignette(),0,0);
    this.backdrop=canvas(WIDTH,HEIGHT);
    this.drawLayers(this.backdrop.getContext('2d',{alpha:false}),0);
  }

  drawLayers(ctx, pan) {
    ctx.drawImage(this.farLayer,-23-pan*.42,0);
    const strip=228;
    const end=WIDTH-strip;
    const shift=-pan*1.17;
    ctx.drawImage(this.nearLayer,0,0,strip,HEIGHT,shift-8,0,strip+8,HEIGHT);
    ctx.drawImage(this.nearLayer,end,0,strip,HEIGHT,end+shift,0,strip+8,HEIGHT);
    ctx.drawImage(this.arenaLayer,0,0);
  }

  resizeBackdrop() {
    if (this.quality.scale===1) {
      this.scaledBackdrop=this.backdrop;
      return;
    }
    const layer=canvas(this.element.width,this.element.height);
    layer.getContext('2d',{alpha:false}).drawImage(this.backdrop,0,0,layer.width,layer.height);
    this.scaledBackdrop=layer;
  }

  add(event) {
    const {type,x,y,dir,name,reach,combo,heavy,fire,aim,half}=event;
    if (burstTypes.has(type) || (type==='bossHit' && heavy)) {
      const max = type==='victory'||type==='defeat' ? .92 : type==='deflect' ? .19 :
        type==='shock' ? .36 : type==='swing'||type==='bossSwing' ? .20 : .44;
      this.bursts.push(Object.assign(this.burstPool.pop() ?? {},
        {type,x,y,dir,name,reach,combo,heavy,fire,aim,half,life:max,max}));
    }
    const prop=particleStyles[type];
    if (!prop) return;
    const [color,amount]=prop;
    const count=Math.min(this.quality.particles-this.particles.length,Math.ceil(amount*this.quality.density));
    const dust=type==='jump'||type==='land'||type==='dash';
    for(let i=0;i<count;i++){
      const angle=Math.random()*TAU;
      const speed=(dust ? 20 : 42)+Math.random()*(event.type==='parry'?370:dust?120:230);
      const life=.18+Math.random()*(event.type==='victory'?1.7:.59);
      const particle=this.particlePool.pop() ?? {};
      particle.x=x;
      particle.y=FLOOR-y;
      particle.vx=Math.cos(angle)*speed+(dir||0)*36;
      particle.vy=dust?-Math.abs(Math.sin(angle)*speed*.47):Math.sin(angle)*speed;
      particle.life=particle.max=life;
      particle.color=color;
      particle.width=.65+Math.random()*2.15;
      particle.gravity=dust?34:266;
      this.particles.push(particle);
    }
    if (['bossHit','playerHit','parry','critical','postureBreak','shock','fireImpact'].includes(type)) {
      const impulse=type==='critical' ? 9 : type==='parry' ? 7 : heavy || type==='shock' ? 6 : 3;
      this.shake=Math.max(this.shake,impulse);
    }
  }

  sprite(e, key, t, ending, menu, dt, reduced) {
    const ctx=this.ctx;
    const sheet=this.sheets[key];
    if (!sheet.bitmap.complete || !sheet.bitmap.naturalWidth) return;
    const boss=key==='boss';
    const track=this.motion[key];
    const dx=Math.abs(e.x-track.x);
    track.x=e.x;
    if (dx<39 && (boss ? e.move : Math.abs(e.vx)>25 && e.grounded)) track.stride+=dx;
    const index=boss?bossFrame(e,t,track.stride,ending):playerFrame(e,t,track.stride,ending);
    const feet=FLOOR-e.y;
    const footing=boss ? (e.action?.landingY === e.y ? e.y : 0) : e.platform?.y ?? 0;
    const bodyScale=boss?1:.97;
    const elevation=Math.max(0,e.y-footing);
    const shadowWidth=(boss?152:102)*(1+Math.min(.20,elevation/820));
    ctx.globalAlpha=Math.max(.24,1-elevation/460);
    ctx.drawImage(this.shadow,e.x-shadowWidth/2,FLOOR-footing-12,shadowWidth,22);
    ctx.globalAlpha=1;
    if (boss && !ending && this.quality.glow) {
      ctx.globalAlpha=e.phase===3?.96:e.phase===2?.85:.42;
      ctx.drawImage(this.bossGlow,e.x-175,feet-252);
      ctx.globalAlpha=1;
      for(let i=0;i<9;i++){
        const p=(t*.34+i*.13)%1;
        const x=e.x+Math.cos(i*9+t*.8)*(38+p*62);
        const y=feet-19-191*p;
        ink(ctx,x,y,1.5+p*1.6,1+p*2,e.phase===3?'#ee784b9a':e.phase===2?'#d744648a':'#932f5879');
      }
    } else if (!boss && this.quality.glow) ctx.drawImage(this.playerGlow,e.x-115,feet-154);
    const action=sheet.action?.frames[index];
    const bitmap=action ? sheet.action.bitmap : sheet.bitmap;
    const [x0,y0,w,h,ox,oy]=action ?? sheet.frames[index] ?? sheet.frames[0];
    const committed=ending || e.hit || e.stun || e.parry || e.parryPose || e.action?.spec;
    const ease=1-Math.exp(-dt*21);
    const lean=committed || reduced ? 0 : clamp((e.vx||0)*(boss ? .00016 : .00023),-.09,.09);
    const stretch=committed || reduced || boss ? 0 : e.landed ? -.075*e.landed/.16 :
      clamp((e.vy||0)/13000,-.035,.043);
    track.lean=mix(track.lean,lean,ease);
    track.stretch=mix(track.stretch,stretch,ease);
    ctx.save();
    ctx.translate(e.x,feet);
    if (!reduced && track.lean) ctx.rotate(track.lean);
    const squash=reduced?0:track.stretch;
    ctx.scale(e.facing*bodyScale*(1-squash*.56),bodyScale*(1+squash));
    if (e.action?.type==='dash') {
      if (this.quality.trails===2) {
        ctx.globalAlpha=.15;
        ctx.drawImage(bitmap,x0,y0,w,h,-ox-48/bodyScale,-oy,w,h);
      }
      if (this.quality.trails) {
        ctx.globalAlpha=.25;
        ctx.drawImage(bitmap,x0,y0,w,h,-ox-23/bodyScale,-oy,w,h);
      }
    }
    ctx.globalAlpha=1;
    ctx.drawImage(bitmap,x0,y0,w,h,-ox,-oy,w,h);
    ctx.restore();
    if (!menu && e.hit) {
      ctx.globalAlpha=Math.min(.42,e.hit*2.2);
      ctx.drawImage(boss?this.clashGlow:this.bossGlow,e.x-175,feet-(boss?260:185),350,225);
      ctx.globalAlpha=1;
    }
    if (e.action?.type==='heal') {
      ctx.globalAlpha=Math.sin(Math.PI*clamp(e.action.t/.9,0,1));
      ctx.drawImage(this.clashGlow,e.x-66,feet-143,130,130);
      ctx.globalAlpha=1;
    }
    if (boss && e.broken && !e.criticalUsed) {
      const y=feet-195+Math.sin(t*8)*3;
      ctx.save();
      ctx.translate(e.x,y);
      ctx.rotate(Math.PI/4);
      ctx.strokeStyle='#ffdb8b';
      ctx.lineWidth=1.4;
      ctx.strokeRect(-6,-6,12,12);
      ink(ctx,-2,-2,4,4,'#fff0bc');
      ctx.restore();
    }
  }

  warning(action,b) {
    if (!action || action.t>=action.wind || action.spec.guard || (action.spec.fire && action.spec.fire!=='blade')) return;
    const ctx=this.ctx;
    const amount=clamp(action.t/action.wind,0,1);
    const dangerous=action.spec.shock || action.spec.wave;
    const color=dangerous?'#ffb068':'#ed8588';
    const x=b.x;
    const reach=action.spec.reach;
    const y=FLOOR-(action.vault?120:0)-1;
    let from=x;
    let to=x+action.dir*reach;
    if (action.spec.shock) {from=x-reach;to=x+reach;}
    if (action.spec.wave && !action.spec.shock) to=x+action.dir*330;
    ctx.globalAlpha=.25+amount*.6;
    stroke(ctx,[[from,y],[to,y]],color,dangerous?2.8:1.5);
    for (const end of [from,to]) stroke(ctx,[[end-6,y-7],[end,y],[end+6,y-7]],color,2);
    ctx.globalAlpha=amount*.49;
    ctx.drawImage(this.clashGlow,x-133,FLOOR-b.y-235,266,199);
    ctx.globalAlpha=1;
  }

  slash(burst,opacity) {
    const ctx=this.ctx;
    const {type,name,dir=1,reach,combo,heavy}=burst;
    const boss=type==='bossSwing';
    const pose=moves[name]?.pose;
    const shape=pose==='thrust' ? 'thrust' : heavy || pose==='overhead' ? 'overhead' : 'arc';
    const key=reach+':'+shape+':'+(combo??0)+':'+(burst.fire?2:boss?1:0);
    let image=this.slashes.get(key);
    if (!image) {
      image=this.paintSlash(reach,combo,shape,boss,burst.fire);
      this.slashes.set(key,image);
    }
    ctx.save();
    ctx.translate(burst.x,FLOOR-burst.y);
    ctx.scale(dir,1);
    if (burst.aim) ctx.rotate(burst.aim==='up' ? -Math.PI/2.5 : Math.PI/2.5);
    ctx.globalAlpha=opacity;
    ctx.drawImage(image,-48,-184);
    ctx.restore();
  }

  paintSlash(reach,combo,shape,boss,fire) {
    const image=canvas(Math.ceil(reach)+52,184);
    const ctx=image.getContext('2d');
    ctx.translate(48,184);
    const tall=shape==='overhead';
    const thrust=shape==='thrust';
    const h=tall?154:95+((combo||0)*5);
    const y=tall?85:65;
    const ribbon=ctx.createLinearGradient(-40,-h,reach*.98,-y);
    ribbon.addColorStop(0,'transparent');
    ribbon.addColorStop(.42,fire?'#b832214f':boss?'#d6517745':'#73b9dc38');
    ribbon.addColorStop(.82,fire?'#ff8b40df':boss?'#ed777db6':'#bdeeffbf');
    ribbon.addColorStop(1,fire?'#fff0b9':boss?'#ffc19d88':'#effaff8a');
    ctx.beginPath();
    if (thrust) {
      ctx.moveTo(0,-y-13);
      ctx.quadraticCurveTo(reach*.64,-y-15,reach,-y);
      ctx.quadraticCurveTo(reach*.62,-y+10,0,-y+4);
      ctx.closePath();
    } else {
      ctx.moveTo(-46,-h*.64);
      ctx.bezierCurveTo(reach*.22,-h-24,reach*.77,-h,reach,-y);
      ctx.bezierCurveTo(reach*.74,-y-19,reach*.18,-h+18,-46,-h*.64);
    }
    ctx.fillStyle=ribbon;
    ctx.fill();
    ctx.beginPath();
    if (thrust) {
      ctx.moveTo(reach*.32,-y-2);
      ctx.lineTo(reach,-y);
    } else {
      ctx.moveTo(reach*.14,-h-3);
      ctx.quadraticCurveTo(reach*.76,-h-13,reach,-y);
    }
    ctx.strokeStyle=fire?'#ffcf8e':boss?'#ffc1b69e':'#eafaffba';
    ctx.lineWidth=tall?2:1.3;
    ctx.stroke();
    return image;
  }

  effect(b,dt,reduced) {
    const ctx=this.ctx;
    b.life-=dt;
    if (b.life<=0) return;
    const age=1-b.life/b.max;
    if (b.type==='swing'||b.type==='bossSwing') {
      this.slash(b,Math.pow(1-age,1.12));
      return;
    }
    const y=FLOOR-b.y;
    if (b.type==='victory'||b.type==='defeat') {
      const size=82+155*age;
      ctx.globalAlpha=(1-age)*(reduced?.28:.60);
      ctx.drawImage(b.type==='victory'?this.clashGlow:this.bossGlow,b.x-size,y-size,size*2,size*2);
      ctx.globalAlpha=1;
      return;
    }
    if (b.type==='deflect'||b.type==='bossHit') {
      const size=22+68*age;
      ctx.globalAlpha=(1-age)*(reduced?.36:.8);
      ctx.drawImage(this.clashGlow,b.x-size,y-size,size*2,size*2);
      ctx.globalAlpha=1;
      return;
    }
    const circular=['parry','critical','postureBreak','phase'].includes(b.type);
    ctx.save();
    ctx.globalAlpha=(1-age)*(reduced?.56:1);
    const radius=b.type==='parry' ? 34+147*age : circular ? 46+162*age : 21+(b.reach||140)*age;
    ctx.strokeStyle=b.type==='phase'?'#d9577f':'#ffe4a7';
    ctx.lineWidth=circular?2.4*(1-age)+.7:2;
    ctx.beginPath();
    if (circular) ctx.arc(b.x,y,radius,0,TAU);
    else ctx.ellipse(b.x,b.type==='fireImpact'?y:FLOOR-3,b.half?b.half*age:radius,radius*.062,0,0,TAU);
    if (b.type==='fireImpact') {
      ctx.globalAlpha=(1-age)*.42;
      ctx.drawImage(this.clashGlow,b.x-b.half*1.5,y-100,b.half*3,162);
    }
    ctx.stroke();
    if (circular) {
      ctx.globalAlpha=(1-age)*.72;
      const half=b.type==='parry'?145:166;
      ctx.drawImage(this.clashGlow,b.x-half,y-half,2*half,2*half);
      if(b.type==='parry') {
        const flash=Math.max(0,1-age*4);
        if (flash) {
          ctx.globalAlpha=flash*(reduced?.45:.9);
          ctx.drawImage(this.clashGlow,b.x-76,y-76,152,152);
        }
        ctx.globalAlpha=(1-age)*(reduced?.45:.82);
        const span=(1-age)*92;
        stroke(ctx,[[b.x-span,y+span*.46],[b.x,y],[b.x+span,y-span*.46]],'#ffe9bc',2.8);
        stroke(ctx,[[b.x-span*.38,y-span*.55],[b.x,y],[b.x+span*.38,y+span*.55]],'#fff6d7',1.9);
      }
    }
    ctx.restore();
  }

  drawParticles(dt,reduced) {
    const ctx=this.ctx;
    const particles=this.particles;
    let kept=0;
    const opacity=reduced?.62:1;
    for (const p of particles) {
      p.life-=dt;
      if (p.life<=0) {
        this.particlePool.push(p);
        continue;
      }
      particles[kept++]=p;
      p.x+=p.vx*dt;
      p.y+=p.vy*dt;
      p.vy+=p.gravity*dt;
      ctx.globalAlpha=Math.min(1,p.life/p.max*1.8)*opacity;
      ctx.strokeStyle=p.color;
      ctx.lineWidth=p.width;
      ctx.beginPath();
      ctx.moveTo(p.x,p.y);
      ctx.lineTo(p.x-p.vx*.038,p.y-p.vy*.038);
      ctx.stroke();
    }
    particles.length=kept;
    ctx.globalAlpha=1;
  }

  render(time,fight,ending,dt,reduced,menu,from,alpha=1) {
    const ctx=this.ctx;
    const player=fight ? Object.assign(this.playerView,fight.player) : restingPlayer;
    const boss=fight ? Object.assign(this.bossView,fight.boss) : restingBoss;
    const shots=this.visibleShots;
    shots.length=0;
    if (fight) {
      if (from) {
        player.x=mix(from.playerX,player.x,alpha);
        player.y=mix(from.playerY,player.y,alpha);
        boss.x=mix(from.bossX,boss.x,alpha);
        boss.y=mix(from.bossY,boss.y,alpha);
      }
      for (const shot of fight.projectiles) {
        const previous=from?.shots.get(shot);
        if (!previous || previous.step!==from.step) {
          shots.push(shot);
          continue;
        }
        let view=this.projectileViews.get(shot);
        if (!view) this.projectileViews.set(shot,view={});
        Object.assign(view,shot);
        view.x=mix(previous.x,shot.x,alpha);
        view.y=mix(previous.y,shot.y,alpha);
        shots.push(view);
      }
    }
    this.shake*=Math.pow(.014,dt);
    const camera=reduced?0:Math.sin(time*71)*this.shake*.40;
    if (fight && this.backdrop && !reduced) {
      const focus=player.x*.68+boss.x*.32;
      const target=clamp((focus-WIDTH/2)*.035,-18,18);
      this.parallax=mix(this.parallax,target,1-Math.exp(-dt*6));
      this.drawLayers(ctx,this.parallax+camera*.55);
    } else if (this.quality.scale===1 && this.backdrop) ctx.drawImage(this.backdrop,0,0);
    else if (this.scaledBackdrop) {
      // Use a one-to-one blit at the render resolution, independent of CSS scaling.
      ctx.save();
      ctx.resetTransform();
      ctx.drawImage(this.scaledBackdrop,0,0);
      ctx.restore();
    } else ink(ctx,0,0,WIDTH,HEIGHT,'#0c0c17');
    ctx.globalAlpha=.60;
    if (this.quality.fog) ctx.drawImage(this.fog,165+Math.sin(time*.39)*125,593);
    if (this.quality.fog>1) ctx.drawImage(this.fog,650+Math.cos(time*.31)*135,638);
    ctx.globalAlpha=1;
    for(let i=0;i<this.quality.dust;i++) {
      const [x,y,r,s,p]=this.dust[i];
      const xx=(x+time*s)%WIDTH, yy=(y+Math.sin(time*.56+x)*17+HEIGHT)%HEIGHT;
      if (yy<770) ink(ctx,xx,yy,r,r,p>.75?'#e9ac837b':'#d3cae04b');
    }
    ctx.save();
    ctx.translate(camera,0);
    if (fight) {
      this.warning(boss.action,boss);
      for(const wave of shots) {
        if (wave.kind) continue;
        const x=wave.x;
        const y=FLOOR-8;
        ctx.drawImage(this.clashGlow,x-68,y-48,136,74);
        ctx.beginPath();
        ctx.moveTo(x-wave.dir*55,y);
        ctx.quadraticCurveTo(x,y-8,x+wave.dir*16,y-wave.up);
        ctx.quadraticCurveTo(x+wave.dir*6,y-14,x+wave.dir*32,y);
        ctx.fillStyle='#e27b5e82';
        ctx.fill();
        ctx.strokeStyle='#ffc196a3';
        ctx.lineWidth=1.5;
        ctx.stroke();
      }
    }
    if (fight||menu) {
      const motionDt=fight?.freeze>0 ? 0 : dt;
      this.sprite(boss,'boss',time,ending,menu,motionDt,reduced);
      this.sprite(player,'player',time,ending,menu,motionDt,reduced);
    }
    if (fight) this.fireArt.draw(ctx,time,boss,shots,FLOOR,this.quality);
    let kept=0;
    for (const b of this.bursts) {
      this.effect(b,dt,reduced);
      if (b.life>0) this.bursts[kept++]=b;
      else this.burstPool.push(b);
    }
    this.bursts.length=kept;
    this.drawParticles(dt,reduced);
    ctx.restore();
  }
}

export const attackName=key=>moves[key]?.label ?? '';
