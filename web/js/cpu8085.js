// =====================================================================
//  8085 CPU emulator
//
//  Holds the registers, flags and 64 KB of memory, and runs the full
//  8085 instruction set. Each call to step() runs one instruction and
//  adds its clock cycles (T-states) to the total.
// =====================================================================

// Order of the registers inside an opcode (M means "memory at HL").
const REG_NAMES = ['B', 'C', 'D', 'E', 'H', 'L', 'M', 'A'];

class Cpu8085 {
  constructor() {
    this.memory = new Uint8Array(0x10000); // 64 KB
    this.ports = new Uint8Array(0x100);    // I/O ports for IN / OUT
    this.reset();
  }

  // Clear the registers and flags (memory is kept).
  reset() {
    this.A = 0; this.B = 0; this.C = 0; this.D = 0;
    this.E = 0; this.H = 0; this.L = 0;
    this.SP = 0xFFFF;
    this.PC = 0x0000;
    this.flags = { S: false, Z: false, AC: false, P: false, CY: false };
    this.halted = false;
    this.interruptsEnabled = false;
    this.tStates = 0;          // clock cycles used so far
    this.instructionCount = 0; // instructions run so far
  }

  // ------------------------------------------------------------ memory
  read(address) {
    return this.memory[address & 0xFFFF];
  }

  write(address, value) {
    this.memory[address & 0xFFFF] = value & 0xFF;
  }

  read16(address) {
    return this.read(address) | (this.read(address + 1) << 8); // low byte first
  }

  write16(address, value) {
    this.write(address, value & 0xFF);
    this.write(address + 1, value >> 8);
  }

  // Read the next byte of the program and move PC forward.
  fetch() {
    const value = this.read(this.PC);
    this.PC = (this.PC + 1) & 0xFFFF;
    return value;
  }

  fetch16() {
    const low = this.fetch();
    const high = this.fetch();
    return low | (high << 8);
  }

  // ------------------------------------------------------ register pairs
  get BC() { return (this.B << 8) | this.C; }
  set BC(v) { this.B = (v >> 8) & 0xFF; this.C = v & 0xFF; }

  get DE() { return (this.D << 8) | this.E; }
  set DE(v) { this.D = (v >> 8) & 0xFF; this.E = v & 0xFF; }

  get HL() { return (this.H << 8) | this.L; }
  set HL(v) { this.H = (v >> 8) & 0xFF; this.L = v & 0xFF; }

  // Register by its number inside an opcode (6 = memory at HL).
  getReg(n) {
    return n === 6 ? this.read(this.HL) : this[REG_NAMES[n]];
  }

  setReg(n, value) {
    if (n === 6) this.write(this.HL, value);
    else this[REG_NAMES[n]] = value & 0xFF;
  }

  // Register pair by its number inside an opcode: 0 BC, 1 DE, 2 HL, 3 SP.
  getPair(n) {
    return [this.BC, this.DE, this.HL, this.SP][n];
  }

  setPair(n, value) {
    value &= 0xFFFF;
    if (n === 0) this.BC = value;
    else if (n === 1) this.DE = value;
    else if (n === 2) this.HL = value;
    else this.SP = value;
  }

  // ------------------------------------------------------------- flags
  // Flag byte layout: S Z 0 AC 0 P 1 CY
  get F() {
    const f = this.flags;
    return (f.S << 7) | (f.Z << 6) | (f.AC << 4) | (f.P << 2) | 0x02 | (f.CY ? 1 : 0);
  }

  set F(value) {
    this.flags.S = (value & 0x80) !== 0;
    this.flags.Z = (value & 0x40) !== 0;
    this.flags.AC = (value & 0x10) !== 0;
    this.flags.P = (value & 0x04) !== 0;
    this.flags.CY = (value & 0x01) !== 0;
  }

  // Set Sign, Zero and Parity from a result.
  setSZP(value) {
    this.flags.S = (value & 0x80) !== 0;
    this.flags.Z = value === 0;
    let ones = 0;
    for (let bit = 0; bit < 8; bit++) ones += (value >> bit) & 1;
    this.flags.P = ones % 2 === 0; // P = 1 when the number of 1s is even
  }

