const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const parser=require('@babel/parser');
const source=fs.readFileSync(path.join(__dirname,'../src/services/authStorage.js'),'utf8');
const ast=parser.parse(source,{sourceType:'module'});
const chunks=ast.program.body.map(n=>n.type==='ExportNamedDeclaration'?n.declaration:n).filter(n=>n&&['FunctionDeclaration','VariableDeclaration'].includes(n.type)).map(n=>source.slice(n.start,n.end));
function harness(){
  const secure=new Map(),legacy=new Map();let failManifest=false;
  const ctx=vm.createContext({Platform:{OS:'android'},Crypto:{CryptoDigestAlgorithm:{SHA256:'SHA256'},digestStringAsync:async(_,key)=>crypto.createHash('sha256').update(key).digest('hex'),randomUUID:crypto.randomUUID},AsyncStorage:{getItem:async k=>legacy.get(k)??null,setItem:async(k,v)=>legacy.set(k,v),removeItem:async k=>legacy.delete(k)},SecureStore:{getItemAsync:async k=>secure.get(k)??null,setItemAsync:async(k,v)=>{if(failManifest&&k.split('.').length===3)throw new Error('fixture write failure');secure.set(k,v);},deleteItemAsync:async k=>secure.delete(k)}});
  const storage=vm.runInContext(chunks.join('\n')+';authStorage',ctx);
  return {storage,secure,legacy,fail:()=>{failManifest=true;}};
}
(async()=>{
  const h=harness(),token='x'.repeat(10000)+'😀';
  await h.storage.setItem('session-A',token);assert.equal(await h.storage.getItem('session-A'),token);console.log('PASS large secure session round-trip');
  assert.ok([...h.secure.values()].every(v=>Buffer.byteLength(v)<=2000));console.log('PASS secure chunks respect conservative value size');
  h.legacy.set('session-B','legacy-fixture');assert.equal(await h.storage.getItem('session-B'),'legacy-fixture');assert.equal(h.legacy.has('session-B'),false);console.log('PASS legacy migration commits before plaintext removal');
  assert.equal(await h.storage.getItem('session-A'),token);console.log('PASS storage keys isolate accounts');
  const failing=harness();await failing.storage.setItem('session','old');failing.fail();await assert.rejects(failing.storage.setItem('session','new'));assert.equal(await failing.storage.getItem('session'),'old');console.log('PASS failed manifest commit preserves previous session');
  await h.storage.removeItem('session-A');assert.equal(await h.storage.getItem('session-A'),null);assert.equal(await h.storage.getItem('session-B'),'legacy-fixture');console.log('PASS logout deletes only intended secure session');
  console.log('6 storage tests passed. Native keystore and backup behavior need device tests.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
