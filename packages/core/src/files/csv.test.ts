import { expect, it } from "vitest";
import { buildCsv, safeFilename, ValidationError } from "../index.js";

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

it("quotes commas, quotes and line breaks with CRLF record endings", () => {
  const bytes = buildCsv(["A,A", 'B"B', "C\rC", "D\nD"], [["a,a", 'b"b', "c\rc", "d\nd"]]);
  expect(decode(bytes)).toBe('"A,A","B""B","C\rC","D\nD"\r\n"a,a","b""b","c\rc","d\nd"\r\n');
});

it.each([
  ["=x", "'=x"],
  ["+x", "'+x"],
  ["-x", "'-x"],
  ["@x", "'@x"],
  ["\tx", "'\tx"],
  ["\rx", `"'\rx"`],
])("neutralizes formula prefix in headers and cells (%j)", (input, escaped) => {
  expect(decode(buildCsv([input], [[input]]))).toBe(`${escaped}\r\n${escaped}\r\n`);
});

it("writes numbers and booleans as literals and null as an empty field", () => {
  expect(decode(buildCsv(["A", "B", "C", "D"], [[-12, true, false, null]]))).toBe(
    "A,B,C,D\r\n-12,true,false,\r\n",
  );
});

it("round-trips UTF-8 with a BOM", () => {
  const bytes = buildCsv(["食べ物"], [["Café ☕😀"]]);
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(decode(bytes)).toBe("食べ物\r\nCafé ☕😀\r\n");
});

it("enforces column, row and cell limits", () => {
  const columns = Array.from({ length: 50 }, () => "column");
  const rows = Array.from({ length: 1000 }, () => columns);
  expect(buildCsv(columns, rows).byteLength).toBeGreaterThan(0);
  expect(() => buildCsv([], [])).toThrow(ValidationError);
  expect(() => buildCsv([...columns, "extra"], [])).toThrow(ValidationError);
  expect(() => buildCsv(columns, [...rows, columns])).toThrow(ValidationError);
  expect(() => buildCsv(["x".repeat(10_000)], [["x".repeat(10_000)]])).not.toThrow();
  expect(() => buildCsv(["x".repeat(10_001)], [])).toThrow(ValidationError);
  expect(() => buildCsv(["A"], [["x".repeat(10_001)]])).toThrow(ValidationError);
});

it("enforces the byte limit including the BOM, line endings and multibyte cells", () => {
  const rows = Array.from({ length: 104 }, () => ["x".repeat(10_000)]);
  const tail = "界".repeat(2_786) + "xx";
  expect(buildCsv(["A"], [...rows, [tail]]).byteLength).toBe(1024 * 1024);
  expect(() => buildCsv(["A"], [...rows, [`${tail}x`]])).toThrow(ValidationError);
});

it.each([{ row: [] }, { row: ["x", "y"] }])(
  "rejects a row with the wrong column count ($row)",
  ({ row }) => {
    expect(() => buildCsv(["A"], [row])).toThrow(ValidationError);
  },
);

it.each([
  ["../../..\\report\r\n.csv", "report.csv"],
  [" .café 🐈表.CSV. ", "caf- -.csv"],
  [" \t../. ", "table.csv"],
  [".csv", "table.csv"],
  ["table.csv .CSV", "table.csv"],
  [`${"x".repeat(72)}.csv extra`, `${"x".repeat(72)}.csv`],
  [`${"x".repeat(100)}.csv`, `${"x".repeat(76)}.csv`],
])("makes a safe filename from %j", (name, expected) => {
  expect(safeFilename(name)).toBe(expected);
});
