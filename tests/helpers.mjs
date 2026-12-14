// Shared test setup: serves the repo, opens index.html in headless Chromium with a fixed clock,
// and answers every outside request (map libraries, weather, swell, Snorkel Store, imagery) locally.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = path.join(ROOT, 'tests', 'fixtures');
const TYPES = { '.html':'text/html', '.json':'application/json', '.js':'application/javascript', '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg' };

/** Sunday Nov 29 2026, 4:00 PM Hawaiʻi time. */
export const DEFAULT_NOW = '2026-11-30T02:00:00Z';

export function startServer(){
  const server = http.createServer((req,res)=>{
    const p = path.join(ROOT, decodeURIComponent(new URL(req.url,'http://x').pathname));
    if(!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()){ res.writeHead(404); return res.end(); }
    res.writeHead(200,{'content-type':TYPES[path.extname(p)]||'application/octet-stream'}); fs.createReadStream(p).pipe(res);
  });
  return new Promise(r=>server.listen(0,'127.0.0.1',()=>r({ server, url:`http://127.0.0.1:${server.address().port}/` })));
}

/** Fake Open-Meteo forecast for any list of points: town i gets 75+i °F now. */
export function weatherFor(url){
  const u=new URL(url), n=u.searchParams.get('latitude').split(',').length;
  const days=[...Array(6)].map((_,i)=>new Date(Date.parse('2026-11-29T12:00:00Z')+i*864e5).toISOString().slice(0,10));
  return [...Array(n)].map((_,i)=>({
    current:{ temperature_2m:75+i, apparent_temperature:77+i, relative_humidity_2m:60, weather_code:2, wind_speed_10m:12, wind_direction_10m:45, wind_gusts_10m:18, is_day:1 },
    daily:{ time:days, weather_code:[2,3,61,80,0,1], temperature_2m_max:days.map((_,k)=>82+k), temperature_2m_min:days.map((_,k)=>68+k), precipitation_probability_max:[10,20,60,40,0,5], wind_speed_10m_max:[12,14,9,4,30,15], wind_gusts_10m_max:[18,20,14,8,40,22], wind_direction_10m_dominant:[45,60,70,200,45,90] } }));
}
/** Fake Haleakalā summit forecast: clear tonight (Nov 29), cloudy the next night, coldest 38°F before dawn. */
export function summitFixture(){
  const time=[], T=[], A=[], M=[], H=[], W=[], G=[], P=[], C=[];
  for(let i=0;i<72;i++){ const ms=Date.parse('2026-11-29T00:00:00Z')+i*36e5, d=new Date(ms), t=d.toISOString().slice(0,13)+':00', hr=d.getUTCHours(), day=Math.floor(i/24);
    const night = hr>=19 || hr<=5; time.push(t); T.push(night? (hr===5?38:42) : 55); A.push(night?30:50);
    M.push(night ? (day===0||(day===1&&hr<=5) ? 10 : 70) : 40); H.push(night ? 5 : 20); W.push(night?18:10); G.push(night?30:15); P.push(night?10:0); C.push(0); }
  return { current:{temperature_2m:45,apparent_temperature:37,wind_speed_10m:14,wind_gusts_10m:25,weather_code:0,is_day:1},
    hourly:{time,temperature_2m:T,apparent_temperature:A,cloud_cover_mid:M,cloud_cover_high:H,wind_speed_10m:W,wind_gusts_10m:G,precipitation_probability:P,weather_code:C} };
}
/** Fake Open-Meteo marine response: south/west/north/east points with fixed swell. */
export function marineFor(){
  const mk=(h,p,d)=>{ const time=[], H=[], P=[], D=[];
    for(let i=0;i<6*24;i++){ const t=new Date(Date.parse('2026-11-29T00:00:00Z')+i*36e5).toISOString().slice(0,13)+':00'; time.push(t); H.push(h); P.push(p); D.push(d); }
    return { current:{swell_wave_height:h,swell_wave_period:p,swell_wave_direction:d}, hourly:{time,swell_wave_height:H,swell_wave_period:P,swell_wave_direction:D} }; };
  return [mk(1.7,12,180), mk(2.2,13,200), mk(6.4,8,22.5), mk(5,9,90)];
}

