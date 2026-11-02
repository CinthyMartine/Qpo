// La base usa snake_case (business_name) y la API responde camelCase (businessName).
// toCamel convierte las claves de una fila, de una lista de filas o de objetos anidados.

function toCamelKey(key) {
  return key.replace(/_([a-z0-9])/g, (_, letter) => letter.toUpperCase());
}

function toCamel(value) {
  if (Array.isArray(value)) return value.map(toCamel);
  if (value instanceof Date) return value; // las fechas se dejan tal cual
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [toCamelKey(key), toCamel(inner)])
    );
  }
  return value;
}

module.exports = { toCamel, toCamelKey };