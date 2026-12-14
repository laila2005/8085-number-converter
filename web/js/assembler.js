// =====================================================================
//  8085 assembler (two passes)
//
//  Pass 1: work out the address of every line, so labels get a value.
//  Pass 2: turn every instruction into bytes, now that labels are known.
//
//  Supports every 8085 instruction, labels, comments (;) and the
//  directives ORG, EQU, DB, DS and END.
//  Numbers: 0FFH (hex), 255 or 255D (decimal), 1010B (binary), 'A' (char).
// =====================================================================

const DEFAULT_ORIGIN = 0x8000;

const REGISTERS = { B: 0, C: 1, D: 2, E: 3, H: 4, L: 5, M: 6, A: 7 };
const PAIRS = { B: 0, D: 1, H: 2, SP: 3 };        // LXI, INX, DCX, DAD
const STACK_PAIRS = { B: 0, D: 1, H: 2, PSW: 3 }; // PUSH, POP
const BD_PAIRS = { B: 0, D: 1 };                  // LDAX, STAX

// Every instruction: [format, base opcode]
//   none  : no operand                     HLT
//   reg   : register in bits 0-2           ADD B
//   regHi : register in bits 3-5           INR B
//   mov   : MOV dst,src
//   mvi   : MVI r,byte
//   imm8  : one data byte                  ADI 05H
//   addr  : 16-bit address                 JMP LOOP
//   pair  : register pair in bits 4-5      INX H
//   lxi   : LXI pair,word
//   stack : PUSH / POP pair
//   bd    : LDAX / STAX with B or D
//   rst   : RST 0-7
const INSTRUCTIONS = {
  NOP: ['none', 0x00], HLT: ['none', 0x76], RET: ['none', 0xC9],
  RLC: ['none', 0x07], RRC: ['none', 0x0F], RAL: ['none', 0x17], RAR: ['none', 0x1F],
  DAA: ['none', 0x27], CMA: ['none', 0x2F], STC: ['none', 0x37], CMC: ['none', 0x3F],
  XCHG: ['none', 0xEB], XTHL: ['none', 0xE3], SPHL: ['none', 0xF9], PCHL: ['none', 0xE9],
  EI: ['none', 0xFB], DI: ['none', 0xF3], RIM: ['none', 0x20], SIM: ['none', 0x30],
  RNZ: ['none', 0xC0], RZ: ['none', 0xC8], RNC: ['none', 0xD0], RC: ['none', 0xD8],
  RPO: ['none', 0xE0], RPE: ['none', 0xE8], RP: ['none', 0xF0], RM: ['none', 0xF8],

  ADD: ['reg', 0x80], ADC: ['reg', 0x88], SUB: ['reg', 0x90], SBB: ['reg', 0x98],
  ANA: ['reg', 0xA0], XRA: ['reg', 0xA8], ORA: ['reg', 0xB0], CMP: ['reg', 0xB8],
  INR: ['regHi', 0x04], DCR: ['regHi', 0x05],

  MOV: ['mov', 0x40],
  MVI: ['mvi', 0x06],

  ADI: ['imm8', 0xC6], ACI: ['imm8', 0xCE], SUI: ['imm8', 0xD6], SBI: ['imm8', 0xDE],
  ANI: ['imm8', 0xE6], XRI: ['imm8', 0xEE], ORI: ['imm8', 0xF6], CPI: ['imm8', 0xFE],
  IN: ['imm8', 0xDB], OUT: ['imm8', 0xD3],

  JMP: ['addr', 0xC3], JNZ: ['addr', 0xC2], JZ: ['addr', 0xCA], JNC: ['addr', 0xD2],
  JC: ['addr', 0xDA], JPO: ['addr', 0xE2], JPE: ['addr', 0xEA], JP: ['addr', 0xF2],
  JM: ['addr', 0xFA],
  CALL: ['addr', 0xCD], CNZ: ['addr', 0xC4], CZ: ['addr', 0xCC], CNC: ['addr', 0xD4],
  CC: ['addr', 0xDC], CPO: ['addr', 0xE4], CPE: ['addr', 0xEC], CP: ['addr', 0xF4],
  CM: ['addr', 0xFC],
  LDA: ['addr', 0x3A], STA: ['addr', 0x32], LHLD: ['addr', 0x2A], SHLD: ['addr', 0x22],

  INX: ['pair', 0x03], DCX: ['pair', 0x0B], DAD: ['pair', 0x09],
  LXI: ['lxi', 0x01],
  PUSH: ['stack', 0xC5], POP: ['stack', 0xC1],
  LDAX: ['bd', 0x0A], STAX: ['bd', 0x02],
  RST: ['rst', 0xC7],
};

// Size in bytes of each format.
const SIZES = {
  none: 1, reg: 1, regHi: 1, mov: 1, pair: 1, stack: 1, bd: 1, rst: 1,
  mvi: 2, imm8: 2,
  addr: 3, lxi: 3,
};

