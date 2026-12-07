import { test, expect } from '@playwright/test';

test.use({storageState:{cookies:[],origins:[]}});

test('the first duel plays the opening and never repeats after a skip',async({page})=>{
  await page.route('**/game/app.js',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:(await response.text())+'\nexport { opening, sound };'});
  });
  await page.goto('./');
  await page.getByRole('button',{name:'Start Game'}).click();
  const opening=page.getByRole('region',{name:'Opening Cinematic'});
  await expect(opening).toBeVisible();
  await expect(page.locator('#hud')).toBeHidden();
  await expect(opening.locator('.opening-title')).toHaveText('The Kingdom of Veyr');
  await expect(opening.locator('.opening-caption')).toContainText('مملكة');
  const audio=await page.evaluate(async()=>{
    const {opening,sound}=await import('./game/app.js');
    const tracks=await Promise.all([sound.buffer('narration'),sound.buffer('overture')]);
    return {clock:Boolean(opening.clock),durations:tracks.map(track=>Math.round(track?.duration ?? 0))};
  });
  expect(audio).toEqual({clock:true,durations:[40,40]});
  await opening.getByRole('button',{name:'Switch subtitle language'}).click();
  await expect(opening.locator('.opening-caption')).toContainText('kingdom of Veyr');
  await opening.getByRole('button',{name:'Skip Cinematic'}).click();
  await expect(opening).toBeHidden();
  await expect(page.locator('#level')).toHaveText('Level 1');
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await page.getByRole('button',{name:'Restart'}).click();
  await expect(opening).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:'Start Game'}).click();
  await expect(opening).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
});

test('all five shots play in sequence and reveal the live arena before the fight',async({page})=>{
  // Exercise the visual clock used when audio decoding is blocked.
  await page.route(/\/(?:assets\/audio|audio-data)\/(?:narration|overture)(?:\.mp3)?$/,route=>route.abort());
  const start=new Date('2026-01-01T00:00:00Z');
  await page.clock.install({time:start});
  await page.clock.pauseAt(new Date(start.getTime()+60000));
  await page.goto('./');
  await page.getByRole('button',{name:'Start Game'}).click();
  const title=page.locator('.opening-title');
  await expect(title).toHaveText('The Kingdom of Veyr');
  for (const [offset,name] of [[8100,'The King’s Vow'],[8000,'The Hollow Sovereign'],
    [7800,'The Wanderer'],[8000,'The Ruined Cathedral']]) {
    await page.clock.runFor(offset);
    await expect(title).toHaveText(name);
    await expect(page.locator('#hud')).toBeHidden();
  }
  await expect(page.locator('#opening')).toHaveClass(/opening-live/);
  await page.clock.runFor(8500);
  await expect(page.locator('#opening')).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('souls-boss-intro-seen-v1'))).toBe('1');
});
