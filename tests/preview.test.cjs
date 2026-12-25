// All order and recipient values below are fabricated test fixtures.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const script = path.join(__dirname, '..', 'ebay-web-assistant.user.js');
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
async function fixture(t, { fields = defaultFields, second = null, phone = '0000 000 000' } = {}) {
    const context = await browser.newContext({ viewport: { width: 1024, height: 900 } });
    t.after(async () => context.close());
    const unexpected = [];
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
            body: '<!doctype html><meta charset="utf-8"><title>Synthetic order fixture (not live eBay)</title><link rel="icon" href="data:,">' +
                '<div class="address" id="primary">' + fieldsMarkup(fields) + '</div>' +
                (second ? '<div class="address" id="secondary">' + fieldsMarkup(second) + '</div>' : '') +
                (phone ? '<div class="phone ship-itm"><span class="tooltip__host clickable">' + html(phone) + '</span></div>' : '') +
                '<button id="copy" aria-label="Copy address to clipboard."><span>Copy</span></button>' +
                '<button id="unrelated">Unrelated</button>'
        });
    });
    const page = await context.newPage();
    await page.goto(fixtureUrl);
    await page.addScriptTag({ path: script });
    return { context, page, unexpected };
}
async function openPopup(page, trigger = '#copy span') {
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator(trigger).dblclick()]);
    await popup.waitForLoadState('domcontentloaded');
    await popup.locator('#page').waitFor();
    await popup.waitForFunction(() => !!document.querySelector('#addresses').style.left);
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
test('copy double-click opens neutral normal layout; selectable legacy A4 offsets; single click stays native', async t => {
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
    assert.equal(await popup.locator('#layout').inputValue(), 'general');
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
    assert.equal(await popup.locator('#layout').inputValue(), 'general');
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
test('foreign, missing or ambiguous address layout safely fails', async t => {
    const first = await fixture(t, { fields: ['Example', '1 Sample Road', 'Sample City', 'California', '90210', 'United States'] });
    await expectAlertWithoutPopup(first.page, '#copy', /Unable to validate/);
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
    const { page } = await fixture(t);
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
    await popup.locator('#save-settings').click();
    assert.equal(await popup.locator('#page').evaluate(e => e.style.width), '240mm');
    assert.equal(await popup.locator('#page').evaluate(e => e.style.height), '110mm');
    const stored = await popup.evaluate(() => JSON.parse(localStorage.getItem('ebay-web-assistant:print-settings:v1')));
    assert.deepEqual(stored, { paper: 'custom', width: 240, height: 110, font: 12, preset: 'general', placement: { x: 30, y: 25, rotation: 0 } });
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
    assert.deepEqual(unexpected, []);
});
test('blocked popup reports failure and releases Blob URL', async t => {
    const { page } = await fixture(t);
    await page.evaluate(() => {
        window.revocations = 0;
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.revokeObjectURL = url => { window.revocations++; revoke(url); };
        window.open = () => null;
    });
    await expectAlertWithoutPopup(page, '#copy', /blocked/);
    assert.equal(await page.evaluate(() => window.revocations), 1);
});

test('opt-in templates use fixed text, reject hostile option values and never persist phone/notes', async t => {
    const { page, unexpected } = await fixture(t);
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
    assert.equal(await popup.locator('#delivery-note').textContent(), await popup.locator('#delivery-template option:checked').textContent());
    await popup.locator('#handling-template').selectOption('care');
    await popup.locator('#save-settings').click();
    const stored = await popup.evaluate(() => JSON.parse(localStorage.getItem('ebay-web-assistant:print-settings:v1')));
    assert.deepEqual(Object.keys(stored).sort(), ['font', 'height', 'paper', 'placement', 'preset', 'width']);
    assert.deepEqual(Object.keys(stored.placement).sort(), ['rotation', 'x', 'y']);
    await popup.close();
    const next = await openPopup(page);
    assert.equal(await next.locator('#phone-number').isVisible(), false);
    assert.equal(await next.locator('#delivery-note').isVisible(), false);
    assert.equal(await next.locator('#handling-label').isVisible(), false);
    assert.deepEqual(unexpected, []);
});

test('visible X/Y measure the transformed address box and remain after font/label/print; reject invalid values', async t => {
    const { page } = await fixture(t);
    const popup = await openPopup(page, '#primary span:first-child');
    await setXY(popup, 24.5, 35.6);
    await assertXY(popup, 24.5, 35.6);
    await popup.locator('#font-size').fill('18');
    await popup.locator('#font-size').press('Tab');
    await assertXY(popup, 24.5, 35.6);
    await popup.locator('#handling-template').selectOption('care');
    await assertXY(popup, 24.5, 35.6);
    await popup.locator('#save-settings').click();
    await setXY(popup, 30, 45);
    await popup.keyboard.press('Escape');
    await assertXY(popup, 24.5, 35.6);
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
    const { page, unexpected } = await fixture(t, { fields });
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
    await popup.locator('#save-settings').click();
    const stored = await popup.evaluate(() => localStorage.getItem('ebay-web-assistant:print-settings:v1'));
    assert.doesNotMatch(stored, /EXAMPLE-000|identifier|hidden/);
    await popup.close();
    const again = await openPopup(page);
    assert.equal(await again.locator('.ebay-identifier').isVisible(), true);
    assert.equal(await again.locator('#phone-number').isVisible(), false);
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
    // Check the fixture before the actual userscript reads it, then the Blob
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
