// =====================================================================
//  Kit practice mode
//
//  Practise keying the program into the trainer kit before the lab:
//    ADDR -> type the address -> DATA -> type the byte -> INC
//  INC stores the byte, checks it against the assembled program and
//  moves to the next address, the same way the real kit's INC does.
//
//  Needs (loaded before this file): converter.js and the files it needs.
// =====================================================================

// A fresh practice session for an assembled program.
function newPractice(program) {
  // The byte the program needs at each address, e.g. 8000H -> 31H.
  const expected = new Map();
  for (const entry of program.listing) {
    entry.bytes.forEach((byte, i) => expected.set(entry.address + i, byte));
  }
  return {
    expected,
    typed: new Map(),         // address -> byte the user keyed in
    address: program.start,   // address shown on the display
    field: 'data',            // which field the hex keys type into
    entry: '',                // digits typed so far
    message: { kind: 'info', text: 'Press ADDR, type 8000, press DATA, then key in the first byte.' },
  };
}

// How many addresses hold the right byte.
function practiceProgress(p) {
  let correct = 0;
  for (const [address, byte] of p.expected) {
    if (p.typed.get(address) === byte) correct++;
  }
  return { correct, total: p.expected.size };
}

// One key press. Changes the session and sets p.message.
function practiceKey(p, key) {
  const hex4 = v => v.toString(16).toUpperCase().padStart(4, '0');

  if (/^[0-9A-F]$/.test(key)) {
    // Digits shift in from the right, like on the kit.
    const width = p.field === 'addr' ? 4 : 2;
    p.entry = (p.entry + key).slice(-width);
    return;
  }

  if (key === 'ADDR') {
    p.field = 'addr';
    p.entry = '';
    p.message = { kind: 'info', text: 'Type a 4-digit address, then press DATA.' };
    return;
  }

  if (key === 'DATA' || (key === 'INC' && p.field === 'addr')) {
    // Accept the typed address.
    if (p.field === 'addr' && p.entry !== '') p.address = parseInt(p.entry, 16);
    p.field = 'data';
    p.entry = '';
    p.message = { kind: 'info', text: `Address ${hex4(p.address)}H. Type the byte, then press INC.` };
    return;
  }

  if (key === 'INC') {
    if (p.entry !== '') checkByte(p, p.address, parseInt(p.entry, 16));
    p.address = (p.address + 1) & 0xFFFF;
    p.entry = '';
    return;
  }

  if (key === 'DEC') {
    p.address = (p.address - 1) & 0xFFFF;
    p.field = 'data';
    p.entry = '';
  }
}

// Store a keyed byte and say whether it matches the program.
function checkByte(p, address, value) {
  const hex2 = v => v.toString(16).toUpperCase().padStart(2, '0');
  const at = `${address.toString(16).toUpperCase().padStart(4, '0')}H`;
  p.typed.set(address, value);

  if (!p.expected.has(address)) {
    p.message = { kind: 'warning', text: `${at} is outside the program. Check the address.` };
  } else if (p.expected.get(address) === value) {
    p.message = { kind: 'good', text: `${at} = ${hex2(value)} ✓` };
  } else {
    p.message = { kind: 'error', text: `${at}: you typed ${hex2(value)}, expected ${hex2(p.expected.get(address))}` };
  }
}

if (typeof module !== 'undefined') {
  module.exports = { newPractice, practiceKey, practiceProgress };
}
