import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import ts from 'typescript';
import {ref,computed,watch,nextTick} from 'vue';
async function plugin(client:boolean,session:any,path:string,saved:string|null=null,auth=true){
  const source=readFileSync(process.env.AUTH_PLUGIN_SOURCE||'auth/plugins/0.auth.ts','utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/^import[\s\S]*?from\s*['"][^'"]+['"];?\r?\n/gm,'').replace('export default','return');
  const middleware=new Map<string,any>(),navigations:string[]=[];
  const sessionState=ref(session);
  const bindings={defineNuxtPlugin:(fn:any)=>fn,useRuntimeConfig:()=>({}),useFetch:async()=>({data:sessionState,refresh:async()=>{}}),computed,ref,watch,
    useState:(_key:string,init:any)=>ref(init()),process:{client},addRouteMiddleware:(name:string,fn:any)=>middleware.set(name,fn),
    useRoute:()=>({path,fullPath:path,query:{},meta:{auth}}),navigateTo:async(target:string)=>{navigations.push(target);},
    localStorage:{getItem:()=>saved,setItem:()=>{}},
  };
  await new Function(...Object.keys(bindings),js)(...Object.values(bindings))({payload:{}});
  return{middleware,navigations,session:sessionState};
}
for(const [session,path,expected] of [[{email:'fixture@example.invalid',plan:'pro'},'/offline','/erp/billing'],
  [{email:'fixture@example.invalid',plan:'lite'},'/erp/billing','/offline'],[{},'/products','/']] as const){
  test(`server navigation guards ${path} before rendering`,async()=>{
    const current=await plugin(false,session,path),guard=current.middleware.get('auth');assert.equal(typeof guard,'function');
    assert.equal(guard({path,meta:{auth:true}}),expected);assert.equal(current.middleware.has('persist-last-route'),false);
  });
}
test('an explicit seller deep link takes priority over the previously saved route',async()=>{
  const current=await plugin(true,{email:'fixture@example.invalid',plan:'pro'},'/products/brands','/products/edit/old');
  assert.deepEqual(current.navigations,[]);
});

for(const client of [false,true]){
  for(const plan of ['pro','free','lite']){
    test(`${client?'client':'server'} authenticated home opens billing for ${plan}`,async()=>{
      const current=await plugin(client,{email:'fixture@example.invalid',plan},'/','/products/edit/old',false);
      const guard=current.middleware.get('auth');
      assert.equal(guard({path:'/',meta:{auth:false}}),plan==='pro'?'/erp/billing':'/offline');
      assert.deepEqual(current.navigations,[],'startup must not restore a stale saved route');
    });
  }
  test(`${client?'client':'server'} signed-out protected routes go home, public pages stay accessible`,async()=>{
    const current=await plugin(client,{},'/products');
    const guard=current.middleware.get('auth');
    for(const path of ['/products','/erp/billing','/reports/summary']){
      assert.equal(guard({path,meta:{auth:true}}),'/');
    }
    for(const path of ['/','/login','/register','/forgot-password','/receipt/shared','/quote/shared']){
      assert.equal(guard({path,meta:{auth:false}}),undefined);
    }
  });
}

test('a session without an email cannot bypass protected routes with type USER',async()=>{
  const current=await plugin(false,{type:'USER'},'/products');
  assert.equal(current.middleware.get('auth')({path:'/products',meta:{auth:true}}),'/');
});

test('session expiry on a protected page returns to the landing page',async()=>{
  const current=await plugin(true,{email:'fixture@example.invalid',plan:'pro'},'/reports/summary');
  current.session.value={};
  await nextTick();
  assert.deepEqual(current.navigations,['/']);
});

test('session expiry leaves a public page accessible',async()=>{
  const current=await plugin(true,{email:'fixture@example.invalid',plan:'pro'},'/quote/shared',null,false);
  current.session.value={};
  await nextTick();
  assert.deepEqual(current.navigations,[]);
});

test('signing in on the landing page opens billing',async()=>{
  const current=await plugin(true,{},'/',null,false);
  current.session.value={email:'fixture@example.invalid',plan:'pro'};
  await nextTick();
  assert.deepEqual(current.navigations,['/erp/billing']);
});

test('logout clears and refreshes the session before returning home',async()=>{
  const source=readFileSync('auth/composables/auth.ts','utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/export /g,'');
  const calls:unknown[]=[];
  const {authLogout}=new Function('useNuxtApp','useRuntimeConfig','$fetch','navigateTo',`${js}; return {authLogout};`)(
    ()=>({$auth:{updateSession:async()=>{calls.push('refresh');}}}),()=>({}),
    async(path:string,options:unknown)=>{calls.push([path,options]);},
    async(path:string)=>{calls.push(path);},
  );
  await authLogout();
  assert.deepEqual(calls,[['/api/auth/logout',{method:'POST'}],'refresh','/']);
});
