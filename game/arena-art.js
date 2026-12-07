import { platforms } from './arena.js';
import { rng } from './learning.js';

export function paintPlatforms() {
  const layer = document.createElement('canvas');
  layer.width = 1440;
  layer.height = 900;
  const ctx = layer.getContext('2d');
  const random = rng(5201);
  for (const { left, right, y } of platforms) {
    const width = right-left;
    const floor = 707-y;
    ctx.save();
    ctx.translate(left, floor);
    ctx.beginPath();
    ctx.moveTo(-9, 2);
    ctx.lineTo(5, 0);
    ctx.lineTo(width-2, 0);
    ctx.lineTo(width+7, 5);
    ctx.lineTo(width-8, 20);
    ctx.lineTo(width-30, 23);
    ctx.lineTo(width-37, 40);
    ctx.lineTo(width-58, 46);
    ctx.lineTo(width-83, 37);
    ctx.lineTo(74, 38);
    ctx.lineTo(58, 48);
    ctx.lineTo(33, 43);
    ctx.lineTo(20, 23);
    ctx.lineTo(5, 19);
    ctx.closePath();
    const stone = ctx.createLinearGradient(0,0,0,46);
    for (const [stop,color] of [[0,'#98878b'],[.15,'#66616d'],[.41,'#3c3747'],[.57,'#635465'],[1,'#252333']]) stone.addColorStop(stop,color);
    ctx.fillStyle = stone;
    ctx.fill();
    ctx.strokeStyle = '#171622';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.clip();
    for (let i=0; i<460; i++) {
      ctx.fillStyle = i%3 ? '#18162335' : '#dfc1b32e';
      ctx.fillRect(random()*width, random()*50, 1+random()*9, 1+random()*2);
    }
    ctx.beginPath();
    ctx.moveTo(-8, 2);
    ctx.lineTo(width+9, 2);
    ctx.moveTo(0, 11);
    ctx.lineTo(width, 11);
    ctx.strokeStyle = '#cfb6a580';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    for (let x=27; x<width; x+=36+random()*16) {
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.lineTo(x-4, 11);
      ctx.lineTo(x+2, 19);
      ctx.lineTo(x-5, 28);
      ctx.strokeStyle = '#211c2bb5';
      ctx.stroke();
    }
    ctx.strokeStyle = '#a68a797a';
    for (const x of [48,width-48]) {
      ctx.beginPath();
      ctx.moveTo(x-11,45);
      ctx.quadraticCurveTo(x-10,30,x,23);
      ctx.quadraticCurveTo(x+10,30,x+11,45);
      ctx.stroke();
    }
    ctx.restore();
  }
  return layer;
}

function flameTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const fill = ctx.createRadialGradient(63,80,2,63,75,61);
  fill.addColorStop(0,'#fff6c9');
  fill.addColorStop(.19,'#ffd576');
  fill.addColorStop(.42,'#ff903ee8');
  fill.addColorStop(.66,'#e94921b5');
  fill.addColorStop(1,'#7c231000');
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(50,126);
  ctx.bezierCurveTo(7,107,30,75,42,68);
  ctx.bezierCurveTo(38,91,53,80,47,56);
  ctx.bezierCurveTo(44,39,64,24,70,5);
  ctx.bezierCurveTo(88,51,70,57,83,77);
  ctx.bezierCurveTo(92,73,92,61,92,58);
  ctx.bezierCurveTo(116,89,107,110,81,124);
  ctx.closePath();
  ctx.fill();
  return canvas;
}

export class FireArt {
  constructor() {
    this.flame = flameTexture();
    this.smoke = document.createElement('canvas');
    this.smoke.width = this.smoke.height = 64;
    const ctx = this.smoke.getContext('2d');
    const shade = ctx.createRadialGradient(32,32,3,32,32,31);
    shade.addColorStop(0,'#51424bb0');
    shade.addColorStop(1,'#30243400');
    ctx.fillStyle = shade;
    ctx.fillRect(0,0,64,64);
    this.firelight=document.createElement('canvas');
    this.firelight.width=128;
    this.firelight.height=24;
    const glow=this.firelight.getContext('2d');
    glow.scale(1,24/128);
    const heat=glow.createRadialGradient(64,64,0,64,64,64);
    heat.addColorStop(0,'#ff955cac');
    heat.addColorStop(.46,'#c7474961');
    heat.addColorStop(1,'#84262900');
    glow.fillStyle=heat;
    glow.fillRect(0,0,128,128);
  }

  tongues(ctx,x,y,width,height,time,alpha,detail,quality) {
    const count=Math.max(2,Math.round(detail*quality.fire));
    const tongue=Math.max(30,width/count*3.3);
    const flicker=time*23;
    const sway=time*18;
    ctx.save();
    ctx.globalAlpha*=alpha;
    if (quality.smoke>1) ctx.globalCompositeOperation='screen';
    for (let i=0; i<count; i++) {
      const p=i/(count-1)-.5;
      const h=height*(.54+.37*Math.cos(p*2.2)+.16*Math.sin(flicker+i*3.7));
      ctx.drawImage(this.flame,x+p*width-tongue/2+5*Math.sin(i+sway),y-h+6,tongue,h+9);
    }
    ctx.restore();
  }

