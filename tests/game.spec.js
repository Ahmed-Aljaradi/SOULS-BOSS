import { test, expect } from '@playwright/test';

async function capture(page,name){
  if(process.env.SB_CAPTURE) await page.screenshot({path:'output/playwright/'+name+'.png',animations:'disabled',fullPage:name==='research'});
}

for (const native of [true,false]) {
  test('combat expands and the main menu restores its size '+(native?'with fullscreen':'inside the browser'),async({page})=>{
    if (!native) await page.addInitScript(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false}));
    await page.goto('./');
    const stage=page.locator('#stage');
    const menu=await stage.boundingBox();
    await page.getByRole('button',{name:'Start Game'}).click();
    await expect.poll(()=>page.evaluate(()=>{
      const bounds=document.querySelector('#stage').getBoundingClientRect();
      return {
        fullscreen:document.fullscreenElement?.id ?? null,
        coversViewport:Math.abs(bounds.width-innerWidth)<2 && Math.abs(bounds.height-innerHeight)<2
      };
    })).toEqual({fullscreen:native?'stage':null,coversViewport:true});
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await page.getByRole('button',{name:'Main Menu',exact:true}).click();
    await expect(page.getByRole('button',{name:'Start Game'})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.fullscreenElement?.id ?? null)).toBeNull();
    await expect.poll(async()=>Math.abs((await stage.boundingBox()).width-menu.width)).toBeLessThan(2);
  });
}

test('menu, controls, mode selection, pause, audio settings and restart work in the game',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('./');
  await expect(page.getByRole('heading',{name:'SOULS BOSS'})).toBeVisible();
  await capture(page,'menu');
  await page.locator('.guide-button').click();
  await expect(page.getByRole('dialog').getByText('Jump / double jump')).toBeVisible();
  await page.getByRole('button',{name:'Back'}).click();
  await page.getByRole('button',{name:'Classic Mode'}).click();
  await page.getByRole('button',{name:'Start Game'}).click();
  await expect(page.locator('#mode')).toHaveText('Classic Mode');
  await expect(page.getByRole('progressbar',{name:'Player health'})).toHaveAttribute('aria-valuenow','116');
  await page.keyboard.press('j');
  await expect(page.locator('#player-stamina')).toHaveAttribute('aria-valuenow','87');
  await page.waitForTimeout(480);
  await page.keyboard.down('d');
  await page.waitForTimeout(260);
  await page.keyboard.up('d');
  await page.keyboard.press('Space');
  await page.waitForTimeout(140);
  await page.keyboard.press('Space');
  await page.waitForTimeout(330);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading',{name:'Paused'})).toBeVisible();
  await page.getByRole('button',{name:'Audio Settings'}).click();
  await page.getByLabel('Reduced motion').check();
  await page.getByRole('button',{name:'Back'}).click();
  await page.getByRole('button',{name:'Resume'}).click();
  await page.keyboard.press('ShiftLeft');
  await page.waitForTimeout(260);
  await page.keyboard.press('k');
  await page.keyboard.down('l');
  await page.waitForTimeout(150);
  await page.keyboard.up('l');
  await page.keyboard.press('q');
  const arena=page.locator('#arena');
  const bounds=await arena.boundingBox();
  await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2,{button:'right'});
  await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Restart'}).click();
  await expect(page.getByRole('progressbar',{name:'Player health'})).toHaveAttribute('aria-valuenow','116');
  await expect(page.locator('#best')).toHaveText('Lv. 1');
  await page.reload();
  await expect(page.locator('#best')).toHaveText('Lv. 1');
  expect(errors).toEqual([]);
});

