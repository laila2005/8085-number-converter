// =====================================================================
//  App: connects the page to the 8085 program.
//
//  The flow is: choose a conversion -> type the input -> Run.
//  Run puts the code byte at 8200H and the input at 8201H, runs the
//  real 8085 program on the emulator, and shows what ends up at 8202H.
// =====================================================================

// ---------------------------------------------------------------- data

// The four conversions as shown on the screen. `test` is the value from
// the assignment, `example` is shown on the card.
const MODES = [
  { code: 0x00, name: 'Hex → BCD', lcdName: 'HEX>BCD', test: 'FF', example: 'FF → 02 55' },
  { code: 0x01, name: 'BCD → Hex', lcdName: 'BCD>HEX', test: '99', example: '99 → 63' },
  { code: 0x02, name: 'Hex → ASCII', lcdName: 'HEX>ASC', test: '3A', example: '3A → 33 41' },
  { code: 0x03, name: 'ASCII → Hex', lcdName: 'ASC>HEX', test: 'B', example: "'B' → 0B" },
];

// The kit's keypad, row by row, as on the real board.
// null = gap between the hex keys and the function keys.
const KEYPAD_ROWS = [
  ['C', 'D', 'E', 'F', null, 'MODE', 'USER', 'RST'],
  ['8', '9', 'A', 'B', null, 'STEP', 'HOME', 'OPT'],
  ['4', '5', '6', '7', null, 'GO', 'ALT', 'DEC'],
  ['0', '1', '2', '3', null, 'ADDR', 'DATA', 'INC'],
];

// What each function key does here. Keys not listed are not used yet.
const FUNCTION_KEYS = {
  GO: 'Run the program',
  STEP: 'Run one instruction',
  RST: 'Reset',
  MODE: 'Next conversion',
  INC: 'Next memory address',
  DEC: 'Previous memory address',
  HOME: 'Back to 8200H',
  ADDR: 'Practice mode: type an address',
  DATA: 'Practice mode: type a byte',
};

const MEMORY_START = 0x8200;
const MEMORY_SIZE = 16;     // 8200H - 820FH
const CLOCK_MHZ = 3;        // for showing the run time

// ---------------------------------------------------------------- state

const state = {
  mode: 0,                                // index into MODES
  text: MODES[0].test,                    // what is typed in the input box
  memory: new Uint8Array(MEMORY_SIZE),    // 8200H-820FH as shown on screen
  lastRun: null,                          // the last run, or null
  error: null,                            // message if the program failed
  displayAddress: MEMORY_START,           // address on the 7-segment display
  debug: null,                            // step-by-step session, or null
  practiceOn: false,                      // kit practice mode on/off
  practice: null,                         // practice session (kept when switched off)
};

// ---------------------------------------------------------------- elements

const $ = id => document.getElementById(id);
const el = {
  modes: $('modes'),
  input: $('input'),
  inputBox: document.querySelector('.input-box'),
  inputSuffix: $('input-suffix'),
  inputMessage: $('input-message'),
  useTest: $('use-test'),
  run: $('run'),
  step: $('step'),
  reset: $('reset'),
  debugStatus: $('debug-status'),
  registers: $('registers'),
  flags: $('flags'),
  source: $('source'),
  runTests: $('run-tests'),
  runSweep: $('run-sweep'),
  selfTests: $('self-tests'),
  sweeps: $('sweeps'),
  printReport: $('print-report'),
  report: $('report'),
  practiceToggle: $('practice-toggle'),
  practicePanel: $('practice-panel'),
  practiceProgress: $('practice-progress'),
  practiceMessage: $('practice-message'),
  result: $('result'),
  segData: $('seg-data'),
  segAddress: $('seg-address'),
  lcd: $('lcd'),
  keypad: $('keypad'),
  memory: $('memory'),
};

const hex4 = v => v.toString(16).toUpperCase().padStart(4, '0');

// Make text safe to put inside HTML.
const escapeHtml = text => text.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);

// ---------------------------------------------------------------- actions

