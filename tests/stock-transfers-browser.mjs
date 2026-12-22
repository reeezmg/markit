import { createServer } from 'node:http';
import { once } from 'node:events';
import { build } from 'esbuild';
import { parse, compileScript, compileStyle } from '@vue/compiler-sfc';
import { readFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runUiBrowser } from './run-ui-browser.mjs';

const entry = `
import {createApp,h,nextTick} from 'vue';
import Workspace from './apps/erp/features/products/transfers/components/StockTransferWorkspace.vue';
const companies=[{id:'head',name:'Central · Head office'},{id:'east',name:'Indiranagar'},{id:'west',name:'Koramangala'}];
const products=[{id:'p1',name:'Linen everyday shirt',items:[
 {id:'small',productId:'p1',productName:'Linen everyday shirt',variantId:'v1',variantName:'Sand',sizeLabel:'Size',size:'S',qty:8,unit:'pcs',barcode:'890100000001',image:null},
 {id:'medium',productId:'p1',productName:'Linen everyday shirt',variantId:'v1',variantName:'Sand',sizeLabel:'Size',size:'M',qty:12,unit:'pcs',barcode:'890100000002',image:null},
 {id:'large',productId:'p1',productName:'Linen everyday shirt',variantId:'v2',variantName:'Olive',sizeLabel:'Size',size:'L',qty:6,unit:'pcs',barcode:'890100000003',image:null}]},
 {id:'p2',name:'Everyday cotton tee',items:[{id:'tee',productId:'p2',productName:'Everyday cotton tee',variantId:'v3',variantName:'Chalk',sizeLabel:'Size',size:'M',qty:16,unit:'pcs',barcode:'890100000004',image:null}]}];
let history=[],commits=0,lostResponse=false,staleReview=false,ready=true,delaySearch=false;
const calls=[];
const request=async(url,options={})=>{
 calls.push({url,...JSON.parse(JSON.stringify(options))});
 if(url==='/api/stock-transfers'&&options.method!=='POST')return {companies,ready,history,transferCompanyIds:companies.map(company=>company.id),headOfficeId:'head',draftKey:'fixture:admin'};
 if(url.endsWith('/stock')){
   if(delaySearch)await new Promise(r=>setTimeout(r,300));
   const barcode=options.query.barcode;
   const selected=barcode?products.filter(p=>p.items.some(i=>i.barcode===barcode)):products.filter(p=>!options.query.q||p.name.toLowerCase().includes(options.query.q.toLowerCase())||p.items.some(i=>i.barcode.includes(options.query.q)));
   return {products:structuredClone(selected),exactItemIds:barcode?selected.flatMap(p=>p.items).filter(i=>i.barcode===barcode).map(i=>i.id):[]};
 }
 const body=options.body;
 const lines=body.lines.map(l=>({...products.flatMap(p=>p.items).find(i=>i.id===l.itemId),quantity:l.quantity,destinationQty:0,sourceAfter:products.flatMap(p=>p.items).find(i=>i.id===l.itemId).qty-l.quantity,destinationAfter:l.quantity}));
 const snapshot={sourceName:companies.find(c=>c.id===body.sourceCompanyId).name,destinationName:companies.find(c=>c.id===body.destinationCompanyId).name,units:lines.reduce((s,l)=>s+l.quantity,0),lines};
 if(body.preview)return {...snapshot,token:'preview'};
 if(staleReview){staleReview=false;throw Object.assign(Error('Stock changed. Review again.'),{statusCode:409});}
 if(!history.length){commits++;history=[{id:'transfer',reference:'ST-0123456789AB',createdAt:'2026-12-07T10:00:00.000Z',snapshot,note:body.note}];}
 if(lostResponse){lostResponse=false;throw Error('Connection interrupted');}
 return {...history[0],replay:commits>0};
};
localStorage.clear();document.querySelectorAll('script').forEach(script=>script.remove());
const app=createApp({render:()=>h(Workspace,{request})}); app.mount('#app');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn)=>{for(let n=0;n<160;n++){if(fn())return;await sleep(25);}throw Error('Timed out: '+fn);};
const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes(text));
const click=async(text)=>{const b=button(text);assert(b&&!b.disabled,'Missing/enabled button: '+text);b.click();await nextTick();await sleep(30);};
const set=(selector,value,event='input')=>{const el=document.querySelector(selector);assert(el,'Missing '+selector);el.value=value;el.dispatchEvent(new Event(event,{bubbles:true}));};
const scan=async code=>{set('[aria-label="Search products or scan barcode"]',code);document.querySelector('[aria-label="Search products or scan barcode"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await sleep(400);};
try{
 await wait(()=>document.querySelector('.product-card'));
 set('[aria-label="Destination branch"]','east','change'); await nextTick();
 assert(document.querySelector('[aria-label="Source branch"]').value==='head','defaults to head office');
 delaySearch=true;await scan('890100000001');await wait(()=>document.querySelector('[aria-label="Quantity for Sand · Size: S"]'));delaySearch=false;
 assert(document.querySelector('[aria-label="Quantity for Sand · Size: S"]').value==='1','scan adds one even on slow connection');
 await scan('890100000001');
 assert(document.querySelector('[aria-label="Quantity for Sand · Size: S"]').value==='2','repeat scan increments');
 delaySearch=true;
 for(let n=0;n<2;n++){set('[aria-label="Search products or scan barcode"]','890100000002');document.querySelector('[aria-label="Search products or scan barcode"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));}
 await wait(()=>document.querySelector('[aria-label="Quantity for Sand · Size: M"]')?.value==='2');delaySearch=false;
 assert(document.querySelector('[aria-label="Quantity for Sand · Size: M"]').value==='2','rapid scans queue instead of dropping a unit');
 await click('Add whole product');
 assert(document.querySelectorAll('.selected-line').length===3,'whole product includes every size');
 assert(document.querySelector('[aria-label="Quantity for Sand · Size: S"]').value==='8','whole product fills available stock');
 set('[aria-label="Quantity for Sand · Size: S"]','1.5');await nextTick();assert(button('Review transfer').disabled,'fraction rejected');
 set('[aria-label="Quantity for Sand · Size: S"]','3');
 set('[aria-label="Source branch"]','west','change');await nextTick();assert(document.body.textContent.includes('Change the source branch?'),'source change confirms clearing');
 await click('Keep selection');assert(document.querySelectorAll('.selected-line').length===3,'cancel keeps selection');
 await click('Review transfer');await wait(()=>document.querySelector('.review-line'));
 assert(document.querySelectorAll('.review-line').length===3,'review shows each size');
 assert(document.body.textContent.includes('Source after: 5'),'remaining stock shown');
 await click('Keep editing');
 app.unmount();await nextTick();const app2=createApp({render:()=>h(Workspace,{request})});app2.mount('#app');await wait(()=>document.querySelectorAll('.selected-line').length===3);
 assert(document.querySelector('[aria-label="Quantity for Sand · Size: S"]').value==='3','draft restores quantities');
 await click('Review transfer');await wait(()=>document.querySelector('.review-line'));
 staleReview=true;await click('Confirm & move stock');await wait(()=>document.querySelector('[role="alert"]')?.textContent.includes('Stock changed'));
 assert(commits===0,'stale review did not transfer');assert(!document.querySelector('[aria-label="Destination branch"]').disabled,'known rejection unlocks draft');
 await click('Review transfer');await wait(()=>document.querySelector('.review-line'));
 lostResponse=true;await click('Confirm & move stock');await wait(()=>button('Check transfer status'));
 assert(document.querySelector('[aria-label="Destination branch"]').disabled,'uncertain commit locks editing');
 await click('Check transfer status');await wait(()=>document.body.textContent.includes('Transfer complete'));
 assert(commits===1,'lost response retry only moves once');
 await wait(()=>document.querySelectorAll('.selected-line').length===0);assert(document.querySelectorAll('.selected-line').length===0,'successful transfer clears draft');
 await click('History');await click('ST-0123456789AB');await wait(()=>document.querySelector('[aria-label="Transfer details"]'));
 assert(document.body.textContent.includes('21 units'),'saved transfer has exact quantity');
 await click('Close review').catch(()=>document.querySelector('[aria-label="Close review"]').click());
 await click('New transfer');
 assert(document.documentElement.scrollWidth<=window.innerWidth,'no horizontal overflow');
 if(new URLSearchParams(location.search).has('preview')){
   await click('Add whole product');set('[aria-label="Quantity for Sand · Size: S"]','3');
 }
 document.querySelector('#result').textContent='ALL PASSED: scan, slow search, sizes, whole product, source guard, drafts, stale stock, retry, history, layout';
}catch(error){document.querySelector('#result').textContent='FAILED: '+error.stack;}
`;
const bundle = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm',
  plugins: [{ name: 'vue', setup(b) { b.onLoad({ filter: /\.vue$/ }, args => {
    const { descriptor } = parse(readFileSync(args.path, 'utf8'), { filename: args.path });
    const script = compileScript(descriptor, { id: 'stock-transfer', inlineTemplate: true }).content.replace('export default', 'const component=');
    const css = descriptor.styles.map(style => compileStyle({ source: style.content, filename: args.path, id: 'data-v-stock-transfer', scoped: true }).code).join('\n');
    return { contents: script+'\ncomponent.__scopeId="data-v-stock-transfer";export default component;const style=document.createElement("style");style.textContent='+JSON.stringify(css)+';document.head.appendChild(style);', loader: 'ts', resolveDir: path.dirname(args.path) };
  }); } }] });
