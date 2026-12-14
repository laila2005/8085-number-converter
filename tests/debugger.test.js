// Tests for the step-by-step debugger.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  startDebug, stepDebug, finishDebug, lineAt, conversionOutcome, runConversion,
} = require('./load-web.js');

test('a new session stops before the first instruction (line 18, 8000H)', () => {
  const session = startDebug(0x00, 0xFF);
  assert.equal(session.cpu.PC, 0x8000);
  assert.equal(lineAt(session.program, session.cpu.PC), 18);
  assert.equal(session.cpu.instructionCount, 0);
});

test('each step reports which registers changed', () => {
  const session = startDebug(0x00, 0xFF);
  stepDebug(session);                       // LXI SP,8FFFH
  assert.deepEqual(session.changed, ['SP']);
  stepDebug(session);                       // LDA 8200H (A stays 00)
  assert.deepEqual(session.changed, []);
  assert.equal(session.cpu.PC, 0x8006);
});

test('stepping into HEXBCD reaches line 53', () => {
  const session = startDebug(0x00, 0xFF);
  for (let i = 0; i < 5; i++) stepDebug(session); // LXI, LDA, CPI, JNZ, CALL
  assert.equal(lineAt(session.program, session.cpu.PC), 53);
});

test('stepping to HLT gives the same result as a normal run', () => {
  for (const [code, input] of [[0x00, 0xFF], [0x01, 0x99], [0x02, 0x3A], [0x03, 0x42], [0x03, 0x47]]) {
    const session = startDebug(code, input);
    while (!session.cpu.halted) stepDebug(session);
    const stepped = conversionOutcome(session.cpu, code, input);
    const normal = runConversion(code, input);
    assert.deepEqual(stepped.result, normal.result);
    assert.equal(stepped.instructions, normal.instructions);
    assert.equal(stepped.tStates, normal.tStates);
  }
});

test('finishDebug runs the rest of the program', () => {
  const session = startDebug(0x00, 0xFF);
  stepDebug(session);
  finishDebug(session);
  assert.equal(session.cpu.halted, true);
  assert.deepEqual(conversionOutcome(session.cpu, 0x00, 0xFF).result, [0x02, 0x55]);
});

test('lineAt returns null for an address with no instruction', () => {
  const session = startDebug(0x00, 0xFF);
  assert.equal(lineAt(session.program, 0x9000), null);
});