function currentMode() {
  return MODES[state.mode];
}

function currentInput() {
  return readInput(currentMode().code, state.text);
}

// Clear the last result and put the code byte and input into memory.
function clearRun() {
  state.lastRun = null;
  state.error = null;
  state.debug = null;
  state.memory = new Uint8Array(MEMORY_SIZE);
  state.memory[0] = currentMode().code;
  const input = currentInput();
  if (input.ok) state.memory[1] = input.value;
  state.displayAddress = MEMORY_START;
}

function selectMode(index) {
  state.mode = index;
  state.text = MODES[index].test; // start with the assignment's test value
  clearRun();
  render();
}

function setText(text) {
  state.text = text;
  clearRun();
  render();
}

function run() {
  const input = currentInput();
  if (!input.ok) {
    el.input.focus();
    return;
  }

  // Run while stepping: finish the program from where it is.
  if (state.debug && !state.debug.cpu.halted) {
    try {
      finishDebug(state.debug);
      showDebugState();
    } catch (err) {
      state.error = err.message;
    }
    render();
    return;
  }

  state.debug = null;
  const code = currentMode().code;
  try {
    const outcome = runConversion(code, input.value);
    state.memory = outcome.cpu.memory.slice(MEMORY_START, MEMORY_START + MEMORY_SIZE);
    state.lastRun = { ...outcome, code, input: input.value };
    state.error = null;
    state.displayAddress = MEMORY_START + 2; // show the result, like reading 8202H on the kit
  } catch (err) {
    state.lastRun = null;
    state.error = err.message;
  }
  render();
}

// Step (STEP key / F10). The first press gets the program ready at its
// first instruction; each press after that runs one instruction.
function step() {
  const input = currentInput();
  if (!input.ok) {
    el.input.focus();
    return;
  }

  if (!state.debug || state.debug.cpu.halted) {
    clearRun();
    state.debug = startDebug(currentMode().code, input.value);
  } else {
    stepDebug(state.debug);
  }
  showDebugState();
  render();
}

// Copy the stepping CPU's memory to the screen. At HLT, show the result.
function showDebugState() {
  const { cpu, code, input } = state.debug;
  state.memory = cpu.memory.slice(MEMORY_START, MEMORY_START + MEMORY_SIZE);
  if (cpu.halted) {
    state.lastRun = { ...conversionOutcome(cpu, code, input), code, input };
    state.displayAddress = MEMORY_START + 2;
  }
}

// True while a step-by-step run is going and has not reached HLT.
function isStepping() {
  return state.debug !== null && !state.debug.cpu.halted;
}

function reset() {
  clearRun();
  render();
}

function moveDisplay(step) {
  const offset = (state.displayAddress - MEMORY_START + step + MEMORY_SIZE) % MEMORY_SIZE;
  state.displayAddress = MEMORY_START + offset;
  render();
}

// A hex key on the keypad was pressed.
function typeHexKey(digit) {
  if (currentMode().code === 0x03) {
    setText(digit); // ASCII mode: the key is the character
  } else {
    // Like the kit: the new digit shifts in from the right.
    const digits = state.text.toUpperCase().replace(/H$/, '');
    setText((digits + digit).slice(-2));
  }
}

// Keys that go to practice mode while it is on.
const PRACTICE_KEYS = /^([0-9A-F]|ADDR|DATA|INC|DEC)$/;

function setPractice(on) {
  state.practiceOn = on;
  if (on && !state.practice) state.practice = newPractice(getProgram());
  render();
}

function pressKey(key) {
  // ADDR or DATA switch practice mode on, like starting to key in on the kit.
  if ((key === 'ADDR' || key === 'DATA') && !state.practiceOn) setPractice(true);

  if (state.practiceOn && PRACTICE_KEYS.test(key)) {
    practiceKey(state.practice, key);
    render();
    return;
  }
  if (state.practiceOn && (key === 'RST' || key === 'HOME')) {
    state.practice.address = getProgram().start; // back to 8000H, progress kept
    state.practice.field = 'data';
    state.practice.entry = '';
    render();
    return;
  }

  if (/^[0-9A-F]$/.test(key)) typeHexKey(key);
  else if (key === 'GO') run();
  else if (key === 'STEP') step();
  else if (key === 'RST') reset();
  else if (key === 'MODE') selectMode((state.mode + 1) % MODES.length);
  else if (key === 'INC') moveDisplay(1);
  else if (key === 'DEC') moveDisplay(-1);
  else if (key === 'HOME') { state.displayAddress = MEMORY_START; render(); }
}

