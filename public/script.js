const byId = id => document.getElementById(id);
const form = byId('booking');
const dialog = byId('confirmation');
const tableSelect = byId('table-number');
const startHour = byId('hour');
const endHour = byId('end-hour');
const statuses = { pending: 'Ожидает', confirmed: 'Подтверждена', cancelled: 'Отменена' };
const tableStates = { free: 'Свободен', pending: 'Ожидает', confirmed: 'Занят', partial: 'Частично' };
const day = byId('day');
let editing = null;
let selected = 0;
let listRequest = 0;
let occupancyRequest = 0;

for (const [value, label] of Object.entries(statuses)) {
    byId('filter-status').add(new Option(label, value));
}
function clockText(minutes) {
    return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

function minutesOf(time) {
    const [hour, minute] = time.split(':').map(Number);
    return hour * 60 + minute;
}

for (let minutes = 0; minutes <= 24 * 60; minutes += 30) {
    const time = clockText(minutes);
    if (time !== '24:00') startHour.add(new Option(time, time));
    if (time !== '00:00') endHour.add(new Option(time, time));
}

// В Томске UTC+7. Даты одинакового формата можно сравнивать как строки.
function setTimeOptions(end) {
    const now = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 16);
    day.min = now.slice(0, 10);
    for (const option of startHour.options) {
        option.hidden = option.disabled = !day.value || day.value + 'T' + option.value <= now;
    }
    if (!startHour.value || selectedTime() <= now) {
        startHour.selectedIndex = Array.from(startHour.options).findIndex(option => !option.disabled);
    }
    startHour.disabled = endHour.disabled = !startHour.value;
    if (!startHour.value) {
        endHour.selectedIndex = -1;
        return;
    }
    for (const option of endHour.options) {
        option.hidden = option.disabled = option.value <= startHour.value;
    }
    // По умолчанию визит длится час, максимум до полуночи.
    endHour.value = end > startHour.value ? end : clockText(Math.min(minutesOf(startHour.value) + 60, 1440));
}

async function api(path, options) {
    let response;
    try {
        response = await fetch('/api/' + path, options);
    } catch {
        throw new Error('Не удалось связаться с сервером. Проверьте подключение.');
    }
    if (response.status === 204) return;
    const data = await response.json();
    if (!response.ok) {
        const error = new Error(data.error || 'Не удалось выполнить запрос');
        error.status = response.status;
        throw error;
    }
    return data;
}

function describeTime(time, end) {
    const [date, hour] = time.split('T');
    return date.split('-').reverse().join('.') + ', ' + hour + '–' + end;
}

function selectedTime() {
    return day.value ? day.value + 'T' + startHour.value : '';
}

function showMessage(text, isError, target = 'message') {
    const message = byId(target);
    byId(target === 'message' ? 'list-notice' : 'message').textContent = '';
    message.textContent = text;
    message.classList.toggle('error', isError);
}

// Сервер отдаёт брони до конца дня по порядку. Так можно найти и следующее свободное время.
function tableForVisit(table) {
    const start = minutesOf(startHour.value);
    const end = minutesOf(endHour.value);
    const duration = end - start;
    let next = start;
    let occupied = 0;
    let status = 'free';
    const lines = ['Столик № ' + table.number + ' · ' + table.place];

    for (const row of table.bookings) {
        if (row.id === editing) continue;
        const from = minutesOf(row.date_time.slice(11));
        const to = minutesOf(row.end_time);
        // Если визит не помещается до брони, пробуем начать после неё.
        if (from < next + duration && to > next) next = to;
        if (from >= end) continue;

        const left = Math.max(start, from);
        const right = Math.min(end, to);
        occupied += right - left;
        if (status !== 'confirmed') status = row.status;
        lines.push(statuses[row.status] + ' ' + clockText(from) + '–' + clockText(to) +
            ' · Гостей: ' + row.party_size + ' · Пересечение ' + clockText(left) + '–' + clockText(right));
    }
    if (occupied > 0) lines[0] += ' · Занят ' + occupied + ' из ' + duration + ' мин.';
    if (occupied === 0) lines.push('Свободен · До 6 гостей');
    if (occupied > 0 && occupied < duration) status = 'partial';
    return { number: table.number, place: table.place, status, lines, next, duration };
}

function offerTable(number, from, to) {
    const label = 'Столик № ' + number + ' в ' + from + '–' + to;
    byId('alternatives').append(rowButton(label, () => {
        startHour.value = from;
        setTimeOptions(to);
        loadOccupancy(number);
    }));
}

