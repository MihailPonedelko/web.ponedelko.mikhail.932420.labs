var express = require('express');
var database = require('./database');
var app = express();
var port = Number(process.env.PORT) || 3007;

app.use(express.json());

function parsePositiveId(value) {
    if (typeof value !== 'string' || value.trim() === '') {
        return null;
    }
    var id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) {
        return null;
    }
    return id;
}

function validateEmployee(employee) {
    if (!employee || typeof employee !== 'object' || Array.isArray(employee)) {
        return 'Передайте данные сотрудника';
    }
    if (typeof employee.full_name !== 'string' || employee.full_name.trim() === '') {
        return 'ФИО должно быть непустой строкой';
    }
    if (!Number.isSafeInteger(employee.department_id) || employee.department_id < 1 ||
        !database.getDepartment(employee.department_id)) {
        return 'Укажите существующий department_id';
    }
    if (typeof employee.salary !== 'number' || !Number.isFinite(employee.salary) || employee.salary < 0) {
        return 'salary должна быть неотрицательным числом';
    }
    return null;
}

function employeeFromBody(body) {
    return { full_name: body.full_name.trim(), department_id: body.department_id, salary: body.salary };
}

app.get('/api/employees', function (req, res) {
    var departmentId;
    if (req.query.department_id !== undefined) {
        departmentId = parsePositiveId(req.query.department_id);
        if (departmentId === null) {
            return res.status(400).json({ error: 'department_id должен быть положительным целым числом' });
        }
    }
    res.json(database.getEmployees(departmentId));
});

app.post('/api/employees', function (req, res) {
    var error = validateEmployee(req.body);
    if (error) {
        return res.status(400).json({ error: error });
    }
    var employee = database.createEmployee(employeeFromBody(req.body));
    res.status(201).json(employee);
});

app.put('/api/employees/:id', function (req, res) {
    var id = parsePositiveId(req.params.id);
    if (id === null) {
        return res.status(400).json({ error: 'Некорректный ID сотрудника' });
    }
    var error = validateEmployee(req.body);
    if (error) {
        return res.status(400).json({ error: error });
    }
    var employee = database.updateEmployee(id, employeeFromBody(req.body));
    if (!employee) {
        return res.status(404).json({ error: 'Сотрудник не найден' });
    }
    res.json(employee);
});

app.delete('/api/employees/:id', function (req, res) {
    var id = parsePositiveId(req.params.id);
    if (id === null) {
        return res.status(400).json({ error: 'Некорректный ID сотрудника' });
    }
    if (!database.deleteEmployee(id)) {
        return res.status(404).json({ error: 'Сотрудник не найден' });
    }
    res.status(204).end();
});

app.use(function (req, res) {
    res.status(404).json({ error: 'Маршрут не найден' });
});

app.use(function (error, req, res, next) {
    if (error instanceof SyntaxError && error.status === 400) {
        return res.status(400).json({ error: 'Некорректный JSON' });
    }
    if (error instanceof URIError) {
        return res.status(400).json({ error: 'Некорректный адрес запроса' });
    }
    console.error(error.message);
    res.status(500).json({ error: 'Ошибка сервера' });
});

app.listen(port, '127.0.0.1', function () {
    console.log('Сервер лабораторной 7: http://localhost:' + port);
}).on('error', function (error) {
    console.error('Не удалось запустить сервер:', error.message);
    process.exitCode = 1;
});
