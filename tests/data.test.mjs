// Checks the JSON files the scheduled tasks write, so a bad run is caught before it breaks the page.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Plain Node only (no npm install), so the scheduled tasks can run it before they push:  node --test tests/data.test.mjs
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const read = n => JSON.parse(fs.readFileSync(path.join(ROOT,'data',n+'.json'),'utf8'));
const DAY = /^\d{4}-\d\d-\d\d$/;
const onMaui = (lat,lng) => lat>20.5 && lat<21.1 && lng>-156.75 && lng<-155.9;
const NOREPLY = 'kylenunez2015-maker@users.noreply.github.com';

describe('events.json', ()=>{
  const ev = read('events');
  test('has a date range, an update date and a list', ()=>{
    assert.match(ev.updated, DAY); assert.ok(Array.isArray(ev.items));
    if(ev.from) { assert.match(ev.from, DAY); assert.match(ev.to, DAY); assert.ok(ev.from<=ev.to); }
  });
  test('every event is complete and on Maui', ()=>{
    for(const e of ev.items){
      const where = `event ${e.id}`;
      for(const k of ['id','title','place','town']) assert.equal(typeof e[k], 'string', `${where}: ${k}`);
      assert.ok(Array.isArray(e.days) && e.days.length, `${where}: days`); e.days.forEach(d=>assert.match(d, DAY, where));
      assert.ok(onMaui(e.lat,e.lng), `${where}: ${e.lat},${e.lng} is not on Maui`);
      assert.equal(typeof e.sort, 'number', `${where}: sort`);
      if(e.url) assert.match(e.url, /^https:\/\//, `${where}: url must be https`);
      if(e.category) assert.equal(e.category, 'restaurant', `${where}: unknown category`);
    }
  });
  test('ids are unique', ()=>{
    const ids=ev.items.map(e=>e.id); assert.equal(new Set(ids).size, ids.length);
  });
  test('event days fall inside the file’s date range', ()=>{
    if(!ev.from) return;
    for(const e of ev.items) assert.ok(e.days.some(d=>d>=ev.from && d<=ev.to), `event ${e.id} is outside ${ev.from}–${ev.to}`);
  });
});

describe('surf.json', ()=>{
  const su = read('surf');
  test('has issue time and days with four shores of NWS ranges', ()=>{
    assert.equal(typeof su.issued, 'string'); const days=Object.keys(su.days); assert.ok(days.length>=1);
    for(const d of days){ assert.match(d, DAY);
      for(const shore of ['north','west','south','east']){ const s=su.days[d][shore]; assert.ok(s, `${d} ${shore}`);
        for(const slot of ['am','pm']) if(s[slot]) assert.match(s[slot], /^\d+(\.\d+)?\s*[-–]\s*\d+(\.\d+)?$/, `${d} ${shore} ${slot}: ${s[slot]}`); } }
  });
});

test('surf.json is not stale: it covers the day the tides were refreshed (both written by the same run)', ()=>{
  const su=read('surf'), ti=read('tides');
  assert.ok(Object.keys(su.days).some(d=>d>=ti.updated), `surf forecast (issued ${su.issued}) has no day on or after ${ti.updated}; the NWS page was probably an old copy`);
});

describe('tides.json', ()=>{
  const ti = read('tides');
  test('both stations have time-ordered high/low predictions', ()=>{
    for(const st of ['makena','kahului']){
      const P=ti.stations[st].predictions; assert.ok(P.length>20, st);
      for(const p of P){ assert.match(p.t, /^\d{4}-\d\d-\d\d \d\d:\d\d$/); assert.ok(['H','L'].includes(p.type)); assert.ok(isFinite(+p.v)); }
      for(let i=1;i<P.length;i++) assert.ok(P[i].t>P[i-1].t, `${st} out of order at ${P[i].t}`);
    }
  });
});

describe('snorkel.json', ()=>{
  const sn = read('snorkel');
  test('three zones rated 0–10 with notes', ()=>{
    assert.match(sn.date, DAY);
    for(const z of ['northwest','kaanapali','south']){ const r=sn.regions[z]; assert.ok(r.rating>=0 && r.rating<=10, z); assert.ok(Array.isArray(r.notes) && r.notes.length, z); }
  });
});

test('no email address in the repo except the GitHub noreply address', ()=>{
  const files=['index.html','README.md',...fs.readdirSync(path.join(ROOT,'data')).map(f=>'data/'+f)];
  for(const f of files){ const hits=(fs.readFileSync(path.join(ROOT,f),'utf8').match(/[\w.+-]+@[\w-]+\.[\w.]+/g)||[]).filter(x=>x!==NOREPLY && !/^\d/.test(x) && !/@\d/.test(x));
    assert.deepEqual(hits, [], `${f} contains ${hits.join(', ')}`); }
});