/** Fake per-spot model (open-ocean points: south, northwest, north, east), with swell trains like a real day. */
export function spotsFor(){
  const mk=trains=>{ const time=[]; const hr={};
    const keys=['swell_wave','secondary_swell_wave','tertiary_swell_wave','wind_wave'];
    keys.forEach(k=>{ hr[k+'_height']=[]; hr[k+'_period']=[]; hr[k+'_direction']=[]; });
    for(let i=0;i<8*24;i++){ time.push(new Date(Date.parse('2026-11-29T00:00:00Z')+i*36e5).toISOString().slice(0,13)+':00');
      keys.forEach((k,n)=>{ const t=trains[n]; hr[k+'_height'].push(t?t[0]:null); hr[k+'_period'].push(t?t[1]:null); hr[k+'_direction'].push(t?t[2]:null); }); }
    return { hourly:{time, ...hr} }; };
  return [ mk([[2.6,12,315],[1.2,12,180],null,[9.5,6,67]]),      // south: small S swell (+ NW and trades that can't reach)
           mk([[5.9,12,315],[3.3,8,45],null,[7.9,6,90]]),       // northwest
           mk([[6.8,12,315],[3.0,8,45],null,[9.6,6,90]]),       // north
           mk([[6.4,9,22],[5.0,11,0],null,[7.2,6,90]]) ];        // east
}

/**
 * Opens the page. Options: now (ISO time), weather/swell/snorkel: 'ok' | 'fail' (default 'ok'),
 * viewport, storage (localStorage entries to seed before the page runs).
 */