// ---------------------------------------------------------------- parsing

// Split one source line into label, mnemonic, operands and comment.
function parseLine(text) {
  // The comment starts at the first ';' that is not inside quotes.
  let code = text;
  let comment = '';
  let inQuote = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "'") inQuote = !inQuote;
    if (text[i] === ';' && !inQuote) {
      code = text.slice(0, i);
      comment = text.slice(i + 1).trim();
      break;
    }
  }

  let label = null;
  const labelMatch = code.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:/);
  if (labelMatch) {
    label = labelMatch[1].toUpperCase();
    code = code.slice(labelMatch[0].length);
  }

  code = code.trim();
  if (code === '') return { label, mnemonic: null, operands: [], comment };

  // "NAME EQU value" (without a colon) also defines a label.
  const equMatch = code.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+EQU\s+(.+)$/i);
  if (!label && equMatch) {
    return { label: equMatch[1].toUpperCase(), mnemonic: 'EQU', operands: [equMatch[2].trim()], comment };
  }

  const space = code.search(/\s/);
  const mnemonic = (space === -1 ? code : code.slice(0, space)).toUpperCase();
  const rest = space === -1 ? '' : code.slice(space + 1).trim();
  const operands = rest === '' ? [] : splitOperands(rest);
  return { label, mnemonic, operands, comment };
}

// Split "A, 'B', 05H" on commas, but not commas inside quotes.
function splitOperands(text) {
  const parts = [];
  let current = '';
  let inQuote = false;
  for (const ch of text) {
    if (ch === "'") inQuote = !inQuote;
    if (ch === ',' && !inQuote) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current.trim());
  return parts;
}

// Turn "0FFH", "255", "1010B", "'A'" or a label into a number.
// Returns null for an unknown label (allowed in pass 1).
function parseValue(text, labels) {
  const t = text.trim();
  const upper = t.toUpperCase();

  if (/^'.'$/.test(t)) return t.charCodeAt(1);
  if (/^[0-9][0-9A-F]*H$/.test(upper)) return parseInt(upper.slice(0, -1), 16);
  if (/^[01]+B$/.test(upper)) return parseInt(upper.slice(0, -1), 2);
  if (/^[0-9]+D?$/.test(upper)) return parseInt(upper, 10);
  if (/^[A-Z_][A-Z0-9_]*$/.test(upper)) {
    if (upper in labels) return labels[upper];
    return null;
  }
  throw new Error(`"${t}" is not a number or label (hex numbers need an H, e.g. 0FFH)`);
}

// --------------------------------------------------------------- encoding

// Build the bytes for one instruction. `value` reads a number or label.
function encode(mnemonic, operands, value) {
  const [format, opcode] = INSTRUCTIONS[mnemonic];
  const expected = { none: 0, mov: 2, mvi: 2, lxi: 2 }[format] ?? 1;
  if (operands.length !== expected) {
    throw new Error(`${mnemonic} needs ${expected} operand${expected === 1 ? '' : 's'}`);
  }

  const lookup = (table, name, what) => {
    const key = name.toUpperCase();
    if (!(key in table)) throw new Error(`"${name}" is not a valid ${what} for ${mnemonic}`);
    return table[key];
  };
  const byte = text => {
    const v = value(text);
    if (v > 0xFF) throw new Error(`${text} does not fit in one byte`);
    return v;
  };
  const word = text => {
    const v = value(text);
    if (v > 0xFFFF) throw new Error(`${text} does not fit in 16 bits`);
    return [v & 0xFF, v >> 8]; // low byte first
  };

  switch (format) {
    case 'none': return [opcode];
    case 'reg': return [opcode | lookup(REGISTERS, operands[0], 'register')];
    case 'regHi': return [opcode | (lookup(REGISTERS, operands[0], 'register') << 3)];
    case 'mov': {
      const dst = lookup(REGISTERS, operands[0], 'register');
      const src = lookup(REGISTERS, operands[1], 'register');
      if (dst === 6 && src === 6) throw new Error('MOV M,M does not exist (that opcode is HLT)');
      return [opcode | (dst << 3) | src];
    }
    case 'mvi': return [opcode | (lookup(REGISTERS, operands[0], 'register') << 3), byte(operands[1])];
    case 'imm8': return [opcode, byte(operands[0])];
    case 'addr': return [opcode, ...word(operands[0])];
    case 'pair': return [opcode | (lookup(PAIRS, operands[0], 'register pair') << 4)];
    case 'lxi': return [opcode | (lookup(PAIRS, operands[0], 'register pair') << 4), ...word(operands[1])];
    case 'stack': return [opcode | (lookup(STACK_PAIRS, operands[0], 'register pair') << 4)];
    case 'bd': return [opcode | (lookup(BD_PAIRS, operands[0], 'register pair') << 4)];
    case 'rst': {
      const n = value(operands[0]);
      if (n > 7) throw new Error('RST needs a number from 0 to 7');
      return [opcode | (n << 3)];
    }
  }
}