// ---------------------------------------------------------------- drawing

function render() {
  renderModes();
  renderInput();
  renderResult();
  renderDisplay();
  renderLcd();
  renderMemory();
  renderDebugger();
  renderPractice();
}

function renderModes() {
  el.modes.innerHTML = MODES.map((mode, i) => `
    <button class="mode" type="button" role="radio" data-index="${i}"
            aria-checked="${i === state.mode}" tabindex="${i === state.mode ? 0 : -1}">
      <span class="mode-code">${hex2(mode.code)}H</span>
      <span class="mode-name">${mode.name}</span>
      <span class="mode-example">${escapeHtml(mode.example)}</span>
    </button>`).join('');
}

function renderInput() {
  const mode = currentMode();
  const input = currentInput();
  const isAscii = mode.code === 0x03;

  if (el.input.value !== state.text) el.input.value = state.text;
  el.input.placeholder = isAscii ? 'B' : 'FF';
  el.inputSuffix.hidden = isAscii;
  el.useTest.textContent = `Use the assignment test (${isAscii ? `'${mode.test}'` : `${mode.test}H`})`;
  el.useTest.hidden = state.text === mode.test;

  // Message under the box: error, warning or note.
  el.inputBox.classList.toggle('invalid', !input.ok);
  el.inputMessage.className = 'input-message';
  if (!input.ok) {
    el.inputMessage.classList.add('error');
    el.inputMessage.textContent = input.message;
  } else if (input.warning) {
    el.inputMessage.classList.add('warning');
    el.inputMessage.textContent = input.warning;
  } else {
    el.inputMessage.textContent = input.note ?? `8201H will hold ${hex2(input.value)}H.`;
  }
  el.run.disabled = !input.ok;
  el.step.disabled = !input.ok;
}

function renderResult() {
  if (state.error) {
    el.result.innerHTML = `<p class="result-empty">The program stopped with an error: ${escapeHtml(state.error)}</p>`;
    return;
  }
  if (isStepping()) {
    el.result.innerHTML = '<p class="result-empty">Stepping… The result appears when the program reaches <b>HLT</b>. Press <b>Run</b> to finish it now.</p>';
    return;
  }
  const r = state.lastRun;
  if (!r) {
    el.result.innerHTML = '<p class="result-empty">Press <b>Run</b> (or GO on the keypad) to run the 8085 program, or <b>Step</b> to go one instruction at a time.</p>';
    return;
  }

  const bytes = r.result.map((value, i) => `
    <div class="result-byte ${r.isError ? 'error' : ''}">
      <span class="address">${hex4(MEMORY_START + 2 + i)}H</span>
      <span class="value">${hex2(value)}</span>
    </div>`).join('');

  const text = describeResult(r.code, r.input, r.result);
  const microseconds = (r.tStates / CLOCK_MHZ).toFixed(1);

  el.result.innerHTML = `
    <div class="result-bytes">${bytes}</div>
    <p class="result-summary">${escapeHtml(text.summary)}</p>
    <p class="result-detail">${escapeHtml(text.detail)}</p>
    <div class="badges">
      ${r.matchesReference
        ? '<span class="badge good">✓ Matches the reference check</span>'
        : '<span class="badge bad">✗ Does not match the reference check</span>'}
      <span class="badge">${r.instructions} instructions</span>
      <span class="badge">${r.tStates} T-states ≈ ${microseconds} µs at ${CLOCK_MHZ} MHz</span>
    </div>`;
}

