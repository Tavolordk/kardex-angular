const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const base = path.resolve(__dirname, '../src/app/features/auth/infrastructure');
function load(name, req) {
  const {outputText} = ts.transpileModule(fs.readFileSync(path.join(base,name),'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,experimentalDecorators:true}});
  const m={exports:{}};new Function('require','module','exports',outputText)(req,m,m.exports);return m.exports;
}
const policy=load('session-policy.ts',require);
class HttpErrorResponse extends Error {}
const {HttpAuthRepository}=load('http-auth.repository.ts',name=>({
 '@angular/common/http':{HttpErrorResponse}, '@angular/core':{Injectable:()=>c=>c}, 'rxjs':{firstValueFrom:x=>x,timeout:()=>x=>x}, './session-policy':policy
}[name]||{}));
const data=new Map(); global.window={localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};
let calls=0, lockCalls=0, resolve;
const now=Date.now();const initial={userId:'1',displayName:'QA',role:'Usuario',accessToken:'old',refreshToken:'old-refresh',tokenType:'Bearer',expiresIn:900,expiresAt:new Date(now+900000).toISOString(),sessionExpiresAt:null,sid:'sid'};
const response={success:true,data:{accessToken:'new',refreshToken:'new-refresh',expiresIn:900,expiresAtUtc:new Date(now+900000).toISOString(),sid:'sid'}};
const repo=new HttpAuthRepository({post:()=>{calls++;const p=new Promise(r=>{resolve=r;});p.pipe=()=>p;return p;}},{clear:()=>{}});
const oldLocks=Object.getOwnPropertyDescriptor(global.navigator,'locks');
(async()=>{try{
 for(const useLocks of [true,false]){
  Object.defineProperty(global.navigator,'locks',{configurable:true,value:useLocks?{request:async(name,fn)=>{assert.equal(name,'kardex-auth-refresh');lockCalls++;return await fn();}}:undefined});
  data.set(policy.SESSION_STORAGE_KEY,JSON.stringify(initial));const before=calls;
  const a=repo.refreshSession(),b=repo.refreshSession();assert.strictEqual(a,b);assert.equal(calls,before+1);
  resolve(response);assert.equal((await a).refreshToken,'new-refresh');assert.equal(repo.getStoredSession().refreshToken,'new-refresh');assert.equal(repo.refreshInFlight,null);
 }
 assert.equal(lockCalls,1);
 data.set(policy.SESSION_STORAGE_KEY,JSON.stringify(initial));const pending=repo.refreshSession();repo.clearSession();resolve(response);await assert.rejects(pending,/cambió/);assert.equal(repo.getStoredSession(),null);assert.equal(repo.refreshInFlight,null);
 console.log('OK: renovación con/sin Web Locks, promesa compartida, liberación y sesión cerrada no resucita.');
}finally{delete global.window;if(oldLocks)Object.defineProperty(global.navigator,'locks',oldLocks);else delete global.navigator.locks;}})().catch(e=>{console.error(e);process.exitCode=1;});
