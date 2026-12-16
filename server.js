const express = require('express');
const path = require('node:path');
const db = require('./database');
const app = express();
const port = Number(process.env.PORT) || 3008;
const statuses = ['pending', 'confirmed', 'cancelled'];

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Возвращаем время окончания или null, если интервал неверный.
function endOfBooking(start, end) {
    if (typeof start !== 'string' || !validDate(start.slice(0, 10)) || start[10] !== 'T') return null;
    const time = /^([01]\d|2[0-3]):(00|30)$/;
    if (!time.test(start.slice(11))) return null;

    // Без указания конца отводим один час.
    if (end === undefined) {
        const hour = Number(start.slice(11, 13)) + 1;
        return hour === 24 ? '24:00' : String(hour).padStart(2, '0') + start.slice(13);
    }
    if (typeof end !== 'string' || (end !== '24:00' && !time.test(end))) return null;
    return end > start.slice(11) ? end : null;
}

function validate(data) {
    if (typeof data?.name !== 'string' || !data.name.trim() || data.name.trim().length > 80) {
        return 'Введите имя гостя длиной до 80 символов';
    }
    if (!Number.isInteger(data.party_size) || data.party_size < 1 || data.party_size > 6) {
        return 'За столиком может быть от 1 до 6 гостей';
    }
    if (data.status !== undefined && !statuses.includes(data.status)) return 'Неизвестный статус брони';
    if (data.table_number !== undefined && !db.tables.some(table => table.number === data.table_number)) {
        return 'Выберите столик с номером от 1 до 3';
    }
}

app.get('/api/reservations', (req, res) => {
    const { date, status } = req.query;
    if (date !== undefined && !validDate(date)) return res.status(400).json({ error: 'Некорректная дата' });
    if (status !== undefined && !statuses.includes(status)) return res.status(400).json({ error: 'Неизвестный статус' });
    res.json(db.list(date, status));
});

app.get('/api/availability', (req, res) => {
    const end = endOfBooking(req.query.date_time, req.query.end_time);
    if (!end) return res.status(400).json({ error: 'Проверьте дату и интервал с шагом 30 минут' });
    res.set('Cache-Control', 'no-store');
    res.json(db.availability(req.query.date_time, end));
});

app.param('id', (req, res, next, value) => {
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
        return res.status(400).json({ error: 'Некорректный номер брони' });
    }
    next();
});

function saveReservation(req, res) {
    const error = validate(req.body);
    if (error) return res.status(400).json({ error });
    const id = Number(req.params.id) || null;
    if (!id && req.body.status !== undefined && req.body.status !== 'pending') {
        return res.status(400).json({ error: 'Новая бронь создаётся в ожидании подтверждения' });
    }
    const end = endOfBooking(req.body.date_time, req.body.end_time);
    if (!end) return res.status(400).json({ error: 'Проверьте дату и интервал с шагом 30 минут' });
    if (Date.parse(req.body.date_time + ':00+07:00') <= Date.now()) {
        return res.status(400).json({ error: 'Выберите время в будущем' });
    }
    const result = db.save(id, { ...req.body, end_time: end });
    res.status(result.status).json(result.body);
}
app.post('/api/reservations', saveReservation);
app.put('/api/reservations/:id', saveReservation);
app.patch('/api/reservations/:id/status', (req, res) => {
    const status = req.body?.status;
    if (status !== 'confirmed' && status !== 'cancelled') {
        return res.status(400).json({ error: 'Выберите подтверждение или отмену брони' });
    }
    const result = db.changeStatus(Number(req.params.id), status);
    res.status(result.status).json(result.body);
});
app.delete('/api/reservations/:id', (req, res) => {
    const result = db.deleteReservation(Number(req.params.id));
    if (result.body) return res.status(result.status).json(result.body);
    res.status(204).end();
});

app.use(function (req, res) {
    res.status(404).json({ error: 'Маршрут не найден' });
});
app.use(function (error, req, res, next) {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON' });
    if (error.status === 400) return res.status(400).json({ error: 'Некорректный запрос' });
    console.error(error.message);
    res.status(500).json({ error: 'Ошибка сервера' });
});

app.listen(port, '127.0.0.1', function () {
    console.log('Бронирование столиков: http://127.0.0.1:' + port);
}).on('error', function (error) {
    console.error('Не удалось запустить сервер:', error.message);
    process.exitCode = 1;
});
