// Tests for the 8085 emulator: instructions, flags and T-states.

const test = require('node:test');
const assert = require('node:assert/strict');
const { Cpu8085, assemble, loadProgram } = require('./load-web.js');

// Assemble a small program, run it to HLT and return the CPU.
function run(source, setup) {
  const program = assemble(source);
  assert.ok(program.ok, JSON.stringify(program.errors));
  const cpu = new Cpu8085();
  loadProgram(program, cpu.memory);
  cpu.PC = program.start;
  if (setup) setup(cpu);
  cpu.run();
  return cpu;
}

test('MVI, MOV and HLT', () => {
  const cpu = run('MVI A,42H\nMOV B,A\nMOV C,B\nHLT');
  assert.equal(cpu.B, 0x42);
  assert.equal(cpu.C, 0x42);
  assert.ok(cpu.halted);
});

test('T-states are counted (MVI 7 + MOV 4 + HLT 5)', () => {
  const cpu = run('MVI A,01H\nMOV B,A\nHLT');
  assert.equal(cpu.tStates, 16);
  assert.equal(cpu.instructionCount, 3);
});

test('LDA and STA move a byte through memory', () => {
  const cpu = run('LDA 9000H\nSTA 9001H\nHLT', c => { c.memory[0x9000] = 0x5A; });
  assert.equal(cpu.memory[0x9001], 0x5A);
});

test('MOV with M uses the address in HL', () => {
  const cpu = run('LXI H,9000H\nMVI M,77H\nMOV A,M\nHLT');
  assert.equal(cpu.memory[0x9000], 0x77);
  assert.equal(cpu.A, 0x77);
});

test('ADD sets carry, zero and auxiliary carry', () => {
  const cpu = run('MVI A,0FFH\nMVI B,01H\nADD B\nHLT');
  assert.equal(cpu.A, 0x00);
  assert.equal(cpu.flags.CY, true);
  assert.equal(cpu.flags.Z, true);
  assert.equal(cpu.flags.AC, true);
});

test('SUB sets carry when a borrow is needed', () => {
  const cpu = run('MVI A,05H\nSUI 06H\nHLT');
  assert.equal(cpu.A, 0xFF);
  assert.equal(cpu.flags.CY, true);
  assert.equal(cpu.flags.S, true);
});

test('CPI compares without changing A', () => {
  let cpu = run('MVI A,30H\nCPI 30H\nHLT');
  assert.equal(cpu.A, 0x30);
  assert.equal(cpu.flags.Z, true);
  assert.equal(cpu.flags.CY, false);

  cpu = run('MVI A,29H\nCPI 30H\nHLT');
  assert.equal(cpu.flags.CY, true); // A < data
  assert.equal(cpu.flags.Z, false);
});

test('INR and DCR do not touch the carry flag', () => {
  const cpu = run('STC\nMVI B,0FFH\nINR B\nHLT');
  assert.equal(cpu.B, 0x00);
  assert.equal(cpu.flags.Z, true);
  assert.equal(cpu.flags.CY, true);

  const cpu2 = run('MVI C,01H\nDCR C\nHLT');
  assert.equal(cpu2.C, 0x00);
  assert.equal(cpu2.flags.Z, true);
  assert.equal(cpu2.flags.CY, false);
});

test('ANI, ORA and XRA clear the carry', () => {
  const cpu = run('STC\nMVI A,0F5H\nANI 0FH\nHLT');
  assert.equal(cpu.A, 0x05);
  assert.equal(cpu.flags.CY, false);

  const cpu2 = run('MVI A,30H\nMVI D,05H\nORA D\nHLT');
  assert.equal(cpu2.A, 0x35);

  const cpu3 = run('MVI A,55H\nXRA A\nHLT');
  assert.equal(cpu3.A, 0x00);
  assert.equal(cpu3.flags.Z, true);
});

test('parity flag is set when the number of 1s is even', () => {
  assert.equal(run('MVI A,03H\nORA A\nHLT').flags.P, true);  // 0000 0011
  assert.equal(run('MVI A,07H\nORA A\nHLT').flags.P, false); // 0000 0111
});

