// Tests for the page's logic that does not need a browser:
// reading the input box and describing results.

const test = require('node:test');
const assert = require('node:assert/strict');
const { readInput, describeResult, runConversion } = require('./load-web.js');

test('hex input accepts FF, ff, FFH and 0FFH', () => {
  for (const text of ['FF', 'ff', 'FFH', '0FFH', ' ff ']) {
    assert.deepEqual(readInput(0x00, text), { ok: true, value: 0xFF }, text);
  }
  assert.equal(readInput(0x00, '7').value, 0x07);
});

test('hex input rejects bad text with a message', () => {
  for (const text of ['', 'G1', '1FF', 'FF FF', '12.5']) {
    const r = readInput(0x00, text);
    assert.equal(r.ok, false, text);
    assert.ok(r.message.length > 0);
  }
});

test('BCD input warns (but still runs) when a digit is above 9', () => {
  assert.deepEqual(readInput(0x01, '99'), { ok: true, value: 0x99 });
  const r = readInput(0x01, '9A');
  assert.equal(r.ok, true);
  assert.equal(r.value, 0x9A);
  assert.match(r.warning, /not valid BCD/);
});

test('ASCII input takes one character or a code with H', () => {
  assert.equal(readInput(0x03, 'B').value, 0x42);
  assert.equal(readInput(0x03, '42H').value, 0x42);
  assert.match(readInput(0x03, 'B').note, /'B' = 42H/);
  assert.equal(readInput(0x03, 'G').ok, true);
  assert.match(readInput(0x03, 'G').warning, /not 0-9 or A-F/);
  assert.match(readInput(0x03, 'a').warning, /not 0-9 or A-F/);
  assert.equal(readInput(0x03, 'BB').ok, false);
});

// Describe the real program's output for an input.
const describe = (code, input) => describeResult(code, input, runConversion(code, input).result);

test('descriptions explain each assignment test', () => {
  assert.match(describe(0x00, 0xFF).detail, /255 = 2 hundreds \+ 5 tens \+ 5 units/);
  assert.match(describe(0x01, 0x99).summary, /BCD 99 = 99 decimal {2}→ {2}63H/);
  assert.match(describe(0x02, 0x3A).summary, /'3' 'A'/);
  assert.match(describe(0x02, 0x3A).detail, /A \+ 30H \+ 07H = 41H/);
  assert.match(describe(0x03, 0x42).detail, /letter A-F, so subtract 37H/);
});

test('descriptions explain errors', () => {
  assert.match(describe(0x01, 0x9A).detail, /the low digit A is above 9/);
  assert.match(describe(0x01, 0xAB).detail, /the high digit A and the low digit B are above 9/);
  assert.match(describe(0x03, 0x47).summary, /'G' is rejected/);
  assert.match(describe(0x05, 0x00).summary, /Unknown code byte 05H/);
});
