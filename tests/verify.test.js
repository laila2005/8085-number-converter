// Tests for the self-test suite and the 256-input sweep.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SELF_TESTS, runSelfTests, sweep, expectedResult } = require('./load-web.js');

test('every self-test passes on the 8085 program', () => {
  for (const row of runSelfTests()) {
    assert.ok(row.pass, `${row.group}: ${row.note} gave ${row.actual}`);
  }
});

test('the hand-written self-test answers agree with the reference', () => {
  for (const t of SELF_TESTS) {
    assert.deepEqual(t.expected, expectedResult(t.code, t.input), `${t.group}: ${t.note}`);
  }
});

test('the sweep passes all 256 inputs for each routine', () => {
  for (const code of [0x00, 0x01, 0x02, 0x03]) {
    const rows = sweep(code);
    assert.equal(rows.length, 256);
    assert.equal(rows.filter(r => r.pass).length, 256, `code ${code}`);
  }
});

test('the sweep rejects exactly the invalid inputs', () => {
  const rejected = code => sweep(code).filter(r => r.rejected).length;
  assert.equal(rejected(0x00), 0);    // every byte is a valid hex number
  assert.equal(rejected(0x01), 156);  // only 100 bytes (00-99) are valid BCD
  assert.equal(rejected(0x02), 0);
  assert.equal(rejected(0x03), 240);  // only 16 characters: 0-9 and A-F
});
