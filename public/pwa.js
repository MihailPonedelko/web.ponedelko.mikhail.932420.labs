var installEvent = null;
var installButton = document.getElementById('install-app');
var pwaMessage = document.getElementById('pwa-message');

function showPwaMessage(text) {
    if (pwaMessage) {
        pwaMessage.textContent = text;
    }
}

function updateConnectionMessage() {
    if (navigator.onLine) {
        showPwaMessage('Офлайн-режим готов. Приложение можно установить через меню браузера.');
    } else {
        showPwaMessage('Офлайн-режим: доступны сохранённые страницы и локальные функции.');
    }
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').then(function () {
        return navigator.serviceWorker.ready;
    }).then(function () {
        updateConnectionMessage();
        window.addEventListener('online', updateConnectionMessage);
        window.addEventListener('offline', updateConnectionMessage);
    }).catch(function (error) {
        showPwaMessage('Не удалось подготовить офлайн-режим.');
        console.warn('Ошибка service worker:', error.message);
    });
} else {
    showPwaMessage('Этот браузер не поддерживает офлайн-режим.');
}

window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    installEvent = event;
    if (installButton) {
        installButton.hidden = false;
    }
});

if (installButton) {
    installButton.addEventListener('click', async function () {
        if (!installEvent) {
            return;
        }
        var event = installEvent;
        installEvent = null;
        installButton.hidden = true;
        try {
            await event.prompt();
            var choice = await event.userChoice;
            if (choice.outcome === 'accepted') {
                showPwaMessage('Приложение установлено.');
            }
        } catch (error) {
            showPwaMessage('Установку можно повторить через меню браузера.');
        }
    });
}

window.addEventListener('appinstalled', function () {
    installEvent = null;
    if (installButton) {
        installButton.hidden = true;
    }
    showPwaMessage('Приложение установлено.');
});
