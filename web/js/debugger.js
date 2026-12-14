// =====================================================================
//  Step-by-step debugger
//
//  Runs the converter one instruction at a time so you can watch the
//  registers change, like the STEP key on the trainer kit.
//
//  Needs (loaded before this file): converter.js and the files it needs.
// =====================================================================

const REGISTER_ORDER = ['A', 'B', 'C', 'D', 'E', 'H', 'L', 'SP', 'PC'];
const FLAG_ORDER = ['S', 'Z', 'AC', 'P', 'CY'];

// Start a step-by-step run. Nothing has run yet:
// PC points at the first instruction.
function startDebug(code, input, source) {
  return {
    code,
    input,
    program: getProgram(source),
    cpu: prepareCpu(code, input, source),
    changed: [], // registers and flags changed by the last step
  };
}

// Run one instruction and note which registers and flags it changed.
function stepDebug(session) {
  const before = session.cpu.snapshot();
  session.cpu.step();
  session.changed = changedNames(before, session.cpu.snapshot());
}

// Run the rest of the program, up to HLT.
function finishDebug(session) {
  session.cpu.run();
  session.changed = [];
}

// Names of the registers and flags that differ between two snapshots.
// PC is left out: it changes on every step.
function changedNames(before, after) {
  const names = REGISTER_ORDER.filter(name => name !== 'PC' && before[name] !== after[name]);
  for (const flag of FLAG_ORDER) {
    if (before.flags[flag] !== after.flags[flag]) names.push(flag);
  }
  return names;
}

// The listing entry of the instruction at an address, or null.
function instructionAt(program, address) {
  return program.listing.find(e => e.address === address && e.bytes.length > 0) ?? null;
}

// The source line number of the instruction at an address, or null.
function lineAt(program, address) {
  const entry = instructionAt(program, address);
  return entry ? entry.line : null;
}

if (typeof module !== 'undefined') {
  module.exports = {
    REGISTER_ORDER, FLAG_ORDER, startDebug, stepDebug, finishDebug, changedNames, instructionAt, lineAt,
  };
}
