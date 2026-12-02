// The phone applies a change at once, before the server confirms it, so the two must agree
// on what set / merge / update / delete do. These cases mirror tests/SharedLists.Tests/ApiTests.cs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { _internal, removeField, doc, collection } from '../scripts/data-store.js';

const { applyOp } = _internal;

test('set replaces and drops delete markers', () => {
  assert.deepEqual(applyOp({ a: 1 }, { op: 'set', data: { b: 2, c: removeField() } }), { b: 2 });
});

test('merge goes deep into maps and replaces everything else', () => {
  const cur = { qty: 1, meta: { a: 1, b: 2 }, tags: [1, 2] };
  assert.deepEqual(applyOp(cur, { op: 'merge', data: { qty: 2, meta: { b: 3, c: 4 }, tags: [3] } }),
    { qty: 2, meta: { a: 1, b: 3, c: 4 }, tags: [3] });
  assert.deepEqual(cur.meta, { a: 1, b: 2 }, 'the original is not changed');
});

test('merge removes fields marked with removeField, at any depth', () => {
  const cur = { members: { u1: 'A', u2: 'B' }, family: { x: 1 } };
  assert.deepEqual(applyOp(cur, { op: 'merge', data: { members: { u1: removeField() }, family: removeField() } }), { members: { u2: 'B' } });
});

test('merge into nothing creates the document', () => {
  assert.deepEqual(applyOp(null, { op: 'merge', data: { a: { b: 1 } } }), { a: { b: 1 } });
});

test('update replaces whole top-level fields and needs an existing document', () => {
  assert.deepEqual(applyOp({ name: 'Milk', meta: { a: 1 } }, { op: 'update', data: { meta: { z: 1 } } }), { name: 'Milk', meta: { z: 1 } });
  assert.equal(applyOp(null, { op: 'update', data: { a: 1 } }), null);
});

test('delete removes the document', () => {
  assert.equal(applyOp({ a: 1 }, { op: 'delete' }), null);
});

test('doc() gives new documents a 20 character id, like before', () => {
  const r = doc(collection('ulists/u1/items'));
  assert.match(r.id, /^[A-Za-z0-9]{20}$/);
  assert.equal(r.path, 'ulists/u1/items/' + r.id);
  assert.equal(doc('ulists/u1/items', 'abc').path, 'ulists/u1/items/abc');
  assert.equal(doc('ulists/u1/items/abc').id, 'abc');
});
