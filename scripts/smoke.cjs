const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(require.resolve('playwright', {
  paths: [path.resolve(__dirname, '..'), path.resolve(__dirname, '../../PhotoFrame')],
}));
const url = process.argv[2] || 'http://127.0.0.1:8693/';
const mini = process.argv.includes('--minitool');

async function session(browser, width, height, touch) {
  const page = await browser.newPage({viewport:{width,height}, isMobile:touch, hasTouch:touch});
  const errors = [];
  page.on('pageerror', error=>errors.push(error.message));
  page.on('request', request=>{
    const target = new URL(request.url());
    if (/https?:/.test(target.protocol) && target.origin !== new URL(url).origin) errors.push(request.url());
  });
  if (mini) await page.addInitScript(({height,touch})=>{
    window.xhs={miniTool:{getWindowInfo:()=>Promise.resolve({
      windowHeight:height,safeArea:{top:20,bottom:height-(touch?24:0)},
      menuButtons:{capsule:{width:84,height:32,bottom:52}},
    })}};
  },{height,touch});
  return {page,errors};
}

function waitText(page, selector, text) {
  return page.waitForFunction(({selector,text}) => {
    const node=document.querySelector(selector);
    return node && node.textContent.includes(text);
  }, {selector,text});
}

async function carousel(browser) {
  const {page,errors}=await session(browser,1440,930,false);
  await page.clock.install();
  await page.goto(url);
  await page.getByRole('heading',{name:'胶片标本室',exact:true}).waitFor();
  await waitText(page,'#feature-index','1 / 6');
  assert.equal(await page.locator('#classics-grid .card').count(),4);
  const slides=page.locator('#feature-strip button');
  assert.equal(await slides.count(),6);
  assert.equal(await page.locator('#feature-strip button[data-kind="film"]').count(),2);
  assert.equal(new Set(await slides.evaluateAll(buttons=>buttons.map(button=>button.title))).size,6);
  assert.equal(await slides.first().getAttribute('aria-pressed'),'true');
  await page.clock.fastForward(7200);
  await waitText(page,'#feature-index','2 / 6');
  await page.getByRole('button',{name:'暂停轮播'}).click();
  await page.clock.fastForward(14000);
  await waitText(page,'#feature-index','2 / 6');
  await page.getByRole('button',{name:'上一张'}).click();
  await waitText(page,'#feature-index','1 / 6');
  await slides.last().click();
  await waitText(page,'#feature-index','6 / 6');
  const title=await page.locator('#feature-title').innerText();
  await page.getByRole('link',{name:'查看档案',exact:true}).click();
  await page.getByRole('heading',{name:title,exact:true}).waitFor();
  await page.getByRole('link',{name:/返回首页/}).click();
  await page.locator('#feature').waitFor();
  await waitText(page,'#feature-index','6 / 6');
  await page.getByRole('button',{name:'播放轮播'}).click();
  await page.mouse.move(2,2);
  await page.clock.fastForward(7100);
  await waitText(page,'#feature-index','1 / 6');
  await page.locator('#classics-grid .card[data-id="camera-leica-m3"] a').click();
  await page.getByRole('heading',{name:'Leica M3',exact:true}).waitFor();
  await page.getByRole('link',{name:/返回首页/}).click();
  await page.locator('.home-directory a[href="#cameras"]').click();
  await page.getByRole('heading',{name:'胶片相机',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('首页随机展品、自动轮播、暂停、缩略图跳转与返回通过');
  await page.close();
}

async function cards(browser, width, height, touch) {
  const {page,errors}=await session(browser,width,height,touch);
  await page.goto(url+'#cameras');
  await page.getByRole('heading',{name:'胶片相机',exact:true}).waitFor();
  if (!touch) {
    assert.equal(await page.locator('.top-nav').evaluate(nav=>getComputedStyle(nav).position),'static');
    await page.locator('#header-compare').waitFor({state:'hidden'});
  }
  await waitText(page,'#collection-totals','215 台相机');
  const card=page.locator('#grid .card').first();
  await card.locator('img').waitFor();
  const pictures=await page.locator('#grid').evaluate(grid=>{
    const first=grid.querySelector('.card');
    return {
      columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      heading:Math.round(first.getBoundingClientRect().top),
      horizontalOverflow:document.documentElement.scrollWidth>innerWidth,
    };
  });
  assert.equal(pictures.columns,touch?2:4);
  assert.ok(pictures.heading<height*.6);
  assert.equal(pictures.horizontalOverflow,false);
  assert.equal(await page.locator('canvas').count(),0);
  assert.equal(await page.locator('script[src*="gallery3d"], script[src*="three-r128"]').count(),0);
  assert.equal(await page.getByRole('navigation',{name:'馆藏目录'}).getByRole('link',{name:'相机',exact:true}).getAttribute('aria-current'),'true');
  if (mini) await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--content-top')==='60px');
  const filter=page.locator('#format-chips').getByRole('button',{name:'120',exact:true});
  await filter.click();
  await waitText(page,'#status','81 台相机');
  const target=page.locator('#grid .card[data-id="camera-pentax-67ii"] .card-link');
  await target.focus();
  await target.press('Enter');
  await waitText(page,'#exhibit-title','Pentax 67II');
  await waitText(page,'#detail-technical','185.5');
  await waitText(page,'#detail-functions','反光镜预升');
  assert.equal(await page.locator('#detail-references a').count()>0,!mini);
  await page.getByRole('link',{name:/返回馆藏/}).click();
  await target.waitFor();
  assert.equal(await filter.getAttribute('aria-pressed'),'true');
  assert.equal(await target.evaluate(el=>el===document.activeElement),true);
  await page.locator('#query').fill('BessaII');
  await waitText(page,'#status','1 台相机');
  await page.locator('#grid .card[data-id="camera-voigtlander-bessa-ii"] .card-link').click();
  await waitText(page,'#exhibit-title','Voigtländer Bessa II');
  await waitText(page,'.hero-specs','6×9');
  await waitText(page,'.hero-specs','Color-Heliar');
  if (mini) {
    const tile=await page.locator('.exhibit-photo .atlas-artwork > svg').evaluate(el=>({
      rect:el.getAttribute('viewBox'),
      path:el.firstElementChild.getAttributeNS('http://www.w3.org/1999/xlink','href'),
    }));
    const asset=await page.evaluate(()=>window.FilmCameraCatalog.cameras.find(c=>c.id==='camera-voigtlander-bessa-ii').image);
    assert.deepEqual(tile,{rect:[asset.x,asset.y,asset.width,asset.height].join(' '),path:asset.path});
  } else {
    await page.waitForFunction(()=>document.querySelector('.exhibit-photo img')?.naturalWidth>0);
  }
  await page.getByRole('link',{name:'胶卷',exact:true}).click();
  await waitText(page,'#collection-totals','64 款胶卷');
  await page.locator('#grid .card[data-kind="film"]').first().waitFor();
  assert.deepEqual(errors,[]);
  console.log('卡片目录',width+'×'+height,'首屏、规格筛选、档案和返回焦点通过');
  await page.close();
}

async function browse(browser) {
  const {page,errors}=await session(browser,1400,900,false);
  await page.goto(url+'#cameras');
  await page.locator('#format-chips').getByRole('button',{name:'120',exact:true}).click();
  await waitText(page,'#status','81 台相机');
  await page.locator('#format-chips').getByRole('button',{name:'全部',exact:true}).click();
  await page.locator('#sort').selectOption('year');
  await page.locator('#grid .card').first().getByText('Pentax 17',{exact:true}).waitFor();
  await page.locator('#query').fill('1/12000');
  await waitText(page,'#status','1 台相机');
  await page.locator('#grid').getByText('Minolta Dynax 9',{exact:true}).waitFor();
  await page.locator('#reset').click();
  await page.locator('#grid .card[data-id="camera-pentax-67ii"] .card-compare').click();
  await page.locator('#grid .card[data-id="camera-mamiya-7ii"] .card-compare').click();
  await page.getByRole('link',{name:/查看对比/}).click();
  await waitText(page,'.compare-table','Mamiya 7 II');
  assert.ok(await page.locator('.compare-difference').count()>1);
  await page.locator('.compare-table').getByRole('button',{name:/移出对比.*Mamiya/}).click();
  assert.equal(await page.locator('.compare-table a').count(),1);
  await page.locator('.top-nav [data-hall="films"]').click();
  await waitText(page,'#collection-totals','64 款胶卷');
  await page.locator('#query').fill('Portra 400');
  await page.locator('#grid').getByText('PORTRA 400',{exact:true}).click();
  await page.getByRole('button',{name:'120 卷轴',exact:true}).click();
  await page.waitForFunction(isMini => {
    if (isMini) return Boolean(document.querySelector('.exhibit-photo .atlas-artwork image'));
    const image = document.querySelector('.exhibit-photo img');
    if (!image || !image.complete || !image.naturalWidth) return false;
    return image.src.includes('/film-rolls/');
  },mini);
  await page.getByRole('button',{name:'120 标签卡'}).click();
  assert.match(await page.locator('.exhibit-photo img').getAttribute('src'),/film-cards/);
  assert.match(await page.locator('.hero-specs').innerText(),/C-41/);
  const data=await page.evaluate(async ()=>{
    const cat=window.FilmCameraCatalog;
    const artwork=cat.cameras.map(i=>i.image).concat(cat.films.flatMap(i=>Object.values(i.art)));
    const paths=Array.from(new Set(artwork.map(asset=>asset.path)));
    const sizes=new Map();
    const broken=[];
    for(let i=0;i<paths.length;i+=12) await Promise.all(paths.slice(i,i+12).map(path=>new Promise(resolve=>{
      const image=new Image();
      image.onload=()=>{
        sizes.set(path,[image.naturalWidth,image.naturalHeight]);
        resolve();
      };
      image.onerror=resolve;
      image.src=path;
    })));
    for(const asset of artwork) {
      const size=sizes.get(asset.path);
      if (!size || (asset.x!==undefined && (asset.x<0 || asset.y<0 || asset.width<1 || asset.height<1 ||
        asset.x+asset.width>size[0] || asset.y+asset.height>size[1] || asset.atlasWidth!==size[0] || asset.atlasHeight!==size[1]))) {
        broken.push(asset.path);
      }
    }
    return {artworks:artwork.length,broken,specs:cat.cameras.filter(i=>i.functions.length>=3&&i.specs.focus&&i.specs.exposure&&i.specs.shutter&&i.sources.length).length};
  });
  assert.deepEqual(data,{artworks:366,broken:[],specs:215});
  assert.deepEqual(errors,[]);
  console.log('搜索、筛选、排序、对比、胶卷外观与 366 张图通过');
  await page.close();
}

async function themes(browser) {
  const {page,errors}=await session(browser,320,740,true);
  await page.emulateMedia({colorScheme:'dark'});
  await page.goto(url);
  const root=page.locator('html');
  const light=page.getByRole('button',{name:'切换深色主题'});
  await light.waitFor();
  assert.equal(await root.evaluate(el=>getComputedStyle(el).colorScheme),'light');
  const slide=await page.locator('#feature-index').textContent();
  await light.tap();
  const dark=page.getByRole('button',{name:'切换浅色主题'});
  await dark.waitFor();
  assert.equal(await root.evaluate(el=>getComputedStyle(el).colorScheme),'dark');
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),'#15191d');
  assert.equal(await page.locator('#feature-index').textContent(),slide);
  await page.locator('.home-directory a[href="#cameras"]').tap();
  await page.locator('#grid .card .card-compare').first().tap();
  await page.locator('.top-nav').getByRole('link',{name:/^对比/}).tap();
  await page.getByRole('heading',{name:'机型对比'}).waitFor();
  assert.equal(await root.getAttribute('data-theme'),'dark');
  assert.ok(await page.evaluate(()=>document.querySelector('.header-controls').getBoundingClientRect().right<=innerWidth));
  await dark.tap();
  await light.waitFor();
  assert.equal(await root.evaluate(el=>getComputedStyle(el).colorScheme),'light');
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),'#f5f2ec');
  assert.equal(await page.locator('.compare-table a').count(),1);
  assert.deepEqual(errors,[]);
  console.log('默认浅色、两种主题、窄屏和跨页面切换通过');
  await page.close();
}

