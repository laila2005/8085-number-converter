// =====================================================================
//  Converter runner
//
//  Puts the code byte and input into memory, runs the real 8085
//  program on the emulator, and reads the result back - exactly what
//  you do by hand on the trainer kit.
//
//  Needs (loaded before this file): cpu8085.js, assembler.js,
//  reference.js and program.js.
// =====================================================================

const ADDRESS = {
  CODE: 0x8200,   // code byte: which conversion
  INPUT: 0x8201,  // input byte
  RESULT: 0x8202, // first result byte
};

// The four conversions. resultBytes = how many bytes to read at 8202H.
const CONVERSIONS = [
  { code: 0x00, name: 'Hex → BCD', resultBytes: 2 },
  { code: 0x01, name: 'BCD → Hex', resultBytes: 1 },
  { code: 0x02, name: 'Hex → ASCII', resultBytes: 2 },
  { code: 0x03, name: 'ASCII → Hex', resultBytes: 1 },
];

// Assemble a program once and remember it.
let cachedSource = null;
let cachedProgram = null;

function getProgram(source = CONVERTER_SOURCE) {
  if (source !== cachedSource) {
    cachedProgram = assemble(source);
    cachedSource = source;
  }
  if (!cachedProgram.ok) {
    const first = cachedProgram.errors[0];
    throw new Error(`Program has errors (line ${first.line}: ${first.message})`);
  }
  return cachedProgram;
}

// A CPU with the program loaded and the inputs in place, ready to run.
// The UI uses this for step-by-step mode.
function prepareCpu(code, input, source) {
  const program = getProgram(source);
  const cpu = new Cpu8085();
  loadProgram(program, cpu.memory);
  cpu.memory[ADDRESS.CODE] = code;
  cpu.memory[ADDRESS.INPUT] = input;
  cpu.PC = program.start;
  return cpu;
}

// Read the result bytes from memory after the program has run.
function readResult(cpu, code) {
  const conversion = CONVERSIONS.find(c => c.code === code);
  const count = conversion ? conversion.resultBytes : 1;
  const result = Array.from(cpu.memory.slice(ADDRESS.RESULT, ADDRESS.RESULT + count));
  // FFH in 8202H always means "error": no valid result starts with FFH.
  const isError = result[0] === ERROR_BYTE;
  return isError ? [ERROR_BYTE] : result;
}

// Run one conversion from start to HLT.
function runConversion(code, input, source) {
  const cpu = prepareCpu(code, input, source);
  cpu.run();
  return conversionOutcome(cpu, code, input);
}

// Everything the screen shows about a finished run.
// Also used by the debugger once stepping reaches HLT.
function conversionOutcome(cpu, code, input) {
  const result = readResult(cpu, code);
  const expected = expectedResult(code, input);
  return {
    result,
    isError: result[0] === ERROR_BYTE,
    matchesReference: result.length === expected.length && result.every((b, i) => b === expected[i]),
    tStates: cpu.tStates,
    instructions: cpu.instructionCount,
    cpu,
  };
}

if (typeof module !== 'undefined') {
  module.exports = { ADDRESS, CONVERSIONS, getProgram, prepareCpu, readResult, runConversion, conversionOutcome };
}