function chooseTable(tables, table) {
    selected = table.number;
    const free = table.status === 'free';
    tableSelect.value = free ? selected : '';
    byId('save').disabled = !free;
    byId('table-details').textContent = table.lines.join('\n');
    for (const button of document.querySelectorAll('.floor-table')) {
        button.setAttribute('aria-pressed', button.id === 'table-' + selected);
    }

    byId('alternatives').replaceChildren();
    if (free) return;
    const other = tables.find(item => item.status === 'free');
    if (other) offerTable(other.number, startHour.value, endHour.value);
    if (table.next + table.duration <= 1440) {
        offerTable(selected, clockText(table.next), clockText(table.next + table.duration));
    }
}

function drawPlan(tables, preferred) {
    const free = tables.filter(table => table.status === 'free');
    byId('occupancy').textContent = 'Свободно на весь период: ' + free.length + ' из ' + tables.length;
    tableSelect.disabled = !free.length;
    const prompt = new Option(free.length ? 'Выберите столик' : 'Нет свободных мест', '');
    prompt.disabled = true;
    tableSelect.replaceChildren(prompt);

    for (const table of tables) {
        const button = byId('table-' + table.number);
        button.disabled = false;
        button.className = 'floor-table ' + table.status;
        button.querySelector('.table-state').textContent = tableStates[table.status];
        button.querySelector('.tip').textContent = table.lines.slice(0, 2).join('\n');
        button.setAttribute('aria-label', table.lines.join('. '));
        button.onclick = () => chooseTable(tables, table);
        if (table.status === 'free') tableSelect.add(new Option('№ ' + table.number + ' · ' + table.place, table.number));
    }
    tableSelect.onchange = () => chooseTable(tables, tables.find(t => t.number === Number(tableSelect.value)));
    const wanted = tables.find(table => table.number === preferred);
    chooseTable(tables, wanted || free[0] || tables[0]);
}

async function loadOccupancy(preferred = selected) {
    const request = ++occupancyRequest;
    const output = byId('occupancy');
    byId('alternatives').replaceChildren();
    byId('table-details').textContent = '';
    tableSelect.replaceChildren();
    tableSelect.disabled = true;
    byId('save').disabled = true;
    for (const button of document.querySelectorAll('.floor-table')) {
        button.disabled = true;
        button.className = 'floor-table';
        button.removeAttribute('aria-pressed');
        button.removeAttribute('aria-label');
        button.querySelector('.table-state').textContent = '—';
        button.querySelector('.tip').textContent = '';
    }
    if (!startHour.value) {
        output.textContent = 'Выберите дату с доступным временем.';
        byId('form-slot').textContent = '';
        return;
    }
    byId('form-slot').textContent = describeTime(selectedTime(), endHour.value);
    output.textContent = 'Проверяем занятость…';
    try {
        const data = await api('availability?date_time=' + selectedTime() + '&end_time=24:00');
        // Игнорируем старый ответ, если пользователь уже поменял время.
        if (request === occupancyRequest) drawPlan(data.tables.map(tableForVisit), preferred);
    } catch (error) {
        if (request === occupancyRequest) output.textContent = error.message;
    }
}

function resetForm(time, end) {
    form.reset();
    editing = null;
    const nextSlot = new Date(Date.now() + 7 * 3600000);
    nextSlot.setUTCMinutes(nextSlot.getUTCMinutes() < 30 ? 30 : 60, 0, 0);
    const slot = time || nextSlot.toISOString().slice(0, 16);
    [day.value, startHour.value] = slot.split('T');
    setTimeOptions(end);
    byId('form-title').textContent = 'Новая бронь';
    byId('save').textContent = 'Добавить бронь';
    byId('stop-edit').hidden = true;
    loadOccupancy(0);
}

function edit(row) {
    editing = row.id;
    byId('guest').value = row.name;
    byId('party').value = row.party_size;
    [day.value, startHour.value] = row.date_time.split('T');
    setTimeOptions(row.end_time);
    byId('form-title').textContent = 'Редактирование брони № ' + row.id;
    byId('save').textContent = 'Сохранить изменения';
    byId('stop-edit').hidden = false;
    byId('guest').focus();
    showMessage(startHour.value !== row.date_time.slice(11) ? 'Прежнее время брони уже прошло. Проверьте дату и время переноса.' : '', false);
    loadOccupancy(row.table_number);
}

function rowButton(label, onClick, secondary = true) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (secondary) button.className = 'secondary';
    button.onclick = onClick;
    return button;
}

function bookingSummary(row) {
    return row.name + ' · Столик № ' + row.table_number + ' · ' +
        describeTime(row.date_time, row.end_time) + ' · Гостей: ' + row.party_size;
}

