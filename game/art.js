import { FLOOR, WIDTH, HEIGHT, moves } from './combat.js';
import { clamp, rng } from './learning.js';

const TAU = Math.PI * 2;
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const path = (ctx, d, fill, stroke, width = 1) => {
  const shape = typeof d === 'string' ? new Path2D(d) : d;
  if (fill) { ctx.fillStyle = fill; ctx.fill(shape); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(shape); }
};
const rect = (ctx, x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
const line = (ctx, points, color, width = 1) => {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const p of points.slice(1)) ctx.lineTo(...p);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
};
function gradient(ctx, y, bottom, stops) {
  const g = ctx.createLinearGradient(0, y, 0, bottom);
  for (const [t, color] of stops) g.addColorStop(t, color);
  return g;
}
function glow(ctx, x, y, radius, color, vertical = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, vertical);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  rect(ctx, -radius, -radius, radius * 2, radius * 2, g);
  ctx.restore();
}
function arch(x, top, w, base) {
  return `M${x-w/2} ${base} V${top+w*.72} Q${x-w/2} ${top+w*.37} ${x} ${top} Q${x+w/2} ${top+w*.37} ${x+w/2} ${top+w*.72} V${base}`;
}
function stone(ctx, x, top, w, base, random, deep) {
  const g = ctx.createLinearGradient(x-w/2, 0, x+w/2, 0);
  g.addColorStop(0, deep ? '#10101a' : '#1a1c25');
  g.addColorStop(.22, deep ? '#242432' : '#313543');
  g.addColorStop(.33, deep ? '#10121d' : '#1b1c27');
  g.addColorStop(.64, deep ? '#191c2a' : '#30323e');
  g.addColorStop(1, '#101017');
  path(ctx, `M${x-w/2} ${top} l${w*.22} 12 ${w*.19} -9 ${w*.24} 15 ${w*.35} -12 V${base} h-${w}Z`, g);
  for (let y = top + 29; y < base - 18; y += 30 + random() * 38) {
    line(ctx, [[x-w/2, y], [x-3, y+4], [x+w/2, y-1]], '#101018', 2);
    line(ctx, [[x-w*.43, y+3], [x-w*.18, y+6]], '#b8a69424');
  }
  for (const corner of [base-14, base-30, base-42]) {
    rect(ctx, x-w*.62, corner, w*1.24, 10, g);
    line(ctx, [[x-w*.62, corner], [x+w*.62, corner]], '#aaa1a225');
  }
}

