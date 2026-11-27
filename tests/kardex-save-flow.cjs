const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = path.resolve(__dirname, '../src/app/features/menu/presentation/pages/menu-page/menu-page.component.ts');
const js = ts.transpileModule(fs.readFileSync(source, 'utf8'), {
  compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, experimentalDecorators: true},
  reportDiagnostics: true
});
assert.equal(js.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
const sig = value => Object.assign(() => value, {set: v => {value=v;}});
const payload = {idUsuario: 1, curp: 'TEST', secciones: {condicionesLaborales: {adscripcionLaboral: {fechaInicioAdscripcion:'2024-01-01'}, jornadas:[{}]}, salud:{}}};
let config;
const mod = {exports:{}};
const fakeRequire = name => {
  if (name === '@angular/core') return {Component: () => c => c, ChangeDetectionStrategy:{OnPush: 0}, signal:sig};
  if (name.endsWith('kardex-final.mapper')) return {validarLaboralDefinitivo:()=>[],buildKardexFinal: async (draft,user,api,files,adapt) => {
    if(config.error) throw new Error(config.error);
    files.push(...config.files); adapt.avisos.push(...config.notices); return payload;
  }};
  if(name.endsWith('kardex-final-validation')) return {validarKardexDefinitivo:()=>config.issues||[],incidenciasDeMensaje:()=>[],TITULOS_CORRECCION:{}};
  return {};
};
new Function('require','module','exports',js.outputText)(fakeRequire,mod,mod.exports);
const proto = mod.exports.MenuPageComponent.prototype;
async function run({files=[],notices=[],accept=true,error='',postError='',issues=[]}) {
  config={files,notices,error,issues}; const confirmations=[],posts=[],navigations=[];
  const c=Object.assign(Object.create(proto), {
    draftLoading:sig(false),deletingDraft:sig(false),savingFinal:sig(false),finalSaved:sig(false),finalStage:sig(''),rejectedSections:sig([]),draftError:sig(''),incidencias:sig([]),menuCards:[],router:{navigate:async(...args)=>{navigations.push(args);return true;}},completedMessage:sig(''),selectedCurp:'TEST',session:{userId:'1'},
    local:{loadDraft:async()=>({curp:'TEST'})},catalogos:{},
    confirmation:{ask:async(...args)=>{assert.match(c.finalStage(),/confirmación/);confirmations.push(args);return accept;}},
    borradorApi:{cedulaAnterior:null,guardarDefinitivo:async body=>{assert.match(c.finalStage(),/Enviando/);posts.push(body);if(postError)throw new Error(postError);return {folio:'QA'};}}
  });
  await c.guardarKardex(); assert.equal(c.savingFinal(),false);assert.equal(c.finalStage(),'');
  return {confirmations,posts,navigations,error:c.draftError(),saved:c.finalSaved()};
}
(async()=>{
  const both=await run({files:['Fotografía'],notices:['Confirma vigencia']});assert.equal(both.confirmations.length,1);assert.match(both.confirmations[0][1],/Fotografía/);assert.match(both.confirmations[0][1],/vigencia/);assert.deepEqual(both.posts,[payload]);assert.equal(both.saved,true);
  const canceled=await run({files:['Fotografía'],notices:['Confirma vigencia'],accept:false});assert.equal(canceled.confirmations.length,1);assert.equal(canceled.posts.length,0);
  const noWarnings=await run({});assert.equal(noWarnings.confirmations.length,0);assert.equal(noWarnings.posts.length,1);
  const failed=await run({error:'Tiempo de espera agotado al consultar el catálogo sexo.'});assert.match(failed.error,/sexo/);assert.equal(failed.posts.length,0);
  const rejected=await run({postError:'HTTP 400'});assert.match(rejected.error,/400/);assert.equal(rejected.saved,false);
  const invalid=await run({issues:[{seccion:'condiciones-laborales',grupo:'situacion',campo:'fechaInicioCargo',mensaje:'Fecha inválida'}]});assert.equal(invalid.posts.length,0);assert.equal(invalid.navigations.length,1);assert.equal(invalid.navigations[0][1].queryParams.grupo,'situacion');
  console.log('OK: una confirmación para archivos y vigencia, POST único, cancelación, guardado directo, error de preparación y rechazo HTTP; estado liberado en todos los casos.');
})().catch(e=>{console.error(e);process.exitCode=1});
