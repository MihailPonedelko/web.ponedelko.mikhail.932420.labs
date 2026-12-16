const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const filename = process.env.DB_PATH || path.join(__dirname, 'data', 'reservations.sqlite');
fs.mkdirSync(path.dirname(filename), { recursive: true });
const db = new DatabaseSync(filename, { timeout: 5000 });
const tables = [
    { number: 1, place: 'У окна' },
    { number: 2, place: 'В центре зала' },
    { number: 3, place: 'У бара' }
];

db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

const byId = db.prepare('SELECT * FROM reservations WHERE id = ?');
// Начало старой брони раньше нового конца, а её конец позже нового начала.
const busyAt = db.prepare(`
    SELECT id, table_number, party_size, status, date_time, end_time FROM reservations
    WHERE date_time >= ? AND date_time < ? AND end_time > ? AND status IN ('pending', 'confirmed')
    ORDER BY date_time, id
`);
const insert = db.prepare('INSERT INTO reservations (name, party_size, date_time, end_time, status, table_number) VALUES (?, ?, ?, ?, ?, ?)');
const update = db.prepare('UPDATE reservations SET name = ?, party_size = ?, date_time = ?, end_time = ?, status = ?, table_number = ? WHERE id = ?');

function missingOrConflict(id, message) {
    if (byId.get(id)) return { status: 409, body: { error: message } };
    return { status: 404, body: { error: 'Бронь не найдена' } };
}

function changeStatus(id, status) {
    const row = db.prepare(`
        UPDATE reservations SET status = ?
        WHERE id = ? AND (status != 'cancelled' OR status = ?) RETURNING *
    `).get(status, id, status);
    if (!row) return missingOrConflict(id, 'Эта бронь уже отменена.');
    return { status: 200, body: row };
}

function deleteReservation(id) {
    const result = db.prepare("DELETE FROM reservations WHERE id = ? AND status = 'cancelled'").run(id);
    if (!result.changes) return missingOrConflict(id, 'Перед удалением отмените бронь.');
    return { status: 204 };
}

function list(date = null, status = null) {
    return db.prepare(`
        SELECT * FROM reservations
        WHERE (? IS NULL OR substr(date_time, 1, 10) = ?)
          AND (? IS NULL OR status = ?)
        ORDER BY date_time, id
    `).all(date, date, status, status);
}

function availability(start, end) {
    const day = start.slice(0, 11);
    const busy = busyAt.all(day + '00:00', day + end, start.slice(11));
    const plan = tables.map(table => {
        const bookings = busy.filter(booking => booking.table_number === table.number);
        if (!bookings.length) return { ...table, status: 'free', bookings };
        const row = bookings.find(booking => booking.status === 'confirmed') || bookings[0];
        return { ...table, status: row.status, reservation_id: row.id, party_size: row.party_size, bookings };
    });
    return { busy: plan.filter(table => table.status !== 'free').length, total: tables.length, tables: plan };
}

// При изменении записи не учитываем её саму.
function chooseTable(booking, previous) {
    const plan = availability(booking.date_time, booking.end_time);
    const free = plan.tables.filter(table =>
        table.bookings.every(row => row.id === previous?.id)
    );
    if (booking.table_number) {
        return free.find(table => table.number === booking.table_number);
    }
    return free.find(table => table.number === previous?.table_number) || free[0];
}

function save(id, booking) {
    // Пока проверяем место и записываем бронь, другая заявка не может занять столик.
    db.exec('BEGIN IMMEDIATE');
    try {
        const result = saveBooking(id, booking);
        db.exec('COMMIT');
        return result;
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
}

function saveBooking(id, booking) {
    const previous = id ? byId.get(id) : null;
    if (id && !previous) return { status: 404, body: { error: 'Бронь не найдена' } };

    const status = booking.status || previous?.status || 'pending';
    if (previous?.status === 'cancelled' || (previous?.status === 'confirmed' && status === 'pending')) {
        return { status: 409, body: { error: 'Недопустимое изменение статуса брони' } };
    }

    let number = booking.table_number || previous?.table_number;
    if (status !== 'cancelled') {
        const table = chooseTable(booking, previous);
        if (!table) return { status: 409, body: { error: 'На выбранное время нет подходящего свободного столика.' } };
        number = table.number;
    }

    const values = [booking.name.trim(), booking.party_size, booking.date_time, booking.end_time, status, number];
    if (id) {
        update.run(...values, id);
        return { status: 200, body: byId.get(id) };
    }
    const result = insert.run(...values);
    return { status: 201, body: byId.get(result.lastInsertRowid) };
}

module.exports = { tables, list, availability, save, changeStatus, deleteReservation };
