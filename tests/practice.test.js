// Tests for kit practice mode.

const test = require('node:test');
const assert = require('node:assert/strict');
const { newPractice, practiceKey, practiceProgress, getProgram } = require('./load-web.js');

// Press several keys, e.g. press(p, 'ADDR 8 0 0 0 DATA 3 1 INC').
const press = (p, keys) => keys.split(' ').forEach(key => practiceKey(p, key));

test('the program has 217 bytes to key in, starting at 8000H', () => {
  const p = newPractice(getProgram());
  assert.equal(practiceProgress(p).total, 217);
  assert.equal(p.address, 0x8000);
});

test('ADDR, address, DATA, byte, INC stores a correct byte and moves on', () => {
  const p = newPractice(getProgram());
  press(p, 'ADDR 8 0 0 0 DATA 3 1 INC');
  assert.equal(p.message.kind, 'good');
  assert.equal(p.address, 0x8001);
  assert.equal(practiceProgress(p).correct, 1);
});

test('a typo is caught with the address and the expected byte', () => {
  const p = newPractice(getProgram());
  press(p, 'ADDR 8 0 0 0 DATA 3 2 INC');
  assert.equal(p.message.kind, 'error');
  assert.equal(p.message.text, '8000H: you typed 32, expected 31');
  assert.equal(practiceProgress(p).correct, 0);
});

test('keying in the whole listing gives 217 / 217', () => {
  const program = getProgram();
  const p = newPractice(program);
  press(p, 'ADDR 8 0 0 0 DATA');
  for (const entry of program.listing) {
    for (const byte of entry.bytes) {
      const [hi, lo] = byte.toString(16).toUpperCase().padStart(2, '0');
      press(p, `${hi} ${lo} INC`);
    }
  }
  assert.deepEqual(practiceProgress(p), { correct: 217, total: 217 });
});

test('DEC goes back so a wrong byte can be fixed', () => {
  const p = newPractice(getProgram());
  press(p, 'ADDR 8 0 0 0 DATA 3 2 INC DEC 3 1 INC');
  assert.equal(p.message.kind, 'good');
  assert.equal(practiceProgress(p).correct, 1);
});

test('an address outside the program gives a warning', () => {
  const p = newPractice(getProgram());
  press(p, 'ADDR 9 0 0 0 DATA 1 2 INC');
  assert.equal(p.message.kind, 'warning');
});

test('only the last 4 address digits and last 2 data digits count', () => {
  const p = newPractice(getProgram());
  press(p, 'ADDR 1 8 0 0 0 DATA 7 3 1 INC');
  assert.equal(p.message.kind, 'good');
});
