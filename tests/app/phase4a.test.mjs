import assert from 'node:assert/strict';
import { test } from 'node:test';
import { excerpt, originalWindow, readableText } from '../../app/presentation.mjs';

test('APP-4A01 bounded original window follows exact repeated occurrence near maximum capture', () => {
  const text = 'a\u00a0b '.repeat(524288);
  const index = text.length - 15;
  const window = originalWindow(text,{start:index,end:index+1});
  assert.equal(window.end - window.start,4096);
  assert.equal(window.end,text.length);
  assert.equal(text.slice(index,index+1),'\u00a0');
});

test('APP-4A02 range refuses split scalar, CRLF and unauthorized bound', () => {
  const text = 'x\r\n😀a\u00a0b';
  assert.equal(originalWindow(text,{start:2,end:3}),null);
  assert.equal(originalWindow(text,{start:4,end:5}),null);
  assert.equal(originalWindow(text,{start:6,end:7},160,6),null);
  assert.deepEqual(originalWindow(text,{start:6,end:7},4),{start:5,end:8});
});

test('APP-4A03 window and first excerpt avoid splitting layout pairs and escape controls as text', () => {
  assert.equal(excerpt('q'.repeat(4095)+'\r\nb').end,4095);
  assert.deepEqual(originalWindow('x\r\na bc',{start:3,end:4},4),{start:3,end:6});
  assert.equal(readableText('<\u202e\u00a0>'),'<[\\u202e]\u00a0>');
});
