var express = require('express');
var path = require('node:path');
var app = express();
var port = Number(process.env.PORT) || 3006;

var movies = [
    { title: 'Интерстеллар', year: 2014, rating: 8.6 },
    { title: 'Гаттака', year: 1997, rating: 7.8 },
    { title: 'Назад в будущее', year: 1985, rating: 8.5 },
    { title: 'Марсианин', year: 2015, rating: 8.0 },
    { title: 'Прибытие', year: 2016, rating: 7.9 },
    { title: 'Контакт', year: 1997, rating: 7.5 },
    { title: 'Пассажиры', year: 2016, rating: 6.8 }
];

app.get('/', function (req, res) {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/about', function (req, res) {
    res.sendFile(path.join(__dirname, 'public', 'about.html'));
});

app.get('/api/status', function (req, res) {
    res.set('Cache-Control', 'no-store');
    res.json({ status: 'ok', lab: 6, uptimeSeconds: Math.floor(process.uptime()) });
});

app.get('/api/movies', function (req, res) {
    var result = movies.slice();
    if (req.query.minRating !== undefined) {
        var value = req.query.minRating;
        var minimum = Number(value);
        if (typeof value !== 'string' || value.trim() === '' ||
            !Number.isFinite(minimum) || minimum < 0 || minimum > 10) {
            return res.status(400).json({ error: 'minRating должен быть числом от 0 до 10' });
        }
        result = result.filter(function (movie) {
            return movie.rating >= minimum;
        });
    }
    result.sort(function (first, second) {
        return second.rating - first.rating;
    });
    res.json(result);
});

app.get('/api/movies/:title', function (req, res) {
    var title = req.params.title.trim().toLowerCase();
    for (var i = 0; i < movies.length; i++) {
        if (movies[i].title.toLowerCase() === title) {
            return res.json(movies[i]);
        }
    }
    res.status(404).json({ error: 'Фильм не найден' });
});

app.use(express.static(path.join(__dirname, 'public')));

app.use(function (req, res) {
    res.status(404).json({ error: 'Маршрут не найден' });
});

app.use(function (error, req, res, next) {
    if (error instanceof URIError) {
        return res.status(400).json({ error: 'Некорректный адрес запроса' });
    }
    console.error(error.message);
    res.status(500).json({ error: 'Ошибка сервера' });
});

app.listen(port, '127.0.0.1', function () {
    console.log('Сервер лабораторной 6: http://localhost:' + port);
}).on('error', function (error) {
    console.error('Не удалось запустить сервер:', error.message);
    process.exitCode = 1;
});
