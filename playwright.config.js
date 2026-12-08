import { defineConfig } from '@playwright/test';
import { openingSeenKey } from './game/opening.js';

const baseURL=process.env.SB_BASE_URL || 'http://127.0.0.1:4173';
export default defineConfig({
  testDir:'tests',
  testMatch:'*.spec.js',
  timeout:65000,
  expect:{ timeout:6000 },
  workers:1,
  reporter:'line',
  use:{
    baseURL,
    storageState:{cookies:[],origins:[{origin:new URL(baseURL).origin,
      localStorage:[{name:openingSeenKey,value:'1'}]}]},
    browserName:'chromium',
    channel:process.env.SB_BROWSER_CHANNEL || undefined,
    viewport:{width:1440,height:900},
    trace:'retain-on-failure'
  },
  webServer:process.env.SB_BASE_URL ? undefined : {
    command:'node scripts/serve.js', url:baseURL, reuseExistingServer:!process.env.CI
  }
});