export async function openPage(browser, base, opts={}){
  return openPageIn(await browser.newContext({ viewport: opts.viewport||{width:1280,height:900} }), base, opts);
}
/** Same as openPage, but in a context you made (e.g. with extra routes). */
export async function openPageIn(ctx, base, opts={}){
  const { now=DEFAULT_NOW, weather='ok', swell='ok', snorkel='ok', buoys='ok', summit='ok', storage, openAll=true, hash='', query='', firebase=false, ai=null, spots='off' } = opts;
  const page = await ctx.newPage();
  page.errors=[]; page.on('pageerror',e=>page.errors.push(e.message));
  page.requests={weather:0, swell:0, snorkel:0, buoys:0, noaa:0};
  await page.clock.setFixedTime(new Date(now));
  // Most tests use the Kamaʻāina map; pass storage:{'mdm-mode':''} or a visitor setup to change that.
  const seed={ 'mdm-mode':'local', ...(storage||{}) };
  await ctx.addInitScript(s=>{ for(const [k,v] of Object.entries(s)) { if(v==='') localStorage.removeItem(k); else localStorage.setItem(k,v); } }, seed);
  await ctx.route('**/cdn.jsdelivr.net/**', r=>r.fulfill({ contentType:'application/javascript',
    path: r.request().url().includes('maplibre') ? require.resolve('maplibre-gl/dist/maplibre-gl.js') : require.resolve('suncalc/suncalc.js') }));
  await ctx.route('**/fonts.googleapis.com/**', r=>r.fulfill({ contentType:'text/css', body:'' }));
  await ctx.route('**/server.arcgisonline.com/**', r=>r.fulfill({ status:404, body:'' }));
  await ctx.route('**/api.open-meteo.com/**', r=>{ if(r.request().url().includes('elevation=3055')) return summit==='ok' ? r.fulfill({contentType:'application/json', body:JSON.stringify(summitFixture())}) : r.fulfill({status:500,body:'down'});
    page.requests.weather++; return weather==='ok' ? r.fulfill({contentType:'application/json', body:JSON.stringify(weatherFor(r.request().url()))}) : r.fulfill({status:500,body:'down'}); });
  await ctx.route('**/marine-api.open-meteo.com/**', r=>{
    if(r.request().url().includes('secondary_swell')){ page.requests.spots=(page.requests.spots||0)+1;     // per-spot model: off unless a test asks for it
      return spots==='ok' ? r.fulfill({contentType:'application/json', body:JSON.stringify(spotsFor())}) : r.fulfill({status:500,body:'down'}); }
    page.requests.swell++; return swell==='ok' ? r.fulfill({contentType:'application/json', body:JSON.stringify(marineFor())}) : r.fulfill({status:500,body:'down'}); });
  page.requests.buoys=0;
  await ctx.route('**/pae-paha.pacioos.hawaii.edu/**', r=>{ page.requests.buoys++; if(buoys!=='ok') return r.fulfill({status:500,body:'down'});
    const u=decodeURIComponent(r.request().url()), recent=u.includes('now-3days'), t=new Date(Date.parse(now)-45*6e4).toISOString().replace(/\.\d+Z$/,'Z');
    const rows = recent ? [['098',t,3.05,11.11,20.25,21.41451,-157.6814],['106',t,2.55,11.11,16.03,21.67,-158.1177],['188',t,2.54,11.76,18.84,19.779,-154.97],['233',t,0.73,14.29,165.2,21.29735,-157.95895]]
                        : [['187','2026-10-13T18:30:00Z'],['239','2026-07-13T03:30:00Z']];
    return r.fulfill({contentType:'application/json', body:JSON.stringify({table:{columnNames:[], rows}})}); });
  // The repo's data/snorkel.json is rewritten every morning by the scheduled task; keep tests independent of whatever it says today.
  // Address lookup for "where you're staying": the Grand Wailea is found, anything else isn't
  page.geocodes=[];
  await ctx.route('**/nominatim.openstreetmap.org/**', r=>{ const q=new URL(r.request().url()).searchParams.get('q')||''; page.geocodes.push(q);
    return r.fulfill({contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body: /grand wailea/i.test(q) ? JSON.stringify([{lat:'20.68690',lon:'-156.44130',display_name:'Grand Wailea, 3850, Wailea Alanui Drive, Wailea, Maui County, Hawaii'}]) : '[]'}); });
  await ctx.route('**/data/snorkel.json*', r=>r.fulfill({status:404, body:''}));
  // NOAA (Hāna tides come straight from it): Kahului's predictions shifted 30 minutes later, so they're tellable apart; tides:'fail' to break it
  await ctx.route('**/api.tidesandcurrents.noaa.gov/**', r=>{ page.requests.noaa++; if(opts.tides==='fail') return r.fulfill({status:500, body:'down'});
    const ti=JSON.parse(fs.readFileSync(path.join(ROOT,'data','tides.json'),'utf8')), sh=t=>{ const d=new Date(t.replace(' ','T')+':00Z'); d.setUTCMinutes(d.getUTCMinutes()+30); return d.toISOString().slice(0,16).replace('T',' '); };
    return r.fulfill({contentType:'application/json', body:JSON.stringify({predictions:ti.stations.kahului.predictions.map(p=>({...p, t:sh(p.t)}))})}); });
  await ctx.route('**/thesnorkelstore.com/**', r=>{ page.requests.snorkel++; return snorkel==='ok'
    ? r.fulfill({contentType:'application/json', body:JSON.stringify([{modified:'2026-11-30T08:00:00', content:{rendered:fs.readFileSync(path.join(FIX,'snorkel.html'),'utf8')}}])})
    : r.fulfill({status:500,body:'down'}); });
  if(!firebase) await ctx.route('**/firebase-config.js*', r=>r.fulfill({ contentType:'application/javascript', body:'window.MDM_FIREBASE=null;' }));   // tests never touch the real project
  if(firebase){                                   // a stand-in for Firebase: shared through localStorage, so two pages in one context see each other's edits
    await ctx.route('**/firebase-config.js*', r=>r.fulfill({ contentType:'application/javascript', body:'window.MDM_FIREBASE={projectId:"test"};'+(ai?`window.MDM_AI={model:"test-model"};window.MDM_RECAPTCHA={provider:"enterprise",siteKey:"test-key"};window.__aiMode=${JSON.stringify(ai)};`:'') }));
    await ctx.route('**/www.gstatic.com/firebasejs/**', r=>r.fulfill({ contentType:'application/javascript',
      path: path.join(FIX, r.request().url().includes('firestore') ? 'fake-firestore.js' : r.request().url().includes('firebase-ai') ? 'fake-ai.js' : r.request().url().includes('app-check') ? 'fake-app-check.js' : 'fake-firebase-app.js') }));
  }
  await page.goto(base+'index.html?mdmtest'+(query?'&'+query:'')+hash);
  await page.waitForFunction(()=>window.__mdm && window.__mdm.S.events && !/Loading the map/.test(document.getElementById('pbody').textContent), null, { timeout:20000 });
  // Sections start closed; most tests read their contents, so open them all unless a test checks the closed state.
  if(openAll) await page.evaluate(()=>{ ['south maui activities','community events','beaches','surf','buoys','snorkel','weather','night sky'].forEach(k=>window.__mdm.OPEN[k]=1); window.__mdm.renderAll(); });
  return page;
}

/** Run a function inside the page with the exposed internals as its first argument. */
export const inPage = (page, fn, arg) => page.evaluate(([src,a])=>{ const f=new Function('return '+src)(); return f(window.__mdm,a); }, [fn.toString(), arg]);

export async function launch(){ return chromium.launch(); }
// The Group bits (who's planning, polls, trip comments, recent changes) now fold away at the bottom of the Logistics tab
export async function openGroup(page){
  await page.click('[data-vtab="group"]');
  if(await page.locator('details[data-keep="group"]').getAttribute('open')===null) await page.click('details[data-keep="group"] > summary');
}