function makeBackdrop() {
  const sky = canvas(WIDTH, HEIGHT);
  const ctx = sky.getContext('2d');
  const random = rng(15623);
  rect(ctx, 0, 0, WIDTH, HEIGHT, gradient(ctx, 0, 760, [[0,'#0c0d17'],[.48,'#212431'],[.78,'#343846'],[1,'#161721']]));
  glow(ctx, 858, 364, 530, '#66677876', .78);
  glow(ctx, 1020, 586, 550, '#a4928350', .32);
  for (const [x, top, w] of [[151,174,195],[355,108,194],[572,91,197],[820,52,295],[1079,109,195],[1304,151,207]]) {
    const outline = arch(x, top, w, 670);
    path(ctx, outline, '#151724', '#272a39', 23);
    path(ctx, outline, null, '#0c0e17', 8);
    const slit = arch(x, top+24, w*.68, 611);
    const pane = gradient(ctx, top+26, 653, [[0,'#817882'],[.18,'#676576'],[.62,'#464858'],[1,'#282b39']]);
    path(ctx, slit, pane, '#9d8f8e26', 3);
    ctx.save();
    ctx.clip(new Path2D(slit));
    for(let i=0;i<70;i++){
      const px=x+(random()-.5)*w*.72, py=top+20+random()*(590-top);
      glow(ctx,px,py,8+random()*31,i%3 ? '#c1a4a71b' : '#080a1b24',.53);
    }
    ctx.restore();
    for (const offset of [-.21, 0, .21]) {
      path(ctx, arch(x + w*offset, top+ w*.42, w*.185, 616), '#80909c29', '#262738', 5);
    }
    const radius = w*.102;
    const y = top+w*.395;
    for (let k = 0; k < 8; k++) {
      const angle = k*TAU/8;
      const petal = new Path2D();
      petal.ellipse(x+Math.cos(angle)*radius*.65, y+Math.sin(angle)*radius*.65, radius*.59, radius*.25, angle, 0, TAU);
      path(ctx, petal, '#a69b982b', '#383747', 2);
    }
    for (let i = 0; i < 9; i++) {
      const yy = top+w*.64+i*36;
      line(ctx, [[x-w*.31,yy], [x+w*.31,yy]], '#22233388', 2);
      line(ctx, [[x-w*.29,yy+2], [x+w*.28,yy+2]], '#af9b9541');
    }
  }
  for (const [x, top, w] of [[39,-73,87],[245,-15,48],[464,-47,47],[683,-32,52],[970,-87,49],[1193,-27,58],[1410,-46,73]]) {
    stone(ctx, x, top, w, 669, random, true);
  }
  for (let i=0; i<90; i++) {
    const x=random()*WIDTH, y=510+random()*164, w=8+random()*80, h=3+random()*22;
    path(ctx, `M${x} ${y} l${w*.28} ${-h*.7} ${w*.24} ${h*.22} ${w*.48} ${h*.78}Z`, i%2 ? '#16182372' : '#282b3742');
  }
  for (const [x, y, scale] of [[205,666,.87],[432,649,.56],[1059,663,.82],[1230,676,1.02]]) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(scale,scale);
    path(ctx, 'M-54 0 l11 -29 h87 L54 0Z M-32 -29 l9 -39 10 -46 -6 -34 10 -19 19 1 9 17 -5 13 17 19 13 75Z',
      '#24242e', '#57505a80', 2);
    path(ctx, 'M-18 -40 l13 -76 12 14 12 63 M-17 -111 l-9 34 35 -14 32 -34 M-8 -156 l14 -4 6 11 -5 9 -12 -4Z', '#52505e', '#12141c', 2);
    path(ctx, 'M-47 -25 h92 M-42 -18 h82 M-34 -10 h67', null, '#80706a3b', 2);
    ctx.restore();
  }
  const veil = gradient(ctx, 548, 703, [[0,'transparent'],[.46,'#70728042'],[.76,'#6764744c'],[1,'transparent']]);
  rect(ctx,0,548,WIDTH,155,veil);
  const near = canvas(WIDTH, HEIGHT);
  const fg = near.getContext('2d');
  for (const [x, top, w, base] of [[36,-95,147,712],[151,-63,57,673],[1331,-71,72,694],[1434,-95,123,731],[270,524,47,692],[1171,569,61,685]]) {
    stone(fg,x,top,w,base,random,false);
  }
  for(let i=0;i<155;i++){
    const x=random()*WIDTH, y=670+random()*41, w=6+random()*63, h=4+random()*24;
    path(fg,`M${x} ${y} l${w*.21} ${-h} ${w*.29} ${h*.36} ${w*.5} ${h*.64}Z`,
      ['#1e202b','#2e2c35','#171821','#36313a'][i%4], '#8d7d781a');
  }
  rect(fg,0,FLOOR,WIDTH,HEIGHT-FLOOR,gradient(fg,FLOOR,HEIGHT,[[0,'#34313a'],[.17,'#25242e'],[.59,'#171821'],[1,'#0b0d16']]));
  for (let i=0;i<20;i++) {
    const x=i*82-65;
    line(fg,[[800+(x-800)*.66,FLOOR],[x,HEIGHT]],'#0b0e1788',2);
  }
  for(const y of [709,720,742,772,823,892]) line(fg,[[0,y],[WIDTH,y]],'#090b147b',2);
  for(let i=0;i<400;i++){
    const x=random()*WIDTH, y=FLOOR+random()*155, w=2+random()*33, h=random()*7;
    line(fg,[[x,y],[x+w*.63,y-h],[x+w,y-h*.27]],i%3 ? '#a8978a19' : '#04060d43');
  }
  for(let i=0;i<1250;i++){
    const x=random()*WIDTH, y=FLOOR+random()*172;
    rect(fg,x,y,1+random()*3,1,i%2 ? '#e0b69a11' : '#07071135');
  }
  line(fg, [[0,FLOOR+1],[WIDTH,FLOOR+1]],'#b1a1974e',2);
  line(fg, [[0,FLOOR+8],[WIDTH,FLOOR+8]],'#090c14',2);
  return { sky, near };
}

