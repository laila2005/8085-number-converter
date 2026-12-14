// Tests for the 8085 assembler.

const test = require('node:test');
const assert = require('node:assert/strict');
const { assemble, CONVERTER_SOURCE } = require('./load-web.js');

// All bytes of a program, in order.
const bytesOf = source => assemble(source).listing.flatMap(item => item.bytes);

test('encodes the instructions used by the converter', () => {
  assert.deepEqual(bytesOf('LXI SP,8FFFH'), [0x31, 0xFF, 0x8F]);
  assert.deepEqual(bytesOf('LDA 8200H'), [0x3A, 0x00, 0x82]);
  assert.deepEqual(bytesOf('STA 8202H'), [0x32, 0x02, 0x82]);
  assert.deepEqual(bytesOf('CPI 0AH'), [0xFE, 0x0A]);
  assert.deepEqual(bytesOf('MVI B,00H'), [0x06, 0x00]);
  assert.deepEqual(bytesOf('MOV D,A'), [0x57]);
  assert.deepEqual(bytesOf('INR B'), [0x04]);
  assert.deepEqual(bytesOf('DCR C'), [0x0D]);
  assert.deepEqual(bytesOf('ORA D'), [0xB2]);
  assert.deepEqual(bytesOf('RLC\nRRC\nRET\nHLT'), [0x07, 0x0F, 0xC9, 0x76]);
});

test('encodes the other instruction groups', () => {
  assert.deepEqual(bytesOf('PUSH PSW\nPOP B'), [0xF5, 0xC1]);
  assert.deepEqual(bytesOf('LDAX D\nSTAX B'), [0x1A, 0x02]);
  assert.deepEqual(bytesOf('DAD SP\nINX H\nDCX D'), [0x39, 0x23, 0x1B]);
  assert.deepEqual(bytesOf('RST 1\nRST 7'), [0xCF, 0xFF]);
  assert.deepEqual(bytesOf('IN 05H\nOUT 06H'), [0xDB, 0x05, 0xD3, 0x06]);
  assert.deepEqual(bytesOf('MOV M,A\nMOV A,M'), [0x77, 0x7E]);
});

test('accepts hex, decimal, binary and character numbers', () => {
  assert.deepEqual(bytesOf("MVI A,0FFH\nMVI A,255\nMVI A,11111111B\nMVI A,'A'"),
    [0x3E, 0xFF, 0x3E, 0xFF, 0x3E, 0xFF, 0x3E, 0x41]);
});

test('labels work before and after they are defined', () => {
  const program = assemble(`
START:  JMP  NEXT
NEXT:   JMP  START`);
  assert.ok(program.ok);
  assert.equal(program.labels.START, 0x8000);
  assert.equal(program.labels.NEXT, 0x8003);
  assert.deepEqual(program.listing.flatMap(i => i.bytes), [0xC3, 0x03, 0x80, 0xC3, 0x00, 0x80]);
});

test('ORG, EQU, DB and DS', () => {
  const program = assemble(`
VALUE   EQU  12H
        ORG  9000H
        MVI  A,VALUE
TABLE:  DB   01H, 'A', "HI"
        DS   3
AFTER:  NOP`);
  assert.ok(program.ok, JSON.stringify(program.errors));
  assert.equal(program.start, 0x9000);
  assert.equal(program.labels.TABLE, 0x9002);
  assert.equal(program.labels.AFTER, 0x9009);
  assert.deepEqual(program.listing.flatMap(i => i.bytes), [0x3E, 0x12, 0x01, 0x41, 0x48, 0x49, 0x00]);
});

test('reports errors with line numbers instead of crashing', () => {
  const program = assemble(`MVI A,05H
FOO B
MOV A,Q
JMP NOWHERE
MVI A,300
CPI FF`);
  assert.equal(program.ok, false);
  const lines = program.errors.map(e => e.line);
  assert.deepEqual(lines, [2, 3, 4, 5, 6]);
  assert.match(program.errors[0].message, /Unknown instruction "FOO"/);
  assert.match(program.errors[2].message, /Label "NOWHERE" is not defined/);
  assert.match(program.errors[4].message, /need an H/);
});

test('the converter program assembles to the addresses in LISTING.md', () => {
  const program = assemble(CONVERTER_SOURCE);
  assert.ok(program.ok, JSON.stringify(program.errors));
  assert.equal(program.labels.START, 0x8000);
  assert.equal(program.labels.DONE, 0x8037);
  assert.equal(program.labels.HEXBCD, 0x8038);
  assert.equal(program.labels.BCDHEX, 0x8064);
  assert.equal(program.labels.HEXASC, 0x808E);
  assert.equal(program.labels.TOCHAR, 0x80A8);
  assert.equal(program.labels.ASCHEX, 0x80B2);
  assert.equal(program.listing.flatMap(i => i.bytes).length, 217);
});
