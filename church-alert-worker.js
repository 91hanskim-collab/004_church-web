self.addEventListener("push", event => {
  if (!event.data) return;
  const {title,group,id} = event.data.json();
  event.waitUntil(self.registration.showNotification("장유서은교회", {
    body:title, icon:"./church-mark.png", tag:group + ":" + id, data:{group,id}
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL("./",self.location.href);
  const {group,id} = event.notification.data || {};
  if(group && id) url.searchParams.set("alert",group+":"+id);
  event.waitUntil(clients.openWindow(url.href));
});