const candles = [[112,690,1.15],[129,696,.74],[170,698,1],[391,698,.6],[408,697,.85],[420,700,.53],[998,695,.6],[1017,700,.8],[1239,697,.8],[1265,695,1.1],[1282,698,.66],[1361,697,1.1]];
function candle(ctx, x, y, scale, time) {
  const flicker = (Math.sin(time*8.7+x)+Math.sin(time*17+x*.027))*.9;
  const top = y-18*scale;
  glow(ctx, x,top-6,34*scale,'#f5a85538');
  rect(ctx,x-2.5*scale,top,5*scale,18*scale,'#a78d72');
  rect(ctx,x-2.6*scale,top+3,1.4*scale,14*scale,'#e2c1a1');
  path(ctx,`M${x} ${top-1} q-4 -3 ${flicker} -10 q5 6 ${-flicker} 10Z`,'#fbc27c');
  path(ctx,`M${x} ${top-2} q-2 -1 0 -5 q2 3 0 5Z`,'#fff2b2');
}

function arm(ctx, x, y, angle, boss, accent) {
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(angle);
  path(ctx,'M-10 -5 Q1 -13 14 -9 L36 -5 45 -1 43 7 29 11 5 9 -7 7Z', boss ? '#3c343b' : '#35414c','#10121b',2);
  path(ctx,'M5 -9 L27 -5 36 -2 34 6 13 5 9 1Z',boss ? '#77707a' : '#7f92a1',accent,.7);
  path(ctx,'M30 -6 L44 -5 48 2 43 10 34 8Z',boss ? '#403442' : '#3e4d59','#1a1b24',1.2);
  ctx.translate(44,2);
  ctx.rotate(boss ? -.17 : -.13);
  const long = boss ? 102 : 85;
  path(ctx,`M-16 -2 H-3 V2 H-16Z M-5 -12 5 -8 4 -5 ${long-18} -5 ${long} 0 ${long-18} 5 4 5 5 8 -5 12 -2 2 -2 -2Z`,
    boss ? '#ba9b86' : '#b8d5e1',boss ? '#34282b' : '#344c62',1.5);
  path(ctx,`M4 -4 H${long-18} L${long} 0 ${long-18} 1 H5Z`,boss ? '#655460' : '#719db4');
  line(ctx,[[7,3],[long-18,3],[long-2,0]],boss ? '#ffb19b' : '#d9f5fc',1);
  ctx.restore();
}

