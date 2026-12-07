import { expect, test } from '@playwright/test';

test('a standard DualShock layout plays the duel with separate guard and parry buttons',async({page})=>{
  await page.addInitScript(()=>{
    const pad={index:0,id:'DualShock 4 (STANDARD GAMEPAD)',mapping:'standard',connected:true,
      axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    window.testPad=pad;
    Object.defineProperty(navigator,'getGamepads',{value:()=>pad.connected?[pad]:[null]});
  });
  await page.route('**/game/app.js',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text())+'\nexport { fight };'});
  });
  const startTime=new Date('2026-01-01T00:00:00Z');
  await page.clock.install({time:startTime});
  await page.clock.pauseAt(new Date(startTime.getTime()+60_000));
  await page.goto('./');
  const button=(index,pressed)=>page.evaluate(({index,pressed})=>{
    window.testPad.buttons[index]={pressed,value:Number(pressed)};
  },{index,pressed});
  const advance=ms=>page.clock.runFor(ms);
  const tap=async index=>{
    await button(index,true);
    await advance(34);
    await button(index,false);
    await advance(34);
  };
  const inspect=()=>page.evaluate(async()=>{
    const {fight}=await import('./game/app.js');
    const {player:p,boss:b}=fight;
    return {x:p.x,y:p.y,jumps:p.jumps,platform:p.platform?.id,action:p.action?.type,aim:p.action?.aerialAim,
      hp:p.hp,bossHP:b.hp,posture:b.posture,block:p.block,parry:p.parry,charges:p.charges,invulnerable:p.invulnerable};
  });
  await expect(page.getByRole('button',{name:'Start Game'})).toBeEnabled();
  await tap(0);
  await expect(page.locator('#level')).toHaveText('Level 1');
  await page.evaluate(async()=>{
    const {fight}=await import('./game/app.js');
    fight.nextTurn=Infinity;
  });

  await tap(9);
  await expect(page.getByRole('heading',{name:'Paused'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Resume'})).toBeFocused();
  await tap(13);
  await tap(13);
  await expect(page.getByRole('button',{name:'Controls',exact:true})).toBeFocused();
  await tap(0);
  await expect(page.getByRole('heading',{name:'Controls'})).toBeVisible();
  await expect(page.getByRole('row',{name:/Perfect parry.*L2/})).toBeVisible();
  await tap(1);
  await tap(9);
  await expect(page.getByRole('dialog')).toBeHidden();

  const before=await inspect();
  await page.evaluate(()=>{window.testPad.axes[0]=.25;});
  await advance(120);
  expect((await inspect()).x).toBe(before.x);
  await page.evaluate(()=>{window.testPad.axes[0]=-.85;});
  await advance(190);
  const moving=await inspect();
  await page.evaluate(()=>{window.testPad.axes[0]=-.22;});
  await advance(100);
  expect((await inspect()).x).toBeLessThan(moving.x);
  await page.evaluate(()=>{window.testPad.axes[0]=0;});
  await advance(75);
  expect((await inspect()).x).toBeLessThan(before.x-28);

  await button(0,true);
  await advance(230);
  await button(0,false);
  await advance(35);
  await button(0,true);
  await advance(51);
  expect((await inspect()).jumps).toBe(2);
  await button(13,true);
  await tap(5);
  expect(await inspect()).toMatchObject({action:'light',aim:'down'});
  await button(13,false);
  await advance(220);
  await button(0,false);
  await advance(1000);
  expect((await inspect()).platform).toBe('west');
  await page.evaluate(async()=>{const {fight}=await import('./game/app.js'); fight.freeze=.14;});
  await button(13,true);
  await button(0,true);
  await advance(34);
  await button(0,false);
  await button(13,false);
  await advance(155);
  expect((await inspect()).platform).toBeUndefined();
  await advance(480);
  expect((await inspect()).y).toBe(0);

  await tap(7);
  expect((await inspect()).action).toBe('heavy');
  await advance(710);
  await tap(1);
  expect((await inspect()).action).toBe('dash');
  await advance(520);

  const setSwordStrike=()=>page.evaluate(async()=>{
    const {fight}=await import('./game/app.js');
    const {player:p,boss:b}=fight;
    Object.assign(p,{facing:1,stun:0,invulnerable:0,stamina:100,parryCooldown:0});
    Object.assign(b,{x:p.x+72,stun:0});
    fight.freeze=0;
    fight.startMove('slash');
    b.action.t=b.action.wind-.061;
  });
  await setSwordStrike();
  const base=await inspect();
  await button(4,true);
  await advance(35);
  expect(await inspect()).toMatchObject({parry:0});
  expect((await inspect()).block).toBeGreaterThan(0);
  await advance(100);
  const guarded=await inspect();
  expect(guarded.hp).toBeLessThan(base.hp);
  expect(guarded.bossHP).toBe(base.bossHP);
  await button(4,false);
  await advance(200);
  await setSwordStrike();
  await button(6,true);
  await advance(115);
  await button(6,false);
  expect(await inspect()).toMatchObject({hp:guarded.hp,bossHP:base.bossHP-14,posture:38});
  await expect(page.getByText('Perfect parry',{exact:true})).toBeVisible();
  await advance(870);
  await tap(2);
  expect(await inspect()).toMatchObject({action:'heal',charges:2});
  await advance(1020);

  await button(15,true);
  await advance(140);
  expect((await inspect()).x).toBeGreaterThan(guarded.x);
  await page.evaluate(()=>{window.testPad.connected=false;});
  await advance(160);
  const settled=(await inspect()).x;
  await advance(160);
  expect((await inspect()).x).toBe(settled);
  await page.keyboard.press('KeyJ');
  await advance(35);
  expect((await inspect()).action).toBe('light');
});
