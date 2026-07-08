const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1400, height: 900 });

  // 注入计数器：统计 viewer.entities.removeAll 和 removeById 调用次数
  await page.addInitScript(() => {
    window.__removeAllCount = 0;
    window.__removeByIdCount = 0;
  });

  await page.goto('http://localhost:5199/editor?projectId=liaoshen-1948', { waitUntil: 'networkidle', timeout: 15000 });
  await page.waitForTimeout(3000);

  // 注入拦截 Cesium viewer.entities 的计数
  await page.evaluate(() => {
    // 找到 Cesium viewer
    const viewers = Object.values(window).filter(v => v && v.entities && typeof v.entities.removeAll === 'function');
    if (!viewers.length) { window.__hookResult = 'no viewer found'; return; }
    const viewer = viewers[0];
    const orig = viewer.entities.removeAll.bind(viewer.entities);
    viewer.entities.removeAll = function(...args) {
      window.__removeAllCount++;
      return orig(...args);
    };
    const origById = viewer.entities.removeById.bind(viewer.entities);
    viewer.entities.removeById = function(id) {
      window.__removeByIdCount++;
      return origById(id);
    };
    window.__entityCount = () => viewer.entities.values.length;
    window.__hookResult = 'hooked';
  });

  const hookResult = await page.evaluate(() => window.__hookResult);
  console.log('Hook result:', hookResult);

  if (hookResult !== 'hooked') {
    // Try with test project
    await page.goto('http://localhost:5199/editor?projectId=test', { waitUntil: 'domcontentloaded', timeout: 10000 });
    await page.waitForTimeout(2000);
    console.log('Navigated to test project instead');
  }

  const countsBefore = await page.evaluate(() => ({
    removeAll: window.__removeAllCount,
    removeById: window.__removeByIdCount,
  }));
  console.log('Counts after load:', countsBefore);

  await page.screenshot({ path: '/tmp/incr1_loaded.png' });

  // Try clicking on a hierarchy node to select an object, then check no removeAll
  const hierarchyNodes = await page.$$('.hierarchy-node-label, .node-name, [class*="node"]');
  console.log('Hierarchy nodes found:', hierarchyNodes.length);

  if (hierarchyNodes.length > 0) {
    await hierarchyNodes[0].click();
    await page.waitForTimeout(500);
    const countsAfterSelect = await page.evaluate(() => ({
      removeAll: window.__removeAllCount,
      removeById: window.__removeByIdCount,
    }));
    console.log('Counts after selecting object:', countsAfterSelect);
  }

  await browser.close();
  console.log('Done');
})();