function figure(ctx, entity, time, boss, ending) {
  const a = entity.action;
  const type = a?.type;
  const spec = a?.spec;
  const dead = ending && (boss ? ending.kind === 'victory' : ending.kind === 'defeat');
  const winning = ending?.kind === 'victory' && !boss;
  const anim = ending?.elapsed || 0;
  const running = boss ? entity.move : Math.abs(entity.vx || 0) > 55;
  const swing = Math.sin(time*(boss ? 9 : 13));
  const airborne = entity.y > 4;
  const bob = running ? Math.abs(swing)*4 : Math.sin(time*3.2)*1.5;
  const crouch = (entity.landed ? 6 : 0) + (type === 'dash' ? 18 : 0) + (entity.stun ? 5 : 0);
  const death = dead ? clamp((anim-.24)/.85,0,1) : 0;
  const scale = boss ? 1.72 : .91;
  const front = boss ? '#71656f' : '#82909a';
  const edge = boss ? '#cba48e' : '#a6c0cc';
  const cloth = boss ? '#38212e' : '#222b3a';
  const x = entity.x;
  const ground = FLOOR;
  glow(ctx,x,ground-1,boss ? 75 : 43,'#00000085',.15);
  if (boss) {
    const aura = entity.phase === 2 ? '#cb435b39' : '#9c3c4b27';
    glow(ctx,x,ground-85-entity.y,141,aura,.83);
    for(let i=0;i<9;i++){
      const phase = (time*.20+i*.137)%1;
      const xx=x+Math.cos(i*7.1+time*.5)*(38+phase*40);
      const yy=ground-18-entity.y-phase*155;
      rect(ctx,xx,yy,2+phase,3,entity.phase === 2 ? '#e8686e78' : '#a6536556');
    }
  }
  if (type === 'dash') {
    for (let i=3;i>0;i--) {
      const ghost = x - entity.facing*(i*26+6);
      glow(ctx,ghost,ground-45-entity.y,43,'#90cae72a',1.25);
      path(ctx,`M${ghost-40} ${ground-19-entity.y} q17 -12 30 -25 l28 -10 -13 18Z`,'#9fc8d91c');
    }
  }
  ctx.save();
  ctx.translate(x, ground - entity.y);
  ctx.scale(entity.facing*scale,scale);
  ctx.rotate(-death*1.14);
  ctx.globalAlpha = 1-death*.39;
  const lift = -bob+crouch+death*14;
  const stride = airborne ? 9 : running ? swing*19 : 2;
  const mantle = Math.sin(time*5.1)*5 + Math.abs(entity.vx || 0)*.054 + (boss && running ? 15 : 0);
  path(ctx,`M-5 ${-103+lift} Q-34 ${-112+lift} ${-41-mantle*.48} -68 Q${-52-mantle} -26 ${-67-mantle} -5 L${-49-mantle} -13 ${-55-mantle} 0 ${-27-mantle} -12 -29 -4 -12 -20 7 -71Z`,cloth,boss ? '#7d484f' : '#465164',1.1);
  path(ctx,`M-17 ${-101+lift} Q-30 -74 ${-35-mantle} -22 L${-48-mantle} -12 Q-31 -57 -24 -91Z`,boss ? '#68344270' : '#43536e90');
  path(ctx,`M-18 ${-74+lift} Q-14 -47 ${-27-mantle*.45} -15 L${-19-mantle*.48} -29 -2 -81Z`,'#080b13a5');
  for (const [leg, n] of [[-1,-stride],[1,stride]]) {
    const hip=leg*8, knee=hip+n*.52, foot=hip+n;
    const toe = airborne ? -7-Math.abs(n)*.5 : 0;
    line(ctx,[[hip,-43+lift],[knee,-25+lift*.3],[foot,toe-7]],'#0c111a',18);
    line(ctx,[[hip,-43+lift],[knee,-25+lift*.3],[foot,toe-7]],leg===1 ? front : '#3f3e4b',11);
    path(ctx,`M${knee-7} ${-23+lift*.3} L${knee+4} ${-27+lift*.3} ${foot+6} ${toe-6} ${foot+13} ${toe-3} ${foot+12} ${toe} ${foot-7} ${toe} ${foot-6} ${toe-7}Z`,leg===1 ? '#535866' : '#292b38','#131724',1);
    line(ctx,[[knee-2,-22+lift*.3],[foot+1,toe-8]],edge,.85);
  }
  ctx.translate(0,lift);
  path(ctx,'M-20 -100 -2 -107 20 -99 26 -85 17 -61 13 -47 -2 -42 -17 -50 -24 -79Z',boss ? '#3e3742' : '#303a47','#10141e',2);
  path(ctx,'M-18 -96 -3 -101 17 -96 20 -83 5 -66 -2 -64 -14 -71 -21 -84Z',front,edge,1);
  path(ctx,'M-19 -88 -2 -81 17 -91 15 -83 3 -74 -3 -68 -11 -79Z',boss ? '#473945' : '#435663');
  path(ctx,'M-16 -95 -8 -99 -5 -96 -14 -88Z M6 -94 15 -95 12 -88 6 -86Z',
    boss ? '#a48b8170' : '#c2d6d777');
  line(ctx,[[-13,-91],[-10,-90],[-6,-92]],'#171923a3');
  line(ctx,[[10,-85],[15,-83],[11,-79]],'#171923a3');
  path(ctx,'M-18 -68 -2 -60 14 -65 13 -57 -2 -53 -16 -57Z M-15 -53 -1 -49 11 -53 14 -47 -4 -42 -14 -47Z',
    boss ? '#75606d' : '#596873','#161c25',1);
  line(ctx,[[-1,-99],[4,-90],[-1,-81],[5,-76],[-1,-67]],boss ? '#ad594e' : '#b4cbd0',.95);
  path(ctx,'M-28 -96 -21 -104 -7 -102 -2 -91 -12 -85 -25 -85Z M6 -97 18 -103 29 -96 29 -86 18 -81 8 -87Z',
    boss ? '#74616b' : '#637987',edge,1);
  const hood = boss ? 'M-19 -103 -22 -121 -19 -138 -12 -133 -5 -145 0 -137 8 -144 12 -135 20 -139 20 -119 15 -105 5 -100Z'
    : 'M-23 -103 -25 -117 -19 -131 -8 -137 4 -136 17 -126 18 -110 12 -102 -9 -98Z';
  path(ctx,hood,boss ? '#393440' : '#202b3b',front,1.3);
  path(ctx,'M-13 -121 -6 -130 8 -129 17 -122 15 -109 7 -103 -2 -104 -9 -111Z',boss ? '#8a7377' : '#9baeb7',edge,.9);
  path(ctx,'M-10 -117 -4 -121 14 -120 14 -115 5 -113 -7 -114Z M5 -112 L10 -110 7 -104 3 -106Z','#171925');
  path(ctx,'M-5 -117 11 -118 9 -116 -4 -115Z',boss ? '#ff6370' : '#e2eeeb');
  if (boss) glow(ctx,6,-117,17,'#ff495d91',.38);

  let angle = running ? Math.sin(time*12)*.28+.6 : .43+Math.sin(time*3)*.04;
  let shoulder = -86;
  if (dead) angle = 1.15;
  if (winning) angle = -1.40;
  if (airborne && !a) angle = .72;
  if (entity.block || spec?.guard) { angle = -1.27; shoulder = -75; }
  if (type === 'heal') {
    angle = -2.63;
    glow(ctx,13,-101,39,'#e6ad6366');
  }
  if (type === 'dash') angle = 2.95;
  if (a && spec && !spec.guard) {
    const wind = boss ? a.wind : spec.wind;
    const live = a.t - wind;
    const charge = clamp(a.t/wind,0,1);
    const overhead = ['overhead','slam','abyss'].includes(spec.pose) || type === 'heavy';
    const reverse = !boss && type === 'light' && entity.combo === 1;
    const start = overhead ? -2.01 : spec.pose === 'thrust' ? 3.14 : reverse ? .98 : -2.82;
    const end = overhead ? 1.03 : spec.pose === 'thrust' ? -.04 : reverse ? -2.41 : .59;
    angle = live < 0 ? .43 + (start-.43)*Math.min(1,charge*2.4) :
      start+(end-start)*clamp(live/.12,0,1);
    if (boss && spec.cuts.length > 1 && live > .23 && live < .77) angle = start+(end-start)*clamp((live%.34)/.14,0,1);
    if (live > spec.live) angle += (.43-angle)*clamp((live-spec.live)/.27,0,1);
    if (live >= 0 && live < spec.live) {
      if (!boss || spec.cuts.some(cut => live >= cut && live - cut < .15)) {
        const slash = ctx.createLinearGradient(-30,-140,108,-28);
        slash.addColorStop(0,'transparent');
        slash.addColorStop(.51,boss ? '#f25d7250' : '#c6eff751');
        slash.addColorStop(1,'transparent');
        path(ctx,overhead ? 'M-45 -158 Q99 -182 117 -85 Q128 -18 78 -8 Q110 -68 80 -110 Q48 -151 -45 -158Z' :
          'M-96 -83 Q-47 -160 116 -117 Q159 -104 169 -69 Q132 -101 77 -101 Q-18 -124 -96 -83Z',slash);
        path(ctx,overhead ? 'M-42 -158 Q102 -177 117 -85 Q126 -29 81 -10' : 'M-92 -85 Q-23 -140 116 -117 Q147 -108 169 -70',
          null,boss ? '#f8a2a78a' : '#e1f6fd9a',1.2);
      }
    }
  }
  arm(ctx,14,shoulder,angle,boss,edge);
  if (entity.hit) {
    ctx.globalAlpha = entity.hit*1.5;
    glow(ctx,0,-71,57,boss ? '#ffd7c580' : '#ff466e90');
  }
  ctx.restore();
}

