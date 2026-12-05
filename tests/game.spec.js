import { test, expect } from '@playwright/test';

async function capture(page,name){
  if(process.env.SB_CAPTURE) await page.screenshot({path:'output/playwright/'+name+'.png',animations:'disabled',fullPage:name==='research'});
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
  await page.getByLabel('Seed (optional)').fill('71');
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
  await expect(page.locator('#feedback')).toContainText('Perfect parry');
  await capture(page,'parry');
  await expect(page.locator('#boss-posture')).toHaveAttribute('data-broken','true');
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
  await page.getByRole('button',{name:'Research Lab'}).click();
  await page.getByRole('button',{name:'Open Research Lab'}).click();
  await page.getByRole('button',{name:'Local human duels'}).click();
  await expect(page.getByRole('row',{name:/Adaptive 1 100.0%/})).toBeVisible();
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await page.getByRole('button',{name:'Settings'}).click();
  await page.getByRole('button',{name:'Reset Learning'}).click();
  await page.getByRole('button',{name:'Reset Learning'}).click();
  const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('souls-boss-v1')));
  expect(after.model.updates).toBe(0);
  expect(after.human).toHaveLength(1);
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
