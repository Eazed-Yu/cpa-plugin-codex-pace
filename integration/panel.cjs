// Optional Playwright test. Use only the temporary synthetic server started
// by host.py; load an unmodified official management.html on the same origin.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function run() {
  const url = new URL(process.argv[2]);
  assert.equal(url.hostname, '127.0.0.1');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage({ locale: 'zh-CN', viewport: {width:1440,height:960} });
    const errors=[];
    page.setDefaultTimeout(6000);
    page.on('pageerror', err => errors.push(err.message));
    await page.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin !== url.origin) return route.abort();
      if (target.pathname === '/management.html') return route.fulfill({path: process.env.CPAMC_HTML, contentType:'text/html'});
      return route.continue();
    });
    await page.goto(url.origin+'/management.html#/login');
    const password=page.locator('input[type=password]');
    await password.fill('integration-management-secret');
    const remember=page.locator('input[type=checkbox]').first();
    if (await remember.count() && !await remember.isChecked()) await remember.check({force:true});
    await password.press('Enter');
    await page.getByText('Codex 额度调度',{exact:true}).first().click();
    const frame=page.frameLocator('iframe[src*="cpa-codex-pace"]');
    await frame.locator('#tab-overview').waitFor();
    const shot=async name=>{
      await page.waitForTimeout(350);
      if (process.env.PACE_SCREENSHOTS) await page.screenshot({path:process.env.PACE_SCREENSHOTS+'/'+name+'.png'});
    };
    await shot('overview');
    for(const theme of ['white','light','dark']) {
      await page.evaluate(t=>{if(t==='light')document.documentElement.removeAttribute('data-theme');else document.documentElement.dataset.theme=t;},theme);
      await frame.locator('html[data-theme='+theme+']').waitFor();
      // The host animates its body background over 300 ms.
      await page.waitForFunction(()=>{
        const doc=document.querySelector('iframe').contentDocument;
        return getComputedStyle(document.body).backgroundColor===doc.defaultView.getComputedStyle(doc.body).backgroundColor;
      });
    }
    await frame.locator('#tab-accounts').click();
    const names=frame.locator('.account-link');
    assert.equal(await names.count(),4);
    await frame.locator('#accounts-search').fill('a***');
    assert.equal(await names.count(),1);
    await frame.locator('#accounts-search').clear();
    await names.first().click();
    await frame.locator('#drawer-history-chart').waitFor();
    await shot('drawer');
    await page.keyboard.press('Escape');
    await frame.locator('#tab-history').click();
    await frame.locator('.history-table tbody tr').first().waitFor();
    await frame.locator('#tab-settings').click();
    const input=frame.locator('#cfg-threshold');
    await input.fill('12');
    const put=page.waitForResponse(r=>r.url().endsWith('/settings') && r.request().method()==='PUT');
    await frame.locator('[data-save-button]').click();
    assert.equal((await put).status(),200);
    await frame.locator('html').evaluate(()=>window.scrollTo(0,0));
    await page.setViewportSize({width:392,height:850});
    await shot('mobile');
    assert.equal(await frame.locator('html').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