test('simulated victory offers a real upgrade and advances the next live duel',async({page})=>{
  await page.goto('./');
  await page.getByRole('button',{name:'AI vs AI'}).click();
  await page.getByRole('button',{name:'Set Up Duel'}).click();
  await page.getByLabel('Opponent style').selectOption('defensive');
  await page.getByLabel('Seed (optional)').fill('0');
  const feedbackHistory=await page.locator('#feedback').evaluateHandle(node => {
    const messages=new Set();
    new MutationObserver(()=>messages.add(node.textContent)).observe(node,{childList:true,subtree:true});
    return messages;
  });
  await page.getByRole('button',{name:'Watch Duel'}).click();
  await expect(page.locator('#level')).toHaveText('Level 1');
  await expect(page.getByRole('progressbar',{name:'Boss posture'})).toBeVisible();
  await page.waitForTimeout(1150);
  await capture(page,'arena');
  await expect.poll(()=>feedbackHistory.evaluate(messages=>[...messages].some(value=>value.includes('Perfect parry'))),{timeout:15000}).toBe(true);
  await capture(page,'parry');
  await expect.poll(()=>feedbackHistory.evaluate(messages=>[...messages].some(value=>value.includes('Posture broken'))),{timeout:15000}).toBe(true);
  await expect(page.getByRole('heading',{name:'BOSS DEFEATED'})).toBeVisible({timeout:45000});
  expect(await feedbackHistory.evaluate(messages=>messages.has('Critical counter'))).toBe(true);
  await expect(page.getByText('LEVEL UP',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/Iron Pulse/}).click();
  await expect(page.locator('#level')).toHaveText('Level 2');
  await expect(page.locator('#player-health')).toHaveAttribute('aria-valuemax','134');
  await expect(page.locator('#player-health')).toHaveAttribute('aria-valuenow','134');
  await expect(page.locator('#charges')).toHaveAttribute('aria-label','3 healing charges');
  await expect(page.locator('#best')).toHaveText('—');
});

test('human defeat records adaptive telemetry, persists learning, and supports keyboard retry',async({page})=>{
  await page.goto('./');
  await page.getByRole('button',{name:'Start Game'}).click();
  await expect(page.getByRole('heading',{name:'YOU DIED'})).toBeVisible({timeout:45000});
  await expect(page.getByText('Boss Level 1 · Personal best Level 1')).toBeVisible();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('souls-boss-v1')));
  expect(saved.model.updates).toBeGreaterThan(0);
  expect(saved.human[0].status).toBe('defeat');
  expect(saved.human[0].log.some(row=>row.update)).toBeTruthy();
  await page.keyboard.press('r');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('#player-health')).toHaveAttribute('aria-valuenow','116');
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Research Lab'}).click();
  await page.getByRole('button',{name:'Open Research Lab'}).click();
  await page.getByRole('button',{name:'Local human duels'}).click();
  await expect(page.getByRole('row',{name:/Adaptive 1 100.0%/})).toBeVisible();
  const attackTable=page.getByRole('table',{name:/A success means/});
  const firstMove=saved.human[0].log[0].move;
  const matching=saved.human[0].log.filter(decision=>decision.move===firstMove);
  const rate=(100*matching.filter(decision=>decision.dealt>0).length/matching.length).toFixed(1)+'%';
  const attackRow=attackTable.getByRole('row').filter({has:page.getByRole('rowheader',{name:firstMove,exact:true})});
  await expect(attackRow.getByRole('cell')).toHaveText([String(matching.length),rate]);
  await expect(page.getByRole('heading',{name:'Adaptive strategy over time'})).toBeVisible();
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await page.getByRole('button',{name:'Settings'}).click();
  await page.getByRole('button',{name:'Reset Learning'}).click();
  await page.getByRole('button',{name:'Reset Learning'}).click();
  const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('souls-boss-v1')));
  expect(after.model.updates).toBe(0);
  expect(after.human).toHaveLength(1);
});

test('reloading during an Adaptive duel keeps completed tactical updates',async({page})=>{
  await page.route('**/game/app.js',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text())+'\nexport { fight };'});
  });
  await page.goto('./');
  await page.getByRole('button',{name:'Start Game'}).click();
  await expect.poll(()=>page.evaluate(async()=>{
    const {fight}=await import('./game/app.js');
    return fight.status==='fight' ? fight.model.updates : 0;
  }),{timeout:20000}).toBeGreaterThan(0);
  const before=await page.evaluate(async()=>{
    const {fight}=await import('./game/app.js');
    return fight.model.updates;
  });
  await page.reload();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('souls-boss-v1')));
  expect(saved.model.updates).toBeGreaterThanOrEqual(before);
  expect(saved.human).toHaveLength(0);
});