  // ------------------------------------------------------------- stack
  push(value) {
    this.SP = (this.SP - 2) & 0xFFFF;
    this.write16(this.SP, value);
  }

  pop() {
    const value = this.read16(this.SP);
    this.SP = (this.SP + 2) & 0xFFFF;
    return value;
  }

  // -------------------------------------------------------- arithmetic
  // A = A + value (+ carry)
  add(value, carryIn = 0) {
    const sum = this.A + value + carryIn;
    this.flags.AC = (this.A & 0x0F) + (value & 0x0F) + carryIn > 0x0F;
    this.flags.CY = sum > 0xFF;
    this.A = sum & 0xFF;
    this.setSZP(this.A);
  }

  // A - value (- borrow). Returns the result; SUB stores it, CMP does not.
  subtract(value, borrowIn = 0) {
    const diff = this.A - value - borrowIn;
    // The 8085 subtracts by adding the complement, so AC is the carry
    // out of bit 3 of  A + (NOT value) + (1 - borrow).
    this.flags.AC = (this.A & 0x0F) + (~value & 0x0F) + (1 - borrowIn) > 0x0F;
    this.flags.CY = diff < 0; // CY = 1 means a borrow was needed
    const result = diff & 0xFF;
    this.setSZP(result);
    return result;
  }

  // The 8 ALU operations, numbered as they are in the opcodes:
  // 0 ADD, 1 ADC, 2 SUB, 3 SBB, 4 ANA, 5 XRA, 6 ORA, 7 CMP
  alu(operation, value) {
    const carry = this.flags.CY ? 1 : 0;
    switch (operation) {
      case 0: this.add(value); break;
      case 1: this.add(value, carry); break;
      case 2: this.A = this.subtract(value); break;
      case 3: this.A = this.subtract(value, carry); break;
      case 4: // AND
        this.flags.AC = ((this.A | value) & 0x08) !== 0; // 8085 rule for ANA
        this.A &= value;
        this.flags.CY = false;
        this.setSZP(this.A);
        break;
      case 5: // XOR
        this.A ^= value;
        this.flags.CY = false; this.flags.AC = false;
        this.setSZP(this.A);
        break;
      case 6: // OR
        this.A |= value;
        this.flags.CY = false; this.flags.AC = false;
        this.setSZP(this.A);
        break;
      case 7: this.subtract(value); break; // compare: flags only
    }
  }

  // Conditions numbered as in the opcodes: NZ Z NC C PO PE P M
  condition(n) {
    const f = this.flags;
    return [!f.Z, f.Z, !f.CY, f.CY, !f.P, f.P, !f.S, f.S][n];
  }

  // Decimal adjust A after adding two BCD numbers.
  daa() {
    let correction = 0;
    let carry = this.flags.CY;
    if ((this.A & 0x0F) > 9 || this.flags.AC) correction += 0x06;
    if (this.A > 0x99 || this.flags.CY) {
      correction += 0x60;
      carry = true;
    }
    this.add(correction);
    this.flags.CY = carry;
  }

  // ------------------------------------------------------------ running
  // Run one instruction. Returns the T-states it used.
  step() {
    if (this.halted) return 0;
    const address = this.PC;
    const opcode = this.fetch();
    const t = this.execute(opcode, address);
    this.tStates += t;
    this.instructionCount++;
    return t;
  }

  // Run until HLT. Stops with an error if the program never halts.
  run(maxInstructions = 100000) {
    while (!this.halted) {
      if (this.instructionCount >= maxInstructions) {
        throw new Error(`Program did not reach HLT after ${maxInstructions} instructions`);
      }
      this.step();
    }
  }

  // Copy of the registers and flags, e.g. for showing them on screen.
  snapshot() {
    return {
      A: this.A, B: this.B, C: this.C, D: this.D, E: this.E, H: this.H, L: this.L,
      SP: this.SP, PC: this.PC, flags: { ...this.flags },
    };
  }

