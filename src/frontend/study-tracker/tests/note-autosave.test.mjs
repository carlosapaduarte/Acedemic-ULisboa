import test from "node:test";
import assert from "node:assert/strict";
import { createNoteAutosave } from "../app/routes/notes/noteAutosave.ts";

const html = "<h1>Lecture</h1><p><strong>Bold</strong> and <em>italic</em></p><ul><li>First item</li></ul>";

test("formatted HTML is saved verbatim and restored by a fresh editor without local storage", async () => {
  let serverContent = "";
  const statuses = [];
  const editor = createNoteAutosave(serverContent, async content => { serverContent = content; }, status => statuses.push(status));
  editor.edit(html);
  assert.equal(editor.hasUnsavedChanges(), true);
  await editor.flush();
  assert.equal(serverContent, html);
  assert.equal(statuses.at(-1), "saved");
  const fresh = createNoteAutosave(serverContent, async () => assert.fail("Opening must not save"), () => {});
  assert.equal(fresh.hasUnsavedChanges(), false);
  await fresh.flush();
});

test("autosave writes after 1.5 seconds without explicit save", async () => {
  const writes = [];
  const editor = createNoteAutosave("", async content => writes.push(content), () => {});
  editor.edit(html);
  assert.deepEqual(writes, []);
  await new Promise(resolve => setTimeout(resolve, 1600));
  assert.deepEqual(writes, [html]);
  assert.equal(editor.hasUnsavedChanges(), false);
});

test("rapid edits save only the latest snapshot", async () => {
  const writes = [];
  const editor = createNoteAutosave("", async content => writes.push(content), () => {});
  editor.edit("<p>First</p>");
  editor.edit(html);
  await editor.flush();
  assert.deepEqual(writes, [html]);
});

test("edits during a request are serialized and saved before close finishes", async () => {
  const writes = [];
  const statuses = [];
  let completeFirst;
  const editor = createNoteAutosave("", content => {
    writes.push(content);
    return writes.length === 1 ? new Promise(resolve => { completeFirst = resolve; }) : Promise.resolve();
  }, status => statuses.push(status));
  editor.edit("<p>First</p>");
  const closing = editor.flush();
  await new Promise(resolve => setImmediate(resolve));
  editor.edit(html);
  assert.equal(writes.length, 1);
  completeFirst();
  await closing;
  assert.deepEqual(writes, ["<p>First</p>", html]);
  assert.equal(statuses.at(-1), "saved");
});

test("failed save does not report saved and can be retried", async () => {
  let offline = true;
  let serverContent = "";
  const statuses = [];
  const editor = createNoteAutosave("", async content => {
    if (offline) throw new Error("offline");
    serverContent = content;
  }, status => statuses.push(status));
  editor.edit(html);
  await assert.rejects(editor.flush(), /offline/);
  assert.equal(statuses.at(-1), "error");
  assert.equal(editor.hasUnsavedChanges(), true);
  offline = false;
  await editor.flush();
  assert.equal(serverContent, html);
  assert.equal(statuses.at(-1), "saved");
});

test("clearing a note persists empty content", async () => {
  let serverContent = html;
  const editor = createNoteAutosave(html, async content => { serverContent = content; }, () => {});
  editor.edit("");
  await editor.flush();
  assert.equal(serverContent, "");
});

test("reverting to original while saving remains unsaved until the revert is persisted", async () => {
  let complete;
  const writes = [];
  const editor = createNoteAutosave("original", content => {
    writes.push(content);
    return writes.length === 1 ? new Promise(resolve => { complete = resolve; }) : Promise.resolve();
  }, () => {});
  editor.edit(html);
  const saving = editor.flush();
  await new Promise(resolve => setImmediate(resolve));
  editor.edit("original");
  assert.equal(editor.hasUnsavedChanges(), true);
  complete();
  await saving;
  assert.deepEqual(writes, [html, "original"]);
  assert.equal(editor.hasUnsavedChanges(), false);
});