function renderDisplay() {
  // Practice mode: the address and byte being keyed in.
  if (state.practiceOn) {
    const p = state.practice;
    const address = p.field === 'addr' ? p.entry.padStart(4, '-') : hex4(p.address);
    let data = '--';
    if (p.field === 'data' && p.entry) data = p.entry.padStart(2, '-');
    else if (p.field === 'data' && p.typed.has(p.address)) data = hex2(p.typed.get(p.address));
    renderSevenSeg(el.segData, `${data}  `);
    renderSevenSeg(el.segAddress, address);
    return;
  }
  // While stepping, show PC and the opcode there, like the kit's STEP mode.
  if (isStepping()) {
    const cpu = state.debug.cpu;
    renderSevenSeg(el.segData, `${hex2(cpu.memory[cpu.PC])}  `);
    renderSevenSeg(el.segAddress, hex4(cpu.PC));
    return;
  }
  const value = state.memory[state.displayAddress - MEMORY_START];
  renderSevenSeg(el.segData, `${hex2(value)}  `);
  renderSevenSeg(el.segAddress, hex4(state.displayAddress));
}

// Two lines of 16 characters, like the kit's LCD.
function lcdText() {
  if (state.practiceOn) {
    const p = state.practice;
    const { correct, total } = practiceProgress(p);
    const line2 = p.field === 'addr'
      ? `ADDR ${p.entry.padStart(4, '-')}`
      : `${hex4(p.address)} DATA ${p.entry || '--'}`;
    return [`PRACTICE ${correct}/${total}`, line2].map(line => line.padEnd(16).slice(0, 16));
  }

  const mode = currentMode();
  const input = currentInput();
  const line1 = `${mode.lcdName} IN:${input.ok ? hex2(input.value) : '??'}`;

  let line2;
  if (state.error) line2 = 'PROGRAM ERROR';
  else if (!input.ok) line2 = 'CHECK INPUT';
  else if (isStepping()) line2 = `STEP ${state.debug.cpu.instructionCount} PC:${hex4(state.debug.cpu.PC)}`;
  else if (!state.lastRun) line2 = 'PRESS GO';
  else if (state.lastRun.isError) line2 = 'OUT:FF  REJECTED';
  else line2 = `OUT:${state.lastRun.result.map(hex2).join(' ')}`;

  return [line1, line2].map(line => line.padEnd(16).slice(0, 16));
}

function renderLcd() {
  const lines = lcdText();
  el.lcd.innerHTML = lines.map(line =>
    `<div class="lcd-line">${[...line].map(ch => `<span class="lcd-cell">${escapeHtml(ch)}</span>`).join('')}</div>`,
  ).join('');
  el.lcd.setAttribute('aria-label', lines.map(l => l.trim()).join(', '));
}

function renderMemory() {
  const r = state.lastRun;
  const resultCount = r ? r.result.length : 0;

  el.memory.innerHTML = [...state.memory].map((value, i) => {
    const address = MEMORY_START + i;
    let role = '';
    if (i === 0) role = 'code';
    else if (i === 1) role = 'input';
    else if (i >= 2 && i < 2 + resultCount) role = r.isError ? 'error' : 'result';
    const cursor = address === state.displayAddress ? 'cursor' : '';
    return `
      <div class="cell ${role} ${cursor}">
        <span class="address">${hex4(address)}</span>
        <span class="value">${hex2(value)}</span>
      </div>`;
  }).join('');
}

function renderDebugger() {
  const session = state.debug;
  const cpu = session ? session.cpu : null;
  const changed = session ? session.changed : [];

  // Status line: what happens on the next Step.
  if (!session) {
    el.debugStatus.textContent = 'Press Step (F10 or the STEP key) to run the program one instruction at a time.';
  } else if (cpu.halted) {
    el.debugStatus.textContent = `Finished: HLT reached after ${cpu.instructionCount} instructions.`;
  } else {
    const next = instructionAt(session.program, cpu.PC);
    el.debugStatus.textContent = `${cpu.instructionCount} done. Next: ${next ? next.source : '?'} at ${hex4(cpu.PC)}H`;
  }

  el.registers.innerHTML = REGISTER_ORDER.map(name => {
    const value = cpu ? cpu[name] : 0;
    const text = name === 'SP' || name === 'PC' ? hex4(value) : hex2(value);
    return registerBox(name, text, changed.includes(name));
  }).join('');

  el.flags.innerHTML = FLAG_ORDER.map(name =>
    registerBox(name, cpu && cpu.flags[name] ? '1' : '0', changed.includes(name)),
  ).join('');

  renderSource();
}