  // Carry out one instruction. Returns the T-states it takes.
  execute(op, address) {
    // ---- HLT (sits in the middle of the MOV block)
    if (op === 0x76) {
      this.halted = true;
      return 5;
    }

    // ---- MOV dst,src   01 ddd sss
    if (op >= 0x40 && op <= 0x7F) {
      const dst = (op >> 3) & 7;
      const src = op & 7;
      this.setReg(dst, this.getReg(src));
      return dst === 6 || src === 6 ? 7 : 4;
    }

    // ---- ADD/ADC/SUB/SBB/ANA/XRA/ORA/CMP register   10 ooo sss
    if (op >= 0x80 && op <= 0xBF) {
      const src = op & 7;
      this.alu((op >> 3) & 7, this.getReg(src));
      return src === 6 ? 7 : 4;
    }

    const r = (op >> 3) & 7;    // register or condition number in bits 3-5
    const rp = (op >> 4) & 3;   // register pair number in bits 4-5

    // ---- MVI r,byte   00 rrr 110
    if ((op & 0xC7) === 0x06) {
      this.setReg(r, this.fetch());
      return r === 6 ? 10 : 7;
    }

    // ---- INR r   00 rrr 100   (CY is not changed)
    if ((op & 0xC7) === 0x04) {
      const value = this.getReg(r);
      const result = (value + 1) & 0xFF;
      this.flags.AC = (value & 0x0F) === 0x0F;
      this.setReg(r, result);
      this.setSZP(result);
      return r === 6 ? 10 : 4;
    }

    // ---- DCR r   00 rrr 101   (CY is not changed)
    if ((op & 0xC7) === 0x05) {
      const value = this.getReg(r);
      const result = (value - 1) & 0xFF;
      this.flags.AC = (value & 0x0F) !== 0;
      this.setReg(r, result);
      this.setSZP(result);
      return r === 6 ? 10 : 4;
    }

    // ---- LXI rp,word   00 rp0 001
    if ((op & 0xCF) === 0x01) {
      this.setPair(rp, this.fetch16());
      return 10;
    }

    // ---- INX rp / DCX rp   (no flags change)
    if ((op & 0xCF) === 0x03) {
      this.setPair(rp, this.getPair(rp) + 1);
      return 6;
    }
    if ((op & 0xCF) === 0x0B) {
      this.setPair(rp, this.getPair(rp) - 1);
      return 6;
    }

    // ---- DAD rp   HL = HL + rp   (only CY changes)
    if ((op & 0xCF) === 0x09) {
      const sum = this.HL + this.getPair(rp);
      this.flags.CY = sum > 0xFFFF;
      this.HL = sum & 0xFFFF;
      return 10;
    }

    // ---- PUSH / POP   (pair 3 means PSW = A and flags)
    if ((op & 0xCF) === 0xC5) {
      this.push(rp === 3 ? (this.A << 8) | this.F : this.getPair(rp));
      return 12;
    }
    if ((op & 0xCF) === 0xC1) {
      const value = this.pop();
      if (rp === 3) {
        this.A = value >> 8;
        this.F = value & 0xFF;
      } else {
        this.setPair(rp, value);
      }
      return 10;
    }

    // ---- Jcc address   11 ccc 010
    if ((op & 0xC7) === 0xC2) {
      const target = this.fetch16();
      if (this.condition(r)) {
        this.PC = target;
        return 10;
      }
      return 7;
    }

    // ---- Ccc address   11 ccc 100
    if ((op & 0xC7) === 0xC4) {
      const target = this.fetch16();
      if (this.condition(r)) {
        this.push(this.PC);
        this.PC = target;
        return 18;
      }
      return 9;
    }

    // ---- Rcc   11 ccc 000
    if ((op & 0xC7) === 0xC0) {
      if (this.condition(r)) {
        this.PC = this.pop();
        return 12;
      }
      return 6;
    }

    // ---- ADI/ACI/SUI/SBI/ANI/XRI/ORI/CPI byte   11 ooo 110
    if ((op & 0xC7) === 0xC6) {
      this.alu(r, this.fetch());
      return 7;
    }

    // ---- RST n   11 nnn 111   (call address n x 8)
    if ((op & 0xC7) === 0xC7) {
      this.push(this.PC);
      this.PC = r * 8;
      return 12;
    }

    // ---- everything else, one by one
    switch (op) {
      case 0x00: return 4; // NOP

      case 0x02: this.write(this.BC, this.A); return 7; // STAX B
      case 0x12: this.write(this.DE, this.A); return 7; // STAX D
      case 0x0A: this.A = this.read(this.BC); return 7; // LDAX B
      case 0x1A: this.A = this.read(this.DE); return 7; // LDAX D

      case 0x32: this.write(this.fetch16(), this.A); return 13; // STA
      case 0x3A: this.A = this.read(this.fetch16()); return 13; // LDA
      case 0x22: this.write16(this.fetch16(), this.HL); return 16; // SHLD
      case 0x2A: this.HL = this.read16(this.fetch16()); return 16; // LHLD

      case 0x07: { // RLC: rotate left, bit 7 goes to CY and bit 0
        const bit7 = this.A >> 7;
        this.A = ((this.A << 1) | bit7) & 0xFF;
        this.flags.CY = bit7 === 1;
        return 4;
      }
      case 0x0F: { // RRC: rotate right, bit 0 goes to CY and bit 7
        const bit0 = this.A & 1;
        this.A = (this.A >> 1) | (bit0 << 7);
        this.flags.CY = bit0 === 1;
        return 4;
      }
      case 0x17: { // RAL: rotate left through CY
        const bit7 = this.A >> 7;
        this.A = ((this.A << 1) | (this.flags.CY ? 1 : 0)) & 0xFF;
        this.flags.CY = bit7 === 1;
        return 4;
      }
      case 0x1F: { // RAR: rotate right through CY
        const bit0 = this.A & 1;
        this.A = (this.A >> 1) | ((this.flags.CY ? 1 : 0) << 7);
        this.flags.CY = bit0 === 1;
        return 4;
      }

      case 0x27: this.daa(); return 4; // DAA
      case 0x2F: this.A = ~this.A & 0xFF; return 4; // CMA
      case 0x37: this.flags.CY = true; return 4; // STC
      case 0x3F: this.flags.CY = !this.flags.CY; return 4; // CMC

      case 0xC3: this.PC = this.fetch16(); return 10; // JMP
      case 0xCD: { // CALL
        const target = this.fetch16();
        this.push(this.PC);
        this.PC = target;
        return 18;
      }
      case 0xC9: this.PC = this.pop(); return 10; // RET
      case 0xE9: this.PC = this.HL; return 6; // PCHL
      case 0xF9: this.SP = this.HL; return 6; // SPHL

      case 0xEB: { // XCHG: swap DE and HL
        const de = this.DE;
        this.DE = this.HL;
        this.HL = de;
        return 4;
      }
      case 0xE3: { // XTHL: swap HL with the top of the stack
        const top = this.read16(this.SP);
        this.write16(this.SP, this.HL);
        this.HL = top;
        return 16;
      }

      case 0xDB: this.A = this.ports[this.fetch()]; return 10; // IN
      case 0xD3: this.ports[this.fetch()] = this.A; return 10; // OUT

      case 0xFB: this.interruptsEnabled = true; return 4; // EI
      case 0xF3: this.interruptsEnabled = false; return 4; // DI
      case 0x20: this.A = this.interruptsEnabled ? 0x08 : 0x00; return 4; // RIM
      case 0x30: return 4; // SIM (interrupt masks are not simulated)
    }

    const hex = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');
    throw new Error(`Unknown opcode ${hex(op, 2)}H at ${hex(address, 4)}H`);
  }
}

if (typeof module !== 'undefined') module.exports = { Cpu8085, REG_NAMES };