function renderRow(row) {
    const item = byId('row').content.firstElementChild.cloneNode(true);
    item.querySelector('strong').textContent = row.name;
    item.querySelector('p').textContent = describeTime(row.date_time, row.end_time) +
        ' · Столик № ' + row.table_number + ' · Гостей: ' + row.party_size;
    const badge = item.querySelector('.badge');
    badge.classList.add(row.status);
    badge.textContent = statuses[row.status];

    const actions = item.querySelector('.actions');
    if (row.status === 'pending') {
        actions.append(rowButton('Подтвердить', () => ask('Подтвердить бронь', row, 'PATCH', row.id, 'confirmed'), false));
    }
    if (row.status === 'cancelled') {
        actions.append(rowButton('Удалить', () => ask('Удалить запись', row, 'DELETE', row.id)));
    } else {
        actions.append(rowButton('Изменить', () => edit(row)));
        actions.append(rowButton('Отменить бронь', () => ask('Отменить бронь', row, 'PATCH', row.id, 'cancelled')));
    }
    return item;
}

async function loadList() {
    const request = ++listRequest;
    const query = new URLSearchParams();
    if (byId('filter-date').value) query.set('date', byId('filter-date').value);
    if (byId('filter-status').value) query.set('status', byId('filter-status').value);
    try {
        const rows = await api('reservations?' + query);
        if (request !== listRequest) return;
        byId('list').replaceChildren(...rows.map(renderRow));
        byId('list-count').textContent = rows.length ? 'Записей: ' + rows.length : '';
        byId('list-message').textContent = rows.length ? '' : (query.size ? 'По этим фильтрам бронирований нет.' : 'Пока нет бронирований.');
    } catch (error) {
        if (request !== listRequest) return;
        byId('list').replaceChildren();
        byId('list-count').textContent = '';
        byId('list-message').textContent = error.message;
    }
}

function timeHasExpired(time) {
    if (Date.parse(time + ':00+07:00') > Date.now()) return false;
    setTimeOptions(endHour.value);
    loadOccupancy();
    showMessage('Начало интервала уже прошло. Проверьте обновлённый выбор даты и времени.', true);
    return true;
}

form.onsubmit = event => {
    event.preventDefault();
    if (tableSelect.disabled || !tableSelect.value) return;
    const data = {
        name: byId('guest').value.trim(),
        party_size: Number(byId('party').value),
        date_time: selectedTime(),
        end_time: endHour.value,
        table_number: Number(tableSelect.value)
    };
    if (timeHasExpired(data.date_time)) return;
    if (editing) ask('Сохранить изменения', data, 'PUT', editing);
    else ask('Добавить бронь', data, 'POST');
};

// Запрос отправляем только после подтверждения в окне.
function ask(title, row, method, id, status) {
    byId('dialog-title').textContent = title + '?';
    byId('summary').textContent = bookingSummary(row);
    byId('dialog-error').textContent = '';
    const confirm = byId('confirm');
    confirm.textContent = method === 'POST' || method === 'PUT' ? 'Сохранить' : title;
    confirm.onclick = async () => {
        if ((method === 'POST' || method === 'PUT') && timeHasExpired(row.date_time)) {
            dialog.close();
            return;
        }
        confirm.disabled = byId('back').disabled = true;
        try {
            await save(row, method, id, status);
            dialog.close();
        } catch (error) {
            byId('dialog-error').textContent = error.message;
        } finally {
            confirm.disabled = byId('back').disabled = false;
        }
    };
    dialog.showModal();
}

async function save(row, method, id, status) {
    let path = 'reservations';
    if (id) path += '/' + id;
    if (method === 'PATCH') path += '/status';
    const options = { method };
    if (method !== 'DELETE') {
        options.headers = { 'Content-Type': 'application/json' };
        options.body = JSON.stringify(status ? { status } : row);
    }

    const fromForm = method === 'POST' || method === 'PUT';
    const notice = fromForm ? 'message' : 'list-notice';
    try {
        await api(path, options);
        showMessage('Изменения сохранены.', false, notice);
        if (fromForm || (editing === id && status === 'cancelled')) resetForm(selectedTime(), endHour.value);
        else loadOccupancy();
    } catch (error) {
        if (error.status !== 409 && error.status !== 404) throw error;
        showMessage(error.message, true, notice);
        loadOccupancy();
    }
    loadList();
}

dialog.oncancel = event => { if (byId('confirm').disabled) event.preventDefault(); };
byId('back').onclick = () => dialog.close();
byId('stop-edit').onclick = () => resetForm(selectedTime(), endHour.value);
function refreshTimes() {
    setTimeOptions(endHour.value);
    loadOccupancy();
}
day.onchange = refreshTimes;
startHour.onchange = refreshTimes;
endHour.onchange = refreshTimes;
startHour.onfocus = () => {
    const previous = startHour.value;
    setTimeOptions(endHour.value);
    if (startHour.value !== previous) loadOccupancy();
};
byId('filter-date').onchange = loadList;
byId('filter-status').onchange = loadList;
byId('clear').onclick = () => {
    byId('filter-date').value = '';
    byId('filter-status').value = '';
    loadList();
};
resetForm();
loadList();