function registerBox(name, text, isChanged) {
  return `
    <div class="register ${isChanged ? 'changed' : ''}">
      <span class="name">${name}</span>
      <span class="value">${text}</span>
    </div>`;
}

// Highlight the line about to run (or HLT once finished) and scroll to it.
function renderSource() {
  const old = el.source.querySelector('.current');
  if (old) old.classList.remove('current');
  if (!state.debug) return;

  const cpu = state.debug.cpu;
  const address = cpu.halted ? cpu.PC - 1 : cpu.PC; // after HLT, PC is one past it
  const row = el.source.querySelector(`[data-line="${lineAt(state.debug.program, address)}"]`);
  if (!row) return;
  row.classList.add('current');
  el.source.scrollTop = row.offsetTop - el.source.clientHeight / 2;
}

// The program source is drawn once: line by line, with the address and
// opcode bytes next to every instruction.
function buildSource() {
  const program = getProgram();
  const byLine = new Map(program.listing.filter(e => e.bytes.length > 0).map(e => [e.line, e]));

  el.source.innerHTML = CONVERTER_SOURCE.split('\n').map((text, i) => {
    const entry = byLine.get(i + 1);
    const cut = text.indexOf(';');
    const code = cut < 0 ? text : text.slice(0, cut);
    const comment = cut < 0 ? '' : text.slice(cut);
    return `
      <div class="src-line" data-line="${i + 1}">
        <span class="src-address">${entry ? hex4(entry.address) : ''}</span>
        <span class="src-bytes">${entry ? entry.bytes.map(hex2).join(' ') : ''}</span>
        <span class="src-text">${escapeHtml(code)}<span class="src-comment">${escapeHtml(comment)}</span></span>
      </div>`;
  }).join('');
}

function renderPractice() {
  el.practiceToggle.checked = state.practiceOn;
  el.practicePanel.hidden = !state.practiceOn;
  if (!state.practiceOn) return;

  const { correct, total } = practiceProgress(state.practice);
  el.practiceProgress.textContent = `${correct} / ${total} bytes keyed in correctly`;
  el.practiceMessage.className = `practice-message ${state.practice.message.kind}`;
  el.practiceMessage.textContent = state.practice.message.text;
}

// ------------------------------------------------------- verification

// How a byte list is shown in the tables, e.g. "02 55".
const bytesText = bytes => bytes.map(hex2).join(' ');

// The input as people write it: 'B' for ASCII mode, FFH otherwise.
function inputText(code, value) {
  if (code === 0x03 && value >= 0x21 && value <= 0x7E) return `'${String.fromCharCode(value)}'`;
  return `${hex2(value)}H`;
}

function showSelfTests() {
  const rows = runSelfTests();
  const passed = rows.filter(r => r.pass).length;
  const allPass = passed === rows.length;

  const body = rows.map(r => `
    <tr>
      <td class="hide-small">${escapeHtml(r.group)}</td>
      <td>${escapeHtml(r.note)}</td>
      <td class="mono">${hex2(r.code)}H</td>
      <td class="mono">${escapeHtml(inputText(r.code, r.input))}</td>
      <td class="mono">${bytesText(r.expected)}</td>
      <td class="mono">${bytesText(r.actual)}</td>
      <td class="${r.pass ? 'pass' : 'fail'}">${r.pass ? '✓' : '✗'}</td>
    </tr>`).join('');

  // The table folds away when everything passes, to keep the page tidy.
  el.selfTests.innerHTML = `
    <p class="verify-summary ${allPass ? 'good' : 'bad'}">
      ${allPass ? '✓' : '✗'} ${passed} / ${rows.length} self-tests passed
    </p>
    <details class="verify-details" ${allPass ? '' : 'open'}>
      <summary>Show all ${rows.length} tests</summary>
      <table class="test-table">
        <thead><tr>
          <th class="hide-small">Group</th><th>Test</th><th>Code</th><th>Input</th>
          <th>Expected</th><th>Got</th><th></th>
        </tr></thead>
        <tbody>${body}</tbody>
      </table>
    </details>`;
}