  marker(ctx, x, y, half, progress, vertical=false, height=100) {
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffbf72';
    ctx.globalAlpha = .52+.42*progress;
    ctx.setLineDash([6,6]);
    ctx.beginPath();
    ctx.ellipse(x,y,half,9,0,0,Math.PI*2);
    if (vertical) {
      for (const dir of [-1,1]) {
        ctx.moveTo(x+dir*half,y);
        ctx.lineTo(x+dir*half,y-height);
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    const d = 9+5*progress;
    ctx.moveTo(x-d,y-19);
    ctx.lineTo(x,y-10);
    ctx.lineTo(x+d,y-19);
    ctx.stroke();
    ctx.restore();
  }

  draw(ctx, time, boss, projectiles, floor, quality) {
    const a = boss.action;
    if (a?.firePlan) {
      const progress = Math.min(1,a.t/a.wind);
      const facing = a.dir;
      const x = boss.x+facing*62;
      const y = floor-boss.y-66;
      if (a.t<a.wind) {
        this.tongues(ctx,x,y+26,37,100,time,.45+progress*.4,3,quality);
        if (a.spec.fire === 'wave') {
          ctx.save();
          ctx.strokeStyle = '#ffbf72';
          ctx.lineWidth = 2;
          ctx.setLineDash([8,7]);
          ctx.beginPath();
          ctx.moveTo(x,floor-9);
          ctx.lineTo(facing>0?1295:145,floor-9);
          ctx.stroke();
          ctx.restore();
        }
        if (a.spec.fire === 'barrage') {
          ctx.save();
          ctx.strokeStyle = '#ffc17e';
          ctx.globalAlpha = .34+.32*progress;
          ctx.setLineDash([3,8]);
          ctx.beginPath();
          for (const shot of a.firePlan.shots) {
            ctx.moveTo(x,floor-shot.y);
            for (let t=.09; t<=Math.min(2,shot.life); t+=.09) {
              ctx.lineTo(x+shot.vx*t,floor-shot.y-shot.vy*t-shot.gravity*t*t/2);
            }
          }
          ctx.stroke();
          ctx.restore();
        }
      }
      if (a.spec.fire === 'blade' && a.t < a.wind+a.spec.live) {
        this.tongues(ctx,x+facing*18,y+22,54,98,time,.80,4,quality);
      }
      for (const h of a.firePlan.zones) {
        const base = floor-h.y;
        if (h.age < h.delay) {
          const warning = Math.min(1,h.age/h.delay);
          this.marker(ctx,h.x,base,h.half,warning,h.kind==='meteor',h.height);
          if (h.kind === 'meteor' && warning > .48) {
            const y = base-h.height*(1-warning)/.52;
            this.tongues(ctx,h.x,y,33,84,time,.66,3,quality);
          }
        } else if (h.age < h.delay+h.duration) {
          const age = (h.age-h.delay)/h.duration;
          const height = h.kind==='meteor' ? Math.max(58,h.height*(1-age)) : h.height;
          if (quality.glow) {
            ctx.globalAlpha=.63*(1-age*.72);
            ctx.drawImage(this.firelight,h.x-h.half*1.5,base-13,h.half*3,29);
            ctx.globalAlpha=1;
          }
          if (quality.smoke) {
            ctx.save();
            ctx.globalAlpha = .19 + age*.35;
            const size = 64+age*72;
            for (let i=0; i<quality.smoke; i++) {
              const spread = h.half*(i-(quality.smoke-1)/2)+21*Math.sin(time*4+i);
              ctx.drawImage(this.smoke,h.x+spread-size/2,base-37-height*.45-age*63,size,size*.78);
            }
            ctx.restore();
          }
          this.tongues(ctx,h.x,base,h.half*1.75,height,time,.94-age*.46,h.kind==='floor'?10:6,quality);
        }
      }
    }
    for (const shot of projectiles) if (shot.kind) {
      const wave = shot.kind==='flameWave';
      const y = floor-shot.y;
      ctx.save();
      ctx.translate(shot.x,y);
      ctx.rotate(wave ? shot.dir*.55 : Math.atan2(-shot.vy,shot.vx)+Math.PI/2);
      this.tongues(ctx,0,26,wave?60:22,wave?83:85,time,.96,wave?6:3,quality);
      ctx.restore();
    }
    if (boss.phaseTime) {
      const weight = boss.phase===3 ? 1 : .73;
      this.tongues(ctx,boss.x,floor-boss.y,233,228,time,weight*boss.phaseTime,10,quality);
    }
  }
}
