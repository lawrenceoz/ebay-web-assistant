// All order and recipient values below are fabricated test fixtures.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const script = path.join(__dirname, '..', 'ebay-web-assistant.user.js');
const CACHE_KEY = 'ebay-web-assistant:remembered-settings:v2';
const fixtureUrl = 'https://www.ebay.com.au/mesh/ord/details?synthetic-fixture=1';
const defaultFields = ['Example McName', 'PO BOX 000', 'Darwin', 'Northern Territory', '0800', 'Australia'];
let browser;
test.before(async () => {
    browser = await chromium.launch({
        headless: true,
        ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
        args: ['--no-sandbox']
    });
});
test.after(async () => { if (browser) await browser.close(); });

function html(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function fieldsMarkup(fields) {
    return fields.map(text => '<span class="tooltip__host clickable">' + html(text) + '</span>').join('<br>');
}
async function fixture(t, { fields = defaultFields, second = null, phone = '0000 000 000', gmCache = null, restrictive = false, wrapping = false, copyTitle = null } = {}) {
    const context = await browser.newContext({ viewport: { width: 1024, height: 900 } });
    t.after(async () => context.close());
    const unexpected = [];
    const titleAttr = copyTitle === null ? '' : ' title="' + html(copyTitle) + '"';
    await context.route('**/*', async route => {
        if (route.request().url() !== fixtureUrl) {
            unexpected.push(route.request().url());
            await route.abort();
            return;
        }
        await route.fulfill({
            // Playwright encodes this fixture string as UTF-8. Declare it
            // explicitly so Chromium does not decode Unicode as Windows-1252.
            contentType: 'text/html; charset=utf-8',
            ...(restrictive ? {headers: {'Content-Security-Policy': "default-src 'none'; script-src 'none'; style-src 'none'; img-src 'self' blob: data:; require-trusted-types-for 'script'; trusted-types 'none'"}} : {}),
            body: '<!doctype html><meta charset="utf-8"><title>Synthetic order fixture (not live eBay)</title><link rel="icon" href="data:,">' +
                '<div class="address" id="primary">' + fieldsMarkup(fields) + '</div>' +
                (second ? '<div class="address" id="secondary">' + fieldsMarkup(second) + '</div>' : '') +
                (phone ? '<div class="phone ship-itm"><span class="tooltip__host clickable">' + html(phone) + '</span></div>' : '') +
                (wrapping ? '<div id="copy-row" style="display:flex;flex-wrap:wrap;justify-content:flex-end;width:150px;gap:3px"><span id="unrelated-note" style="width:80px">Note</span><button id="copy" aria-label="Copy address to clipboard."' + titleAttr + '><span>Copy</span></button></div>' :
                    '<button id="copy" aria-label="Copy address to clipboard."' + titleAttr + '><span>Copy</span></button>') +
                '<button id="unrelated">Unrelated</button>'
        });
    });
    const page = await context.newPage();
    await page.goto(fixtureUrl);
    if (gmCache !== null) {
        // Browser fixture mocks manager-scoped APIs only. It does not prove a
        // real userscript manager sandbox/permissions installation.
        await page.evaluate(initial => {
            window.__gmCache = { ...initial }; window.__gmCalls = [];
            window.GM_getValue = (key, fallback) => { window.__gmCalls.push(['get', key]); return Object.hasOwn(window.__gmCache, key) ? window.__gmCache[key] : fallback; };
            window.GM_setValue = (key, value) => { window.__gmCalls.push(['set', key]); window.__gmCache[key] = value; };
            window.GM_deleteValue = key => { window.__gmCalls.push(['delete', key]); delete window.__gmCache[key]; };
        }, gmCache);
    }
    // The real manager executes userscript code independently of an inline
    // page script. Model that execution for inherited-policy fixtures using
    // Playwright's test evaluation, never a script injection into the popup.
    if (restrictive) await page.evaluate(fs.readFileSync(script,'utf8'));
    else await page.addScriptTag({ path: script });
    return { context, page, unexpected };
}
async function openPopup(page, trigger = '#copy span', expandLayout = true) {
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator(trigger).dblclick()]);
    await popup.waitForLoadState('domcontentloaded');
    await popup.locator('#page').waitFor();
    await popup.waitForFunction(() => !!document.querySelector('#addresses').style.left);
    assert.equal(popup.url(), 'about:blank');
    assert.equal(await popup.evaluate(() => document.URL), 'about:blank');
    if (await page.evaluate(() => typeof window.GM_getValue === 'function')) {
        await popup.waitForFunction(() => !document.getElementById('remember-settings').disabled);
    }
    // Existing layout regression cases exercise the same inputs as before.
    // RC12 starts with advanced controls collapsed; open the native summary
    // before interacting. New toolbar cases explicitly keep it collapsed.
    if (expandLayout) await popup.locator('#layout-options > summary').click();
    return popup;
}
async function readInline(popup, field) {
    return popup.locator('#addresses').evaluate((el, prop) => el.style[prop], field);
}
async function expectNearMm(actual, expected, tolerance = 0.2) {
    assert.ok(Math.abs(Number.parseFloat(actual) - expected) <= tolerance, actual + ' is not near ' + expected + 'mm');
}
async function expectAlertWithoutPopup(page, trigger, contains) {
    let message;
    let opened = 0;
    const register = () => opened++;
    page.on('popup', register);
    page.once('dialog', async dialog => { message = dialog.message(); await dialog.accept(); });
    await page.locator(trigger).dblclick();
    assert.match(message || '', contains);
    assert.equal(opened, 0);
    page.off('popup', register);
}

async function setXY(popup, x, y) {
    await popup.locator('#position-x').fill(String(x));
    await popup.locator('#position-y').fill(String(y));
    await popup.locator('#position-y').press('Tab');
}
async function assertXY(popup, x, y) {
    const actual = await popup.evaluate(() => {
        const page = document.getElementById('page'), p = page.getBoundingClientRect();
        const b = document.getElementById('addresses').getBoundingClientRect();
        const scale = p.width / Number.parseFloat(page.style.width);
        return { x: (b.left - p.left) / scale, y: (b.top - p.top) / scale };
    });
    await expectNearMm(await popup.locator('#position-x').inputValue(), x);
    await expectNearMm(await popup.locator('#position-y').inputValue(), y);
    await expectNearMm(actual.x, x);
    await expectNearMm(actual.y, y);
}