function showSweeps() {
  el.sweeps.innerHTML = `
    <div class="sweeps">${MODES.map(sweepHtml).join('')}</div>
    <div class="legend">
      <span><i class="swatch valid"></i>Converted, matches the reference</span>
      <span><i class="swatch rejected"></i>Rejected with FFH, as it should be</span>
      <span><i class="swatch fail"></i>Wrong result</span>
      <span>Rows = high digit 0–F, columns = low digit 0–F. Click a square to run that input.</span>
    </div>`;
}

// One 16 x 16 grid: every input 00H-FFH for one conversion.
function sweepHtml(mode) {
  const rows = sweep(mode.code);
  const passed = rows.filter(r => r.pass).length;
  const rejected = rows.filter(r => r.rejected).length;

  const cells = rows.map(r => {
    const kind = !r.pass ? 'fail' : r.rejected ? 'rejected' : '';
    const title = `${inputText(mode.code, r.input)} → ${bytesText(r.actual)}${r.rejected ? ' (rejected)' : ''}`;
    return `<div class="sweep-cell ${kind}" data-code="${mode.code}" data-input="${r.input}" title="${escapeHtml(title)}"></div>`;
  }).join('');

  return `
    <div class="sweep">
      <h3>${mode.name}</h3>
      <p class="count"><b class="${passed === 256 ? '' : 'bad'}">${passed}/256 ✓</b> · ${256 - rejected} converted, ${rejected} rejected</p>
      <div class="sweep-grid">${cells}</div>
    </div>`;
}

