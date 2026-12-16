// Service minimal : permet d'installer Popote comme une application depuis le navigateur.
// Les pages et les photos viennent toujours d'internet (rien de personnel n'est mis en cache ici).
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function () { /* réseau normal */ });
