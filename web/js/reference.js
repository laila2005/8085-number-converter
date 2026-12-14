// =====================================================================
//  Reference conversions in plain JavaScript.
//
//  These do NOT drive the app: the app runs the real 8085 program.
//  They are only used to double-check what the 8085 program produced.
//  Each function returns the bytes expected at 8202H onward.
// =====================================================================

const ERROR_BYTE = 0xFF;

// 00H  Hex -> BCD     FFH -> [02H, 55H]
function hexToBcd(value) {
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor(value / 10) % 10;
  const units = value % 10;
  return [hundreds, (tens << 4) | units];
}

// 01H  BCD -> Hex     99H -> [63H]
function bcdToHex(value) {
  const tens = value >> 4;
  const units = value & 0x0F;
  if (tens > 9 || units > 9) return [ERROR_BYTE];
  return [tens * 10 + units];
}

// 02H  Hex -> ASCII   3AH -> [33H, 41H]
function hexToAscii(value) {
  const text = value.toString(16).toUpperCase().padStart(2, '0'); // e.g. "3A"
  return [text.charCodeAt(0), text.charCodeAt(1)];
}

// 03H  ASCII -> Hex   42H ('B') -> [0BH],  47H ('G') -> [FFH]
function asciiToHex(value) {
  const ch = String.fromCharCode(value);
  if (/^[0-9A-F]$/.test(ch)) return [parseInt(ch, 16)];
  return [ERROR_BYTE];
}

// Expected result for any code byte (unknown codes give the error byte).
function expectedResult(code, value) {
  const functions = [hexToBcd, bcdToHex, hexToAscii, asciiToHex];
  return code < functions.length ? functions[code](value) : [ERROR_BYTE];
}

if (typeof module !== 'undefined') {
  module.exports = { ERROR_BYTE, hexToBcd, bcdToHex, hexToAscii, asciiToHex, expectedResult };
}
