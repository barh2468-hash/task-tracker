import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
test('finance OAuth redirects through the public function URL even when runtime request paths omit the gateway prefix',async()=>{
  const code=transformSync(readFileSync(new URL('../gpr-microsoft/index.ts',import.meta.url),'utf8').replace(/^import .*?;\s*/gm,''),{loader:'ts'}).code;
  let handler;
  new Function('Deno','createClient','createMicrosoftHandler','fetch',code)(
    {env:{get:key=>key==='SUPABASE_URL'?'https://example.supabase.co':'fixture'},serve:fn=>{handler=fn;}},
    ()=>({}),()=>()=>new Response('gpr'),async(url)=>{
      assert.equal(url.origin,'https://example.supabase.co');assert.equal(url.pathname,'/functions/v1/finance-microsoft');assert.equal(url.searchParams.get('code'),'code');return new Response('finance');
    },
  );
  for(const prefix of ['/gpr-microsoft','/functions/v1/gpr-microsoft']) {
    const response=await handler(new Request(`https://internal.example${prefix}?callback=1&state=f_${'a'.repeat(43)}&code=code`));assert.equal(await response.text(),'finance');
  }
  assert.equal(await (await handler(new Request('https://internal.example/gpr-microsoft'))).text(),'gpr');
});
