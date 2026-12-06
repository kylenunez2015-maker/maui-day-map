// Gemini behind the Ask box (with a stand-in for Firebase AI Logic), and the fallback when it can't answer.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, openPage } from './helpers.mjs';

let srv, browser;
before(async()=>{ srv=await startServer(); browser=await launch(); });
after(async()=>{ await browser?.close(); srv?.server.close(); });

describe('Ask with Gemini', ()=>{
  test('shows a quick answer first, then Gemini’s answer and picks (unknown ids dropped)', async()=>{
    const page=await openPage(browser, srv.url, {firebase:true, ai:'ok', openAll:false});
    await page.fill('#askq','Something close to home after work?'); await page.press('#askq','Enter');
    assert.ok(await page.isVisible('.aibox.loading'), 'loading note while Gemini thinks');
    assert.equal(await page.locator('.askout .row').count(), 3, 'quick picks show right away');
    await page.waitForSelector('.aibox:not(.loading)');
    assert.match(await page.textContent('.aibox'), /Gemini\s+Try the driving range near Kīhei\./);
    const rows=await page.locator('.askout .row').allInnerTexts();
    assert.equal(rows.length, 2); assert.match(rows[0], /Maui Nui/); assert.match(rows[1], /shelling/i);
    assert.match(await page.textContent('.askout .foot'), /Answered by Gemini/);
    const prompt=await page.evaluate(()=>window.__aiPrompts[0]);
    assert.equal(await page.evaluate(()=>window.__appCheck), 'ReCaptchaEnterpriseProvider:test-key', 'App Check starts with the site key');
    assert.match(prompt, /"home":"Kīhei"/); assert.match(prompt, /QUESTION: Something close to home after work\?/);
    await page.locator('.askout .row').first().click();
    assert.match(await page.textContent('#ptitle'), /Maui Nui Golf Club range/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
  test('beach questions send the beach amenities along', async()=>{
    const page=await openPage(browser, srv.url, {firebase:true, ai:'ok', openAll:false});
    await page.fill('#askq','Which beach has showers and a lifeguard?'); await page.press('#askq','Enter');
    await page.waitForFunction(()=>window.__aiPrompts?.length===1); await page.waitForSelector('.aibox:not(.loading)');
    const prompt=await page.evaluate(()=>window.__aiPrompts[0]);
    assert.match(prompt, /"beaches":\[/); assert.match(prompt, /"id":"beach:kam3","name":"Kamaʻole Beach Park III"[^}]*"lifeguard":"On duty"/);
    await page.fill('#askq','Something close to home after work?'); await page.press('#askq','Enter');
    await page.waitForFunction(()=>window.__aiPrompts.length===2);
    assert.doesNotMatch(await page.evaluate(()=>window.__aiPrompts[1]), /"beaches"/, 'only when the question is about beaches');
    await page.context().close();
  });
  test('if Gemini fails, the map’s own picks stay and say so', async()=>{
    const page=await openPage(browser, srv.url, {firebase:true, ai:'fail', openAll:false});
    await page.locator('[data-ask]').first().click();
    await page.waitForFunction(()=>/Gemini didn’t answer/.test(document.querySelector('.askout .foot')?.textContent||''));
    assert.equal(await page.locator('.askout .row').count(), 3);
    assert.equal(await page.locator('.aibox').count(), 0);
    await page.context().close();
  });
  test('without Gemini set up, Ask works as before', async()=>{
    const page=await openPage(browser, srv.url, {openAll:false});
    await page.locator('[data-ask]').first().click();
    assert.equal(await page.locator('.aibox').count(), 0);
    assert.match(await page.textContent('.askout .foot'), /^Picked from today’s conditions/);
    await page.context().close();
  });
});
