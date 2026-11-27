const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const base = path.resolve(__dirname,'../src/app/features/auth/infrastructure');
function load(file, requireFn) {
  const {outputText,diagnostics} = ts.transpileModule(fs.readFileSync(path.join(base,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,experimentalDecorators:true},reportDiagnostics:true});
  assert.equal(diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);
  const m={exports:{}};new Function('require','module','exports',outputText)(requireFn,m,m.exports);return m.exports;
}
const policy=load('session-policy.ts',require);
const start=1_800_000_000_000;
const session={expiresAt:new Date(start+60*60_000).toISOString(),sessionExpiresAt:null};
assert.equal(policy.sessionState(start+13*60_000-1,start,session).warning,false);
assert.deepEqual(policy.sessionState(start+13*60_000,start,session),{reason:null,remaining:120,warning:true});
assert.equal(policy.sessionState(start+15*60_000,start,session).reason,'inactividad');
assert.equal(policy.sessionState(start+1_000,start,{...session,expiresAt:new Date(start+1000).toISOString()}).reason,'expirada');
assert.equal(policy.sessionState(start+10*60_000,start,{...session,sessionExpiresAt:new Date(start+10*60_000).toISOString()}).reason,'expirada');
assert.match(policy.loginSessionMessage('inactividad'),/inactividad/);
const sig = value=>Object.assign(()=>value,{set:v=>{value=v;}});
class Repo{} class Router{} class Zone{} class Terms{} class Destroy{} class HttpErrorResponse extends Error{}
const data=new Map();global.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
let now=start;const oldNow=Date.now;Date.now=()=>now;
let active={...session,userId:'1',sid:'sid',accessToken:'access',refreshToken:'refresh'};let renewals=0;const closes=[],routes=[];
const repo={getStoredSession:()=>active,refreshSession:async()=>{renewals++;return active;},signOut:async(reason)=>{closes.push(reason);active=null;}};
const router={url:'/menu',navigate:async(url,opts)=>{routes.push([url,opts]);router.url='/login';return true;}};
const map=new Map([[Repo,repo],[Router,router],[Zone,{run:fn=>fn()}],[Terms,{isAccepted:()=>true,clear:()=>{}}],[Destroy,{}]]);
const mod=load('session-monitor.service.ts',name=>({
  '@angular/core':{Injectable:()=>c=>c,inject:k=>map.get(k),signal:sig,computed:f=>f,NgZone:Zone,DestroyRef:Destroy},
  '@angular/common/http':{HttpErrorResponse},'@angular/router':{Router},'./http-auth.repository':{HttpAuthRepository:Repo},'./terms-acceptance.service':{TermsAcceptanceService:Terms},'./session-policy':policy
}[name]||{}));
(async()=>{
  try {
    const monitor=new mod.SessionMonitorService();monitor.tick();
    now+=2*60_000;monitor.tick();await Promise.resolve();assert.equal(renewals,1);
    now=start+13*60_000;monitor.tick();assert.equal(monitor.warning(),true);assert.equal(monitor.countdown(),'02:00');
    monitor.activity();assert.equal(monitor.warning(),true); // no implicit continuation during warning
    monitor.continueSession();await Promise.resolve();assert.equal(monitor.warning(),false);assert.equal(renewals,2);
    now+=13*60_000;monitor.tick();assert.equal(monitor.warning(),true);
    now+=2*60_000;monitor.tick();assert.equal(active,null);assert.deepEqual(closes,['Inactividad']);assert.equal(routes[0][1].queryParams.sesion,'inactividad');
    await Promise.resolve();await Promise.resolve();
    active={...session,userId:'1',sid:'new',accessToken:'new-access',refreshToken:'new-refresh'};router.url='/menu';monitor.tick();
    monitor.rejectToken('access');assert.ok(active);monitor.rejectToken('new-access');assert.equal(active,null);assert.equal(routes.at(-1)[1].queryParams.sesion,'cerrada');
    console.log('OK: aviso 13 min, expiración 15 min, renovación sin actividad, continuación explícita, cierre automático y 401 de token vigente.');
  } finally {Date.now=oldNow;delete global.localStorage;}
})().catch(e=>{console.error(e);process.exitCode=1;});
