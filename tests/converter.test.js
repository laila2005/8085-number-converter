// Tests for the converter program itself, run on the emulator.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runConversion, expectedResult } = require('./load-web.js');
const { build, programPath, listingPath } = require('../tools/build.js');

// Run one conversion and check the bytes at 8202H onward.
function check(code, input, expected) {
  assert.deepEqual(runConversion(code, input).result, expected);
}

test('assignment test: Hex FFH -> BCD 02H 55H', () => check(0x00, 0xFF, [0x02, 0x55]));
test('assignment test: BCD 99H -> Hex 63H', () => check(0x01, 0x99, [0x63]));
test('assignment test: Hex 3AH -> ASCII 33H 41H', () => check(0x02, 0x3A, [0x33, 0x41]));
test("stretch test: ASCII 'B' -> Hex 0BH", () => check(0x03, 0x42, [0x0B]));
test("stretch test: ASCII 'G' is rejected", () => check(0x03, 0x47, [0xFF]));

test('Hex -> BCD edge cases', () => {
  check(0x00, 0x00, [0x00, 0x00]);
  check(0x00, 0x09, [0x00, 0x09]);
  check(0x00, 0x0A, [0x00, 0x10]);
  check(0x00, 0x63, [0x00, 0x99]);
  check(0x00, 0x64, [0x01, 0x00]);
});

test('BCD -> Hex rejects digits above 9', () => {
  check(0x01, 0x00, [0x00]);
  check(0x01, 0x10, [0x0A]);
  check(0x01, 0x9A, [0xFF]);
  check(0x01, 0xA0, [0xFF]);
});

test('ASCII -> Hex accepts only 0-9 and A-F', () => {
  check(0x03, 0x30, [0x00]); // '0'
  check(0x03, 0x39, [0x09]); // '9'
  check(0x03, 0x41, [0x0A]); // 'A'
  check(0x03, 0x46, [0x0F]); // 'F'
  check(0x03, 0x2F, [0xFF]); // '/'
  check(0x03, 0x3A, [0xFF]); // ':'
  check(0x03, 0x40, [0xFF]); // '@'
  check(0x03, 0x61, [0xFF]); // 'a' (lowercase is rejected)
});

test('an unknown code byte gives FFH', () => {
  check(0x04, 0x12, [0xFF]);
  check(0xFF, 0x12, [0xFF]);
});

test('every input of every routine matches the reference (4 x 256)', () => {
  for (let code = 0; code < 4; code++) {
    for (let input = 0; input < 256; input++) {
      assert.deepEqual(runConversion(code, input).result, expectedResult(code, input),
        `code ${code}, input ${input.toString(16)}H`);
    }
  }
});

test('runConversion reports timing and the reference check', () => {
  const run = runConversion(0x00, 0xFF);
  assert.equal(run.matchesReference, true);
  assert.ok(run.tStates > 0);
  assert.ok(run.instructions > 0);
});

test('program.js and LISTING.md are up to date with converter.asm (run "npm run build")', () => {
  const { programJs, listingMd } = build();
  assert.equal(fs.readFileSync(programPath, 'utf8'), programJs);
  assert.equal(fs.readFileSync(listingPath, 'utf8'), listingMd);
});
