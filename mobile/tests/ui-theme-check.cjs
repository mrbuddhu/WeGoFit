const fs=require('node:fs'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
const {PNG}=createRequire(__filename)('pngjs');
const read=f=>fs.readFileSync(f,'utf8');
let n=0;const check=(name,fn)=>{fn();n++;console.log('PASS '+name);};
const lum=h=>{const v=h.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2];};

check('dark is the default until the user chooses light',()=>{
  const ctx=read('src/contexts/AppearanceContext.js');
  assert.ok(ctx.includes('useState(true)'));assert.ok(ctx.includes('value !== "false"'));
});
check('Home, Login and Profile all offer the theme toggle',()=>{
  for(const f of ['DashboardScreen','SignInScreen','ProfileScreen'])assert.match(read(`src/screens/${f}.js`),/toggleDarkMode|<Switch/);
});
check('the wordmark is only drawn through BrandLogo',()=>{
  for(const dir of ['src/screens','src/navigation'])for(const f of fs.readdirSync(dir))assert.ok(!read(`${dir}/${f}`).includes('Enhanced_Logo'),f);
});
check('Home coach banner text passes AA on its background',()=>{
  const bg=read('src/screens/DashboardScreen.js').match(/BANNER_ORANGE = "(#[0-9A-F]{6})"/)[1];
  assert.ok(1.05/(lum(bg)+.05)>=4.5);
});
check('adaptive icon artwork stays inside the 66% safe circle',()=>{
  const p=PNG.sync.read(fs.readFileSync('assets/adaptive-icon.png')),c=(p.width-1)/2;let far=0;
  for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++)if(p.data[(y*p.width+x)*4+3]>20)far=Math.max(far,Math.hypot(x-c,y-c));
  assert.ok(far<=p.width*0.33,`artwork reaches ${Math.round(far)}px`);
});
console.log(`${n} theme and asset checks passed; screens still need visual testing on a device.`);
