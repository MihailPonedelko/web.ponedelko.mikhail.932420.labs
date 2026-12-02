var fs = require('node:fs');
var path = require('node:path');
var DatabaseSync = require('node:sqlite').DatabaseSync;

var databasePath = process.env.DB_PATH || path.join(__dirname, 'data', 'employees.sqlite');
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
var database = new DatabaseSync(databasePath);

database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS departments (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS employees (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
        department_id INTEGER NOT NULL REFERENCES departments(id),
        salary REAL NOT NULL CHECK (salary >= 0)
    );
`);

var departmentInsert = database.prepare('INSERT OR IGNORE INTO departments (id, name) VALUES (?, ?)');
departmentInsert.run(1, 'Разработка');
departmentInsert.run(2, 'Аналитика');
departmentInsert.run(4, 'Исследования');

function getDepartment(id) {
    return database.prepare('SELECT id, name FROM departments WHERE id = ?').get(id);
}

function getEmployees(departmentId) {
    if (departmentId === undefined) {
        return database.prepare('SELECT id, full_name, department_id, salary FROM employees ORDER BY salary DESC, id ASC').all();
    }
    return database.prepare('SELECT id, full_name, department_id, salary FROM employees WHERE department_id = ? ORDER BY salary DESC, id ASC').all(departmentId);
}

function getEmployee(id) {
    return database.prepare('SELECT id, full_name, department_id, salary FROM employees WHERE id = ?').get(id);
}

function createEmployee(employee) {
    var result = database.prepare('INSERT INTO employees (full_name, department_id, salary) VALUES (?, ?, ?)')
        .run(employee.full_name, employee.department_id, employee.salary);
    return getEmployee(Number(result.lastInsertRowid));
}

function updateEmployee(id, employee) {
    var result = database.prepare('UPDATE employees SET full_name = ?, department_id = ?, salary = ? WHERE id = ?')
        .run(employee.full_name, employee.department_id, employee.salary, id);
    if (result.changes === 0) {
        return null;
    }
    return getEmployee(id);
}

function deleteEmployee(id) {
    return database.prepare('DELETE FROM employees WHERE id = ?').run(id).changes > 0;
}

module.exports = {
    getDepartment: getDepartment,
    getEmployees: getEmployees,
    createEmployee: createEmployee,
    updateEmployee: updateEmployee,
    deleteEmployee: deleteEmployee
};
