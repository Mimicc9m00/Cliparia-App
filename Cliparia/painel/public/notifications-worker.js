self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('Cliparia · Renove o Google Drive',{
  body:'Abra o painel para conferir o prazo e renovar a autorização do Drive.',
  icon:'/cliparia-icon.png',
  tag:'cliparia-drive-renewal',
 }));
});

self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const panel=windows.find(client=>new URL(client.url).pathname==='/');
  if(panel)await panel.focus();
  else await self.clients.openWindow('/');
 })());
});
