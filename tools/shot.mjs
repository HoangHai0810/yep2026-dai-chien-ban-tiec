// Chup dien thoai + LED ban RTS, keo quan that bang chuot.
import { chromium } from '/home/hatch/workspace/ct-harness/node_modules/playwright-core/index.mjs';
const BASE = process.env.BASE || 'http://localhost:3316';
const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome' });
const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
await phone.goto(BASE + '/');
await phone.fill('#name', 'Hải Anh');
await phone.fill('#table', '5');
await phone.click('#joinBtn');
await phone.waitForTimeout(2500);
// keo tu giua man (thanh cua minh o tam) sang phai
await phone.mouse.move(195, 400);
await phone.mouse.down();
await phone.mouse.move(285, 370, { steps: 12 });
await phone.waitForTimeout(400);
await phone.screenshot({ path: 'docs/img/dien-thoai-rts-v6-0305.png' });
await phone.mouse.up();
await phone.waitForTimeout(3500);
await phone.screenshot({ path: 'docs/img/dien-thoai-rts-v6-chiem-0305.png' });
const dims = await phone.evaluate(() => ({ scrollHeight: document.documentElement.scrollHeight, innerHeight }));
console.log('phone dims', JSON.stringify(dims));
const stage = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await stage.goto(BASE + '/stage.html');
await stage.waitForTimeout(9000);
await stage.screenshot({ path: 'docs/img/led-rts-v6-0305.png' });
await browser.close();
console.log('shots done');