test('Research Lab uses published data, filters by style, and separates local gameplay',async({page})=>{
  await page.goto('./');
  const data=await (await page.request.get('assets/benchmark.json')).json();
  await page.getByRole('button',{name:'Research Lab'}).click();
  const all=data.results.adaptive.all;
  const rate=(100*all.bossWins/all.n).toFixed(1)+'%';
  await expect(page.getByRole('row',{name:new RegExp('Adaptive '+all.n+' '+rate)})).toBeVisible();
  await expect(page.getByRole('img',{name:'Mean bounded reward by Bout'})).toBeVisible();
  const first=data.results.adaptive.rounds[0];
  await expect(page.locator('svg circle title').filter({hasText:'Adaptive · '+first.reward.toFixed(3)+' ('+first.n+' decisions)'})).toHaveCount(1);
  await capture(page,'research');
  await page.getByLabel('Opponent').selectOption('switching');
  await expect(page.getByRole('row',{name:/Adaptive 96/})).toBeVisible();
  await page.getByRole('button',{name:'Local human duels'}).click();
  await expect(page.getByText('Finish a Classic or Adaptive duel',{exact:false})).toBeVisible();
});

test('the default animation loop maintains smooth cadence on this browser runner',async({page},testInfo)=>{
  await page.goto('./');
  await page.getByRole('button',{name:'Start Game'}).click();
  const timing=await page.evaluate(()=>new Promise(resolve=>{
    const samples=[];
    let previous=0;
    function frame(now){
      if(previous) samples.push(now-previous);
      previous=now;
      if(samples.length<72) requestAnimationFrame(frame);
      else resolve(samples.sort((a,b)=>a-b));
    }
    requestAnimationFrame(frame);
  }));
  const median=timing[Math.floor(timing.length/2)];
  const p95=timing[Math.ceil(timing.length*.95)-1];
  testInfo.annotations.push({type:'render-timing',description:'Median '+median.toFixed(1)+' ms, p95 '+p95.toFixed(1)+' ms'});
  console.log('Canvas frame intervals: median '+median.toFixed(1)+' ms, p95 '+p95.toFixed(1)+' ms');
  expect(median).toBeLessThan(40);
  expect(p95).toBeLessThan(105);
});

test('graphics quality persists and reports rendered frames during fire-heavy combat',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/game/app.js',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text())+'\nexport { fight, art };'});
  });
  await page.goto('./');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  const selector=page.getByLabel('Graphics quality');
  const arena=page.locator('#arena');
  for (const [name,width] of [['low',835],['medium',1080],['high',1296],['ultra',1440]]) {
    await selector.selectOption(name);
    await expect(arena).toHaveAttribute('width',String(width));
  }
  await selector.selectOption('low');
  await page.reload();
  await expect(arena).toHaveAttribute('width','835');
  await page.getByRole('button',{name:'Start Game'}).click();
  const sample=await page.evaluate(async()=>{
    const {fight,art}=await import('./game/app.js');
    fight.player.hp=fight.player.maxHp=10000;
    fight.boss.hp=Math.ceil(fight.boss.maxHp*.20);
    fight.boss.phase=3;
    fight.startMove('hellfire');
    for(let i=0;i<15;i++) art.add({type:'fireImpact',x:400+i*40,y:0,half:60});
    return {particles:art.particles.length,capacity:art.quality.particles};
  });
  await expect(page.getByText('Hellfire Floor · Evade')).toBeVisible();
  const fps=page.locator('#frame-rate');
  await expect(fps).toHaveText(/^[1-9]\d* FPS$/);
  expect(sample.particles).toBe(sample.capacity);
  expect(errors).toEqual([]);
});