// Clicking a sweep square loads that input into the converter and runs it.
function runFromSweep(code, input) {
  const index = MODES.findIndex(m => m.code === code);
  state.mode = index;
  setText(code === 0x03 ? `${hex2(input)}H` : hex2(input));
  run();
  $('result-title').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ------------------------------------------------------- lab report

// Fill in the report page (hidden on screen) and open the print dialog.
// Choose "Save as PDF" there to get a file for the hand-in.
function printReport() {
  const tests = runSelfTests();
  const passed = tests.filter(t => t.pass).length;

  const testRows = tests.map(t => `
    <tr><td>${escapeHtml(t.group)}</td><td>${escapeHtml(t.note)}</td>
    <td class="mono">${hex2(t.code)}H</td><td class="mono">${escapeHtml(inputText(t.code, t.input))}</td>
    <td class="mono">${bytesText(t.expected)}</td><td class="mono">${bytesText(t.actual)}</td>
    <td>${t.pass ? '✓' : '✗'}</td></tr>`).join('');

  const sweepRows = MODES.map(mode => {
    const rows = sweep(mode.code);
    const rejected = rows.filter(r => r.rejected).length;
    return `<tr><td>${mode.name}</td><td>${rows.filter(r => r.pass).length} / 256</td>
            <td>${256 - rejected}</td><td>${rejected}</td></tr>`;
  }).join('');

  // The listing: address and bytes next to each source line.
  const program = getProgram();
  const byLine = new Map(program.listing.filter(e => e.bytes.length > 0).map(e => [e.line, e]));
  const listing = CONVERTER_SOURCE.split('\n').map((text, i) => {
    const entry = byLine.get(i + 1);
    const left = entry ? `${hex4(entry.address)}  ${entry.bytes.map(hex2).join(' ').padEnd(9)}` : ' '.repeat(15);
    return escapeHtml(`${left} ${text}`);
  }).join('\n');

  el.report.innerHTML = `
    <h1>8085 Number System Converter: Lab Report</h1>
    <p>Hex → BCD, BCD → Hex, Hex → ASCII and ASCII → Hex on the Intel 8085.
       Date: ${new Date().toLocaleDateString()}</p>
    <p class="team">Team: <span></span><span></span><span></span></p>

    <h2>Memory map</h2>
    <table>
      <tr><th>Address</th><th>Holds</th></tr>
      <tr><td class="mono">8000H–${hex4(program.listing.at(-1).address)}H</td><td>The program (${program.listing.reduce((sum, e) => sum + e.bytes.length, 0)} bytes)</td></tr>
      <tr><td class="mono">8200H</td><td>Code byte: 00 Hex→BCD, 01 BCD→Hex, 02 Hex→ASCII, 03 ASCII→Hex</td></tr>
      <tr><td class="mono">8201H</td><td>Input</td></tr>
      <tr><td class="mono">8202H, 8203H</td><td>Result (FFH at 8202H = invalid input or code)</td></tr>
      <tr><td class="mono">8FFFH</td><td>Top of the stack</td></tr>
    </table>

    <h2>Self-tests: ${passed} / ${tests.length} passed</h2>
    <table>
      <tr><th>Group</th><th>Test</th><th>Code</th><th>Input</th><th>Expected</th><th>Got</th><th></th></tr>
      ${testRows}
    </table>

    <h2>All 256 inputs per routine, checked against a reference</h2>
    <table>
      <tr><th>Routine</th><th>Correct</th><th>Converted</th><th>Rejected (FFH)</th></tr>
      ${sweepRows}
    </table>

    <h2>Program listing</h2>
    <pre>${listing}</pre>`;

  window.print();
}

// The keypad is drawn once; its keys never change.
function buildKeypad() {
  el.keypad.innerHTML = KEYPAD_ROWS.flat().map(key => {
    if (key === null) return '<span></span>';
    const isHex = key.length === 1;
    const used = isHex || key in FUNCTION_KEYS;
    const title = isHex ? `Type ${key}` : FUNCTION_KEYS[key] ?? 'Not used in this app';
    return `
      <button class="key ${isHex ? '' : 'function'}" type="button" data-key="${key}"
              title="${title}" aria-label="${key}: ${title}" ${used ? '' : 'disabled'}>
        <span class="cap"></span>
        <span class="label">${key}</span>
      </button>`;
  }).join('');
}

// ---------------------------------------------------------------- events

el.modes.addEventListener('click', event => {
  const button = event.target.closest('.mode');
  if (button) selectMode(Number(button.dataset.index));
});

// Arrow keys move between the mode cards (standard radio-group keys).
el.modes.addEventListener('keydown', event => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  selectMode((state.mode + step + MODES.length) % MODES.length);
  el.modes.querySelector('[aria-checked="true"]').focus();
});

el.input.addEventListener('input', () => setText(el.input.value));
el.input.addEventListener('keydown', event => {
  if (event.key === 'Enter') run();
});

el.useTest.addEventListener('click', () => setText(currentMode().test));
el.run.addEventListener('click', run);
el.step.addEventListener('click', step);
el.runTests.addEventListener('click', showSelfTests);
el.printReport.addEventListener('click', printReport);
el.practiceToggle.addEventListener('change', () => setPractice(el.practiceToggle.checked));
el.runSweep.addEventListener('click', showSweeps);
el.sweeps.addEventListener('click', event => {
  const cell = event.target.closest('.sweep-cell');
  if (cell) runFromSweep(Number(cell.dataset.code), Number(cell.dataset.input));
});
el.reset.addEventListener('click', reset);

el.keypad.addEventListener('click', event => {
  const key = event.target.closest('.key');
  if (key && !key.disabled) pressKey(key.dataset.key);
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') reset();
  if (event.key === 'F10') {
    event.preventDefault(); // F10 would otherwise open the browser menu
    step();
  }
});

// ---------------------------------------------------------------- start

buildKeypad();
buildSource();
clearRun();
render();