export class ArenaArt {
  constructor(element) {
    this.ctx = element.getContext('2d', { alpha: false });
    this.backdrop = makeBackdrop();
    const random = rng(1908);
    this.dust = Array.from({length: 71},()=>[random()*WIDTH,random()*HEIGHT,random()*1.7+.4,random()*22+7,random()]);
    this.particles = [];
    this.shake = 0;
    this.camera = 0;
  }

  add(event) {
    const materials = {
      jump: ['#b1a6aa',8], doubleJump: ['#8fb8d7',15], land: ['#a99a8e',14], dash: ['#89b2bd',13],
      bossHit: ['#ffd4a5',19], playerHit: ['#e26b7c',18], parry: ['#f2efc5',36], deflect: ['#b6e3ea',18],
      shock: ['#b26777',24], heal: ['#eed08c',24], victory: ['#edbe76',85], defeat: ['#9e3c57',35]
    };
    const material = materials[event.type];
    if (!material) return;
    const [color, count] = material;
    const dust = ['dash','land','jump'].includes(event.type);
    for(let i=0;i<count;i++) {
      const angle = Math.random()*TAU;
      const speed = 30+Math.random()*(event.type === 'victory' ? 300 : 170);
      const life = .22+Math.random()*(event.type === 'victory' ? 1.7 : .55);
      this.particles.push({
        x:event.x, y:FLOOR-event.y, vx:Math.cos(angle)*speed,
        vy:dust ? -Math.abs(Math.sin(angle)*speed*.43) : Math.sin(angle)*speed,
        life, max:life, size:1+Math.random()*3, color
      });
    }
    if (['bossHit','playerHit','parry','shock','victory'].includes(event.type)) this.shake = event.heavy || event.type === 'shock' ? 7 : 4;
  }

