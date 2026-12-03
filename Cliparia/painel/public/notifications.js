const toggleNotifications=document.getElementById('drive-notifications');
const notificationStatus=document.getElementById('notification-status');
const supported='serviceWorker' in navigator&&'Notification' in window&&'PushManager' in window;
const description=notificationStatus.textContent;
let registration,subscription,applicationServerKey;

function reflectNotifications(message=description){
 toggleNotifications.textContent=subscription?'Desativar aviso de renovação':'Ativar aviso de renovação';
 notificationStatus.textContent=message;
}

async function saveSubscription(action,endpoint){
 const response=await fetch('/api/notifications',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,endpoint}),
 });
 if(!response.ok){
  const data=await response.json().catch(()=>null);
  throw Error(data?.error||'O painel não conseguiu salvar a opção. Tente novamente.');
 }
}

async function loadNotifications(){
 if(!supported){
  notificationStatus.textContent=/iPhone|iPad|iPod/i.test(navigator.userAgent)
   ?'Adicione o painel à tela de início do iPhone ou iPad e abra por lá para ativar avisos.'
   :'As notificações não estão disponíveis neste navegador.';
  return;
 }
 try{
  const response=await fetch('/api/notifications');
  if(!response.ok)throw Error();
  const {publicKey}=await response.json();
  if(!publicKey)throw Error();
  applicationServerKey=Uint8Array.from(atob(publicKey.replaceAll('-','+').replaceAll('_','/')+'='),ch=>ch.charCodeAt(0));
  await navigator.serviceWorker.register('/notifications-worker.js');
  registration=await navigator.serviceWorker.ready;
  subscription=await registration.pushManager.getSubscription();
  if(subscription&&Notification.permission==='granted')await saveSubscription('subscribe',subscription.endpoint);
  reflectNotifications(subscription?'Aviso ativado neste dispositivo.':description);
  toggleNotifications.disabled=false;
 }catch{notificationStatus.textContent='O aviso de renovação está indisponível. Atualize o painel para tentar novamente.';}
}

toggleNotifications.addEventListener('click',async()=>{
 toggleNotifications.disabled=true;
 try{
  if(subscription){
   const endpoint=subscription.endpoint;
   await subscription.unsubscribe();
   subscription=null;
   await saveSubscription('unsubscribe',endpoint);
   reflectNotifications('Aviso desativado neste dispositivo.');
   return;
  }
  if(Notification.permission==='denied'){
   reflectNotifications('Permita as notificações deste site nas configurações do navegador para ativar o aviso.');
   return;
  }
  const pending=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
  try{await saveSubscription('subscribe',pending.endpoint);}
  catch(error){await pending.unsubscribe().catch(()=>{});throw error;}
  subscription=pending;
  reflectNotifications('Aviso ativado neste dispositivo.');
 }catch(error){
  reflectNotifications(error.name==='NotAllowedError'?'Permita as notificações deste site para ativar o aviso.':error.message||'Não foi possível alterar o aviso.');
 }
 finally{toggleNotifications.disabled=false;}
});

void loadNotifications();