async function mobileNavigation(browser) {
  const {page,errors}=await session(browser,390,844,true);
  await page.goto(url);
  const nav=page.getByRole('navigation',{name:'馆藏目录'});
  const tab=(name)=>nav.getByRole('link',{name});
  const compare=tab(/^对比/);
  if (mini) await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--container-safe-bottom')==='24px');
  const measure=()=>nav.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return {top:rect.top,bottom:rect.bottom,height:rect.height,links:el.querySelectorAll('a').length,
      position:getComputedStyle(el).position,clearance:parseFloat(getComputedStyle(document.body).paddingBottom)};
  });
  const bottom=await measure();
  assert.equal(bottom.position,'fixed');
  assert.equal(bottom.bottom,844);
  assert.equal(bottom.links,4);
  assert.ok(bottom.clearance>=bottom.height);
  assert.ok(bottom.height>=(mini?88:64));
  assert.equal(await tab('首页').getAttribute('aria-current'),'true');
  await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  assert.equal((await measure()).top,bottom.top);
  await tab('首页').tap();
  await page.waitForFunction(()=>window.scrollY===0);

  await compare.tap();
  await waitText(page,'#compare .empty','最多三台');
  assert.equal(await compare.getAttribute('aria-current'),'true');
  await tab('相机').tap();
  await waitText(page,'#collection-title','胶片相机');
  const buttons=page.locator('#grid .card-compare');
  for(let i=0;i<3;i++) await buttons.nth(i).tap();
  await waitText(page,'#compare-count','3');
  await page.locator('#compare-dock').waitFor({state:'hidden'});
  await buttons.nth(3).tap();
  await page.locator('#compare-dock').waitFor();
  assert.ok((await page.locator('#compare-dock').boundingBox()).y<bottom.top);
  await compare.tap();
  await page.locator('.compare-table').waitFor();
  assert.equal(await page.locator('.compare-table a').count(),3);
  assert.equal(await compare.getAttribute('aria-current'),'true');
  await tab('胶卷').tap();
  await waitText(page,'#collection-title','胶卷');
  assert.equal(await tab('胶卷').getAttribute('aria-current'),'true');
  assert.deepEqual(errors,[]);
  console.log('移动端底部导航、底部安全区、对比数量与超限提示通过');
  await page.close();
}

async function legacy(browser) {
  const {page,errors}=await session(browser,390,844,true);
  await page.goto(url+'#tour');
  await page.locator('#grid .card').first().waitFor();
  assert.equal(await page.locator('canvas').count(),0);
  assert.deepEqual(errors,[]);
  console.log('旧漫游链接可进入卡片目录');
  await page.close();
}

(async()=>{
  const browser=await chromium.launch();
  try {
    await carousel(browser);
    await cards(browser,1440,930,false);
    await cards(browser,390,844,true);
    await cards(browser,320,740,true);
    await browse(browser);
    await themes(browser);
    await mobileNavigation(browser);
    await legacy(browser);
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