  render(time, fight, ending, dt, reduced, menu) {
    const ctx = this.ctx;
    const {sky,near} = this.backdrop;
    this.shake *= Math.pow(.024,dt);
    this.camera += ((fight ? ((fight.player.x+fight.boss.x)/2-720)*.027 : 0)-this.camera)*Math.min(1,dt*3);
    const shift = reduced ? 0 : Math.sin(time*109)*this.shake;
    const drift = reduced ? 0 : this.camera;
    ctx.save();
    ctx.drawImage(sky,0,0);
    if (shift || drift) ctx.drawImage(sky,shift*.3-drift*.3,0);
    for(const [x,y,w,tilt] of [[808,180,110,250],[1074,207,118,225],[581,182,80,232]]) {
      const beam = gradient(ctx,y,FLOOR,[[0,'#eee1ca00'],[.23,'#eee1ca17'],[.54,'#d8cbdc10'],[1,'#d7ccdb00']]);
      path(ctx,`M${x} ${y} h${w} l${tilt+70} ${FLOOR-y} h-${w+126}Z`,beam);
    }
    glow(ctx, 714 + Math.sin(time*.28)*165, 643, 610,'#a5a2ad25',.11);
    glow(ctx, 510 + Math.sin(time*.44)*205, 672, 470,'#96839721',.092);
    ctx.drawImage(near,0,0);
    if (shift || drift) ctx.drawImage(near,shift*.7-drift*.64,0);
    for(const [x,y,s] of candles) candle(ctx,x-drift*.64,y,s,time);
    for(const [x,y,r,v,p] of this.dust) {
      const xx=(x+time*v)%WIDTH, yy=(y+Math.sin(time*.6+x)*25+HEIGHT)%HEIGHT;
      if(yy>FLOOR+50) continue;
      rect(ctx,xx,yy,r,r,p>.7 ? '#e9b68e73' : '#ced0dd47');
    }
    ctx.translate(shift-drift,0);
    if (fight) {
      const a = fight.boss.action;
      if (a && a.t < a.wind && !a.spec.guard) {
        const charge = a.t/a.wind;
        ctx.globalAlpha = .42+charge*.47;
        const x = fight.boss.x;
        glow(ctx,x,FLOOR-102-fight.boss.y,91+charge*42,'#d64d614e');
        const start = a.spec.shock ? x-a.spec.reach : x;
        const finish = x+(a.spec.shock ? 1 : a.dir)*a.spec.reach;
        line(ctx,[[start,FLOOR+3],[finish,FLOOR+3]],'#e4787eaa',2);
        for (const edge of [start,finish]) line(ctx,[[edge-5,FLOOR+6],[edge,FLOOR],[edge+5,FLOOR+6]],'#f29d9b9b',1.2);
        if (a.spec.shock) glow(ctx,x,FLOOR,a.spec.reach,'#c74a5d67',.11);
        ctx.globalAlpha=1;
      }
      for(const wave of fight.projectiles) {
        glow(ctx,wave.x,FLOOR-21,67,'#ef5f7f76',.66);
        ctx.save();
        ctx.translate(wave.x,FLOOR);
        ctx.scale(wave.dir,1);
        path(ctx,'M-62 0 Q-20 -10 7 -60 Q0 -27 30 0Z','#af425b85');
        path(ctx,'M-51 0 Q-17 -16 7 -59 Q5 -20 23 -2',null,'#ffb2b4aa',2.2);
        ctx.restore();
      }
      figure(ctx,fight.boss,time,true,ending);
      figure(ctx,fight.player,time,false,ending);
    } else if (menu) {
      figure(ctx,{x:1070,y:0,facing:-1,phase:1},time,true,null);
      figure(ctx,{x:725,y:0,facing:1},time,false,null);
    }
    for(const p of this.particles) {
      p.life -= dt;
      p.x += p.vx*dt;
      p.y += p.vy*dt;
      p.vy += 88*dt;
      if (p.life <= 0) continue;
      ctx.globalAlpha = Math.min(1,p.life/p.max*1.7);
      line(ctx,[[p.x,p.y],[p.x-p.vx*.032,p.y-p.vy*.032]],p.color,p.size*.69);
    }
    this.particles=this.particles.filter(p=>p.life>0);
    ctx.restore();
    const frame = ctx.createRadialGradient(798,430,250,798,430,790);
    frame.addColorStop(0,'#08091200');
    frame.addColorStop(.76,'#08091232');
    frame.addColorStop(1,'#05060ce3');
    rect(ctx,0,0,WIDTH,HEIGHT,frame);
  }
}

export const attackName = key => moves[key]?.label ?? '';
