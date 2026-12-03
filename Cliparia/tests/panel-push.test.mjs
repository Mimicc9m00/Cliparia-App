import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import worker,{ClipariaPanel} from '../painel/worker.mjs';
import {pushEndpoint} from '../painel/push.mjs';

const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
const env={PANEL_PASSWORD:'browser',PANEL_PUSH_KEY:JSON.stringify(privateKey.export({format:'jwk'}))};
const chrome='https://fcm.googleapis.com/wp/fixture';
const firefox='https://updates.push.services.mozilla.com/wpush/v2/fixture';

test('limita o envio a endereços dos serviços de push',()=>{
 assert.equal(pushEndpoint(chrome),chrome);
 assert.equal(pushEndpoint(firefox),firefox);
 assert.equal(pushEndpoint('https://web.push.apple.com/Qfixture'),'https://web.push.apple.com/Qfixture');
 assert.equal(pushEndpoint('https://fcm.googleapis.com@other.example/wp/fixture'),undefined);
 assert.equal(pushEndpoint('https://other.example/wp/fixture'),undefined);
 assert.equal(pushEndpoint('https://fcm.googleapis.com/v1/admin'),undefined);
 assert.equal(pushEndpoint('http://fcm.googleapis.com/wp/fixture'),undefined);
});

test('o cron avisa uma vez por renovação e remove inscrições expiradas',async t=>{
 const rows=new Map();
 let drive={issue:null,fingerprint:'old'};
 const storage={get:async()=>drive,sql:{exec(query,...args){
  if(query.startsWith('SELECT 1'))return {toArray:()=>rows.has(args[0])?[{}]:[]};
  if(query.startsWith('SELECT COUNT'))return {one:()=>({count:rows.size})};
  if(query.startsWith('INSERT INTO'))rows.set(args[0],null);
  if(query.startsWith('UPDATE'))rows.set(args[1],args[0]);
  if(query.startsWith('DELETE'))rows.delete(args[0]);
  if(query.startsWith('SELECT endpoint'))return {toArray:()=>[...rows].filter(([,warned])=>warned!==args[0]).map(([endpoint])=>({endpoint}))};
 }}};
 const panel=new ClipariaPanel({storage},env);
 const runtime={...env,PANEL:{idFromName:()=>0,get:()=>({fetch:url=>panel.fetch(new Request(url))})}};
 const origin='https://panel.example';
 const route=origin+'/api/notifications';
 const authorization='Basic '+btoa('cliparia:browser');
 const settings=await worker.fetch(new Request(route,{headers:{Authorization:authorization}}),runtime);
 assert.equal(settings.status,200);
 assert.deepEqual(Object.keys(await settings.json()),['publicKey']);
 const send=(action,endpoint,source=origin)=>worker.fetch(new Request(route,{
  method:'POST',headers:{Authorization:authorization,Origin:source,'Content-Type':'application/json'},body:JSON.stringify({action,endpoint}),
 }),runtime);
 assert.equal((await send('subscribe',chrome,'https://other.example')).status,403);
 assert.equal((await worker.fetch(new Request(origin+'/internal/drive-reminder',{headers:{Authorization:authorization}}),runtime)).status,404);
 assert.equal((await send('subscribe',chrome)).status,200);
 assert.equal((await send('subscribe',firefox)).status,200);
 const deliveries=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(options.method,'POST');
  assert.equal(options.redirect,'error');
  assert.equal(options.body,undefined);
  const proof=options.headers.Authorization.match(/^vapid t=([^,]+), k=([\w-]+)$/);
  assert.ok(proof);
  const [header,claims,signature]=proof[1].split('.');
  const verification=await crypto.subtle.importKey('jwk',publicKey.export({format:'jwk'}),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  assert.ok(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},verification,Buffer.from(signature,'base64url'),Buffer.from(header+'.'+claims)));
  assert.equal(JSON.parse(Buffer.from(claims,'base64url')).aud,new URL(url).origin);
  deliveries.push(url);
  return new Response(null,{status:url===firefox?410:201});
 });
 await worker.scheduled({scheduledTime:0},runtime);
 assert.deepEqual(deliveries,[]);
 drive={issue:'expiring',fingerprint:'same'};
 await worker.scheduled({scheduledTime:0},runtime);
 assert.deepEqual(deliveries.sort(),[chrome,firefox].sort());
 assert.equal(rows.has(firefox),false);
 await send('subscribe',chrome);
 await worker.scheduled({scheduledTime:0},runtime);
 assert.equal(deliveries.length,2);
 drive={issue:'expiring',fingerprint:'renewed'};
 await worker.scheduled({scheduledTime:0},runtime);
 assert.equal(deliveries.length,3);
 await send('unsubscribe',chrome);
 assert.equal(rows.size,0);
});
