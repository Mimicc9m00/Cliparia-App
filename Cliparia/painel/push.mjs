const providers=[
 ['fcm.googleapis.com','/fcm/send/'],
 ['fcm.googleapis.com','/wp/'],
 ['updates.push.services.mozilla.com','/wpush/'],
 ['android.googleapis.com','/gcm/send/'],
];

export function pushEndpoint(value){
 if(typeof value!=='string'||value.length>2000)return undefined;
 const url=URL.parse(value);
 if(!url||url.protocol!=='https:'||url.port||url.username||url.password||url.hash)return undefined;
 const host=url.hostname;
 const listed=providers.some(([name,prefix])=>host===name&&url.pathname.startsWith(prefix)&&url.pathname.length>prefix.length);
 const apple=/^(?:[a-z0-9-]+\.)?push\.apple\.com$/.test(host)&&url.pathname.startsWith('/Q');
 const edge=/^[a-z0-9-]+\.notify\.windows\.com$/.test(host)&&url.pathname.startsWith('/w/');
 return listed||apple||edge?url.href:undefined;
}

const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const encode=value=>base64url(new TextEncoder().encode(JSON.stringify(value)));
const segment=value=>typeof value==='string'&&/^[\w-]{43}$/.test(value);
const decode=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')+'='),ch=>ch.charCodeAt(0));

export function pushKeys(env){
 try{
  const {d,x,y}=JSON.parse(env?.PANEL_PUSH_KEY||'null')||{};
  if(![d,x,y].every(segment))return null;
  return {jwk:{kty:'EC',crv:'P-256',d,x,y},publicKey:base64url([4,...decode(x),...decode(y)])};
 }catch{return null;}
}

export async function sendPush(endpoint,keys){
 const destination=pushEndpoint(endpoint);
 if(!destination)return 'expired';
 const audience=new URL(destination).origin;
 const token=encode({typ:'JWT',alg:'ES256'})+'.'+encode({
  aud:audience,exp:Math.floor(Date.now()/1000)+3600,sub:'https://cliparia-site.liparia.workers.dev/',
 });
 const key=await crypto.subtle.importKey('jwk',keys.jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const proof=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(token));
 const response=await fetch(destination,{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{
   Authorization:'vapid t='+token+'.'+base64url(new Uint8Array(proof))+', k='+keys.publicKey,
   TTL:'28800',Urgency:'normal',Topic:'cliparia-drive',
  },
 });
 await response.body?.cancel();
 return response.ok?'sent':[404,410].includes(response.status)?'expired':'retry';
}
