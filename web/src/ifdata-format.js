// Formato publicado do IFData: uma lista por coluna. Nos campos de texto, que se repetem em
// sequência, cada item é [valor, repetições]. O gerador fica em scripts/build_pages_data.py.
const repeated = new Set(["code", "name", "kind", "caveat"]);

export function unpackIfdata(payload) {
  const { columns, count, values } = payload;
  if (payload.schema_version !== 2 || !Array.isArray(columns) || !Number.isInteger(count) || count < 1
      || values?.length !== columns.length)
    throw new Error("Dados do IFData inválidos");
  const lists = values.map((list, i) => repeated.has(columns[i])
    ? list.flatMap(([value, times]) => Array(times).fill(value)) : list);
  if (lists.some(list => list.length !== count)) throw new Error("Dados do IFData incompletos");
  return Array.from({ length: count }, (_, row) =>
    Object.fromEntries(columns.map((key, i) => [key, lists[i][row]])));
}
