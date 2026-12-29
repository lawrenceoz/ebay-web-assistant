// All order and recipient values below are fabricated test fixtures.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '..', 'ebay-web-assistant.user.js'), 'utf8');
const defaultFields = ['Example McName', 'PO BOX 000', 'Darwin', 'Northern Territory', '0800', 'Australia'];

// The VM doubles model the browser's WebIDL brand checks, so plain
// objects cannot spoof a trusted Event or a Document/Window relationship.
class SyntheticEvent {
    #type;
    constructor(type, options = {}) {
        this.#type = type;
        Object.assign(this, { prevented: false, stopped: false, isTrusted: false, ...options });
    }
    get type() { return this.#type; }
    initEvent(type) { this.#type = type; this.isTrusted = false; }
    preventDefault() { this.prevented = true; }
    stopPropagation() { this.stopped = true; }
}
class EventTarget {
    handlers = new Map();
    addEventListener(type, callback) {
        if (!(this instanceof EventTarget)) throw new TypeError('unbranded target');
        const handlers = this.handlers.get(type) || [];
        handlers.push(callback);
        this.handlers.set(type, handlers);
    }
    removeEventListener(type, callback) {
        this.handlers.set(type, (this.handlers.get(type) || []).filter(handler => handler !== callback));
    }
    fire(type, event = {}) {
        const native = event instanceof SyntheticEvent ? event : new SyntheticEvent(type, event);
        for (const handler of [...(this.handlers.get(type) || [])]) handler(native);
    }
    dispatchEvent(event) { this.fire(event.type, event); return !event.defaultPrevented; }
}
class Node extends EventTarget {
    constructor() { super(); this.childNodes = []; this.parentNode = null; this.ownerDocument = null; }
    appendChild(node) { return this.insertBefore(node, null); }
    insertBefore(node, reference) {
        if (!(this instanceof Node) || !(node instanceof Node)) throw new TypeError('unbranded node');
        if (node.parentNode) node.remove();
        const index = reference === null ? this.childNodes.length : this.childNodes.indexOf(reference);
        if (index < 0) throw new Error('unknown child');
        this.childNodes.splice(index, 0, node); node.parentNode = this; node.isConnected = this.isConnected !== false;
        if (this.tagName === 'select' && node.tagName === 'option' && (!this.value || node.selected)) this.value = node.value;
        return node;
    }
    get firstChild() { return this.childNodes[0] || null; }
    get parentElement() { return this.parentNode instanceof Element ? this.parentNode : null; }
    contains(node) { return this === node || this.childNodes.some(child => child.contains(node)); }
    get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this)+1] || null; }
    removeChild(node) { if(node.parentNode!==this)throw new Error('not original child'); node.remove(); return node; }
    get previousElementSibling() { return this.parentNode?.childNodes.slice(0, this.parentNode.childNodes.indexOf(this)).filter(n => n.nodeType === 1).at(-1) || null; }
    remove() {
        if (this.parentNode) { const siblings = this.parentNode.childNodes; siblings.splice(siblings.indexOf(this), 1); }
        this.parentNode = null; this.isConnected = false;
    }
}
class TextNode extends Node {
    constructor(value) { super(); this.nodeType = 3; this.textContent = String(value); }
}
class Element extends Node {
    constructor({ id = '', textContent = '', value = '', hidden = false, tag = 'div' } = {}) {
        super();
        Object.assign(this, { id, _text: textContent, value, hidden, tagName: tag, attributes: {}, style: {}, dataset: {}, matches: {}, lists: {}, files: [], pointer: null, isConnected: true, nodeType: 1, adjacent: [] });
    }
    get textContent() { return this._text + this.childNodes.map(node => node.textContent).join(''); }
    set textContent(value) { this._text = String(value); for (const node of [...this.childNodes]) node.remove(); }
    get className() { return this.attributes.class || ''; }
    get parentElement() { return this.parentNode instanceof Element ? this.parentNode : null; }
    matchesSelector(selector) {
        if (this.matches[selector] === this) return true;
        if (selector.includes(', ')) return selector.split(', ').some(part => this.matchesSelector(part));
        const valueAttr = /^\[([^=\]]+)="([^"]*)"\]$/.exec(selector);
        if (valueAttr) return this.getAttribute(valueAttr[1]) === valueAttr[2];
        if (selector.startsWith('.')) return this.className.split(/\s+/).includes(selector.slice(1));
        const attr = /^\[([^=\]]+)\]$/.exec(selector);
        if (attr) return this.getAttribute(attr[1]) !== null;
        return false;
    }
    closest(selector) {
        if (this.matches[selector]) return this.matches[selector];
        if (selector.split(', ').some(part => this.matchesSelector(part))) return this;
        return this.parentElement?.closest(selector) || null;
    }
    querySelectorAll(selector) {
        if (Object.hasOwn(this.lists, selector)) return this.lists[selector];
        return this.childNodes.flatMap(node => node instanceof Element ? [...(node.matchesSelector(selector) ? [node] : []), ...node.querySelectorAll(selector)] : []);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    getAttribute(name) {
        if (!(this instanceof Element)) throw new TypeError('unbranded element');
        if (name === 'data-sender-ready') return this.dataset.senderReady ?? null;
        return this.attributes[name] ?? null;
    }
    setAttribute(name, value) {
        value = String(value); this.attributes[name] = value;
        if (['id','type','value','title','src'].includes(name)) this[name] = value;
        if (['checked','hidden','disabled','selected'].includes(name)) this[name] = true;
        if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = value;
    }
    removeAttribute(name) { delete this.attributes[name]; delete this[name]; }
    getClientRects() { return this.isConnected && !this.hidden ? [{}] : []; }
    insertAdjacentElement(position, element) { assert.equal(position, 'afterend'); this.parentNode.insertBefore(element, this.parentNode.childNodes[this.parentNode.childNodes.indexOf(this) + 1] || null); }
    setPointerCapture(id) { this.pointer = id; }
    hasPointerCapture(id) { return this.pointer === id; }
    releasePointerCapture() { this.pointer = null; }
    getBoundingClientRect() { return this.ownerDocument?.geometry(this) || {left:0,top:0,width:0,height:0,right:0,bottom:0}; }
    get offsetWidth() { return this.getBoundingClientRect().width; }
}
class SyntheticDocument extends EventTarget {
    #url = 'about:blank';
    #view = null;
    #root;
    #head;
    #body;
    constructor(url = 'about:blank', view = null) {
        super(); this.#url = url; this.#view = view;
        this.#root = this.createElement('html'); this.#head = this.createElement('head'); this.#body = this.createElement('body');
        this.#root.appendChild(this.#head); this.#root.appendChild(this.#body);
        this.adoptedStyleSheets = [];
    }
    get URL() { return this.#url; }
    set URL(value) { this.#url = value; }
    get defaultView() { return this.#view; }
    set defaultView(value) { this.#view = value; }
    get documentElement() { return this.#root; }
    replaceRoot() { this.#root = this.createElement('html'); }
    get head() { return this.#head; }
    get body() { return this.#body; }
    createElement(tag) {
        if (!(this instanceof SyntheticDocument)) throw new TypeError('unbranded document');
        const el = new Element({tag}); el.ownerDocument = this; return el;
    }
    createElementNS(ns, tag) { return this.createElement(tag); }
    createTextNode(text) { if (!(this instanceof SyntheticDocument)) throw new TypeError('unbranded document'); return new TextNode(text); }
    getElementById(id) {
        if (!(this instanceof SyntheticDocument)) throw new TypeError('unbranded document');
        function find(node) {
            if (node instanceof Element && node.id === id) return node;
            for (const child of node.childNodes) { const found = find(child); if (found) return found; }
            return null;
        }
        return find(this.#root);
    }
    createEvent() {
        if (!(this instanceof SyntheticDocument)) throw new TypeError('unbranded document');
        return new SyntheticEvent('');
    }
    geometry(el) {
        const scale = 3.78, mm = input => Number.parseFloat(input || '0');
        const e = id => this.getElementById(id);
        const rect = (left,top,width,height) => ({left,top,width,height,right:left+width,bottom:top+height});
        if (el.id === 'page') return rect(0,0,mm(el.style.width || '210mm')*scale,mm(el.style.height || '297mm')*scale);
        if (el.id === 'sender-address') return rect(10*scale,10*scale,120,14*e('sender-text').textContent.split('\n').length);
        if (el.id === 'local-image') return el.hidden ? rect(0,0,0,0) : rect(mm(el.style.left)*scale,mm(el.style.top)*scale,mm(el.style.width)*scale,mm(el.style.height)*scale);
        if (el.id === 'addresses') {
            let left = mm(el.style.left || '26mm')*scale, top = mm(el.style.top || '120mm')*scale;
            const fontScale = Number.parseFloat(el.style.fontSize || '16') / 16;
            let width = 205*fontScale, height = (100 + (['phone-number','recipient-country','delivery-note','handling-label'].filter(id=>!e(id)?.hidden).length + el.querySelectorAll('.ebay-identifier').filter(row=>!row.hidden).length)*20)*fontScale + (e('aviation-declaration')?.hidden ? 0 : 90);
            if (el.style.transform === 'rotate(90deg)') { left += (width-height)/2; top += (height-width)/2; [width,height]=[height,width]; }
            return rect(left,top,width,height);
        }
        return rect(0,0,0,0);
    }
}
class SyntheticStyleSheet { replaceSync(css) { this.css = css; } }
function event(target, options = {}) { return new SyntheticEvent('', {target,...options}); }
const CACHE_KEY = 'ebay-web-assistant:remembered-settings:v2';
const fixturesByHTML = new Map();
function escapeText(value) { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function serialize(node) {
    if (node.nodeType === 3) return escapeText(node.textContent);
    const attrs = Object.entries(node.attributes).filter(([k])=>!['hidden','disabled','checked','selected'].includes(k));
    const suffix = attrs.map(([k,v])=>' '+k+'="'+escapeText(v)+'"').join('') + ['hidden','disabled','checked','selected'].filter(k=>node[k]).map(k=>' '+k).join('');
    const open='<'+node.tagName+suffix+'>';
    if (['meta','input','img','br','hr'].includes(node.tagName)) return open;
    return open+escapeText(node._text)+node.childNodes.map(serialize).join('')+'</'+node.tagName+'>';
}
function syntheticEntry({ fields = defaultFields, second = null, phone = '0000 000 000', blocked = false, throwOnOpen = false, gmStore = null, saved, nativeDOMUnavailable = false, popupFailure = null, noCopy = false, hiddenAddress = false, copyTitle = null } = {}) {
    const document = new SyntheticDocument('https://www.ebay.com.au/mesh/ord/details?fixture=1'), first = document.createElement('div'), copy = document.createElement('button'), unrelated = document.createElement('button');
    document.lists = {}; document.querySelectorAll = selector => document.lists[selector] || [];
    const selector = '.tooltip__host.clickable', copySelector = 'button[aria-label="Copy address to clipboard."]';
    const createArea = list => { const area=document.createElement('div'); area.lists[selector]=list.map(textContent=>new Element({ textContent })); area.matches['.address']=area; return area; };
    Object.assign(first, createArea(fields)); first.matches['.address']=first;
    const areas = [first,...(second?[createArea(second)]:[])];
    document.lists['.address']=areas;
    if(hiddenAddress) for(const area of areas)area.hidden=true;
    document.lists[copySelector]=noCopy?[]:[copy]; document.body.appendChild(copy);
    document.lists['.phone.ship-itm '+selector]=phone?[new Element({textContent:phone})]:[];
    copy.matches[copySelector]=copy; copy.setAttribute('aria-label','Copy address to clipboard.');
    if(copyTitle!==null)copy.setAttribute('title',copyTitle);
    const calls={alerts:[],created:[],revoked:[],opened:[],navigated:[],closed:0,observers:[],intervals:[],cleared:[],gm:[],print:0,confirm:0};
    const popup=new EventTarget();
    let legacyStored = saved ? (typeof saved==='string'?saved:JSON.stringify(saved)) : null;
    Object.assign(popup,{
        closed:popupFailure==='closed',opener:null,Element,CSSStyleSheet:SyntheticStyleSheet,
        location:{href:'about:blank',replace(url){calls.navigated.push(url);throw new Error('preview must not navigate');}},
        close(){calls.closed++;this.closed=true;},
        getComputedStyle(el){return {position:popupFailure==='styles'?'static':'relative',visibility:'visible',left:parseFloat(el.style.left||'26')*3.78+'px',top:parseFloat(el.style.top||'120')*3.78+'px'};},
        URL:{createObjectURL(file){calls.created.push(file);return 'blob:local-file';},revokeObjectURL(url){calls.revoked.push(url);}},
        print(){calls.print++;},confirm(){calls.confirm++;return true;},
        localStorage:{getItem(){return legacyStored;},setItem(){assert.fail('must never write page-origin settings');},removeItem(key){assert.equal(key,'ebay-web-assistant:print-settings:v1');legacyStored=null;}}
    });
    let popupDoc=new SyntheticDocument(popupFailure==='wrong-document'?'https://example.invalid/':'about:blank',popup);
    Object.defineProperty(popup,'document',{configurable:true,get(){return popupDoc;},set(doc){popupDoc=doc;if(doc instanceof SyntheticDocument)doc.defaultView=popup;}});
    if(popupFailure==='fake-handle')popupDoc={URL:'about:blank',defaultView:popup};
    if(popupFailure==='inaccessible')Object.defineProperty(popup,'document',{get(){throw new Error('synthetic inaccessible handle');}});
    const window={document,open(url,target,options){
        calls.opened.push({route:'ordinary',url,target,options,receiver:this});
        if(throwOnOpen)throw new Error('synthetic open failure');
        if(blocked)return null;
        if(popupFailure==='same-window')return this;
        popup.opener=popupFailure==='unowned'?{}:this;
        return popup;
    }};
    document.defaultView=window;
    if(popupFailure==='detach')Object.defineProperty(popup,'opener',{get(){return window;},set(){}});
    const sandbox={document,window,Element,Node,Document:nativeDOMUnavailable?undefined:SyntheticDocument,Event:SyntheticEvent,EventTarget,Blob,crypto:webcrypto,Object,Set,Array,Number,String,
      alert:text=>calls.alerts.push(text),
      URL:{createObjectURL(){assert.fail('must not create preview Blob');},revokeObjectURL(){assert.fail('must not revoke preview Blob');}},
      getComputedStyle(){return {visibility:'visible'};},
      MutationObserver:class{constructor(cb){calls.observers.push(cb);}observe(){}},
      setTimeout(fn){fn();return 1;},setInterval(fn,wait){calls.intervals.push({fn,wait});return calls.intervals.length;},clearInterval(id){calls.cleared.push(id);}
    };
    if(gmStore){
      sandbox.GM_getValue=(key,fallback)=>{calls.gm.push(['get',key]);return gmStore.has(key)?gmStore.get(key):fallback;};
      sandbox.GM_setValue=(key,value)=>{calls.gm.push(['set',key,value]);gmStore.set(key,value);};
      sandbox.GM_deleteValue=key=>{calls.gm.push(['delete',key]);gmStore.delete(key);};
    }
    // Every integration test runs the exact shipped entry AND DOM builder/controller.
    vm.runInNewContext(source,sandbox,{filename:'ebay-web-assistant.user.js'});
    let copyMode=true;
    function click(target=copy,type='dblclick',trusted=true){copyMode=Boolean(target.closest(copySelector));const e=event(target,{isTrusted:trusted});document.fire(type,e);return e;}
    function state(){
        const ids=['page','addresses','dragHandle','status','paper','paper-width','paper-height','font-size','font-family','font-weight','rotation','layout','position-x','position-y','show-phone','phone-number','show-id','show-country','recipient-country','delivery-template','delivery-note','delivery-icon','delivery-text','handling-template','handling-label','handling-icon','handling-text','width-control','height-control','paper-rule','local-image','local-file','show-sender','sender-address','sender-label','sender-text','sender-input','remember-settings','clear-settings','calibration-state','sender-cache-status','show-aviation','aviation-declaration','remove-image','reset-position','print'];
        const e=Object.fromEntries(ids.map(id=>[id,popupDoc.getElementById(id)]));
        return {e,window:popup,document:popupDoc,calls,identifiers:e.addresses.querySelectorAll('.ebay-identifier'),streets:e.addresses.querySelectorAll('.street-line'),recipient:popupDoc.getElementById('recipient-name'),gm:gmStore,stored:()=>JSON.parse(JSON.stringify(gmStore?.get(CACHE_KEY)||{}))};
    }
    return {calls,popup,click,copy,first,areas,unrelated,document,copySelector,state,async html(){
        const html=serialize(popupDoc.documentElement);
        const rendered=html+'<style>'+popupDoc.adoptedStyleSheets.map(sheet=>sheet.css).join('\n')+'</style>';
        fixturesByHTML.set(rendered,{fields,second,phone,copyMode});return rendered;
    }};
}
function popupHarness(html,{saved,remember=false,gmStore=null}={}){
    const fixture=fixturesByHTML.get(html);assert.ok(fixture,'generated DOM fixture must come from actual entry');
    const asNew=saved&&typeof saved==='object'&&typeof saved.remember==='boolean';
    const gm=gmStore||((remember||saved!==undefined)?new Map(asNew?[[CACHE_KEY,saved]]:[]):null);
    const entry=syntheticEntry({...fixture,gmStore:gm,saved:asNew?undefined:saved});
    assert.equal(entry.click(fixture.copyMode?entry.copy:entry.first).prevented,true);
    return entry.state();
}

function near(value, expected, tolerance = 0.15) {
    assert.ok(Math.abs(Number.parseFloat(value) - expected) <= tolerance, String(value) + ' is not close to ' + expected);
}
function original(e) { e.layout.value = 'original'; e.layout.fire('change'); }
function setXY(e, x, y, trusted = false) {
    e['position-x'].value = String(x); e['position-y'].value = String(y); e['position-y'].fire('change', { isTrusted: trusted });
}
function assertXY(e, x, y) {
    near(e['position-x'].value, x); near(e['position-y'].value, y);
}

test('exact shipped entry restores original normal default; centered alternative; native clicks unchanged', async () => {
    const entry = syntheticEntry();
    entry.click(entry.copy, 'click');
    assert.equal(entry.calls.opened.length, 0);
    assert.equal(entry.click(entry.unrelated).prevented, false);
    assert.equal(entry.calls.opened.length, 0);
    const click = entry.click();
    assert.equal(click.prevented, true); assert.equal(click.stopped, true);
    assert.equal(entry.calls.opened.length, 1); assert.equal(entry.popup.opener, null);
    const html = await entry.html();
    assert.match(html, /data-initial-rotation="0"/);
    assert.match(html, /To: Example McName/); assert.match(html, /PO BOX 000/); assert.match(html, /Darwin, NT 0800/);
    const { e } = popupHarness(html);
    assert.equal(e.layout.value, 'original');
    assert.equal(e.addresses.style.transform, 'none');
    assert.equal(e['delivery-note'].hidden, true); assert.equal(e['handling-label'].hidden, true); assert.equal(e['phone-number'].hidden, true);
    assert.equal(e['show-sender'].checked, true); assert.equal(e['sender-address'].hidden, true);
    assert.equal(e['show-aviation'].checked, false); assert.equal(e['aviation-declaration'].hidden, true);
    near(e.addresses.style.left, 26); near(e.addresses.style.top, 120);
    assertXY(e, 26, 120);
    e.layout.value = 'general'; e.layout.fire('change');
    assertXY(e, (210 - 205 / 3.78) / 2, (297 - 100 / 3.78) / 2);
});

test('original rotated address mode toggles vertical centering and restores on Escape', async () => {
    const entry = syntheticEntry();
    entry.click(entry.first);
    const { e, document } = popupHarness(await entry.html());
    assert.equal(e.layout.value, 'original');
    assert.equal(e.addresses.style.transform, 'rotate(90deg)');
    assert.equal(e['delivery-note'].hidden, true); assert.equal(e['handling-label'].hidden, true);
    near(e.addresses.style.left, 26); near(e.addresses.style.top, 70);
    assertXY(e, 26 + 52.5 / 3.78, 70 - 52.5 / 3.78);
    e.addresses.fire('dblclick', event(new Element()));
    assert.notEqual(e.addresses.style.top, '70mm');
    e.addresses.fire('dblclick', event(new Element()));
    near(e.addresses.style.top, 70);
    e.addresses.fire('dblclick', event(new Element()));
    document.fire('keydown', { key: 'Escape' });
    near(e.addresses.style.top, 70);
});

test('layout anchored to Australian state/postcode: optional company, unit and explicit duplicate locality', async () => {
    const entry = syntheticEntry({ fields: ['Example Recipient', 'Example eBay: & Company', 'Unit 4', '8 Sample Road, Exampleville', 'Exampleville', 'New South Wales', '2000', 'Australia'] });
    entry.click(); const html = await entry.html();
    assert.match(html, /class="street-line">Example eBay: &amp; Company<\/div>/); assert.match(html, /Unit 4/);
    assert.match(html, /class="street-line">8 Sample Road<\/div>/);
    assert.doesNotMatch(html, /8 Sample Road, Exampleville/); assert.match(html, /Exampleville, NSW 2000/);
});
test('five fields without country; preserve casing and a legitimate locality suffix; optional phone absent', async () => {
    const entry = syntheticEntry({ fields: ['Example McName', '4 Newtown', 'Town', 'NSW', '2000'], phone: '' });
    entry.click(); const html = await entry.html();
    assert.match(html, /Example McName/); assert.match(html, /4 Newtown/);
    assert.match(html, /class="phone-number" hidden/);
});
test('six fields without country retain company and street lines', async () => {
    const entry = syntheticEntry({ fields: ['Example Recipient', 'Example Co', '8 Sample Road', 'Town', 'NSW', '2000'] });
    entry.click(); const html = await entry.html();
    assert.match(html, /Example Co/); assert.match(html, /8 Sample Road/); assert.match(html, /Town, NSW 2000/);
});
test('validated recipient country is opt-in, collapses fully, preserves rotation and remembers only visibility', async () => {
    for (const country of ['Australia', ' aU ', 'AUSTRALIA', null]) {
        const fields = ['Example Recipient', '8 Sample Road', 'Town', 'NSW', '2000'];
        if (country !== null) fields.push(country);
        const entry = syntheticEntry({ fields });
        assert.equal(entry.click(entry.first).prevented, true);
        const html = await entry.html();
        assert.match(html, /<div id="recipient-locality" class="locality">Town, NSW 2000<\/div>\s*<div id="recipient-country" class="country-line" hidden>Australia<\/div>/);
        const { e, stored } = popupHarness(html, { remember: true });
        assert.equal(e['show-country'].checked, false);
        assert.equal(e['recipient-country'].hidden, true);
        assert.equal(e['recipient-country'].textContent, 'Australia');
        setXY(e, 30, 35);
        const baseline = e.addresses.getBoundingClientRect();
        e['show-country'].checked = true; e['show-country'].fire('change', { isTrusted: true });
        assert.equal(e['recipient-country'].hidden, false);
        assert.ok(e.addresses.getBoundingClientRect().width > baseline.width);
        assertXY(e, 30, 35);
        assert.equal(stored().flags['show-country'], true);
        assert.doesNotMatch(JSON.stringify(stored()), /Australia|Town|Example Recipient/);
        const next = popupHarness(html, { saved: stored() }).e;
        assert.equal(next['show-country'].checked, true);
        assert.equal(next['recipient-country'].hidden, false);
        e['recipient-country'].matches['.phone-number, .hideable, .forsign, .ebay-identifier, .country-line'] = e['recipient-country'];
        const rightClick = event(e['recipient-country']); e.addresses.fire('contextmenu', rightClick);
        assert.equal(rightClick.prevented, true);
        assert.equal(e['show-country'].checked, false);
        assert.equal(e['recipient-country'].hidden, true);
        assert.equal(e.addresses.getBoundingClientRect().width, baseline.width);
        assert.equal(stored().flags['show-country'], true); // right-click is per-print only
        assertXY(e, 30, 35);
        e['show-country'].checked = true; e['show-country'].fire('change');
        e['show-country'].checked = false; e['show-country'].fire('change');
        assert.equal(e.addresses.getBoundingClientRect().width, baseline.width);
        assertXY(e, 30, 35);
    }
});
test('rejects foreign, missing or unfamiliar layouts before consuming event', () => {
    for (const fields of [
        ['Example', '1 Sample Road', 'Sample City', 'California', '90210', 'United States'],
        ['Example', '1 Sample Road', 'Sample City', 'NSW', '2000', 'New Zealand'],
        ['Example', '1 Sample Road', 'Sample City', 'NSW', '', 'Australia'],
        ['Example', '1 Sample Road', 'Sample City', 'NSW'],
        ['Example', '', 'Sample City', 'NSW', '2000', 'Australia'],
        ['Example', '1 Sample Road', 'Sample City', 'Unknown', '2000']
    ]) {
        const entry = syntheticEntry({ fields });
        assert.equal(entry.click().prevented, false);
        assert.equal(entry.calls.alerts.length, 1); assert.equal(entry.calls.opened.length, 0);
    }
});
test('multi-address global ambiguity, explicit target allowed without unscoped phone', async () => {
    const entry = syntheticEntry({ second: ['Other Example', '123 Example Road', 'Exampleville', 'VIC', '3000', 'Australia'] });
    assert.equal(entry.click().prevented, false);
    assert.match(entry.calls.alerts[0], /single shipping address/);
    assert.equal(entry.click(entry.areas[1]).prevented, true);
    const html = await entry.html();
    assert.match(html, /To: Other Example/); assert.match(html, /class="phone-number" hidden/);
});
test('refuses repeated state/postcode rows and a populated nested shipping address', () => {
    const repeated = syntheticEntry({ fields: ['Name A', 'Street A', 'Town A', 'NSW', '2000', 'Name B', 'Street B', 'Town B', 'VIC', '3000'] });
    assert.equal(repeated.click().prevented, false);
    assert.match(repeated.calls.alerts[0], /Multiple or ambiguous/);
    assert.equal(repeated.calls.opened.length, 0);
    const nested = syntheticEntry({ second: ['Name B', 'Street B', 'Town B', 'VIC', '3000', 'Australia'] });
    nested.first.lists['.address'] = [nested.areas[1]];
    assert.equal(nested.click(nested.first).prevented, false);
    assert.match(nested.calls.alerts[0], /Nested shipping address/);
    assert.equal(nested.calls.opened.length, 0);
});
test('HTML and script injection are escaped; restrictive CSP and no remote asset calls', async () => {
    const entry = syntheticEntry({ fields: ['<img src=x onerror=alert(1)> & Test', '<script>alert(1)</script>', 'Town', 'NSW', '2000', 'Australia'] });
    entry.click(); const html = await entry.html();
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt; &amp; Test/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<img src=x|<script>alert\(1\)/);
    assert.match(html, /connect-src 'none'/);
    assert.match(html, /img-src blob: data:/);
    assert.match(html, /script-src 'none'/); assert.doesNotMatch(html, /<script\b/);
    assert.equal(entry.popup.document.head.firstChild.getAttribute('http-equiv'),'Content-Security-Policy');
    assert.doesNotMatch(source, /googleusercontent|@require|@downloadURL|@updateURL|\bfetch\s*\(|XMLHttpRequest|sendBeacon\s*\(/i);
    assert.doesNotMatch(html, /<img[^>]+src=["']https?:/i);
    assert.match(html, /<img id="local-image"[^>]*hidden>/);
});
test('blocked or throwing window.open returns safe failure without creating any preview URL', () => {
    for (const options of [{ blocked: true }, { throwOnOpen: true }]) {
        const entry = syntheticEntry(options);
        assert.equal(entry.click().prevented, false); assert.match(entry.calls.alerts[0], /could not open/);
        assert.deepEqual(entry.calls.revoked, []); assert.equal(entry.calls.created.length, 0);
    }
});
test('trusted ordinary opener remains one owned blank; inaccessible native DOM fails before opening', async () => {
    const entry = syntheticEntry();
    assert.equal(entry.click(entry.copy, 'dblclick', false).prevented, false);
    assert.equal(entry.calls.opened.length, 0);
    assert.equal(entry.click().prevented, true);
    assert.equal(entry.calls.opened.length, 1);
    assert.equal(entry.calls.opened[0].route, 'ordinary');
    assert.equal(entry.calls.opened[0].url, 'about:blank');
    assert.equal(entry.calls.opened[0].target, '_blank');
    assert.deepEqual(entry.calls.navigated, []); assert.equal(entry.calls.created.length, 0);
    assert.equal(entry.popup.document.URL, 'about:blank'); assert.equal(entry.popup.location.href, 'about:blank');
    assert.equal(entry.popup.document.head.firstChild.getAttribute('http-equiv'), 'Content-Security-Policy');
    assert.equal(entry.popup.opener, null);
    assert.match(await entry.html(), /Content-Security-Policy/);
    const wrapped = syntheticEntry();
    const foreignRealmTarget = { nodeType: 1, closest: selector => wrapped.copy.closest(selector) };
    assert.equal(foreignRealmTarget instanceof Element, false);
    assert.equal(wrapped.click(foreignRealmTarget).prevented, true);
    assert.equal(wrapped.calls.opened.length, 1);
    const limited = syntheticEntry({nativeDOMUnavailable:true, gmStore:new Map()});
    assert.equal(limited.click().prevented, false);
    assert.equal(limited.calls.opened.length, 0);
    assert.equal(limited.calls.navigated.length, 0);
    assert.equal(limited.calls.gm.length, 0);
    assert.match(limited.calls.alerts[0], /could not be prepared safely/);
});
test('native Copy title and associated lazy tooltip gain one hint without layout or event changes', () => {
    const original='Copy full address to clipboard', hint=original+' — Double-click to print envelope';
    const entry=syntheticEntry({copyTitle:original});
    const parent=entry.document.body;
    assert.equal(entry.copy.parentNode,parent);
    assert.equal(parent.childNodes.length,1); // no injected control, wrapper or break
    assert.equal(entry.copy.getAttribute('title'),hint);
    assert.equal(entry.copy.getAttribute('aria-label'),'Copy address to clipboard.');
    assert.deepEqual(entry.copy.style,{});
    const unrelated=entry.document.createElement('div');
    unrelated.setAttribute('role','tooltip'); unrelated.appendChild(entry.document.createTextNode(original)); parent.appendChild(unrelated);
    const portal=entry.document.createElement('div');
    portal.setAttribute('role','tooltip'); portal.setAttribute('id','copy-tip');
    const textContainer=entry.document.createElement('span'), originalNode=entry.document.createTextNode(original);
    textContainer.appendChild(originalNode); portal.appendChild(textContainer); parent.appendChild(portal);
    entry.copy.setAttribute('aria-describedby','copy-tip');
    entry.calls.observers[0](); // lazily mounted tooltip
    assert.equal(portal.textContent,hint);
    assert.equal(portal.firstChild,textContainer); assert.equal(textContainer.firstChild,originalNode);
    assert.equal(unrelated.textContent,original);
    assert.equal(parent.childNodes.length,3);
    entry.calls.observers[0](); entry.document.fire('pointerover',event(entry.copy,{isTrusted:true}));
    entry.document.fire('focusin',event(entry.copy,{isTrusted:true}));
    assert.equal(portal.textContent,hint); assert.equal(entry.calls.opened.length,0);
    originalNode.textContent=original; entry.calls.observers[0](); // native text rerender
    assert.equal(portal.textContent,hint);
    const nativeExtra=entry.document.createTextNode(' — native confirmation');
    portal.appendChild(nativeExtra); entry.calls.observers[0]();
    assert.equal(portal.textContent,original+' — native confirmation');
    nativeExtra.remove(); entry.calls.observers[0](); assert.equal(portal.textContent,hint);

    portal.hidden=true; entry.calls.observers[0](); assert.equal(portal.textContent,hint);
    entry.first.hidden=true; entry.calls.observers[0]();
    assert.equal(portal.textContent,original); assert.equal(entry.copy.getAttribute('title'),original);
    assert.equal(entry.click().prevented,false); assert.equal(entry.calls.opened.length,0);
    assert.match(entry.calls.alerts[0],/not fully visible/);
    entry.first.hidden=false; portal.hidden=false; entry.calls.observers[0]();
    assert.equal(portal.textContent,hint); assert.equal(entry.copy.getAttribute('title'),hint);
    let nativeCopies=0; entry.copy.addEventListener('click',()=>nativeCopies++);
    entry.copy.fire('click',event(entry.copy,{isTrusted:true})); assert.equal(nativeCopies,1); assert.equal(entry.calls.opened.length,0);
    assert.equal(entry.click().prevented,true); assert.equal(entry.calls.opened.length,1);
    // Direct native-parent replacement never requires moving Copy.
    const replacement=entry.document.createElement('button');
    replacement.setAttribute('title',original); replacement.setAttribute('aria-label','Copy address to clipboard.');
    replacement.matches[entry.copySelector]=replacement;
    parent.insertBefore(replacement,entry.copy); parent.removeChild(entry.copy);
    entry.document.lists[entry.copySelector]=[replacement]; entry.calls.observers[0]();
    assert.equal(portal.textContent,original); assert.equal(entry.copy.getAttribute('title'),original);
    assert.equal(replacement.getAttribute('title'),hint); assert.equal(replacement.parentNode,parent);
    assert.equal(parent.childNodes.length,3);
    const partial=syntheticEntry({copyTitle:original});
    partial.first.lists['.tooltip__host.clickable'][1].hidden=true; partial.calls.observers[0]();
    assert.equal(partial.copy.getAttribute('title'),original);
    assert.equal(partial.click().prevented,false); assert.equal(partial.calls.opened.length,0);
    const absent=syntheticEntry({noCopy:true,copyTitle:original}); assert.equal(absent.copy.getAttribute('title'),original);
});
test('unique local eBay tooltip wrapper is augmented; unlinked/ambiguous tooltips stay native', () => {
    const original='Copy full address to clipboard', hint=original+' — Double-click to print envelope';
    const entry=syntheticEntry(); assert.equal(entry.copy.getAttribute('title'),null);
    const wrapper=entry.document.createElement('span'); wrapper.setAttribute('class','tooltip');
    entry.document.body.insertBefore(wrapper,entry.copy); wrapper.appendChild(entry.copy);
    const tip=entry.document.createElement('div'); tip.setAttribute('class','tooltip__overlay');
    tip.appendChild(entry.document.createTextNode(original)); wrapper.appendChild(tip);
    entry.calls.observers[0](); assert.equal(tip.textContent,hint);
    const secondaryTip=entry.document.createElement('div');secondaryTip.setAttribute('role','tooltip');
    secondaryTip.appendChild(entry.document.createTextNode(original));wrapper.appendChild(secondaryTip);
    entry.calls.observers[0]();
    assert.equal(tip.textContent,original);assert.equal(secondaryTip.textContent,original);
    tip.setAttribute('id','specific-copy-tooltip');entry.copy.setAttribute('aria-describedby','specific-copy-tooltip');
    entry.calls.observers[0]();assert.equal(tip.textContent,hint);assert.equal(secondaryTip.textContent,original);
    entry.copy.removeAttribute('aria-describedby');secondaryTip.remove();
    entry.calls.observers[0]();assert.equal(tip.textContent,hint);
    const other=entry.document.createElement('button'); other.matches[entry.copySelector]=other;
    wrapper.appendChild(other); entry.document.lists[entry.copySelector]=[entry.copy,other]; entry.calls.observers[0]();
    assert.equal(tip.textContent,original);
    assert.equal(entry.copy.getAttribute('title'),null);
    assert.equal(wrapper.childNodes.length,3);
});
test('unowned and inaccessible handles are never navigated or closed; owned failure cleans up', () => {
    for (const popupFailure of ['closed','wrong-document','inaccessible','unowned','same-window','fake-handle','detach','styles']) {
        const entry = syntheticEntry({popupFailure});
        assert.equal(entry.click().prevented, false);
        assert.equal(entry.calls.opened.length, 1);
        assert.equal(entry.calls.navigated.length, 0);
        assert.equal(entry.calls.closed, ['detach','styles'].includes(popupFailure) ? 1 : 0);
        assert.deepEqual(entry.calls.revoked, []); assert.equal(entry.calls.created.length, 0);
        assert.equal(entry.calls.intervals.length, 0);
        assert.match(entry.calls.alerts[0], /could not be prepared safely/);
        if (popupFailure==='styles') assert.equal(entry.popup.document.getElementById('recipient-name').textContent,'');
    }
});
test('successful preview has no Blob navigation; only local image URL is revoked on pagehide', () => {
    const entry=syntheticEntry(); entry.click();
    assert.equal(entry.popup.document.URL,'about:blank'); assert.equal(entry.calls.created.length,0);
    assert.equal(entry.calls.navigated.length,0); assert.equal(entry.calls.intervals.length,0);
    const {e,window}=entry.state();
    e['local-file'].files=[{type:'image/png',size:100}]; e['local-file'].fire('change');
    e['local-image'].naturalWidth=100;e['local-image'].naturalHeight=50;e['local-image'].onload();
    assert.equal(entry.calls.created.length,1); assert.equal(entry.calls.revoked.length,0);
    window.fire('pagehide'); assert.deepEqual(entry.calls.revoked,['blob:local-file']);
});
test('paper presets, custom range validation, save and reload generic settings', async () => {
    const entry = syntheticEntry(); entry.click();
    const html = await entry.html();
    const { e, stored, calls } = popupHarness(html, { remember: true });
    for (const [paper, width, height] of [['DL', 220, 110], ['C6', 162, 114], ['C5', 229, 162], ['US10', 241.3, 104.8]]) {
        e.paper.value = paper; e.paper.fire('change');
        assert.equal(e.page.style.width, width + 'mm'); assert.equal(e.page.style.height, height + 'mm');
        assert.equal(e['paper-rule'].textContent, '@page { size: ' + width + 'mm ' + height + 'mm; margin: 0; }');
    }
    e.paper.value = 'custom'; e.paper.fire('change');
    e['paper-width'].value = '240'; e['paper-height'].value = '110'; e['font-size'].value = '12';
    e['paper-height'].fire('change');
    setXY(e, 30, 25, true);
    assert.equal(stored().paper, 'custom'); assert.equal(stored().font, 12);
    assert.deepEqual(stored().placements, [{ paper: 'custom', width: 240, height: 110, preset: 'original', x: 30, y: 25, rotation: 0 }]);
    const next = popupHarness(html, { saved: stored() });
    assert.equal(next.e.page.style.width, '240mm'); assert.equal(next.e['font-size'].value, '12');
    assertXY(next.e, 30, 25);
    e['paper-width'].value = '50'; e.print.fire('click');
    assert.equal(calls.print, 0); assert.match(e.status.textContent, /75–420 mm/);
    e['paper-width'].value = '240'; e.print.fire('click'); assert.equal(calls.print, 1);
});
test('normal centering, right-click hide optional, drag arithmetic, pointer mismatch, and blur cleanup', async () => {
    const entry = syntheticEntry(); entry.click();
    const { e, document, window } = popupHarness(await entry.html());
    original(e);
    e.addresses.fire('dblclick', event(new Element())); assert.notEqual(e.addresses.style.left, '26mm');
    e.addresses.fire('dblclick', event(new Element())); near(e.addresses.style.left, 26);
    const note = new Element(); note.matches['.phone-number, .hideable, .forsign, .ebay-identifier, .country-line'] = note;
    const rightClick = event(note); e.addresses.fire('contextmenu', rightClick);
    assert.equal(note.hidden, true); assert.equal(rightClick.prevented, true);
    e.dragHandle.fire('pointerdown', event(e.dragHandle, { button: 0, pointerId: 4, clientX: 100, clientY: 120 }));
    window.fire('pointermove', { pointerId: 99, clientX: 150, clientY: 150 });
    near(e.addresses.style.left, 26);
    window.fire('pointermove', { pointerId: 4, clientX: 140, clientY: 100 });
    assert.ok(Number.parseFloat(e.addresses.style.left) > 36); assert.ok(Number.parseFloat(e.addresses.style.top) < 116);
    window.fire('blur', {}); assert.equal(e.dragHandle.hasPointerCapture(4), false);
    document.fire('keydown', { key: 'Escape' });
    near(e.addresses.style.left, 26); near(e.addresses.style.top, 120);
    e.dragHandle.fire('pointerdown', event(e.dragHandle, { button: 0, pointerId: 5, clientX: 100, clientY: 120 }));
    window.fire('pointermove', { pointerId: 5, clientX: 140, clientY: 100 });
    assert.ok(Number.parseFloat(e.addresses.style.left) > 36);
});
test('local image requires opt-in and valid MIME/size, replacement preserves rotated X/Y, nothing persists', async () => {
    const entry = syntheticEntry(); entry.click(entry.first);
    const { e, calls, stored } = popupHarness(await entry.html());
    assert.equal(e['local-image'].hidden, true); assert.equal(calls.created.length, 0);
    setXY(e, 30, 35);
    e['local-file'].files = [{ type: 'image/svg+xml', size: 100 }];
    e['local-file'].fire('change'); assert.match(e.status.textContent, /Choose a PNG/);
    assert.equal(calls.created.length, 0);
    e['local-file'].files = [{ type: 'image/png', size: 100 }];
    e['local-file'].fire('change'); assert.equal(calls.created.length, 1); assert.equal(e['local-image'].src, 'blob:local-file');
    e['local-image'].naturalWidth = 100; e['local-image'].naturalHeight = 50; e['local-image'].onload();
    assert.equal(e['local-image'].hidden, false); assert.equal(e['remove-image'].hidden, false);
    assertXY(e, 30, 35);
    e['local-file'].files = [{ type: 'image/webp', size: 200 }];
    e['local-file'].fire('change');
    assert.equal(e['local-image'].hidden, true); assertXY(e, 30, 35);
    e['local-image'].naturalWidth = 40; e['local-image'].naturalHeight = 120;
    e['local-image'].onload(); assertXY(e, 30, 35);
    assert.deepEqual(stored(), {}); // unavailable manager has no fallback
    e['remove-image'].fire('click'); assert.equal(e['local-image'].src, undefined);
    assertXY(e, 30, 35);
    assert.deepEqual(calls.revoked, ['blob:local-file', 'blob:local-file']);
});

test('sender-area local image stays independent, fits or omits safely, and recovers after repositioning', async () => {
    const entry = syntheticEntry(); entry.click(entry.copy);
    const {e, calls, stored, window, document} = popupHarness(await entry.html());
    const img = e['local-image'];
    assert.equal(img.parentNode, e.page);
    const rect = () => img.getBoundingClientRect();
    const close = (actual, expected) => assert.ok(Math.abs(actual-expected)<0.1, actual+' != '+expected);
    e['local-file'].files = [{type:'image/png',size:100}];
    e['local-file'].fire('change');
    assert.equal(img.hidden,true);assert.match(e.status.textContent,/Local image is loading/);
    e.print.fire('click');assert.equal(calls.print,0);assert.match(e.status.textContent,/Local image is loading/);
    img.naturalWidth=600; img.naturalHeight=180; img.onload();
    assert.equal(img.hidden,false); close(rect().left,37.8);close(rect().top,37.8);
    assertXY(e,26,120);
    e['sender-input'].value='Example Return\nSample PO BOX 000';
    e['sender-input'].fire('input');
    close(rect().top,e['sender-address'].getBoundingClientRect().bottom+7.56);
    const start=rect();
    e['show-aviation'].checked=true;e['show-aviation'].fire('change');
    assert.deepEqual(rect(),start);assertXY(e,26,120);
    e['show-sender'].checked=false;e['show-sender'].fire('change');
    close(rect().top,37.8);assert.equal(img.hidden,false);
    setXY(e,10,10);
    assert.equal(img.hidden,true);assert.match(e.status.textContent,/Local image cannot fit safely/);
    window.fire('beforeprint');assert.equal(img.hidden,true);
    setXY(e,26,120);assert.equal(img.hidden,false);close(rect().top,37.8);
    const right=event(img);img.fire('contextmenu',right);
    assert.equal(right.prevented,true);assert.equal(img.hidden,true);assert.equal(img.src,undefined);
    assert.equal(e['show-aviation'].checked,true);assertXY(e,26,120);
    assert.deepEqual(calls.revoked,['blob:local-file']);assert.deepEqual(stored(),{});
    e['local-file'].files = [{type:'image/png',size:100}];
    e['local-file'].fire('change'); const lateLoad=img.onload;
    e['remove-image'].fire('click');lateLoad();
    assert.equal(img.hidden,true);assert.equal(img.src,undefined);
    e['local-file'].files = [{type:'image/png',size:100}];
    e['local-file'].fire('change');img.onerror();
    assert.match(e.status.textContent,/could not be opened/);
    assert.equal(img.hidden,true);assert.equal(img.src,undefined);
    assert.deepEqual(calls.revoked,['blob:local-file','blob:local-file','blob:local-file']);
});

test('phone preference may persist, but predefined shipping instructions never persist', async () => {
    const entry = syntheticEntry(); entry.click(entry.first); const html = await entry.html();
    const { e, stored } = popupHarness(html, { saved: { paper: 'DL', font: 12, note: 'not a supported setting', phone: true, showPhone: true, handling: 'no-bend' } });
    assert.equal(e['delivery-note'].hidden, true); assert.equal(e['handling-label'].hidden, true); assert.equal(e['phone-number'].hidden, true);
    assert.equal(e['delivery-icon'].parentNode,e['delivery-note']);assert.equal(e['handling-icon'].parentNode,e['handling-label']);
    assert.equal(e['delivery-icon'].getAttribute('aria-hidden'),'true');assert.equal(e['handling-icon'].getAttribute('aria-hidden'),'true');
    assert.notEqual(e['delivery-icon'].childNodes[0].getAttribute('d'),e['handling-icon'].childNodes[0].getAttribute('d'));
    assert.equal(e.layout.value, 'original'); assert.equal(e.paper.value, 'DL');
    e['show-phone'].checked = true; e['show-phone'].fire('change', { isTrusted: true }); assert.equal(e['phone-number'].hidden, false);
    e['delivery-template'].value = 'ring-bell'; e['delivery-template'].fire('change');
    assert.equal(e['delivery-note'].textContent, 'Please ring the bell'); assert.equal(e['delivery-note'].hidden, false);
    e['handling-template'].value = 'no-bend'; e['handling-template'].fire('change');
    assert.equal(e['handling-label'].textContent, 'PLEASE DO NOT BEND'); assert.equal(e['handling-label'].hidden, false);
    e['delivery-note'].matches['.phone-number, .hideable, .forsign, .ebay-identifier, .country-line'] = e['delivery-note'];
    e.addresses.fire('contextmenu', event(e['delivery-note']));
    assert.equal(e['delivery-template'].value, 'none'); assert.equal(e['delivery-note'].hidden, true);
    for (const payload of ['<img src=x onerror=alert(1)>', '</script>', 'Unicode & 文字', '__proto__', '', 'unknown']) {
        e['handling-template'].value = payload; e['handling-template'].fire('change');
        assert.equal(e['handling-template'].value, 'none'); assert.equal(e['handling-label'].textContent, ''); assert.equal(e['handling-label'].hidden, true);
    }
    e['delivery-template'].value = 'safe-place'; e['delivery-template'].fire('change');
    assert.equal(e['delivery-note'].textContent, 'Leave in mailbox or safe place if unattended');
    e['handling-template'].value = 'fragile'; e['handling-template'].fire('change');
    assert.equal(stored().flags['show-phone'], true);
    assert.doesNotMatch(JSON.stringify(stored()), /fragile|safe-place|ring-bell/);
    const next = popupHarness(html, { saved: stored() }).e;
    assert.equal(next['show-phone'].checked, true); assert.equal(next['delivery-note'].hidden, true); assert.equal(next['handling-label'].hidden, true);
});

test('visible X/Y stay synchronized after rotation, manual positioning, content, font, drag, reset and print', async () => {
    const entry = syntheticEntry(); entry.click(entry.first);
    const { e, window, calls, stored } = popupHarness(await entry.html());
    setXY(e, 21.2, 22.3); assertXY(e, 21.2, 22.3);
    assert.notEqual(e.addresses.style.left, '21.2mm'); // rotated origin != visible left
    e['font-size'].value = '18'; e['font-size'].fire('change'); assertXY(e, 21.2, 22.3);
    e['handling-template'].value = 'care'; e['handling-template'].fire('change'); assertXY(e, 21.2, 22.3);
    e['reset-position'].fire('click');
    // Uncalibrated Original restores the exact CSS origin, even if rotated
    // block dimensions changed since opening.
    near(e.addresses.style.left, 26); near(e.addresses.style.top, 70);
    setXY(e, 30.5, 40.4);
    e.dragHandle.fire('pointerdown', event(e.dragHandle, { button: 0, pointerId: 7, clientX: 100, clientY: 100 }));
    window.fire('pointermove', { pointerId: 7, clientX: 137.8, clientY: 118.9 });
    window.fire('pointerup', { pointerId: 7 }); assertXY(e, 40.5, 45.4);
    assert.deepEqual(stored(), {});
    e.print.fire('click'); assert.equal(calls.print, 1); assertXY(e, 40.5, 45.4);
    setXY(e, 50, 50); e['reset-position'].fire('click'); near(e.addresses.style.left, 26); near(e.addresses.style.top, 70);
    e['position-x'].value = ''; e.print.fire('click'); assert.equal(calls.print, 1); assert.match(e.status.textContent, /Enter X and Y/);
    e['position-x'].value = '999'; e['position-x'].fire('change'); assert.match(e.status.textContent, /Enter X and Y/);
    setXY(e, -10, 5); assert.match(e.status.textContent, /outside/);
    const other = syntheticEntry(); other.click();
    const opposite = popupHarness(await other.html(), { saved: stored() }).e;
    assert.notEqual(opposite['position-x'].value, '40.5');
});

test('malformed stored preferences and invalid types do not opt into content or unsafe settings', async () => {
    const entry = syntheticEntry(); entry.click(); const html = await entry.html();
    for (const saved of ['{', '[]', 'null', { paper: '__proto__', font: '99', width: -2, height: 1000, preset: 'bogus', placement: { x: '9', y: null, rotation: '90' }, note: 'unsafe' }]) {
        const { e } = popupHarness(html, { saved });
        assert.equal(e.paper.value, 'A4'); assert.equal(e.layout.value, 'original'); assert.equal(e['font-size'].value, '16');
        assert.equal(e['delivery-note'].hidden, true); assert.equal(e['handling-label'].hidden, true); assert.equal(e['phone-number'].hidden, true);
        assertXY(e, 26, 120);
    }
});

test('explicit identifier rows render below phone, hide independently and preserve other rows in rotated preview', async () => {
    const entry = syntheticEntry({ fields: ['Example Recipient', '  eBay: EXAMPLE-000  ', 'Example eBay: & Company', 'Unit 4', 'EBAY : EXAMPLE-001', '8 Sample Road', 'Exampleville', 'NSW', '2000', 'Australia'] });
    entry.click(entry.first); const html = await entry.html();
    const { e, identifiers, streets, recipient, stored, document } = popupHarness(html, { remember: true });
    assert.deepEqual(identifiers.map(row => row.textContent), ['eBay: EXAMPLE-000', 'EBAY : EXAMPLE-001']);
    assert.deepEqual(streets.map(row => row.textContent), ['Example eBay: & Company', 'Unit 4', '8 Sample Road']);
    assert.ok(html.indexOf('id="phone-number"') < html.indexOf('class="ebay-identifier"'));
    assert.ok(html.indexOf('class="ebay-identifier"') < html.indexOf('class="street-line"'));
    assert.equal(identifiers.every(row => !row.hidden), true);
    assert.equal(e['phone-number'].hidden, true);
    e['show-phone'].checked = true; e['show-phone'].fire('change');
    e['delivery-template'].value = 'ring-bell'; e['delivery-template'].fire('change');
    e['handling-template'].value = 'care'; e['handling-template'].fire('change');
    setXY(e, 30, 35);
    const rightClick = event(identifiers[0]); e.addresses.fire('contextmenu', rightClick);
    assert.equal(rightClick.prevented, true); assert.equal(identifiers[0].hidden, true);
    assert.equal(identifiers[1].hidden, false); assert.equal(e['phone-number'].hidden, false);
    assert.equal(e['delivery-note'].hidden, false); assert.equal(e['handling-label'].hidden, false);
    assert.equal(streets.every(row => !row.hidden), true); assert.equal(recipient.hidden, false);
    for (const unrelated of [streets[0], recipient]) {
        const native = event(unrelated); e.addresses.fire('contextmenu', native);
        assert.equal(native.prevented, false); assert.equal(unrelated.hidden, false);
    }
    assertXY(e, 30, 35);
    assert.doesNotMatch(JSON.stringify(stored()), /EXAMPLE-00|identifier|hidden/);
    e['show-id'].checked = false; e['show-id'].fire('change', { isTrusted: true });
    assert.ok(identifiers.every(row => row.hidden)); assertXY(e, 30, 35);
    e['show-id'].checked = true; e['show-id'].fire('change', { isTrusted: true });
    assert.ok(identifiers.every(row => !row.hidden)); assertXY(e, 30, 35);
    e.addresses.fire('contextmenu', event(identifiers[0]));
    assert.equal(stored().flags['show-id'], true);
    document.fire('keydown', { key: 'Escape' }); assert.equal(identifiers[0].hidden, true);
    const another = syntheticEntry({ fields: ['Example Recipient', 'eBaY: EXAMPLE-002', '8 Sample Road', 'Exampleville', 'NSW', '2000'], phone: '' });
    another.click(another.first);
    const next = popupHarness(await another.html(), { saved: stored() });
    assert.deepEqual(next.identifiers.map(row => row.textContent), ['eBaY: EXAMPLE-002']);
    assert.equal(next.identifiers[0].hidden, false);
    assert.equal(next.e['show-phone'].disabled, true); assert.equal(next.e['phone-number'].hidden, true);
});

test('blank prefix and embedded eBay text stay ordinary rows; no identifier extracted from recipient or locality', async () => {
    const entry = syntheticEntry({ fields: ['eBay: EXAMPLE-RECIPIENT', 'eBay:', 'Example eBay: Shop', '8 Example eBay: Road', 'eBay: EXAMPLE-LOCALITY', 'NSW', '2000'] });
    entry.click(); const html = await entry.html();
    const { identifiers, streets, recipient } = popupHarness(html);
    assert.equal(identifiers.length, 0);
    assert.deepEqual(streets.map(row => row.textContent), ['eBay:', 'Example eBay: Shop', '8 Example eBay: Road']);
    assert.equal(recipient.textContent, 'To: eBay: EXAMPLE-RECIPIENT');
    assert.match(html, /eBay: EXAMPLE-LOCALITY, NSW 2000/);
    for (const incomplete of [
        ['Example Recipient', 'eBay: EXAMPLE-000', 'Exampleville', 'NSW', '2000'],
        ['Example Recipient', 'eBay:', 'Exampleville', 'NSW', '2000']
    ]) {
        const malformed = syntheticEntry({ fields: incomplete });
        assert.equal(malformed.click().prevented, false); assert.equal(malformed.calls.opened.length, 0);
        assert.match(malformed.calls.alerts[0], /Street address is incomplete/);
    }
});

test('explicit identifier text is escaped literally, even with Unicode and hostile markup', async () => {
    const entry = syntheticEntry({ fields: ['Example Recipient', 'eBay: EXAMPLE-文字 & <img src=x onerror=alert(1)> </script>', '8 Sample Road', 'Exampleville', 'NSW', '2000'] });
    entry.click(); const html = await entry.html();
    const { identifiers } = popupHarness(html);
    assert.equal(identifiers.length, 1);
    assert.equal(identifiers[0].textContent, 'eBay: EXAMPLE-文字 & <img src=x onerror=alert(1)> </script>');
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(html, /connect-src 'none'/);
});

test('normal-mode identifier hide collapses the complete row; no blank-line placeholder', async () => {
    const entry = syntheticEntry({ fields: ['Example Recipient', 'eBay: EXAMPLE-000', '8 Sample Road', 'Exampleville', 'NSW', '2000'] });
    entry.click(); const html = await entry.html();
    const { e, identifiers } = popupHarness(html);
    assert.match(html, /\[hidden\]\s*\{\s*display:\s*none\s*!important/);
    assert.equal(identifiers[0].hidden, false);
    setXY(e, 30, 35);
    const before = e.addresses.getBoundingClientRect().height;
    e.addresses.fire('contextmenu', event(identifiers[0]));
    assert.equal(identifiers[0].hidden, true); assert.equal(identifiers[0].textContent, 'eBay: EXAMPLE-000');
    assert.equal(e.addresses.getBoundingClientRect().height, before - 20);
    assertXY(e, 30, 35);
});

test('legacy default centered preference migrates to Original without losing explicitly saved calibration', async () => {
    const entry = syntheticEntry(); entry.click(); const html = await entry.html();
    const legacy = { paper: 'A4', width: 210, height: 297, font: 16, preset: 'general', placement: { x: 44, y: 66, rotation: 0 } };
    const { e, stored } = popupHarness(html, { saved: legacy });
    assert.equal(e.layout.value, 'original'); near(e.addresses.style.left, 26); near(e.addresses.style.top, 120);
    e.layout.value = 'general'; e.layout.fire('change', { isTrusted: true });
    assertXY(e, 44, 66); // prior calibration still available on reselect
    assert.equal(stored().preset, 'general');
    const selected = popupHarness(html, { saved: stored() }).e;
    assert.equal(selected.layout.value, 'general'); assertXY(selected, 44, 66);
});

test('sender is checked by default but empty prints nothing, independent of rotated recipient, editable plain text and bounded', async () => {
    const entry = syntheticEntry(); entry.click(entry.first);
    const html = await entry.html();
    assert.match(html, /#sender-address \{ position: absolute; top: 10mm; left: 10mm;/);
    const { e, calls, stored } = popupHarness(html);
    assert.equal(e['sender-label'].textContent, 'From:');
    assert.equal(e['show-sender'].checked, true); assert.equal(e['sender-address'].hidden, true);
    assert.equal(e['remember-settings'].disabled, true); assert.equal(e['clear-settings'].disabled, true); // no GM storage in this fixture
    const x = e['position-x'].value, y = e['position-y'].value;
    e['sender-input'].value = '  Example Sender  \r\nPO BOX 000\nEXAMPLE-文字 & <img src=x onerror=alert(1)>  ';
    e['sender-input'].fire('input');
    assert.equal(e['sender-text'].textContent, 'Example Sender\nPO BOX 000\nEXAMPLE-文字 & <img src=x onerror=alert(1)>');
    assert.equal(e['sender-address'].hidden, false); assertXY(e, x, y);
    e['show-sender'].checked = false; e['show-sender'].fire('change');
    assert.equal(e['sender-address'].hidden, true); assertXY(e, x, y);
    e['show-sender'].checked = true; e['show-sender'].fire('change');
    assert.equal(e['sender-address'].hidden, false);
    setXY(e, 10, 10); assert.match(e.status.textContent, /overlap/);
    assert.equal(e['sender-address'].getBoundingClientRect().left, 10 * 3.78);
    assert.equal(e['sender-address'].getBoundingClientRect().top, 10 * 3.78);
    e['sender-input'].value = 'From: Example Sender'; e['sender-input'].fire('input');
    assert.equal(e['sender-text'].textContent, 'Example Sender');
    assert.equal(e['sender-input'].value, 'From: Example Sender');
    e['sender-input'].value = 'From:'; e['sender-input'].fire('input');
    assert.equal(e['sender-address'].hidden, true);
    e['reset-position'].fire('click'); near(e.addresses.style.left, 26); near(e.addresses.style.top, 70);
    e['sender-input'].value = 'X'.repeat(101); e['sender-input'].fire('input');
    assert.equal(e['sender-address'].hidden, true); assert.match(e.status.textContent, /Sender address/);
    e.print.fire('click'); assert.equal(calls.print, 0);
    e['show-sender'].checked = false; e['show-sender'].fire('change');
    e.print.fire('click'); assert.equal(calls.print, 1);
    assert.deepEqual(stored(), {});
});

test('manager-scoped automatic settings: migrate safely, trusted updates only, recall, opt-out and clear', async () => {
    const legacyKey = 'ebay-web-assistant:sender-address:v1';
    const gm = new Map([[legacyKey, 'Example Sender\nPO BOX 000']]);
    const entry = syntheticEntry({ gmStore: gm }); entry.click();
    const preview=entry.state();
    const e=preview.e;
    assert.equal(preview.document.URL,'about:blank');
    assert.equal(e['sender-input'].value, 'Example Sender\nPO BOX 000');
    assert.equal(e['remember-settings'].checked, true); assert.equal(e['remember-settings'].disabled, false);
    assert.equal(gm.has(CACHE_KEY), false); // recall alone is not a write
    e['sender-input'].value = 'Fake event must not save';
    for (const callback of e['sender-input'].handlers.get('input')) callback({ isTrusted: true });
    assert.equal(gm.has(CACHE_KEY), false);

    e['sender-input'].value = 'Example Return\nEXAMPLE-文字 & <img src=x>';
    e['sender-input'].fire('input', { isTrusted: false });
    assert.equal(gm.has(CACHE_KEY), false);
    preview.document.URL = 'https://example.invalid/';
    e['sender-input'].fire('input', { isTrusted: true }); assert.equal(gm.has(CACHE_KEY), false);
    preview.document.URL = 'about:blank';
    entry.popup.document = new SyntheticDocument('about:blank',entry.popup);
    e['sender-input'].fire('input',{isTrusted:true}); assert.equal(gm.has(CACHE_KEY),false);
    entry.popup.document = preview.document;
    e['sender-input'].fire('input', { isTrusted: true });
    assert.equal(gm.get(CACHE_KEY).sender, 'Example Return\nEXAMPLE-文字 & <img src=x>'); assert.equal(gm.has(legacyKey), false);
    e['show-country'].checked = true; e['show-country'].fire('change', { isTrusted: true });
    e['show-phone'].checked = true; e['show-phone'].fire('change', { isTrusted: true });
    e['show-aviation'].checked = true; e['show-aviation'].fire('change', { isTrusted: true });
    e['delivery-template'].value = 'safe-place'; e['delivery-template'].fire('change', { isTrusted: true });
    e['paper'].value = 'C5'; e['paper'].fire('change', { isTrusted: true });
    setXY(e, 30, 35, true);
    const saved = JSON.parse(JSON.stringify(gm.get(CACHE_KEY)));
    assert.deepEqual(Object.keys(saved).sort(), ['flags', 'font', 'fontFamily', 'fontWeight', 'height', 'paper', 'placements', 'preset', 'remember', 'revision', 'sender', 'width']);
    assert.deepEqual(saved.placements, [{ paper: 'C5', preset: 'original', width: 229, height: 162, rotation: 0, x: 30, y: 35 }]);
    assert.doesNotMatch(JSON.stringify(saved), /safe-place|Australia|Example McName|0000 000 000/);
    const compromised=popupHarness(await entry.html(),{gmStore:gm});
    const oldInput=compromised.e['sender-input'], replacementInput=compromised.document.createElement('textarea');
    replacementInput.setAttribute('id','sender-input'); replacementInput.value='Replacement private text';
    oldInput.parentNode.insertBefore(replacementInput,oldInput); oldInput.remove();
    compromised.e['font-size'].value='25'; compromised.e['font-size'].fire('change',{isTrusted:true});
    assert.equal(gm.get(CACHE_KEY).revision,saved.revision); assert.equal(gm.get(CACHE_KEY).sender,saved.sender);
    const replacedRoot=popupHarness(await entry.html(),{gmStore:gm});
    replacedRoot.document.replaceRoot();
    replacedRoot.e['sender-input'].value='New root private text';
    // Browser event dispatch still invokes other registered listeners if an
    // unprivileged UI listener throws after its own DOM was removed. Exercise
    // the actual registered cache listener directly with a branded event.
    replacedRoot.e['sender-input'].handlers.get('input').at(-1)(new SyntheticEvent('input',{isTrusted:true}));
    assert.equal(gm.get(CACHE_KEY).revision,saved.revision);
    const next = popupHarness(await entry.html(), { gmStore: gm });
    assert.equal(next.e['sender-text'].textContent, saved.sender);
    assert.equal(next.e['show-country'].checked, true); assert.equal(next.e['show-phone'].checked, true); assert.equal(next.e['show-aviation'].checked, true);
    assert.equal(next.e['delivery-template'].value, 'none'); assertXY(next.e, 30, 35);
    // No recipient or synthetic input may be written through the cache.
    next.e['sender-input'].value = 'Synthetic fake event'; next.e['sender-input'].fire('input', { isTrusted: false });
    next.e['font-size'].value = '15'; next.e['font-size'].fire('change', { isTrusted: true });
    assert.equal(gm.get(CACHE_KEY).sender, saved.sender);
    const earlier = popupHarness(await entry.html(), { gmStore: gm });
    next.e['clear-settings'].fire('click', { isTrusted: false }); assert.equal(gm.get(CACHE_KEY).remember, true);
    next.e['remember-settings'].checked = false; next.e['remember-settings'].fire('change', { isTrusted: true });
    assert.deepEqual(JSON.parse(JSON.stringify(gm.get(CACHE_KEY))), { remember: false });
    next.e['sender-input'].value = 'Example Current Only'; next.e['sender-input'].fire('input', { isTrusted: true });
    assert.deepEqual(JSON.parse(JSON.stringify(gm.get(CACHE_KEY))), { remember: false });
    e['font-size'].value = '17'; e['font-size'].fire('change', { isTrusted: true }); // stale open popup cannot revive cache
    assert.deepEqual(JSON.parse(JSON.stringify(gm.get(CACHE_KEY))), { remember: false });
    const off = popupHarness(await entry.html(), { gmStore: gm });
    assert.equal(off.e['remember-settings'].checked, false); assert.equal(off.e['sender-input'].value, ''); assert.equal(off.e.paper.value, 'A4');
    off.e['sender-input'].value = 'Example New Sender'; off.e['sender-input'].fire('input', { isTrusted: true });
    off.e['remember-settings'].checked = true; off.e['remember-settings'].fire('change', { isTrusted: true });
    assert.equal(gm.get(CACHE_KEY).sender, 'Example New Sender');
    const newRevision = gm.get(CACHE_KEY).revision;
    earlier.e['font-size'].value = '22'; earlier.e['font-size'].fire('change', { isTrusted: true });
    assert.equal(gm.get(CACHE_KEY).sender, 'Example New Sender');
    assert.equal(gm.get(CACHE_KEY).revision, newRevision);
    assert.equal(earlier.e['remember-settings'].checked, false);
    earlier.e['clear-settings'].fire('click', { isTrusted: true }); // explicit privacy action works even on stale preview
    assert.deepEqual(JSON.parse(JSON.stringify(gm.get(CACHE_KEY))), { remember: false });

    off.e['clear-settings'].fire('click', { isTrusted: true });
    assert.deepEqual(JSON.parse(JSON.stringify(gm.get(CACHE_KEY))), { remember: false });
    assert.equal(off.e['sender-input'].value, 'Example New Sender'); assert.equal(off.e['remember-settings'].checked, false);
    assert.doesNotMatch(source, /\bpostMessage\s*\(/);
});

test('trusted drag calibrates only the current orientation and malformed manager settings fail safe', async () => {
    const entry = syntheticEntry(); entry.click(entry.first);
    const { e, window, gm, stored } = popupHarness(await entry.html(), { remember: true });
    e['show-country'].checked = true; e['show-country'].fire('change', { isTrusted: true });
    assert.deepEqual(stored().placements, []); // no accidental original position calibration
    setXY(e, 30, 40, true);
    e.dragHandle.fire('pointerdown', event(e.dragHandle, { isTrusted: true, button: 0, pointerId: 7, clientX: 100, clientY: 100 }));
    window.fire('pointermove', { isTrusted: true, pointerId: 7, clientX: 137.8, clientY: 118.9 });
    window.fire('pointerup', { isTrusted: true, pointerId: 7 });
    assertXY(e, 40, 45);
    assert.deepEqual(stored().placements, [{paper:'A4',preset:'original',width:210,height:297,rotation:90,x:40,y:45}]);
    const normal = syntheticEntry(); normal.click();
    const next = popupHarness(await normal.html(), { gmStore: gm });
    assert.equal(next.e.rotation.value, '0'); near(next.e.addresses.style.left, 26); near(next.e.addresses.style.top, 120);
    setXY(next.e, 24, 50, true);
    assert.equal(next.stored().placements.length, 2);
    const rotated = popupHarness(await entry.html(), { gmStore: gm });
    assert.equal(rotated.e.rotation.value, '90'); assertXY(rotated.e, 40, 45);
    const corrupted = new Map([[CACHE_KEY, { remember: true, paper:'__proto__', font: '99', sender: { address: 'fake' },
        flags: {'show-phone': 'true', 'show-aviation': 1}, placements: [{paper:'A4',preset:'original',width:210,height:297,rotation:90,x:900,y:null}], buyer:'FAKE' }]]);
    const invalid = popupHarness(await entry.html(), { gmStore: corrupted }).e;
    assert.equal(invalid['sender-input'].value, ''); assert.equal(invalid['show-phone'].checked, false);
    assert.equal(invalid['show-aviation'].checked, false); assert.equal(invalid.paper.value, 'A4'); near(invalid.addresses.style.left, 26);
});
test('unsigned code-only aviation declaration is opt-in and removable without network or placement drift', async () => {
    const entry = syntheticEntry(); entry.click(entry.first); const html = await entry.html();
    assert.match(html, /viewBox="0 0 391 146"/);
    // Assert the actual native DOM text, not just serialized tags with inserted spaces.
    assert.equal(entry.popup.document.getElementById('aviation-declaration').textContent.replace(/\s+/g, ' ').trim(), 'Aviation Security and Dangerous Goods Declaration* Sign here: *I, the sender, acknowledge that this article may be carried by air and will be subject to aviation security and clearing procedures, and I declare that it does not contain any dangerous or prohibited goods, explosive or incendiary devices. A false declaration is a criminal offence. If this declaration is not signed this article cannot be carried by air');
    assert.match(html, /Aviation Security and Dangerous Goods Declaration\*/);
    assert.match(html, /<text[^>]*>Sign here:<\/text>/);
    assert.match(html, /stroke-dasharray="5 2.5"/);
    assert.match(html, /<g id="signing-hand-icon" transform="matrix\(1 0 0 0\.97 274\.5 25\.15\)" fill="black"[^>]*>\s*<path d="M3 36\.8[\s\S]*? Z"><\/path>/);
    assert.deepEqual([...html.matchAll(/<tspan x="3" y="(\d+)">([^<]*)<\/tspan>/g)].map(m => [Number(m[1]), m[2]]), [
        [78, '*I, the sender, acknowledge that this article may be carried'],
        [90, 'by air and will be subject to aviation security and clearing'],
        [102, 'procedures, and I declare that it does not contain any'],
        [114, 'dangerous or prohibited goods, explosive or incendiary'],
        [126, 'devices. A false declaration is a criminal offence.'],
    ]);
    const wording = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    assert.match(wording, /\*I, the sender, acknowledge that this article may be carried by air and will be subject to aviation security and clearing procedures, and I declare that it does not contain any dangerous or prohibited goods, explosive or incendiary devices\. A false declaration is a criminal offence\./);
    assert.match(wording, /If this declaration is not signed this article cannot be carried by air/);
    assert.doesNotMatch(html, /<img[^>]+src=["']https?:/i);
    const { e, stored, calls } = popupHarness(html);
    assert.equal(e['aviation-declaration'].hidden, true); assert.equal(e['show-aviation'].checked, false);
    setXY(e, 30, 35);
    e['show-aviation'].checked = true; e['show-aviation'].fire('change');
    assert.equal(e['aviation-declaration'].hidden, false); assertXY(e, 30, 35);
    e.print.fire('click'); assert.equal(calls.print, 1);
    e['aviation-declaration'].matches['.phone-number, .hideable, .forsign, .ebay-identifier, .country-line'] = e['aviation-declaration'];
    const rightClick = event(e['aviation-declaration']); e.addresses.fire('contextmenu', rightClick);
    assert.equal(rightClick.prevented, true); assert.equal(e['show-aviation'].checked, false);
    assert.equal(e['aviation-declaration'].hidden, true); assertXY(e, 30, 35);
    assert.deepEqual(stored(), {});
});


test('RC12 toolbar ships semantic disclosures, labelled icons and untouched printable geometry; Escape dismisses hints first', async () => {
    const entry = syntheticEntry();
    entry.click();
    const { e, document } = entry.state();
    const layout = document.getElementById('layout-options');
    const help = document.getElementById('preview-help');
    const reset = document.getElementById('reset-position');
    const resetWrap = document.getElementById('reset-position-wrap');
    const removeWrap = document.getElementById('remove-image-wrap');
    assert.equal(layout.tagName, 'details'); assert.equal(layout.getAttribute('open'), null);
    assert.equal(help.tagName, 'details'); assert.equal(help.getAttribute('open'), null);
    assert.equal(layout.querySelector('summary')?.textContent ?? layout.firstChild.textContent, 'Fine-tune layout');
    assert.equal(reset.getAttribute('aria-label'), 'Reset position');
    assert.equal(e['remove-image'].getAttribute('aria-label'), 'Remove image');
    assert.equal(removeWrap.hidden, true);
    assert.equal(e.print.textContent, 'Print');
    near(e.addresses.style.left, 26); near(e.addresses.style.top, 120);
    e.addresses.fire('dblclick', event(new Element()));
    const centered = e.addresses.style.left;
    assert.notEqual(centered, '26mm');
    reset.fire('focus');
    assert.equal(resetWrap.dataset.tipActive, 'true');
    document.fire('keydown', { key: 'Escape' });
    assert.equal(resetWrap.dataset.tipActive, 'false');
    assert.equal(e.addresses.style.left, centered);
    document.fire('keydown', { key: 'Escape' });
    near(e.addresses.style.left, 26);
    reset.fire('blur');
    resetWrap.fire('pointerenter', { pointerType: 'mouse' });
    assert.equal(resetWrap.dataset.tipActive, 'true');
    resetWrap.fire('pointerleave');
    assert.equal(resetWrap.dataset.tipActive, 'false');
    resetWrap.fire('pointerenter', { pointerType: 'touch' });
    assert.equal(resetWrap.dataset.tipActive, 'false');
    e['position-x'].value = '';
    e.print.fire('click');
    assert.equal(layout.open, true);
    assert.equal(entry.calls.print, 0);
});

test('RC13 recipient typography defaults to regular, supports explicit font and weight, and safely recalls preferences', async () => {
    const gm = new Map([[CACHE_KEY, { remember:true, font:14, paper:'A4', sender:'Example Sender' }]]);
    const entry = syntheticEntry({gmStore:gm}); entry.click();
    const {e,stored} = entry.state();
    assert.equal(e['font-family'].value,'arial');
    assert.equal(e['font-weight'].value,'regular');
    assert.equal(e.addresses.style.fontWeight,'400');
    assert.equal(e.addresses.style.fontSize,'14pt');
    setXY(e,30,35,true);
    e['font-family'].value='times'; e['font-family'].fire('change',{isTrusted:true});
    assert.match(e.addresses.style.fontFamily,/Times New Roman/);
    e['font-weight'].value='bold'; e['font-weight'].fire('change',{isTrusted:true});
    assert.equal(e.addresses.style.fontWeight,'700');
    assertXY(e,30,35);
    assert.equal(stored().fontFamily,'times');
    assert.equal(stored().fontWeight,'bold');
    const again=popupHarness(await entry.html(),{gmStore:gm});
    assert.equal(again.e['font-weight'].value,'bold');
    assert.match(again.e.addresses.style.fontFamily,/Times New Roman/);
    assertXY(again.e,30,35);
    const revision=stored().revision;
    e['font-family'].value='url(https://example.invalid/font)'; e['font-family'].fire('change',{isTrusted:true});
    assert.equal(stored().revision,revision);
    assert.match(e.addresses.style.fontFamily,/Times New Roman/);
    const corrupt=new Map([[CACHE_KEY,{remember:true,fontFamily:'__proto__',fontWeight:'900'}]]);
    const clean=popupHarness(await entry.html(),{gmStore:corrupt});
    assert.equal(clean.e['font-family'].value,'arial');
    assert.equal(clean.e['font-weight'].value,'regular');
    assert.equal(clean.e.addresses.style.fontWeight,'400');
    again.e['remember-settings'].checked=false; again.e['remember-settings'].fire('change',{isTrusted:true});
    assert.deepEqual(again.stored(),{remember:false});
    const forgotten=popupHarness(await entry.html(),{gmStore:gm});
    assert.equal(forgotten.e['font-weight'].value,'regular');
});