test('source contains no hard-coded remote image, actual requests, remote update or telemetry', () => {
    const src = fs.readFileSync(script, 'utf8');
    assert.doesNotMatch(src, /googleusercontent|https?:\/\/[^\s"']+\.(?:png|jpe?g|gif|webp)|@require|@downloadURL|@updateURL|\bfetch\s*\(|XMLHttpRequest|sendBeacon\s*\(/i);
});
test('copy double-click restores original normal A4 default and single click stays native', async t => {
    const { page, context, unexpected } = await fixture(t);
    await page.evaluate(() => {
        window.singleClicks = 0; window.unrelatedDouble = 0;
        document.getElementById('copy').addEventListener('click', () => window.singleClicks++);
        document.getElementById('unrelated').addEventListener('dblclick', () => window.unrelatedDouble++);
    });
    await page.locator('#copy span').click();
    await page.locator('#unrelated').dblclick();
    assert.equal(await page.evaluate(() => window.singleClicks), 1);
    assert.equal(await page.evaluate(() => window.unrelatedDouble), 1);
    assert.equal(context.pages().length, 1);
    const popup = await openPopup(page);
    assert.equal(context.pages().length, 2);
    assert.equal(await popup.locator('.recipient').textContent(), 'To: Example McName');
    assert.equal(await popup.locator('.street-line').allTextContents().then(a => a[0]), 'PO BOX 000');
    assert.equal(await popup.locator('.locality').textContent(), 'Darwin, NT 0800');
    assert.equal(await popup.locator('.phone-number').textContent(), '0000 000 000');
    assert.equal(await popup.locator('#layout').inputValue(), 'original');
    assert.equal(await popup.locator('#show-sender').isChecked(), true);
    assert.equal(await popup.locator('#sender-address').isVisible(), false);
    assert.equal(await popup.locator('#aviation-declaration').isVisible(), false);
    assert.equal(await popup.locator('#phone-number').isVisible(), false);
    assert.equal(await popup.locator('#delivery-note').isVisible(), false);
    assert.equal(await popup.locator('#handling-label').isVisible(), false);
    await popup.locator('#layout').selectOption('original');
    await expectNearMm(await readInline(popup, 'top'), 120);
    await expectNearMm(await readInline(popup, 'left'), 26);
    assert.equal(await readInline(popup, 'transform'), 'none');
    assert.equal(await popup.locator('#local-image').getAttribute('src'), null);
    assert.equal(await popup.evaluate(() => window.opener), null);
    assert.deepEqual(unexpected, []);
});
test('address double-click rotates and retains the 70mm/26mm defaults, centering and reset', async t => {
    const { page, unexpected } = await fixture(t);
    const popup = await openPopup(page, '#primary span:first-child');
    assert.equal(await popup.locator('#layout').inputValue(), 'original');
    assert.equal(await popup.locator('#delivery-note').isVisible(), false);
    assert.equal(await popup.locator('#handling-label').isVisible(), false);
    await popup.locator('#layout').selectOption('original');
    await expectNearMm(await readInline(popup, 'top'), 70);
    await expectNearMm(await readInline(popup, 'left'), 26);
    assert.equal(await readInline(popup, 'transform'), 'rotate(90deg)');
    assert.equal(await popup.locator('#handling-label').isVisible(), false);
    await popup.locator('.recipient').dblclick();
    assert.notEqual(await readInline(popup, 'top'), '70mm');
    await popup.locator('.recipient').dblclick();
    await expectNearMm(await readInline(popup, 'top'), 70);
    await popup.locator('.recipient').dblclick();
    await popup.keyboard.press('Escape');
    await expectNearMm(await readInline(popup, 'top'), 70);
    await expectNearMm(await readInline(popup, 'left'), 26);
    assert.deepEqual(unexpected, []);
});
test('valid optional company and explicit locality suffix, escaped text, no network or script injection', async t => {
    const fields = ['Example <img src=x onerror=alert(1)>', 'Example eBay: & Company', 'Unit 4 / 8 Sample Road, Exampleville', 'Exampleville', 'New South Wales', '2000', 'Australia'];
    const { page, unexpected } = await fixture(t, { fields });
    const popup = await openPopup(page);
    assert.equal(await popup.locator('.recipient').textContent(), 'To: Example <img src=x onerror=alert(1)>');
    assert.deepEqual(await popup.locator('.street-line').allTextContents(), ['Example eBay: & Company', 'Unit 4 / 8 Sample Road']);
    assert.equal(await popup.locator('.locality').textContent(), 'Exampleville, NSW 2000');
    assert.equal(await popup.locator('img').count(), 1);
    assert.deepEqual(unexpected, []);
});
test('five/six fields without country, preserve suffix ambiguity and omit absent phone', async t => {
    const fields = ['Example Recipient', '4 Newtown', 'Town', 'NSW', '2000'];
    const { page } = await fixture(t, { fields, phone: '' });
    const popup = await openPopup(page);
    assert.deepEqual(await popup.locator('.street-line').allTextContents(), ['4 Newtown']);
    assert.equal(await popup.locator('.locality').textContent(), 'Town, NSW 2000');
    assert.equal(await popup.locator('.phone-number').isVisible(), false);
});
test('validated recipient country starts hidden, prints on demand, collapses and remembers only visibility', async t => {
    const fields = ['Example Recipient', '8 Sample Road', 'Town', 'NSW', '2000', 'aU'];
    const { page, unexpected } = await fixture(t, { fields, gmCache: {} });
    const popup = await openPopup(page);
    const country = popup.locator('#recipient-country');
    const toggle = popup.locator('#show-country');
    const block = popup.locator('#addresses');
    assert.equal(await toggle.isChecked(), false);
    assert.equal(await country.boundingBox(), null);
    assert.equal(await country.textContent(), 'Australia');
    assert.equal(await country.evaluate(node => node.previousElementSibling.className), 'locality');
    const baseline = await block.boundingBox();
    await toggle.check();
    assert.equal(await country.isVisible(), true);
    const visible = await block.boundingBox();
    assert.ok(visible.height > baseline.height);
    await expectNearMm(visible.height - baseline.height, (await country.boundingBox()).height, 0.3);
    await popup.emulateMedia({ media: 'print' });
    assert.equal(await country.isVisible(), true);
    assert.equal(await popup.locator('.toolbar').isVisible(), false);
    await popup.emulateMedia({ media: 'screen' });
    await toggle.uncheck();
    assert.equal(await country.boundingBox(), null);
    await expectNearMm((await block.boundingBox()).height, baseline.height, 0.3);
    await popup.locator('#rotation').selectOption('90');
    await setXY(popup, 30, 40);
    const rotatedBaseline = await block.boundingBox();
    await toggle.check();
    assert.ok((await block.boundingBox()).width > rotatedBaseline.width);
    await assertXY(popup, 30, 40);
    // Trusted control changes save automatically.
    const stored = await page.evaluate(key => window.__gmCache[key], CACHE_KEY);
    assert.equal(stored.flags['show-country'], true);
    assert.doesNotMatch(JSON.stringify(stored), /Australia|Example Recipient|Town/);
    await country.click({ button: 'right' });
    assert.equal(await toggle.isChecked(), false);
    assert.equal(await country.boundingBox(), null);
    await expectNearMm((await block.boundingBox()).width, rotatedBaseline.width, 0.3);
    await assertXY(popup, 30, 40);
    await toggle.check();
    await popup.close();
    const fresh = await openPopup(page, '#primary span:first-child');
    assert.equal(await fresh.locator('#show-country').isChecked(), true);
    assert.equal(await fresh.locator('#recipient-country').isVisible(), true);
    await fresh.locator('#show-country').uncheck();
    assert.equal(await fresh.locator('#recipient-country').boundingBox(), null);
    await fresh.close();
    const freshOff = await openPopup(page);
    assert.equal(await freshOff.locator('#show-country').isChecked(), false);
    assert.deepEqual(unexpected, []);
    const inferred = await fixture(t, { fields: fields.slice(0, -1) });
    const inferredPopup = await openPopup(inferred.page);
    await inferredPopup.locator('#show-country').check();
    assert.equal(await inferredPopup.locator('#recipient-country').textContent(), 'Australia');
});
test('foreign, missing or ambiguous address layout safely fails', async t => {
    const first = await fixture(t, { fields: ['Example', '1 Sample Road', 'Sample City', 'California', '90210', 'United States'] });
    await expectAlertWithoutPopup(first.page, '#copy', /Unable to validate/);
    const explicitForeign = await fixture(t, { fields: ['Example', '1 Sample Road', 'Sample City', 'NSW', '2000', 'New Zealand'] });
    // A recognizable AU state/postcode pair before an unfamiliar tail is rejected as ambiguous.
    await expectAlertWithoutPopup(explicitForeign.page, '#copy', /Multiple or ambiguous shipping addresses detected/);
    const second = await fixture(t, { fields: ['Example', '1 Sample Road', 'Sample City', 'NSW', '', 'Australia'] });
    await expectAlertWithoutPopup(second.page, '#copy', /Unable to validate/);
    const third = await fixture(t, { fields: ['Example', '1 Sample Road', 'Sample City', 'NSW'] });
    await expectAlertWithoutPopup(third.page, '#copy', /incomplete/);
});
test('multiple address blocks refuse global copy but targeted block opens without unscoped phone', async t => {
    const fields = ['Other Example', '123 Example Road', 'Exampleville', 'VIC', '3000', 'Australia'];
    const { page } = await fixture(t, { second: fields });
    await expectAlertWithoutPopup(page, '#copy', /single shipping address/);
    const popup = await openPopup(page, '#secondary span:first-child');
    assert.equal(await popup.locator('.recipient').textContent(), 'To: Other Example');
    assert.equal(await popup.locator('.phone-number').isVisible(), false);
});
test('repeated address rows and nested populated address containers refuse to print', async t => {
    const repeated = await fixture(t, { fields: ['Name A', 'Street A', 'Town A', 'NSW', '2000', 'Name B', 'Street B', 'Town B', 'VIC', '3000'] });
    await expectAlertWithoutPopup(repeated.page, '#copy', /Multiple or ambiguous/);
    const nested = await fixture(t, { second: ['Name B', 'Street B', 'Town B', 'VIC', '3000', 'Australia'] });
    await nested.page.evaluate(() => document.getElementById('primary').append(document.getElementById('secondary')));
    await expectAlertWithoutPopup(nested.page, '#primary > span:first-child', /Nested shipping address/);
});
test('pointer drag, Escape and right-click optional fields remain functional', async t => {
    const { page } = await fixture(t);
    const popup = await openPopup(page);
    await popup.locator('#layout').selectOption('original');
    const handle = popup.locator('#dragHandle');
    await handle.scrollIntoViewIfNeeded();
    const box = await handle.boundingBox();
    await popup.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await popup.mouse.down();
    await popup.mouse.move(box.x + box.width / 2 + 41, box.y + box.height / 2 - 24);
    await popup.mouse.up();
    assert.ok(Number.parseFloat(await readInline(popup, 'left')) > 34);
    assert.ok(Number.parseFloat(await readInline(popup, 'top')) < 118);
    await popup.keyboard.press('Escape');
    await expectNearMm(await readInline(popup, 'top'), 120);
    await expectNearMm(await readInline(popup, 'left'), 26);
    await popup.locator('#show-phone').check();
    assert.equal(await popup.locator('#phone-number').isVisible(), true);
    await popup.locator('#phone-number').click({ button: 'right' });
    assert.equal(await popup.locator('#phone-number').isVisible(), false);
    assert.equal(await popup.locator('#show-phone').isChecked(), false);
    await popup.locator('#delivery-template').selectOption('safe-place');
    await popup.locator('#delivery-note').click({ button: 'right' });
    assert.equal(await popup.locator('#delivery-note').isVisible(), false);
    assert.equal(await popup.locator('#delivery-template').inputValue(), 'none');
});
test('paper presets, custom bounds, save layout only, and print stylesheet', async t => {
    const { page } = await fixture(t, { gmCache: {} });
    const popup = await openPopup(page);
    await popup.locator('#paper').selectOption('DL');
    assert.equal(await popup.locator('#page').evaluate(e => e.style.width), '220mm');
    assert.equal(await popup.locator('#page').evaluate(e => e.style.height), '110mm');
    assert.match(await popup.locator('#paper-rule').textContent(), /220mm 110mm/);
    for (const [size, width, height] of [['C6', 162, 114], ['C5', 229, 162], ['US10', 241.3, 104.8]]) {
        await popup.locator('#paper').selectOption(size);
        assert.equal(await popup.locator('#page').evaluate(e => e.style.width), width + 'mm');
        assert.equal(await popup.locator('#page').evaluate(e => e.style.height), height + 'mm');
    }
    await popup.locator('#paper').selectOption('custom');
    await popup.locator('#paper-width').fill('240');
    await popup.locator('#paper-height').fill('110');
    await popup.locator('#font-size').fill('12');
    await setXY(popup, 30, 25);
    // Trusted control changes save automatically.
    assert.equal(await popup.locator('#page').evaluate(e => e.style.width), '240mm');
    assert.equal(await popup.locator('#page').evaluate(e => e.style.height), '110mm');
    const stored = await page.evaluate(key => window.__gmCache[key], CACHE_KEY);
    assert.equal(stored.paper, 'custom'); assert.equal(stored.font, 12);
    assert.deepEqual(stored.placements, [{ paper: 'custom', width: 240, height: 110, preset: 'original', x: 30, y: 25, rotation: 0 }]);
    await popup.evaluate(() => { window.printCalls = 0; window.print = () => window.printCalls++; window.confirm = () => true; });
    await popup.locator('#paper-width').fill('50');
    await popup.locator('#print').click();
    assert.equal(await popup.evaluate(() => window.printCalls), 0);
    await popup.locator('#paper-width').fill('240');
    await popup.locator('#print').click();
    assert.equal(await popup.evaluate(() => window.printCalls), 1);
    await popup.emulateMedia({ media: 'print' });
    assert.equal(await popup.locator('.toolbar').isVisible(), false);
    assert.equal(await popup.locator('#dragHandle').isVisible(), false);
    await popup.close();
    const again = await openPopup(page);
    assert.equal(await again.locator('#paper').inputValue(), 'custom');
    assert.equal(await again.locator('#font-size').inputValue(), '12');
    await assertXY(again, 30, 25);
});
test('local image opt-in, rotated placement preserved during replacement, MIME restricted', async t => {
    const { page, unexpected } = await fixture(t);
    const popup = await openPopup(page, '#primary span:first-child');
    await setXY(popup, 30, 35);
    assert.equal(await popup.locator('#local-image').isVisible(), false);
    const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1cAAAAASUVORK5CYII=', 'base64');
    await popup.locator('#local-file').setInputFiles({ name: 'synthetic-pixel.png', mimeType: 'image/png', buffer: pixel });
    await popup.locator('#local-image').waitFor({ state: 'visible' });
    assert.match(await popup.locator('#local-image').getAttribute('src'), /^blob:/);
    await assertXY(popup, 30, 35);
    const tall = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAAyCAIAAAD5rp3eAAAAEklEQVR4nGP4z8AARAyjFC0oAICaY530ZJedAAAAAElFTkSuQmCC', 'base64');
    await popup.locator('#local-file').setInputFiles({ name: 'synthetic-tall.png', mimeType: 'image/png', buffer: tall });
    await popup.locator('#local-image').waitFor({ state: 'visible' });
    await assertXY(popup, 30, 35);
    await popup.locator('#remove-image').click();
    assert.equal(await popup.locator('#local-image').getAttribute('src'), null);
    await popup.locator('#local-file').setInputFiles({ name: 'untrusted.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
    assert.match(await popup.locator('#status').textContent(), /Choose a PNG/);
    assert.equal(await popup.locator('#local-image').getAttribute('src'), null);
    await popup.locator('#local-file').setInputFiles({name:'synthetic-corrupt.png',mimeType:'image/png',buffer:Buffer.from('not a raster')});
    await popup.waitForFunction(()=>document.getElementById('status').textContent.includes('could not be opened'));
    assert.equal(await popup.locator('#local-image').getAttribute('src'),null);
    assert.equal(await popup.locator('#remove-image').isVisible(),false);
    assert.deepEqual(unexpected, []);
});
test('sender-area image fits or warns independently of recipient, declaration and icon rows in screen and print', async t => {
    const {page,unexpected}=await fixture(t,{gmCache:{}});
    // Generated, non-identifying raster image; nothing is read from a user file.
    const sample=await page.evaluate(()=>{
        const canvas=document.createElement('canvas');canvas.width=600;canvas.height=180;
        const ctx=canvas.getContext('2d');ctx.fillStyle='black';ctx.fillRect(0,0,600,180);
        return canvas.toDataURL('image/png').split(',')[1];
    });
    const popup=await openPopup(page);
    const img=popup.locator('#local-image');
    assert.equal(await img.evaluate(node=>node.parentElement.id),'page');
    assert.equal(await popup.locator('#delivery-icon').isVisible(),false);
    assert.equal(await popup.locator('#handling-icon').isVisible(),false);
    await popup.locator('#local-file').setInputFiles({name:'synthetic-wide.png',mimeType:'image/png',buffer:Buffer.from(sample,'base64')});
    await img.waitFor({state:'visible'});
    const rects=()=>popup.evaluate(()=>{
        const p=document.getElementById('page'),pr=p.getBoundingClientRect(),scale=pr.width/parseFloat(p.style.width);
        const box=id=>{
            const node=document.getElementById(id);if(node.hidden)return null;
            const r=node.getBoundingClientRect();
            return {x:(r.left-pr.left)/scale,y:(r.top-pr.top)/scale,w:r.width/scale,h:r.height/scale};
        };
        return {image:box('local-image'),sender:box('sender-address'),recipient:box('addresses'),width:parseFloat(p.style.width),height:parseFloat(p.style.height)};
    });
    const assertSafe=async({visible=false}={})=>{
        const {image,sender,recipient,width,height}=await rects();
        if(!image){
            assert.equal(visible,false,'image should fit in this arrangement');
            assert.match(await popup.locator('#status').textContent(),/Local image cannot fit safely/);
            return;
        }
        await expectNearMm(image.x,10);
        await expectNearMm(image.y,sender?sender.y+sender.h+2:10);
        assert.ok(image.w<=64.1&&image.h<=24.1&&image.x+image.w<=width-9.8&&image.y+image.h<=height-9.8);
        assert.ok(image.x+image.w<=recipient.x+0.1||recipient.x+recipient.w<=image.x+0.1||
            image.y+image.h<=recipient.y+0.1||recipient.y+recipient.h<=image.y+0.1,'image overlaps recipient');
        assert.ok(Math.abs(image.w/image.h-600/180)<0.08,'image aspect ratio changed');
    };
    await assertSafe({visible:true});
    await popup.locator('#sender-input').fill('Example Return\nSample PO BOX 000');
    await assertSafe({visible:true});
    const start=(await rects()).image;
    await popup.locator('#show-aviation').check();
    await assertSafe({visible:true});assert.deepEqual((await rects()).image,start);
    await assertXY(popup,26,120);
    for(const paper of ['DL','C6','C5','US10','custom','A4']){
        await popup.locator('#paper').selectOption(paper);
        if(paper==='custom'){
            await popup.locator('#paper-width').fill('180');await popup.locator('#paper-height').fill('110');
            await popup.locator('#paper-height').press('Tab');
        }
        for(const orientation of ['0','90']){
            await popup.locator('#rotation').selectOption(orientation);
            await assertSafe();
            await setXY(popup,90,60);
            await assertSafe({visible:true});await assertXY(popup,90,60);
        }
    }
    // Long sender text may leave less room; image remains bounded or is
    // explicitly omitted. Hiding sender brings it back to the safe origin.
    await popup.locator('#paper').selectOption('C6');
    await popup.locator('#sender-input').fill(Array(6).fill('Example '.repeat(8)).join('\n'));
    await assertSafe();
    await popup.locator('#show-sender').uncheck();
    await setXY(popup,10,10);
    await img.waitFor({state:'hidden'});
    assert.match(await popup.locator('#status').textContent(),/Local image cannot fit safely/);
    await popup.evaluate(()=>{window.printCalls=0;window.confirmed='';window.print=()=>window.printCalls++;window.confirm=text=>{window.confirmed=text;return false;};});
    await popup.locator('#print').click();
    assert.match(await popup.evaluate(()=>window.confirmed),/Local image cannot fit safely/);
    assert.equal(await popup.evaluate(()=>window.printCalls),0);
    await popup.locator('#paper').selectOption('A4');
    await popup.locator('#rotation').selectOption('0');
    await setXY(popup,90,100);
    await assertSafe({visible:true});
    await popup.locator('#delivery-template').selectOption('ring-bell');
    await popup.locator('#handling-template').selectOption('care');
    for(const [id,text] of [['delivery','Please ring the bell'],['handling','HANDLE WITH CARE']]){
        const icon=popup.locator('#'+id+'-icon'),label=popup.locator('#'+id+'-text');
        assert.equal(await icon.isVisible(),true);assert.equal(await label.textContent(),text);
        const geometry=await icon.evaluate(svg=>{
            const b=svg.getBBox(),r=svg.getBoundingClientRect(),text=svg.nextElementSibling.getBoundingClientRect();
            return {x:b.x,y:b.y,right:b.x+b.width,bottom:b.y+b.height,iconRight:r.right,textLeft:text.left};
        });
        assert.ok(geometry.x>=0&&geometry.y>=0&&geometry.right<=32&&geometry.bottom<=32&&geometry.iconRight<geometry.textLeft);
    }
    assert.notEqual(await popup.locator('#delivery-icon path').first().getAttribute('d'),await popup.locator('#handling-icon path').first().getAttribute('d'));
    await assertSafe({visible:true});
    await popup.emulateMedia({media:'print'});
    await assertSafe({visible:true});
    assert.equal(await popup.locator('#delivery-icon').isVisible(),true);
    assert.equal(await popup.locator('#handling-icon').isVisible(),true);
    assert.equal(await popup.locator('#aviation-declaration').isVisible(),true);
    const pdf=await popup.pdf({preferCSSPageSize:true,printBackground:true});
    assert.equal(pdf.subarray(0,4).toString(),'%PDF');assert.ok(pdf.length>1000);
    await popup.emulateMedia({media:'screen'});
    await popup.locator('#delivery-icon').click({button:'right'});
    assert.equal(await popup.locator('#delivery-note').boundingBox(),null);
    assert.equal(await popup.locator('#handling-icon').isVisible(),true);
    await img.click({button:'right'});
    assert.equal(await img.getAttribute('src'),null);
    assert.equal(await popup.locator('#show-aviation').isChecked(),true);
    await assertXY(popup,90,100);
    const cached=JSON.stringify(await page.evaluate(key=>window.__gmCache[key],CACHE_KEY));
    assert.doesNotMatch(cached,/synthetic-wide|blob:|ring-bell|HANDLE WITH CARE/);
    assert.deepEqual(unexpected,[]);
});

test('blocked popup reports failure without making any preview Blob URL', async t => {
    const { page } = await fixture(t);
    await page.evaluate(() => {
        window.revocations = 0;
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.revokeObjectURL = url => { window.revocations++; revoke(url); };
        window.open = () => null;
    });
    await expectAlertWithoutPopup(page, '#copy', /could not open/);
    assert.equal(await page.evaluate(() => window.revocations), 0);
});

test('native lazy portal tooltip gains one readable hint; repeated hover, focus and SPA replacement leave layout unchanged', async t => {
    const original='Copy full address to clipboard', hint=original+' — Double-click to print envelope';
    const {page,context,unexpected}=await fixture(t,{gmCache:{},copyTitle:original});
    const copy=page.locator('#copy'), tip=page.locator('#copy-tip');
    assert.equal(await copy.getAttribute('title'),hint);
    assert.equal(await copy.getAttribute('aria-label'),'Copy address to clipboard.');
    assert.equal(await copy.getAttribute('style'),null);
    assert.equal(await page.locator('[data-ebay-web-assistant-print],[data-ebay-web-assistant-pair],[data-ebay-web-assistant-break]').count(),0);
    await page.evaluate(({original})=>{
        const nativeCopy=document.getElementById('copy');
        window.originalCopyParent=nativeCopy.parentNode;
        window.nativeClicks=0; window.openCalls=[]; window.previewBlobs=0;
        const nativeOpen=window.open.bind(window), nativeURL=URL.createObjectURL.bind(URL);
        window.open=(...args)=>{window.openCalls.push(args);return nativeOpen(...args);};
        URL.createObjectURL=value=>{window.previewBlobs++;return nativeURL(value);};
        const unrelated=document.createElement('div');
        unrelated.id='unrelated-tooltip'; unrelated.setAttribute('role','tooltip'); unrelated.textContent=original;
        document.body.appendChild(unrelated);
        window.attachNativeTooltip=button=>{
            const show=()=>{
                if(document.getElementById('copy-tip'))return;
                const overlay=document.createElement('div'); overlay.id='copy-tip'; overlay.setAttribute('role','tooltip');
                overlay.style.cssText='position:absolute;left:200px;top:20px;pointer-events:none;';
                const span=document.createElement('span'), text=document.createTextNode(original);
                span.appendChild(text); overlay.appendChild(span); document.body.appendChild(overlay);
                window.nativeTipSpan=span;window.nativeTipText=text;
                button.setAttribute('aria-describedby','copy-tip');
            };
            const hide=()=>{
                const overlay=document.getElementById('copy-tip');
                if(overlay){window.detachedNativeTip=overlay;overlay.remove();}
                button.removeAttribute('aria-describedby');
            };
            button.addEventListener('pointerenter',show); button.addEventListener('pointerleave',hide);
            button.addEventListener('focus',show); button.addEventListener('blur',hide);
            button.addEventListener('click',()=>window.nativeClicks++);
        };
        window.attachNativeTooltip(nativeCopy);
    },{original});
    const waitHint=()=>page.waitForFunction(expected=>document.getElementById('copy-tip')?.textContent===expected,hint);
    await copy.hover(); await waitHint();
    assert.equal(await tip.textContent(),hint);
    assert.equal(await page.locator('#unrelated-tooltip').textContent(),original);
    assert.equal(await page.evaluate(()=>document.getElementById('copy-tip').firstChild===window.nativeTipSpan&&window.nativeTipSpan.firstChild===window.nativeTipText),true);
    assert.equal(await copy.getAttribute('aria-describedby'),'copy-tip');
    await page.evaluate(()=>{window.nativeTipText.textContent='Copied!';});
    await page.waitForFunction(()=>document.getElementById('copy-tip')?.textContent==='Copied!');
    // Let the coalesced native tooltip observer process the confirmation text.
    await page.waitForTimeout(80);
    assert.equal(await tip.textContent(),'Copied!');
    await page.evaluate(value=>{window.nativeTipText.textContent=value;},original);
    await waitHint();
    await page.locator('#unrelated').hover();
    await tip.waitFor({state:'detached'});
    await page.waitForFunction(expected=>window.detachedNativeTip?.textContent===expected,original);
    await copy.hover(); await waitHint();
    await page.locator('#unrelated').hover(); await tip.waitFor({state:'detached'});
    await copy.focus(); await waitHint(); // native keyboard-focus tooltip lifecycle
    await page.locator('#unrelated').focus(); await tip.waitFor({state:'detached'});
    assert.deepEqual(await page.evaluate(()=>window.openCalls),[]);
    assert.equal(await copy.evaluate(node=>node.parentNode===window.originalCopyParent),true);
    assert.equal(await copy.getAttribute('style'),null);
    assert.equal(await copy.getAttribute('aria-label'),'Copy address to clipboard.');

    // The normal native Copy click is not consumed. Only a trusted dblclick
    // opens exactly one permanent about:blank preview with manager recall.
    await copy.click(); assert.equal(await page.evaluate(()=>window.nativeClicks),1);
    assert.equal(context.pages().length,1);
    await copy.evaluate(node=>node.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true})));
    assert.equal(await page.evaluate(()=>window.openCalls.length),0);
    const popup=await openPopup(page,'#copy span');
    assert.equal(context.pages().length,2);
    assert.deepEqual(await page.evaluate(()=>window.openCalls),[['about:blank','_blank','width=850,height=900']]);
    assert.equal(await page.evaluate(()=>window.previewBlobs),0);
    assert.equal(await popup.evaluate(()=>window.opener),null);
    assert.equal(popup.url(),'about:blank');
    await popup.locator('#sender-input').fill('Example Return');
    assert.equal(await page.evaluate(key=>window.__gmCache[key].sender,CACHE_KEY),'Example Return');
    await popup.close();

    // React-like native replacement in its original parent; no extra action
    // exists (nor reparenting/inline style mutation) before or after hover.
    await page.locator('#unrelated').focus(); await page.locator('#unrelated').hover();
    await page.evaluate(original=>{
        const old=document.getElementById('copy'), parent=window.originalCopyParent;
        const next=old.cloneNode(true); next.setAttribute('title',original);next.removeAttribute('aria-describedby');
        parent.insertBefore(next,old);parent.removeChild(old);window.attachNativeTooltip(next);
        window.oldNativeCopy=old;
    },original);
    await page.waitForFunction(expected=>document.getElementById('copy').title===expected,hint);
    assert.equal(await page.evaluate(()=>window.oldNativeCopy.title),original);
    await copy.hover(); await waitHint();
    assert.equal(await copy.evaluate(node=>node.parentNode===window.originalCopyParent),true);
    assert.equal(await page.locator('[data-ebay-web-assistant-print],[data-ebay-web-assistant-pair],[data-ebay-web-assistant-break]').count(),0);
    // Keep the exact enhanced node so cleanup is verified even if hiding
    // the address moves the hovered Copy button and native pointerleave
    // removes its portal. Do not require the tooltip to remain mounted.
    await page.locator('#primary').evaluate(node=>{
        window.hiddenAddressTip=document.getElementById('copy-tip');
        node.hidden=true;
    });
    await page.waitForFunction(expected=>document.getElementById('copy').title===expected &&
        window.hiddenAddressTip?.textContent===expected &&
        (!document.getElementById('copy-tip') || document.getElementById('copy-tip').textContent===expected),original);
    await expectAlertWithoutPopup(page,'#copy',/not fully visible/);
    await page.locator('#primary').evaluate(node=>{node.hidden=false;});
    const rotated=await openPopup(page,'#primary > span.tooltip__host.clickable:first-child');
    assert.equal(await rotated.locator('#rotation').inputValue(),'90');
    assert.equal(await rotated.locator('#sender-input').inputValue(),'Example Return');
    assert.equal(await page.evaluate(()=>window.openCalls.length),2);
    assert.deepEqual(unexpected,[]);
});

test('native Copy in narrow wrapping layout retains parent and untouched styles; only recognized local tooltip is edited', async t => {
    const original='Copy full address to clipboard', hint=original+' — Double-click to print envelope';
    const {page,context}=await fixture(t,{wrapping:true});
    await page.setViewportSize({width:320,height:640});
    const copy=page.locator('#copy');
    assert.equal(await page.locator('#copy-row > #copy').count(),1);
    assert.equal(await page.locator('#copy-row > *').count(),2);
    assert.equal(await page.locator('#copy-row').getAttribute('style'),'display:flex;flex-wrap:wrap;justify-content:flex-end;width:150px;gap:3px');
    assert.equal(await copy.getAttribute('style'),null);
    assert.equal(await copy.getAttribute('title'),null); // never invent a native title
    await page.evaluate(()=>{
        window.nativeClicks=window.delegatedClicks=0;
        document.getElementById('copy').addEventListener('click',()=>window.nativeClicks++);
        document.getElementById('copy-row').addEventListener('click',event=>{if(event.target.closest('#copy'))window.delegatedClicks++;});
    });
    await copy.click();
    assert.deepEqual(await page.evaluate(()=>[window.nativeClicks,window.delegatedClicks]),[1,1]);
    assert.equal(context.pages().length,1);
    // Model a native/local eBay tooltip wrapper with an overlay and no
    // aria-describedby, created by the site itself, not our script.
    await page.evaluate(original=>{
        const button=document.getElementById('copy');
        const wrapper=document.createElement('span'); wrapper.className='tooltip'; wrapper.id='native-tooltip-wrapper';
        button.parentNode.insertBefore(wrapper,button);wrapper.appendChild(button);
        const overlay=document.createElement('span');overlay.className='tooltip__overlay';overlay.id='local-tip';
        overlay.appendChild(document.createTextNode(original));wrapper.appendChild(overlay);
    },original);
    await page.waitForFunction(expected=>document.getElementById('local-tip')?.textContent===expected,hint);
    assert.equal(await page.locator('#native-tooltip-wrapper > #copy').count(),1);
    assert.equal(await page.locator('#native-tooltip-wrapper > *').count(),2);
    assert.equal(await page.locator('#native-tooltip-wrapper').getAttribute('style'),null);
    assert.equal(await page.locator('#unrelated-note').evaluate(node=>node.style.width),'80px');
    assert.equal(await page.locator('[data-ebay-web-assistant-print],[data-ebay-web-assistant-pair],[data-ebay-web-assistant-break]').count(),0);
    const popup=await openPopup(page,'#copy span');
    assert.equal(popup.url(),'about:blank');
});
test('owned about:blank direct DOM works under inherited restrictive CSP and Trusted Types without executable markup', async t => {
    const {page,unexpected}=await fixture(t,{restrictive:true,gmCache:{}});
    const popup=await openPopup(page);
    assert.equal(popup.url(),'about:blank');
    assert.equal(await popup.evaluate(()=>document.URL),'about:blank');
    assert.equal(await popup.evaluate(()=>window.opener),null);
    assert.equal(await popup.locator('script').count(),0);
    assert.equal(await popup.evaluate(()=>document.head.firstElementChild.getAttribute('http-equiv')),'Content-Security-Policy');
    assert.match(await popup.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'),/script-src 'none'/);
    assert.equal(await popup.locator('#page').evaluate(node=>getComputedStyle(node).position),'relative');
    await popup.locator('#show-country').check();
    assert.equal(await popup.locator('#recipient-country').isVisible(),true);
    await setXY(popup,30,45);
    await assertXY(popup,30,45);
    await popup.locator('#sender-input').fill('Example Return');
    assert.equal(await page.evaluate(key=>window.__gmCache[key].sender,CACHE_KEY),'Example Return');
    await popup.emulateMedia({media:'print'});
    assert.equal(await popup.locator('.toolbar').isVisible(),false);
    assert.equal((await popup.pdf({preferCSSPageSize:true})).subarray(0,4).toString(),'%PDF');
    assert.equal(popup.url(),'about:blank');
    assert.deepEqual(unexpected,[]);
});

test('privileged cache rejects replacement input identity and new about:blank document', async t => {
    const {page}=await fixture(t,{gmCache:{}});
    const popup=await openPopup(page);
    await popup.locator('#sender-input').fill('Example Return');
    const initial=await page.evaluate(key=>window.__gmCache[key],CACHE_KEY);
    await popup.evaluate(()=>{
        const old=document.getElementById('sender-input'), replacement=document.createElement('textarea');
        replacement.id='sender-input'; replacement.value='Example Replacement'; old.replaceWith(replacement);
    });
    await popup.locator('#font-size').fill('22'); await popup.locator('#font-size').press('Tab');
    assert.deepEqual(await page.evaluate(key=>window.__gmCache[key],CACHE_KEY),initial);
    await popup.goto('about:blank');
    assert.equal(popup.url(),'about:blank');
    assert.equal(await popup.locator('#sender-input').count(),0);
    assert.deepEqual(await page.evaluate(key=>window.__gmCache[key],CACHE_KEY),initial);
});

test('a denied or throwing ordinary opener is never retried through a page-controlled alternate', async t => {
    for (const throws of [false, true]) {
        const { page, context } = await fixture(t);
        await page.evaluate(shouldThrow => {
            window.openCalls = 0; window.alternateCalls = 0; window.revocations = 0;
            const revoke = URL.revokeObjectURL.bind(URL);
            URL.revokeObjectURL = url => { window.revocations++; revoke(url); };
            window.open = () => {
                window.openCalls++;
                if (shouldThrow) throw new Error('synthetic refused opener');
                return null;
            };
            window.unsafeWindow = { open() { window.alternateCalls++; return null; } };
        }, throws);
        await expectAlertWithoutPopup(page, '#copy', /could not open/);
        assert.equal(context.pages().length, 1);
        assert.deepEqual(await page.evaluate(() => [window.openCalls, window.alternateCalls, window.revocations]), [1, 0, 0]);
    }
});

test('a page-supplied fake blank handle cannot navigate or access manager storage', async t => {
    const { page, context } = await fixture(t, { gmCache: {} });
    await page.evaluate(() => {
        window.fakeNavigations = 0; window.fakeCloses = 0; window.revocations = 0;
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.revokeObjectURL = url => { window.revocations++; revoke(url); };
        window.open = () => {
            const fake = {
                closed: false, opener: window,
                location: { href: 'about:blank', replace() { window.fakeNavigations++; } },
                document: { URL: 'about:blank' }, close() { window.fakeCloses++; }
            };
            fake.document.defaultView = fake;
            return fake;
        };
    });
    await expectAlertWithoutPopup(page, '#copy', /could not be prepared safely/);
    assert.equal(context.pages().length, 1);
    assert.deepEqual(await page.evaluate(() => [window.fakeNavigations, window.fakeCloses, window.revocations, window.__gmCalls.length]), [0,0,0,0]);
});

test('fixed templates reject hostile values; only phone visibility preference is remembered', async t => {
    const { page, unexpected } = await fixture(t, { gmCache: {} });
    await page.evaluate(() => localStorage.setItem('ebay-web-assistant:print-settings:v1', JSON.stringify({
        paper: 'A4', width: 210, height: 297, font: 16, showPhone: true, note: 'not a supported setting', handling: 'no-bend'
    })));
    const popup = await openPopup(page, '#primary span:first-child');
    assert.equal(await popup.locator('#phone-number').isVisible(), false);
    assert.equal(await popup.locator('#delivery-note').isVisible(), false);
    assert.equal(await popup.locator('#handling-label').isVisible(), false);
    await popup.locator('#show-phone').check();
    await popup.locator('#delivery-template').selectOption('ring-bell');
    await popup.locator('#handling-template').selectOption('no-bend');
    assert.equal(await popup.locator('#phone-number').isVisible(), true);
    assert.equal(await popup.locator('#delivery-note').textContent(), 'Please ring the bell');
    assert.equal(await popup.locator('#handling-label').textContent(), 'PLEASE DO NOT BEND');
    for (const payload of ['<img src=x onerror=alert(1)>', '</script>', 'Unicode & 文字', '__proto__', '', 'unknown']) {
        await popup.locator('#handling-template').evaluate((select, payload) => {
            const opt = document.createElement('option'); opt.value = payload; opt.textContent = payload;
            select.append(opt); select.value = payload; select.dispatchEvent(new Event('change'));
            opt.remove();
        }, payload);
        assert.equal(await popup.locator('#handling-template').inputValue(), 'none');
        assert.equal(await popup.locator('#handling-label').isVisible(), false);
        assert.equal(await popup.locator('#handling-label').textContent(), '');
    }
    await popup.locator('#delivery-template').selectOption('safe-place');
    // RC12 shortens the menu label only; the actual printed instruction
    // must stay identical to the original fixed template.
    assert.equal(await popup.locator('#delivery-template option:checked').textContent(), 'Leave in safe place');
    assert.equal(await popup.locator('#delivery-note').textContent(), 'Leave in mailbox or safe place if unattended');
    await popup.locator('#handling-template').selectOption('care');
    // Trusted control changes save automatically.
    const stored = await page.evaluate(key => window.__gmCache[key], CACHE_KEY);
    assert.equal(stored.flags['show-phone'], true);
    assert.doesNotMatch(JSON.stringify(stored), /0000 000 000|safe-place|no-bend|ring-bell|care/);
    await popup.close();
    const next = await openPopup(page);
    assert.equal(await next.locator('#phone-number').isVisible(), true);
    assert.equal(await next.locator('#delivery-note').isVisible(), false);
    assert.equal(await next.locator('#handling-label').isVisible(), false);
    assert.deepEqual(unexpected, []);
});

test('visible X/Y measure the transformed address box and remain after font/label/print; reject invalid values', async t => {
    const { page } = await fixture(t, { gmCache: {} });
    const popup = await openPopup(page, '#primary span:first-child');
    await setXY(popup, 24.5, 35.6);
    await assertXY(popup, 24.5, 35.6);
    await popup.locator('#font-size').fill('18');
    await popup.locator('#font-size').press('Tab');
    await assertXY(popup, 24.5, 35.6);
    await popup.locator('#handling-template').selectOption('care');
    await assertXY(popup, 24.5, 35.6);
    // Trusted control changes save automatically.
    await setXY(popup, 30, 45);
    await popup.keyboard.press('Escape');
    await assertXY(popup, 30, 45); // deliberate adjustments become the remembered reset
    await popup.evaluate(() => { window.printCalls = 0; window.print = () => window.printCalls++; window.confirm = () => true; });
    await popup.locator('#position-x').fill('');
    await popup.locator('#print').click();
    assert.equal(await popup.evaluate(() => window.printCalls), 0);
    assert.match(await popup.locator('#status').textContent(), /Enter X and Y/);
    await setXY(popup, 24.5, 35.6);
    await popup.locator('#print').click();
    assert.equal(await popup.evaluate(() => window.printCalls), 1);
    await assertXY(popup, 24.5, 35.6);
    await setXY(popup, -10, 5);
    assert.match(await popup.locator('#status').textContent(), /outside/);
});

test('normal identifier row right-click fully collapses it and the following address moves up', async t => {
    const fields = ['Example Recipient', 'eBay: EXAMPLE-000', '8 Sample Road', 'Exampleville', 'NSW', '2000', 'Australia'];
    const { page, unexpected } = await fixture(t, { fields, gmCache: {} });
    const popup = await openPopup(page);
    await setXY(popup, 30, 35);
    await popup.locator('#show-phone').check();
    const identifier = popup.locator('.ebay-identifier');
    const street = popup.locator('.street-line').first();
    assert.equal(await identifier.textContent(), 'eBay: EXAMPLE-000');
    assert.equal(await popup.locator('#phone-number + .ebay-identifier').count(), 1);
    assert.equal(await identifier.isVisible(), true);
    const rowHeight = (await identifier.boundingBox()).height;
    const streetPosition = () => street.evaluate(el => el.getBoundingClientRect().top - document.getElementById('page').getBoundingClientRect().top);
    const before = await streetPosition();
    await identifier.click({ button: 'right' });
    assert.equal(await identifier.isVisible(), false);
    assert.equal(await identifier.boundingBox(), null);
    assert.equal(await identifier.evaluate(el => getComputedStyle(el).display), 'none');
    assert.ok(Math.abs((before - await streetPosition()) - rowHeight) <= 1, 'the next address row should move up by the hidden identifier height');
    await assertXY(popup, 30, 35);
    assert.equal(await street.textContent(), '8 Sample Road');
    assert.equal(await popup.locator('.recipient').textContent(), 'To: Example Recipient');
    assert.equal(await popup.locator('#phone-number').isVisible(), true);
    const native = await street.evaluate(el => {
        const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
        el.dispatchEvent(event); return event.defaultPrevented;
    });
    assert.equal(native, false);
    assert.equal(await street.isVisible(), true);
    // Trusted control changes save automatically.
    const stored = await page.evaluate(key => window.__gmCache[key], CACHE_KEY);
    assert.doesNotMatch(JSON.stringify(stored), /EXAMPLE-000|identifier|hidden/);
    assert.equal(stored.flags['show-id'], true);
    await popup.close();
    const again = await openPopup(page);
    assert.equal(await again.locator('.ebay-identifier').isVisible(), true);
    assert.equal(await again.locator('#phone-number').isVisible(), true);
    assert.deepEqual(unexpected, []);
});

test('mixed-case identifier rows separately hide in rotated mode without affecting phone, notes or coordinates', async t => {
    const fields = ['Example Recipient', '  eBay: EXAMPLE-000  ', 'Example eBay: & Company', 'Unit 4', 'EBAY : EXAMPLE-001', '8 Sample Road', 'Exampleville', 'NSW', '2000', 'Australia'];
    const { page, unexpected } = await fixture(t, { fields });
    const popup = await openPopup(page, '#primary span:first-child');
    await setXY(popup, 30, 35);
    await popup.locator('#show-phone').check();
    await popup.locator('#delivery-template').selectOption('ring-bell');
    await popup.locator('#handling-template').selectOption('care');
    const ids = popup.locator('.ebay-identifier');
    assert.deepEqual(await ids.allTextContents(), ['eBay: EXAMPLE-000', 'EBAY : EXAMPLE-001']);
    assert.deepEqual(await popup.locator('.street-line').allTextContents(), ['Example eBay: & Company', 'Unit 4', '8 Sample Road']);
    await ids.first().click({ button: 'right' });
    assert.equal(await ids.first().boundingBox(), null);
    assert.equal(await ids.nth(1).isVisible(), true);
    assert.equal(await popup.locator('#phone-number').isVisible(), true);
    assert.equal(await popup.locator('#delivery-note').isVisible(), true);
    assert.equal(await popup.locator('#handling-label').isVisible(), true);
    await assertXY(popup, 30, 35);
    await popup.locator('#reset-position').click();
    assert.equal(await ids.first().isVisible(), false);
    assert.equal(await ids.nth(1).isVisible(), true);
    assert.deepEqual(unexpected, []);
});

test('identifier escaping, blank/embedded prefix preservation, missing phone, and missing street refusal', async t => {
    const fields = ['Example Recipient', 'eBay: EXAMPLE-文字 & <img src=x onerror=alert(1)> </script>', 'eBay:', 'Example eBay: Shop', '8 Sample Road', 'Exampleville', 'NSW', '2000'];
    const { page, unexpected } = await fixture(t, { fields, phone: '' });
    // Check the fixture before the actual userscript reads it, then the owned blank
    // preview; the Unicode payload must round-trip unchanged and escaped.
    assert.equal(await page.evaluate(() => document.characterSet), 'UTF-8');
    assert.equal(await page.locator('#primary .tooltip__host.clickable').nth(1).textContent(), fields[1]);
    const popup = await openPopup(page);
    assert.equal(await popup.evaluate(() => document.characterSet), 'UTF-8');
    assert.equal(await popup.locator('.ebay-identifier').count(), 1);
    assert.equal(await popup.locator('.ebay-identifier').textContent(), fields[1]);
    assert.deepEqual(await popup.locator('.street-line').allTextContents(), ['eBay:', 'Example eBay: Shop', '8 Sample Road']);
    assert.equal(await popup.locator('#show-phone').isDisabled(), true);
    assert.equal(await popup.locator('.ebay-identifier').isVisible(), true);
    assert.equal(await popup.locator('img').count(), 1); // only the optional local-image element
    assert.deepEqual(unexpected, []);
    const incomplete = await fixture(t, { fields: ['Example Recipient', 'eBay: EXAMPLE-000', 'Exampleville', 'NSW', '2000'] });
    await expectAlertWithoutPopup(incomplete.page, '#copy', /Street address is incomplete/);
});

test('legacy centered default migrates to Original while its saved calibration remains selectable', async t => {
    const { page } = await fixture(t, { gmCache: {} });
    await page.evaluate(() => localStorage.setItem('ebay-web-assistant:print-settings:v1', JSON.stringify({
        paper: 'A4', width: 210, height: 297, font: 16, preset: 'general', placement: { x: 44, y: 66, rotation: 0 }
    })));
    const popup = await openPopup(page);
    assert.equal(await popup.locator('#layout').inputValue(), 'original');
    await expectNearMm(await readInline(popup, 'left'), 26);
    await expectNearMm(await readInline(popup, 'top'), 120);
    const layout = popup.locator('#layout');
    await layout.evaluate(node => {
        window.layoutChangeTrust = [];
        node.addEventListener('change', event => window.layoutChangeTrust.push(event.isTrusted));
    });
    // Playwright selectOption dispatches a synthetic change. It may change
    // the displayed layout but must never authorize privileged persistence.
    await layout.selectOption('general');
    await assertXY(popup, 44, 66);
    assert.equal(await page.evaluate(key => window.__gmCache[key], CACHE_KEY), undefined);
    assert.deepEqual(await popup.evaluate(() => window.layoutChangeTrust), [false]);
    await layout.selectOption('original');
    // Actual native keyboard selection dispatches a trusted browser change.
    await layout.focus();
    await layout.press('End');
    await layout.press('Tab');
    assert.equal(await layout.inputValue(), 'general');
    assert.equal((await popup.evaluate(() => window.layoutChangeTrust)).at(-1), true);
    await assertXY(popup, 44, 66);
    const saved = await page.evaluate(key => window.__gmCache[key], CACHE_KEY);
    assert.equal(saved.preset, 'general');
    assert.deepEqual(saved.placements, [{ paper: 'A4', preset: 'general', width: 210, height: 297, rotation: 0, x: 44, y: 66 }]);
    assert.equal(await page.evaluate(() => localStorage.getItem('ebay-web-assistant:print-settings:v1')), null);
    await popup.close();
    const again = await openPopup(page);
    assert.equal(await again.locator('#layout').inputValue(), 'general');
    await assertXY(again, 44, 66);
});

test('sender default check, plain-text top-left placement independent of rotated recipient, and no origin-cache fallback', async t => {
    const { page, unexpected } = await fixture(t);
    const popup = await openPopup(page, '#primary span:first-child');
    assert.equal(await popup.locator('#show-sender').isChecked(), true);
    assert.equal(await popup.locator('#sender-address').isVisible(), false);
    assert.equal(await popup.locator('#remember-settings').isDisabled(), true);
    const sender = 'Example Sender\nPO BOX 000\nEXAMPLE-文字 & <img src=x onerror=alert(1)>';
    await popup.locator('#sender-input').fill(sender);
    assert.equal(await popup.locator('#sender-address').isVisible(), true);
    assert.equal(await popup.locator('#sender-address').textContent(), 'From: ' + sender);
    assert.equal(await popup.locator('#sender-label').textContent(), 'From:');
    assert.equal(await popup.locator('#sender-text').textContent(), sender);
    assert.equal(await popup.locator('#sender-input').inputValue(), sender);
    assert.equal(await popup.locator('#sender-address img').count(), 0);
    const senderXY = async () => popup.evaluate(() => {
        const page = document.getElementById('page'), p = page.getBoundingClientRect();
        const b = document.getElementById('sender-address').getBoundingClientRect();
        const scale = p.width / Number.parseFloat(page.style.width);
        return { x: (b.left - p.left) / scale, y: (b.top - p.top) / scale };
    });
    await expectNearMm((await senderXY()).x, 10); await expectNearMm((await senderXY()).y, 10);
    await setXY(popup, 30, 55);
    await expectNearMm((await senderXY()).x, 10); await expectNearMm((await senderXY()).y, 10);
    await assertXY(popup, 30, 55);
    await popup.locator('#show-sender').uncheck();
    assert.equal(await popup.locator('#sender-address').boundingBox(), null);
    assert.equal(await popup.locator('#sender-label').isVisible(), false);
    await popup.locator('#show-sender').check();
    assert.equal(await popup.locator('#sender-address').isVisible(), true);
    await popup.emulateMedia({ media: 'print' });
    assert.equal(await popup.locator('#sender-address').isVisible(), true);
    assert.equal(await popup.locator('#sender-label').isVisible(), true);
    await expectNearMm((await senderXY()).x, 10); await expectNearMm((await senderXY()).y, 10);
    assert.equal(await popup.locator('.toolbar').isVisible(), false);
    await popup.emulateMedia({ media: 'screen' });
    await popup.locator('#rotation').selectOption('0');
    await expectNearMm((await senderXY()).x, 10); await expectNearMm((await senderXY()).y, 10);
    await popup.locator('#sender-input').fill('From: Example Sender');
    assert.equal(await popup.locator('#sender-address').textContent(), 'From: Example Sender');
    assert.equal(await popup.locator('#sender-input').inputValue(), 'From: Example Sender');
    await popup.locator('#sender-input').fill('');
    assert.equal(await popup.locator('#sender-label').isVisible(), false);
    await popup.locator('#sender-input').fill(sender);
    // Trusted control changes save automatically.
    const stored = await popup.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
    assert.doesNotMatch(stored, /Example Sender|EXAMPLE-文字|sender-address/);
    await popup.evaluate(() => { window.printCalls = 0; window.print = () => window.printCalls++; window.confirm = () => true; });
    await popup.locator('#sender-input').fill('X'.repeat(101));
    await popup.locator('#print').click();
    assert.equal(await popup.evaluate(() => window.printCalls), 0);
    assert.match(await popup.locator('#status').textContent(), /Sender address/);
    await popup.locator('#show-sender').uncheck();
    await popup.locator('#print').click(); assert.equal(await popup.evaluate(() => window.printCalls), 1);
    assert.deepEqual(unexpected, []);
});

test('automatic settings are manager-scoped, trusted-only, recall and opt-out clear all retained data', async t => {
    const legacyKey = 'ebay-web-assistant:sender-address:v1';
    const { page, unexpected } = await fixture(t, { gmCache: { [legacyKey]: 'Example Sender\nPO BOX 000' } });
    const read = () => page.evaluate(key => window.__gmCache[key], CACHE_KEY);
    const popup = await openPopup(page);
    assert.equal(await popup.locator('#remember-settings').isChecked(), true);
    assert.equal(await popup.locator('#sender-input').inputValue(), 'Example Sender\nPO BOX 000');
    assert.equal(await popup.locator('#sender-address').isVisible(), true);
    assert.equal(await read(), undefined);
    await popup.locator('#sender-input').evaluate(node => { node.value = 'Synthetic fake'; node.dispatchEvent(new Event('input', { bubbles: true })); });
    assert.equal(await read(), undefined);
    const edited = 'Example Return\nEXAMPLE-文字 & <img src=x>';
    await popup.locator('#sender-input').fill(edited);
    assert.equal((await read()).sender, edited);
    assert.equal(await page.evaluate(key => Object.hasOwn(window.__gmCache, key), legacyKey), false);
    await popup.locator('#show-country').check();
    await popup.locator('#show-phone').check();
    await popup.locator('#show-aviation').check();
    await popup.locator('#delivery-template').selectOption('safe-place');
    await popup.locator('#handling-template').selectOption('care');
    await popup.locator('#paper').selectOption('C5');
    await setXY(popup, 35, 45);
    const cached = await read();
    assert.equal(cached.flags['show-country'], true); assert.equal(cached.flags['show-phone'], true); assert.equal(cached.flags['show-aviation'], true);
    assert.doesNotMatch(JSON.stringify(cached), /Australia|Darwin|0000 000 000|safe-place|care/);
    assert.equal(await popup.evaluate(() => localStorage.getItem('ebay-web-assistant:print-settings:v1')), null);
    const rotated = await openPopup(page, '#primary span:first-child');
    assert.equal(await rotated.locator('#rotation').inputValue(), '90');
    assert.equal(await rotated.locator('#sender-address').textContent(), 'From: ' + edited);
    assert.equal(await rotated.locator('#show-country').isChecked(), true);
    assert.equal(await rotated.locator('#show-phone').isChecked(), true);
    assert.equal(await rotated.locator('#show-aviation').isChecked(), true);
    assert.equal(await rotated.locator('#delivery-template').inputValue(), 'none');
    assert.equal(await rotated.locator('#handling-template').inputValue(), 'none');
    await setXY(rotated, 20, 30);
    assert.equal((await read()).placements.length, 2);
    const normalAgain = await openPopup(page);
    await assertXY(normalAgain, 35, 45);
    const stale = await openPopup(page);
    await normalAgain.locator('#clear-settings').evaluate(button => button.click());
    assert.equal((await read()).remember, true);
    await normalAgain.locator('#remember-settings').uncheck();
    assert.deepEqual(await read(), { remember: false });
    assert.equal(await normalAgain.locator('#sender-input').inputValue(), edited);
    await normalAgain.locator('#sender-input').fill('Example Current Only');
    assert.deepEqual(await read(), { remember: false });
    await rotated.locator('#font-size').fill('17'); await rotated.locator('#font-size').press('Tab');
    assert.deepEqual(await read(), { remember: false }); // stale popup cannot re-enable
    const off = await openPopup(page);
    assert.equal(await off.locator('#remember-settings').isChecked(), false);
    assert.equal(await off.locator('#sender-input').inputValue(), '');
    assert.equal(await off.locator('#paper').inputValue(), 'A4');
    await off.locator('#sender-input').fill('Example New Sender');
    await off.locator('#remember-settings').check();
    assert.equal((await read()).sender, 'Example New Sender');
    const newRevision = (await read()).revision;
    await stale.locator('#font-size').fill('22'); await stale.locator('#font-size').press('Tab');
    assert.equal((await read()).sender, 'Example New Sender');
    assert.equal((await read()).revision, newRevision);
    assert.equal(await stale.locator('#remember-settings').isChecked(), false);
    await stale.locator('#clear-settings').click();
    assert.deepEqual(await read(), { remember: false }); // explicit clear remains effective from stale preview


    await off.locator('#clear-settings').click();
    assert.deepEqual(await read(), { remember: false });
    assert.equal(await off.locator('#sender-input').inputValue(), 'Example New Sender');
    assert.equal(await off.locator('#remember-settings').isChecked(), false);
    assert.deepEqual(unexpected, []);
});

test('grouped toolbar fits narrow viewport, global eBay ID toggles all rows and remembers preference only', async t => {
    const fields = ['Example Recipient', 'eBay: EXAMPLE-000', 'EBAY: EXAMPLE-001', '8 Sample Road', 'Exampleville', 'NSW', '2000', 'Australia'];
    const { page, unexpected } = await fixture(t, { fields, gmCache: {} });
    const popup = await openPopup(page);
    await popup.setViewportSize({ width: 360, height: 640 });
    assert.equal(await popup.locator('.control-group').count(), 4);
    assert.ok(await popup.locator('.toolbar').evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    assert.equal(await popup.locator('#show-id').isChecked(), true);
    const rows = popup.locator('.ebay-identifier'), street = popup.locator('.street-line').first();
    assert.equal(await rows.count(), 2);
    const before = await street.evaluate(node => node.getBoundingClientRect().top - document.getElementById('page').getBoundingClientRect().top);
    const total = (await rows.nth(0).boundingBox()).height + (await rows.nth(1).boundingBox()).height;
    await popup.locator('#show-id').uncheck();
    assert.equal(await rows.nth(0).boundingBox(), null); assert.equal(await rows.nth(1).boundingBox(), null);
    const after = await street.evaluate(node => node.getBoundingClientRect().top - document.getElementById('page').getBoundingClientRect().top);
    assert.ok(Math.abs(before - after - total) < 1);
    await popup.locator('#show-id').check();
    assert.equal(await rows.nth(0).isVisible(), true); assert.equal(await rows.nth(1).isVisible(), true);
    await rows.nth(0).click({button: 'right'});
    assert.equal(await rows.nth(0).boundingBox(), null); assert.equal(await rows.nth(1).isVisible(), true);
    assert.equal(await popup.locator('#show-id').isChecked(), true);
    await popup.locator('#show-id').uncheck(); await popup.locator('#show-id').check();
    assert.equal(await rows.nth(0).isVisible(), true);
    await popup.locator('#show-id').uncheck();
    const cached = await page.evaluate(key => window.__gmCache[key], CACHE_KEY);
    assert.equal(cached.flags['show-id'], false); assert.doesNotMatch(JSON.stringify(cached), /EXAMPLE-000|EXAMPLE-001|hidden/);
    const rotated = await openPopup(page, '#primary span:first-child');
    assert.equal(await rotated.locator('#show-id').isChecked(), false);
    assert.equal(await rotated.locator('.ebay-identifier').nth(0).boundingBox(), null);
    await rotated.locator('#show-id').check();
    assert.equal(await rotated.locator('.ebay-identifier').nth(0).isVisible(), true);
    assert.deepEqual(unexpected, []);
});

test('optional code-only unsigned aviation SVG prints with signature line, no remote asset, preserves rotation', async t => {
    const { page, unexpected } = await fixture(t);
    const popup = await openPopup(page, '#primary span:first-child');
    assert.equal(await popup.locator('#show-aviation').isChecked(), false);
    assert.equal(await popup.locator('#aviation-declaration').isVisible(), false);
    await setXY(popup, 30, 35);
    await popup.locator('#show-aviation').check();
    assert.equal(await popup.locator('#aviation-declaration').isVisible(), true);
    assert.equal(await popup.locator('#aviation-declaration svg').getAttribute('viewBox'), '0 0 391 146');
    assert.equal(await popup.locator('#aviation-declaration line').getAttribute('stroke-dasharray'), '5 2.5');
    const declaration = (await popup.locator('#aviation-declaration svg').textContent()).replace(/\s+/g, ' ').trim();
    assert.equal(declaration, 'Aviation Security and Dangerous Goods Declaration* Sign here: *I, the sender, acknowledge that this article may be carried by air and will be subject to aviation security and clearing procedures, and I declare that it does not contain any dangerous or prohibited goods, explosive or incendiary devices. A false declaration is a criminal offence. If this declaration is not signed this article cannot be carried by air');
    assert.match(declaration, /Aviation Security and Dangerous Goods Declaration\*/);
    assert.match(declaration, /Sign here:/);
    assert.match(declaration, /\*I, the sender, acknowledge that this article may be carried by air and will be subject to aviation security and clearing procedures, and I declare that it does not contain any dangerous or prohibited goods, explosive or incendiary devices\. A false declaration is a criminal offence\./);
    assert.match(declaration, /If this declaration is not signed this article cannot be carried by air/);
    async function assertSigningHandFits() {
        const geometry = await popup.locator('#signing-hand-icon').evaluate(node => {
            const b = node.getBBox();
            const m = node.transform.baseVal.getItem(0).matrix;
            return { x: b.x * m.a + m.e, y: b.y * m.d + m.f, width: b.width * m.a, height: b.height * m.d };
        });
        assert.ok(geometry.width >= 43 && geometry.height >= 30, 'recognizable hand/pen silhouette: ' + JSON.stringify(geometry));
        assert.ok(geometry.x >= 276.5 && geometry.x <= 278.5 && geometry.x + geometry.width <= 324 &&
            geometry.y >= 28.5 && geometry.y <= 29.8 && geometry.y + geometry.height <= 62,
            'Signing hand should fit the available right-hand signature space: ' + JSON.stringify(geometry));
        const lineEnd = Number(await popup.locator('#aviation-declaration line').getAttribute('x2'));
        assert.equal(lineEnd, 276.5); // nine 7.5-unit dash periods shorter than RC7
        assert.ok(geometry.x - lineEnd >= 0 && geometry.x - lineEnd <= 2, 'pen tip should remain next to the shortened dashed line');
        assert.equal(await popup.locator('#signing-hand-icon path').count(), 1);
    }
    async function assertDeclarationTextFits() {
        const bodyLines = await popup.locator('#aviation-declaration tspan').evaluateAll(nodes =>
            nodes.map(node => [Number(node.getAttribute('y')), node.textContent]));
        assert.deepEqual(bodyLines, [
            [78, '*I, the sender, acknowledge that this article may be carried'],
            [90, 'by air and will be subject to aviation security and clearing'],
            [102, 'procedures, and I declare that it does not contain any'],
            [114, 'dangerous or prohibited goods, explosive or incendiary'],
            [126, 'devices. A false declaration is a criminal offence.'],
        ]);
        const geometry = await popup.locator('#aviation-declaration svg').evaluate(svg => {
            const viewBox = svg.viewBox.baseVal;
            const out = [...svg.querySelectorAll('text, tspan')].map(node => {
                const box = node.getBBox(); // SVG user-space, independent of screen scaling/recipient rotation.
                return {
                    text: node.textContent.trim(), x: box.x, y: box.y,
                    width: box.width, height: box.height,
                    fontWeight: getComputedStyle(node).fontWeight,
                };
            });
            return { bounds: { x: viewBox.x, y: viewBox.y, width: viewBox.width, height: viewBox.height }, out };
        });
        const { bounds, out } = geometry;
        assert.equal(out.length, 9, 'check all four text elements and five body lines');
        for (const box of out) {
            assert.ok(box.width > 0 && box.height > 0 &&
                box.x >= bounds.x && box.y >= bounds.y &&
                box.x + box.width <= bounds.x + bounds.width &&
                box.y + box.height <= bounds.y + bounds.height,
                'Declaration text outside SVG viewBox: ' + JSON.stringify({ box, bounds }));
        }
        assert.equal(out.find(box => box.text.startsWith('*I, the sender')).fontWeight, '400',
            'body copy must not inherit the bold recipient weight');
    }
    await assertDeclarationTextFits();
    await assertSigningHandFits();
    await assertXY(popup, 30, 35);
    await popup.emulateMedia({ media: 'print' });
    assert.equal(await popup.locator('.toolbar').isVisible(), false);
    assert.equal(await popup.locator('#aviation-declaration').isVisible(), true);
    await assertDeclarationTextFits();
    await assertSigningHandFits();
    const pdf = await popup.pdf({ preferCSSPageSize: true, printBackground: true });
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF'); assert.ok(pdf.length > 1000);
    await popup.emulateMedia({ media: 'screen' });
    await popup.locator('#aviation-declaration svg').click({ button: 'right' });
    assert.equal(await popup.locator('#show-aviation').isChecked(), false);
    assert.equal(await popup.locator('#aviation-declaration').boundingBox(), null);
    await assertXY(popup, 30, 35);
    assert.deepEqual(unexpected, []);
});


test('RC12 compact controls, pinned Print, native disclosures and full safe text across narrow and large viewports', async t => {
    const { page, unexpected } = await fixture(t, { gmCache: {} });
    const popup = await openPopup(page, '#copy span', false);
    const print = popup.getByRole('button', { name: 'Print', exact: true });
    const reset = popup.getByRole('button', { name: 'Reset position', exact: true });
    const fineTune = popup.locator('#layout-options');
    const help = popup.locator('#preview-help');
    const pane = popup.locator('.controls-pane');
    const geometry = () => popup.evaluate(() => {
        const paper = document.getElementById('page'), block = document.getElementById('addresses');
        return { width: paper.style.width, height: paper.style.height, x: block.style.left, y: block.style.top,
            rotation: block.style.transform, font: block.style.fontSize };
    });
    const original = await geometry();
    assert.equal(await fineTune.evaluate(el => el.open), false);
    assert.equal(await help.evaluate(el => el.open), false);
    assert.equal(await popup.locator('#position-x').isVisible(), false);
    assert.equal(await reset.count(), 1);
    assert.equal(await popup.getByRole('button', { name: 'Clear saved settings' }).count(), 1);
    assert.equal(await popup.locator('#remove-image-wrap').isVisible(), false);
    assert.equal(await popup.locator('#print .toolbar-icon').count(), 1);
    assert.ok(await popup.locator('#declaration-caption').isVisible());
    assert.match(await popup.locator('#declaration-caption').textContent(), /carrier.*sign by hand/i);
    assert.equal(await popup.locator('label[for="delivery-template"]').evaluate(n => n.firstChild.textContent), 'Delivery note');
    assert.equal(await popup.locator('#delivery-template option[value="safe-place"]').textContent(), 'Leave in safe place');
    const gmBefore = await page.evaluate(() => window.__gmCalls.length);
    await fineTune.locator('summary').click();
    assert.ok(await popup.locator('#position-x').isVisible());
    await fineTune.locator('summary').click();
    assert.equal(await popup.locator('#position-x').isVisible(), false);
    await help.locator('summary').click();
    assert.match(await help.textContent(), /never saves buyer details/);
    assert.match(await help.textContent(), /review your manager’s sync settings/);
    await help.locator('summary').click();
    assert.deepEqual(await geometry(), original);
    assert.equal(await page.evaluate(() => window.__gmCalls.length), gmBefore);
    for (const [width, height] of [[850,900], [640,560], [360,640], [320,480]]) {
        await popup.setViewportSize({ width, height });
        assert.ok(await popup.locator('.toolbar').evaluate(n => n.scrollWidth <= n.clientWidth + 1));
        assert.ok(await pane.evaluate(n => n.scrollWidth <= n.clientWidth + 1), 'control pane horizontal overflow at ' + width);
        // Scroll the pane from first to last control; Print stays outside that scroll.
        await pane.evaluate(el => { el.scrollTop = el.scrollHeight; });
        const r = await print.boundingBox();
        assert.ok(r && r.x >= 0 && r.y >= 0 && r.x + r.width <= width + 1 && r.y + r.height <= height + 1);
        assert.ok(await print.evaluate(el => {
            const b = el.getBoundingClientRect(), hit = document.elementFromPoint(b.x+b.width/2, b.y+b.height/2);
            return el === hit || el.contains(hit);
        }), 'Print is not obscured at ' + width);
        await pane.evaluate(el => { el.scrollTop = 0; });
    }
    await popup.locator('#delivery-template').selectOption('safe-place');
    assert.equal(await popup.locator('#delivery-text').textContent(), 'Leave in mailbox or safe place if unattended');
    // Preserving the visual anchor after changing an optional row converts
    // CSS pixels back to physical millimetres. Chromium can produce tiny
    // fractional serialization differences after resize/scroll. Keep exact
    // paper dimensions, angle and font, and allow only <0.08px in X/Y.
    const after = await geometry();
    const { x: actualX, y: actualY, ...other } = after;
    const { x: initialX, y: initialY, ...expectedOther } = original;
    assert.deepEqual(other, expectedOther);
    await expectNearMm(actualX, Number.parseFloat(initialX), 0.02);
    await expectNearMm(actualY, Number.parseFloat(initialY), 0.02);
    await popup.emulateMedia({ media: 'print' });
    assert.equal(await popup.locator('.toolbar').isVisible(), false);
    assert.equal(await popup.locator('#page').isVisible(), true);
    assert.deepEqual(unexpected, []);
});

test('RC12 icon hints support keyboard, hover, Escape and safe image removal with no clipping', async t => {
    const { page, unexpected } = await fixture(t);
    const popup = await openPopup(page, '#copy span', false);
    await popup.setViewportSize({ width: 360, height: 640 });
    const reset = popup.getByRole('button', { name: 'Reset position', exact: true });
    const resetHint = popup.locator('#reset-position-wrap .tool-tip');
    const remove = popup.getByRole('button', { name: 'Remove image', exact: true });
    const removeHint = popup.locator('#remove-image-wrap .tool-tip');
    await popup.locator('#recipient-name').dblclick();
    const centered = await readInline(popup, 'left');
    assert.notEqual(centered, '26mm');
    await reset.focus();
    assert.equal(await resetHint.evaluate(n => getComputedStyle(n).visibility), 'visible');
    await popup.keyboard.press('Escape');
    assert.equal(await resetHint.evaluate(n => getComputedStyle(n).visibility), 'hidden');
    assert.equal(await readInline(popup, 'left'), centered);
    await popup.keyboard.press('Escape');
    await expectNearMm(await readInline(popup, 'left'), 26);
    await reset.hover(); // pointer hover, not a synthetic storage-changing click
    assert.equal(await resetHint.evaluate(n => getComputedStyle(n).visibility), 'visible');
    await resetHint.hover(); // enter the actual tooltip; it must stay readable
    assert.equal(await resetHint.evaluate(n => getComputedStyle(n).visibility), 'visible');
    await popup.locator('#print').hover();
    await popup.locator('#print').focus();
    assert.equal(await resetHint.evaluate(n => getComputedStyle(n).visibility), 'hidden');
    const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jX1cAAAAASUVORK5CYII=', 'base64');
    await popup.locator('#local-file').setInputFiles({ name: 'synthetic-pixel.png', mimeType: 'image/png', buffer: pixel });
    await popup.locator('#local-image').waitFor({ state: 'visible' });
    await remove.waitFor();
    await remove.hover();
    assert.equal(await removeHint.evaluate(n => getComputedStyle(n).visibility), 'visible');
    assert.ok(await removeHint.evaluate(n => {
        const r = n.getBoundingClientRect(), pane = n.closest('.controls-pane').getBoundingClientRect();
        return r.left >= pane.left - 1 && r.right <= pane.right + 1 && r.top >= pane.top - 1 && r.bottom <= pane.bottom + 1;
    }), 'remove-image hint must fit its scroll pane');
    await removeHint.hover();
    assert.equal(await removeHint.evaluate(n => getComputedStyle(n).visibility), 'visible');
    await remove.click();
    assert.equal(await popup.locator('#remove-image-wrap').isVisible(), false);
    assert.equal(await popup.locator('#local-image').isVisible(), false);
    assert.deepEqual(unexpected, []);
});

test('RC13 recipient font controls change real print typography and remember only validated choices', async t => {
    const {page, unexpected}=await fixture(t,{gmCache:{[CACHE_KEY]:{remember:true, font:16}}});
    const popup=await openPopup(page,'#copy span',false);
    const style=()=>popup.locator('#recipient-name').evaluate(n=>{const s=getComputedStyle(n); return {family:s.fontFamily,weight:s.fontWeight,size:s.fontSize};});
    assert.equal((await style()).weight,'400');
    assert.match((await style()).family,/Arial/);
    assert.ok(await popup.locator('#font-family').isVisible());
    assert.ok(await popup.locator('#font-size').isVisible());
    assert.ok(await popup.locator('#font-weight').isVisible());
    await popup.locator('#rotation').selectOption('90');
    await popup.locator('#layout-options > summary').click();
    await popup.locator('#position-x').fill('30'); await popup.locator('#position-x').press('Tab');
    await popup.locator('#position-y').fill('35'); await popup.locator('#position-y').press('Tab');
    await popup.locator('#font-family').selectOption('times');
    await popup.locator('#font-weight').selectOption('bold');
    await popup.locator('#font-size').fill('14'); await popup.locator('#font-size').press('Tab');
    await assertXY(popup,30,35);
    assert.match((await style()).family,/Times New Roman/);
    assert.equal((await style()).weight,'700');
    assert.ok(Math.abs(parseFloat((await style()).size)-14*96/72)<0.05);
    await popup.emulateMedia({media:'print'});
    assert.equal((await style()).weight,'700');
    assert.match((await style()).family,/Times New Roman/);
    assert.equal(await popup.locator('.toolbar').isVisible(),false);
    const pdf=await popup.pdf({preferCSSPageSize:true});
    assert.equal(pdf.subarray(0,4).toString(),'%PDF');
    await popup.emulateMedia({media:'screen'});
    const stored=await page.evaluate(key=>window.__gmCache[key],CACHE_KEY);
    assert.equal(stored.fontFamily,'times');
    assert.equal(stored.fontWeight,'bold');
    assert.equal(stored.font,14);
    assert.doesNotMatch(JSON.stringify(stored),/Example McName|PO BOX 000/);
    await popup.close();
    const again=await openPopup(page,'#copy span',false);
    assert.equal(await again.locator('#font-family').inputValue(),'times');
    assert.equal(await again.locator('#font-weight').inputValue(),'bold');
    assert.equal(await again.locator('#font-size').inputValue(),'14');
    assert.deepEqual(unexpected,[]);
});