test('RLC, RRC, RAL and RAR rotate correctly', () => {
  let cpu = run('MVI A,81H\nRLC\nHLT');
  assert.equal(cpu.A, 0x03);
  assert.equal(cpu.flags.CY, true);

  cpu = run('MVI A,81H\nRRC\nHLT');
  assert.equal(cpu.A, 0xC0);
  assert.equal(cpu.flags.CY, true);

  cpu = run('STC\nMVI A,00H\nRAL\nHLT');
  assert.equal(cpu.A, 0x01);
  assert.equal(cpu.flags.CY, false);

  cpu = run('STC\nMVI A,00H\nRAR\nHLT');
  assert.equal(cpu.A, 0x80);
});

test('four RLC moves the low nibble to the high nibble', () => {
  const cpu = run('MVI A,05H\nRLC\nRLC\nRLC\nRLC\nHLT');
  assert.equal(cpu.A, 0x50);
});

test('DAA corrects a BCD addition', () => {
  const cpu = run('MVI A,15H\nADI 27H\nDAA\nHLT'); // 15 + 27 = 42
  assert.equal(cpu.A, 0x42);

  const cpu2 = run('MVI A,99H\nADI 01H\nDAA\nHLT'); // 99 + 1 = 100
  assert.equal(cpu2.A, 0x00);
  assert.equal(cpu2.flags.CY, true);
});

test('conditional jumps follow the flags', () => {
  const cpu = run(`
        MVI A,05H
        CPI 05H
        JZ  EQUAL
        MVI B,00H
        HLT
EQUAL:  MVI B,01H
        HLT`);
  assert.equal(cpu.B, 0x01);
});

test('a counting loop with DCR and JNZ', () => {
  const cpu = run(`
        MVI C,05H
        MVI A,00H
LOOP:   ADI 02H
        DCR C
        JNZ LOOP
        HLT`);
  assert.equal(cpu.A, 0x0A);
});

test('CALL and RET use the stack', () => {
  const cpu = run(`
        LXI SP,9000H
        CALL SUBR
        MVI B,11H
        HLT
SUBR:   MVI A,22H
        RET`);
  assert.equal(cpu.A, 0x22);
  assert.equal(cpu.B, 0x11);
  assert.equal(cpu.SP, 0x9000);
});

test('conditional CALL is skipped when the condition is false', () => {
  const cpu = run(`
        LXI SP,9000H
        MVI A,01H
        ORA A
        CZ  SUBR
        HLT
SUBR:   MVI B,99H
        RET`);
  assert.equal(cpu.B, 0x00);
});

test('PUSH PSW and POP PSW keep A and the flags', () => {
  const cpu = run(`
        LXI SP,9000H
        MVI A,0FFH
        ADI 01H
        PUSH PSW
        MVI A,12H
        ORA A
        POP PSW
        HLT`);
  assert.equal(cpu.A, 0x00);
  assert.equal(cpu.flags.Z, true);
  assert.equal(cpu.flags.CY, true);
});

test('PUSH B and POP D copy a register pair', () => {
  const cpu = run('LXI SP,9000H\nLXI B,1234H\nPUSH B\nPOP D\nHLT');
  assert.equal(cpu.D, 0x12);
  assert.equal(cpu.E, 0x34);
});

test('DAD, INX, DCX and XCHG work on register pairs', () => {
  const cpu = run('LXI H,0FFFFH\nLXI B,0001H\nDAD B\nHLT');
  assert.equal(cpu.HL, 0x0000);
  assert.equal(cpu.flags.CY, true);

  const cpu2 = run('LXI H,10FFH\nINX H\nLXI D,0000H\nDCX D\nXCHG\nHLT');
  assert.equal(cpu2.DE, 0x1100);
  assert.equal(cpu2.HL, 0xFFFF);
});

test('LHLD and SHLD store HL low byte first', () => {
  const cpu = run('LXI H,0ABCDH\nSHLD 9000H\nLHLD 9000H\nHLT');
  assert.equal(cpu.memory[0x9000], 0xCD);
  assert.equal(cpu.memory[0x9001], 0xAB);
  assert.equal(cpu.HL, 0xABCD);
});

test('an unknown opcode stops with a clear error', () => {
  const cpu = new Cpu8085();
  cpu.memory[0x8000] = 0x08; // not an 8085 instruction
  cpu.PC = 0x8000;
  assert.throws(() => cpu.step(), /Unknown opcode 08H at 8000H/);
});

test('a program that never halts is stopped', () => {
  const program = assemble('LOOP: JMP LOOP');
  const cpu = new Cpu8085();
  loadProgram(program, cpu.memory);
  cpu.PC = program.start;
  assert.throws(() => cpu.run(1000), /did not reach HLT/);
});