const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;background:#f5f7f9;font-family:Inter,Arial,sans-serif;padding:30px;color:#17232e}button{border:0;background:transparent}button,input,select,textarea{font:inherit}button{color:inherit}#app{max-width:1320px;margin:auto}#result{font-size:10px;color:#657481;white-space:pre-wrap}@media(max-width:600px){body{padding:14px}}</style></head><body><div id="app"></div><pre id="result"></pre><script type="module">'+bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script></body></html>';
const server = createServer((_req,res) => { res.setHeader('content-type','text/html; charset=utf-8'); res.end(html); });
const browser = ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!browser) throw Error('Chrome/Edge is required for the UI check.');
mkdirSync('.cache/stock-transfers',{recursive:true});
try {
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  for (const size of ['1440,1100','390,844']) {
    const profile=mkdtempSync(path.join(tmpdir(),'stock-transfer-ui-'));
    try {
      const output=await runUiBrowser({ browser, profile, size, url:'http://127.0.0.1:'+server.address().port+'/?preview=1',
        screenshot:'.cache/stock-transfers/'+size+'.png', timeout:60000, failOnRuntimeError:true });
      console.log(size,output.result);
      if(!output.result.includes('ALL PASSED'))process.exitCode=1;
    } finally { try { rmSync(profile,{recursive:true,force:true}); } catch {} }
  }
} finally {server.close();}
