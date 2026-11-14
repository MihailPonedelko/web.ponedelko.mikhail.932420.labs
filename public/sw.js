var cacheName = 'lab06-v7';
var filesToCache = [
    '/', '/index.html', '/about', '/about.html', '/api/movies', '/style.css',
    '/movies.js', '/pwa.js', '/manifest.json', '/icons/icon192.png', '/icons/icon512.png'
];

self.addEventListener('install', function (event) {
    event.waitUntil(caches.open(cacheName).then(function (cache) {
        return cache.addAll(filesToCache);
    }).then(function () {
        return self.skipWaiting();
    }));
});

self.addEventListener('activate', function (event) {
    event.waitUntil(caches.keys().then(function (names) {
        return Promise.all(names.map(function (name) {
            if (name.indexOf('lab06-') === 0 && name !== cacheName) {
                return caches.delete(name);
            }
        }));
    }).then(function () {
        return self.clients.claim();
    }));
});

self.addEventListener('fetch', function (event) {
    var url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== self.location.origin) {
        return;
    }
    if (url.pathname.indexOf('/api/') === 0) {
        if (url.pathname !== '/api/movies') {
            return;
        }
        event.respondWith(fetch(event.request).then(function (response) {
            if (!response.ok) {
                return response;
            }
            var copy = response.clone();
            return caches.open(cacheName).then(function (cache) {
                return cache.put(event.request, copy);
            }).then(function () {
                return response;
            });
        }).catch(function () {
            var values = url.searchParams.getAll('minRating');
            var value = values[0];
            var minimum = value === undefined ? 0 : Number(value);
            if (values.length > 1 || (value !== undefined && value.trim() === '') ||
                !Number.isFinite(minimum) || minimum < 0 || minimum > 10) {
                return new Response(JSON.stringify({ error: 'minRating должен быть числом от 0 до 10' }), {
                    status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' }
                });
            }
            return caches.match('/api/movies').then(async function (cached) {
                if (cached) {
                    var movies = await cached.json();
                    var result = movies.filter(function (movie) { return movie.rating >= minimum; });
                    return new Response(JSON.stringify(result), {
                        headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Offline-Cache': 'true' }
                    });
                }
                return new Response(JSON.stringify({ error: 'Сначала загрузите фильмы с подключением к серверу.' }), {
                    status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' }
                });
            });
        }));
        return;
    }
    event.respondWith(caches.match(event.request).then(function (cached) {
        return cached || fetch(event.request);
    }).catch(function (error) {
        if (event.request.mode === 'navigate') {
            return caches.match('/');
        }
        throw error;
    }));
});
