// =====================================================================
//  Verification
//
//  1. Self-tests: the assignment's tests plus edge cases, each with the
//     answer written out by hand, run on the real 8085 program.
//  2. Sweep: every input 00H-FFH through one routine, each result
//     compared with the JavaScript reference (reference.js).
//
//  Needs (loaded before this file): converter.js and the files it needs.
// =====================================================================

const SELF_TESTS = [
  // ---- the assignment's own tests
  { group: 'Assignment', code: 0x00, input: 0xFF, expected: [0x02, 0x55], note: 'Hex FFH → BCD' },
  { group: 'Assignment', code: 0x01, input: 0x99, expected: [0x63], note: 'BCD 99H → Hex' },
  { group: 'Assignment', code: 0x02, input: 0x3A, expected: [0x33, 0x41], note: 'Hex 3AH → ASCII' },
  { group: 'Stretch', code: 0x03, input: 0x42, expected: [0x0B], note: "'B' → Hex" },
  { group: 'Stretch', code: 0x03, input: 0x47, expected: [0xFF], note: "'G' is rejected" },

  // ---- Hex -> BCD: the edges of the hundreds and tens loops
  { group: 'Hex → BCD', code: 0x00, input: 0x00, expected: [0x00, 0x00], note: 'smallest input' },
  { group: 'Hex → BCD', code: 0x00, input: 0x09, expected: [0x00, 0x09], note: 'units only' },
  { group: 'Hex → BCD', code: 0x00, input: 0x0A, expected: [0x00, 0x10], note: 'first ten' },
  { group: 'Hex → BCD', code: 0x00, input: 0x63, expected: [0x00, 0x99], note: '99, just below 100' },
  { group: 'Hex → BCD', code: 0x00, input: 0x64, expected: [0x01, 0x00], note: 'exactly 100' },

  // ---- BCD -> Hex: valid edges and both kinds of bad digit
  { group: 'BCD → Hex', code: 0x01, input: 0x00, expected: [0x00], note: 'smallest input' },
  { group: 'BCD → Hex', code: 0x01, input: 0x10, expected: [0x0A], note: 'one ten' },
  { group: 'BCD → Hex', code: 0x01, input: 0x9A, expected: [0xFF], note: 'low digit A is not BCD' },
  { group: 'BCD → Hex', code: 0x01, input: 0xA0, expected: [0xFF], note: 'high digit A is not BCD' },

  // ---- Hex -> ASCII: digits, letters and the 9/A boundary
  { group: 'Hex → ASCII', code: 0x02, input: 0x00, expected: [0x30, 0x30], note: "'0' '0'" },
  { group: 'Hex → ASCII', code: 0x02, input: 0x9A, expected: [0x39, 0x41], note: "'9' 'A' boundary" },
  { group: 'Hex → ASCII', code: 0x02, input: 0xFF, expected: [0x46, 0x46], note: "'F' 'F'" },

  // ---- ASCII -> Hex: both ends of each valid range, and their neighbours
  { group: 'ASCII → Hex', code: 0x03, input: 0x30, expected: [0x00], note: "'0'" },
  { group: 'ASCII → Hex', code: 0x03, input: 0x39, expected: [0x09], note: "'9'" },
  { group: 'ASCII → Hex', code: 0x03, input: 0x41, expected: [0x0A], note: "'A'" },
  { group: 'ASCII → Hex', code: 0x03, input: 0x46, expected: [0x0F], note: "'F'" },
  { group: 'ASCII → Hex', code: 0x03, input: 0x2F, expected: [0xFF], note: "'/' just below '0'" },
  { group: 'ASCII → Hex', code: 0x03, input: 0x3A, expected: [0xFF], note: "':' just above '9'" },
  { group: 'ASCII → Hex', code: 0x03, input: 0x40, expected: [0xFF], note: "'@' just below 'A'" },
  { group: 'ASCII → Hex', code: 0x03, input: 0x61, expected: [0xFF], note: "'a' lowercase is rejected" },

  // ---- a code byte that is not 00H-03H
  { group: 'Bad code', code: 0x05, input: 0x12, expected: [0xFF], note: 'code 05H is rejected' },
];

// Run every self-test on the 8085 program.
function runSelfTests() {
  return SELF_TESTS.map(test => {
    const actual = runConversion(test.code, test.input).result;
    const pass = actual.length === test.expected.length && actual.every((b, i) => b === test.expected[i]);
    return { ...test, actual, pass };
  });
}

// Run all 256 inputs through one routine and compare with the reference.
function sweep(code) {
  const rows = [];
  for (let input = 0; input < 256; input++) {
    const outcome = runConversion(code, input);
    rows.push({
      input,
      actual: outcome.result,
      pass: outcome.matchesReference,
      rejected: outcome.isError, // FFH: the program said "invalid input"
    });
  }
  return rows;
}

if (typeof module !== 'undefined') {
  module.exports = { SELF_TESTS, runSelfTests, sweep };
}