// Bytes for a DB line: numbers, 'c' characters or "text" strings.
function encodeDb(operands, value) {
  const bytes = [];
  for (const item of operands) {
    if (/^".*"$/.test(item)) {
      for (const ch of item.slice(1, -1)) bytes.push(ch.charCodeAt(0));
    } else {
      const v = value(item);
      if (v > 0xFF) throw new Error(`${item} does not fit in one byte`);
      bytes.push(v);
    }
  }
  return bytes;
}

// ---------------------------------------------------------------- assemble

// Assemble source text. Returns:
//   ok      : true when there are no errors
//   errors  : [{ line, message }]  (line numbers start at 1)
//   listing : [{ line, address, bytes, label, source, comment }]
//   labels  : { NAME: value }
//   start   : address of the first instruction
function assemble(source) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const parsed = [];
  const errors = [];
  const labels = {};

  // ---- Pass 1: addresses and labels
  let address = DEFAULT_ORIGIN;
  let start = null;
  for (let i = 0; i < lines.length; i++) {
    const entry = { line: i + 1, text: lines[i], address, size: 0, skip: false };
    parsed.push(entry);
    try {
      const p = parseLine(lines[i]);
      Object.assign(entry, p);
      if (p.mnemonic === 'END') break;

      if (p.mnemonic === 'EQU') {
        if (!p.label) throw new Error('EQU needs a name, e.g. COUNT EQU 10');
        const v = parseValue(p.operands[0], labels);
        if (v === null) throw new Error(`EQU value "${p.operands[0]}" must be defined before it is used`);
        labels[p.label] = v;
        continue;
      }
      if (p.label) {
        if (p.label in labels) throw new Error(`Label ${p.label} is defined twice`);
        labels[p.label] = address;
      }
      if (!p.mnemonic) continue;

      if (p.mnemonic === 'ORG') {
        const v = parseValue(p.operands[0] ?? '', labels);
        if (v === null) throw new Error('ORG needs a number');
        address = v;
        entry.address = v;
        if (p.label) labels[p.label] = v;
      } else if (p.mnemonic === 'DB') {
        entry.size = encodeDb(p.operands, () => 0).length;
      } else if (p.mnemonic === 'DS') {
        const v = parseValue(p.operands[0] ?? '', labels);
        if (v === null) throw new Error('DS needs a number');
        entry.size = v;
      } else if (p.mnemonic in INSTRUCTIONS) {
        entry.size = SIZES[INSTRUCTIONS[p.mnemonic][0]];
        if (start === null) start = address;
      } else {
        throw new Error(`Unknown instruction "${p.mnemonic}"`);
      }
      address += entry.size;
      if (address > 0x10000) throw new Error('Program goes past FFFFH');
    } catch (err) {
      errors.push({ line: i + 1, message: err.message });
      entry.skip = true;
    }
  }

  // ---- Pass 2: bytes
  const listing = [];
  for (const entry of parsed) {
    if (entry.skip) continue;
    const value = text => {
      const v = parseValue(text, labels);
      if (v === null && /^[0-9A-F]+$/i.test(text.trim())) {
        // e.g. "FF": almost always a hex number missing its H
        throw new Error(`"${text}" is not defined. For a hex number write 0${text.trim().toUpperCase()}H (hex numbers need an H and must start with 0-9)`);
      }
      if (v === null) throw new Error(`Label "${text}" is not defined`);
      return v;
    };
    try {
      let bytes = [];
      if (entry.mnemonic === 'DB') bytes = encodeDb(entry.operands, value);
      else if (entry.mnemonic in INSTRUCTIONS) bytes = encode(entry.mnemonic, entry.operands, value);

      if (bytes.length > 0 || entry.label) {
        listing.push({
          line: entry.line,
          address: entry.address,
          bytes,
          label: entry.label,
          source: entry.mnemonic && entry.mnemonic !== 'EQU'
            ? `${entry.mnemonic} ${entry.operands.join(',')}`.trim()
            : '',
          comment: entry.comment,
        });
      }
    } catch (err) {
      errors.push({ line: entry.line, message: err.message });
    }
  }

  errors.sort((a, b) => a.line - b.line);
  return { ok: errors.length === 0, errors, listing, labels, start: start ?? DEFAULT_ORIGIN };
}

// Copy an assembled program into memory (a Uint8Array of 64 KB).
function loadProgram(program, memory) {
  for (const item of program.listing) {
    item.bytes.forEach((b, i) => { memory[(item.address + i) & 0xFFFF] = b; });
  }
}

if (typeof module !== 'undefined') {
  module.exports = { assemble, loadProgram, parseValue, INSTRUCTIONS, DEFAULT_ORIGIN };
}
