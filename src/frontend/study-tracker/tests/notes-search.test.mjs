import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSearchText, searchNotes } from "../app/routes/notes/notesSearch.ts";

const file = (id, name) => ({ id, name, text: "", file_type: "note" });
const calculus = { id: 3, name: "Cálculo", files: [file(10, "Resumo limites")], sub_archives: [] };
const semester = { id: 2, name: "1.º Semestre", files: [], sub_archives: [calculus] };
const year = { id: 1, name: "2026/2027", files: [], sub_archives: [semester] };
const rootFiles = [file(20, "Resumo geral")];

test("search ignores case and accents", () => {
  assert.equal(normalizeSearchText("  CÁLCULO "), "calculo");
});

test("search finds nested UC folders with their full path", () => {
  const { archives } = searchNotes([year], rootFiles, "calculo");
  assert.deepEqual(archives.map(({ archive, path }) => [archive.id, path.map(item => item.id)]), [[3, [1, 2, 3]]]);
});

test("search includes root files and files inside nested folders", () => {
  const { files } = searchNotes([year], rootFiles, "resumo");
  assert.deepEqual(files.map(({ file, path }) => [file.id, path.map(item => item.id)]), [[20, []], [10, [1, 2, 3]]]);
});

test("empty search returns nothing", () => {
  assert.deepEqual(searchNotes([year], rootFiles, "   "), { archives: [], files: [] });
});