test('desktop menus remain clickable at normal and enlarged viewport equivalents',async({page})=>{
  // Keep the browser at each test viewport when combat starts.
  await page.addInitScript(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false}));
  for (const {width,height} of [{width:1920,height:1080},{width:1280,height:720},{width:1024,height:576},{width:853,height:480}]) {
    await page.setViewportSize({width,height});
    await page.goto('./');
    await page.getByRole('button',{name:'Start Game'}).waitFor();
    const help=page.getByRole('button',{name:'? Controls',exact:true});
    const mode=page.getByRole('button',{name:'Adaptive Mode'});
    const m=await mode.boundingBox(), h=await help.boundingBox();
    expect(m.y+m.height).toBeLessThan(h.y);
    await mode.click();
    await help.click();
    await expect(page.getByRole('dialog').getByText('Drop through platforms')).toBeVisible();
    await page.getByRole('button',{name:'Back'}).click();
    await page.getByRole('button',{name:'Settings',exact:true}).click();
    await expect(page.getByRole('dialog').getByText('Reduced motion')).toBeVisible();
    await page.getByRole('button',{name:'Back'}).click();
    await page.getByRole('button',{name:'Research Lab',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Research Lab'})).toBeVisible();
    await page.getByRole('button',{name:'Play',exact:true}).click();
    await page.getByRole('button',{name:'AI vs AI'}).click();
    await page.getByRole('button',{name:'Set Up Duel'}).click();
    await expect(page.getByRole('dialog').getByRole('combobox',{name:'Boss policy'})).toBeVisible();
    await page.getByRole('button',{name:'Back'}).click();
    await page.getByRole('button',{name:'Classic Mode'}).click();
    await page.getByRole('button',{name:'Start Game'}).click();
    await expect(page.locator('#mode')).toHaveText('Classic Mode');
  }
});

test('browser combat supports keyboard platform drops, aerial strikes and every fire tell',async({page})=>{
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/game/app.js',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text())+'\nexport { fight };'});
  });
  const clockStart = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({time:clockStart});
  await page.clock.pauseAt(new Date(clockStart.getTime()+60_000));
  await page.goto('./');
  await page.getByRole('button',{name:'Start Game'}).click();
  await page.evaluate(async()=>{
    const {fight}=await import('./game/app.js');
    fight.nextTurn=Infinity;
  });
  await page.keyboard.down('Space');
  await page.clock.runFor(700);
  await page.keyboard.up('Space');
  const terrain=()=>page.evaluate(async()=>{
    const {fight}=await import('./game/app.js');
    return {y:fight.player.y,platform:fight.player.platform?.id,aim:fight.player.action?.aerialAim};
  });
  expect((await terrain()).platform).toBe('west');
  await page.keyboard.down('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.up('ArrowDown');
  await page.clock.runFor(32);
  expect((await terrain()).platform).toBeUndefined();
  await page.keyboard.down('ArrowDown');
  await page.keyboard.press('KeyJ');
  await page.keyboard.up('ArrowDown');
  await page.clock.runFor(32);
  expect((await terrain()).aim).toBe('down');
  await page.clock.runFor(510);
  expect((await terrain()).y).toBe(0);
  for (const [hp,phase] of [[.65,'Infernal Sovereign'],[.29,'Abyssal Wrath']]) {
    await page.evaluate(async hp=>{
      const {fight}=await import('./game/app.js');
      fight.boss.hp=Math.floor(fight.boss.maxHp*hp);
    },hp);
    await page.clock.runFor(1050);
    await expect(page.locator('#phase')).toHaveText(phase);
  }
  for (const [key,label] of Object.entries({
    infernalWave:'Infernal Wave',eruption:'Flame Eruption',barrage:'Ember Barrage',burningSword:'Burning Sword',
    meteors:'Meteor Storm',crimsonLeap:'Crimson Leap',hellfire:'Hellfire Floor',flameCounter:'Flame Counter'
  })) {
    await page.evaluate(async key=>{
      const {fight}=await import('./game/app.js');
      fight.projectiles.length=0;
      Object.assign(fight.boss,{x:630,y:0,phase:3,stun:0,phaseTime:0});
      Object.assign(fight.player,{hp:116,x:420,y:0,invulnerable:0,stun:0});
      fight.startMove(key);
    },key);
    await page.clock.runFor(130);
    await expect(page.locator('#attack-notice')).toHaveText(label+(['burningSword','flameCounter'].includes(key)?' · Parryable':' · Evade'));
    await page.clock.runFor(key==='eruption'?980:1350);
    if (key==='eruption') await capture(page,'fire');
  }
  expect(errors).toEqual([]);
});
