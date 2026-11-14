var movieList = document.getElementById('movie-list');
var movieForm = document.getElementById('movie-filter');
var ratingInput = document.getElementById('min-rating');
var movieMessage = document.getElementById('movie-message');
var serverStatus = document.getElementById('server-status');
var movieRequestNumber = 0;

function showMovieMessage(text, isError) {
    if (movieMessage) {
        movieMessage.textContent = text;
        movieMessage.classList.toggle('error', isError);
    }
}

function displayMovies(movies) {
    while (movieList.firstChild) {
        movieList.removeChild(movieList.firstChild);
    }
    for (var i = 0; i < movies.length; i++) {
        var item = document.createElement('li');
        item.textContent = movies[i].title + ' (' + movies[i].year + '), рейтинг: ' + movies[i].rating;
        movieList.appendChild(item);
    }
}

async function loadMovies() {
    var requestNumber = ++movieRequestNumber;
    var url = '/api/movies';
    var rating = ratingInput.value.trim();
    if (rating !== '') {
        url += '?minRating=' + encodeURIComponent(rating);
    }
    showMovieMessage('Загрузка фильмов...', false);
    try {
        var response = await fetch(url);
        var data = await response.json();
        if (requestNumber !== movieRequestNumber) {
            return;
        }
        if (!response.ok) {
            throw new Error(data.error || 'Не удалось получить фильмы');
        }
        displayMovies(data);
        var message = data.length === 0 ? 'Фильмов с таким рейтингом нет.' : 'Найдено фильмов: ' + data.length;
        if (response.headers.get('X-Offline-Cache') === 'true') {
            message += ' Показаны ранее загруженные данные.';
        }
        showMovieMessage(message, false);
    } catch (error) {
        if (requestNumber === movieRequestNumber) {
            displayMovies([]);
            showMovieMessage(error.message, true);
        }
    }
}

async function loadServerStatus() {
    if (!serverStatus) {
        return;
    }
    try {
        var response = await fetch('/api/status', { cache: 'no-store' });
        if (!response.ok) {
            throw new Error('Сервер недоступен');
        }
        var data = await response.json();
        serverStatus.textContent = 'Сервер работает. Время работы: ' + data.uptimeSeconds + ' с.';
    } catch (error) {
        serverStatus.textContent = 'Сервер недоступен. Доступны сохранённые страницы и фильмы.';
    }
}

if (movieList && movieForm && ratingInput && movieMessage) {
    movieForm.addEventListener('submit', function (event) {
        event.preventDefault();
        loadMovies();
        loadServerStatus();
    });
    window.addEventListener('online', loadServerStatus);
    window.addEventListener('offline', loadServerStatus);
    loadMovies();
    loadServerStatus();
}
