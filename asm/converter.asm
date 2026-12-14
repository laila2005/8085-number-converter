;=====================================================================
;  NUMBER SYSTEM CONVERTER  -  Intel 8085
;
;  8200H : code byte  00H = Hex -> BCD
;                     01H = BCD -> Hex
;                     02H = Hex -> ASCII
;                     03H = ASCII -> Hex
;  8201H : input
;  8202H : result (8203H too for Hex->BCD and Hex->ASCII)
;
;  If the input is invalid, 8202H = FFH.
;  Load at 8000H.
;=====================================================================

;----------------------------- MAIN ----------------------------------
; Read the code byte and call the matching subroutine.

START:  LXI  SP,8FFFH       ; stack (needed for CALL and RET)
        LDA  8200H          ; A = code byte

        CPI  00H
        JNZ  TRY1
        CALL HEXBCD         ; code 00H
        JMP  DONE

TRY1:   CPI  01H
        JNZ  TRY2
        CALL BCDHEX         ; code 01H
        JMP  DONE

TRY2:   CPI  02H
        JNZ  TRY3
        CALL HEXASC         ; code 02H
        JMP  DONE

TRY3:   CPI  03H
        JNZ  BADCOD
        CALL ASCHEX         ; code 03H
        JMP  DONE

BADCOD: MVI  A,0FFH         ; unknown code byte
        STA  8202H

DONE:   HLT


;------------------------- HEX -> BCD --------------------------------
; Example: FFH = 255  ->  8202H = 02H , 8203H = 55H
; Idea: subtract 100 as many times as possible (count in B),
;       then subtract 10 as many times as possible (count in C).
;       What is left is the units digit.

HEXBCD: LDA  8201H          ; A = input
        MVI  B,00H          ; B = hundreds = 0

HUND:   CPI  64H            ; is A < 100 ?
        JC   TENS           ; yes -> go count tens
        SUI  64H            ; A = A - 100
        INR  B              ; hundreds = hundreds + 1
        JMP  HUND

TENS:   MVI  C,00H          ; C = tens = 0
TLOOP:  CPI  0AH            ; is A < 10 ?
        JC   UNITS          ; yes -> A is the units digit
        SUI  0AH            ; A = A - 10
        INR  C              ; tens = tens + 1
        JMP  TLOOP

UNITS:  MOV  D,A            ; D = units
        MOV  A,B
        STA  8202H          ; save hundreds

        MOV  A,C            ; A = tens
        RLC                 ; shift tens left 4 times
        RLC                 ; so it moves to the high nibble
        RLC
        RLC
        ORA  D              ; put units in the low nibble
        STA  8203H          ; save tens and units
        RET


;------------------------- BCD -> HEX --------------------------------
; Example: 99H  ->  9 tens + 9 units = 99  ->  8202H = 63H
; Idea: split the two digits, then start with the units digit
;       and add 10 once for every ten.
; Each digit must be 0-9, otherwise 8202H = FFH.

BCDHEX: LDA  8201H          ; A = input
        MOV  B,A            ; keep a copy in B

        ANI  0FH            ; A = low digit (units)
        CPI  0AH            ; is it more than 9 ?
        JNC  BCDERR         ; yes -> not BCD
        MOV  D,A            ; D = units

        MOV  A,B
        ANI  0F0H           ; A = high digit, still in high nibble
        RRC                 ; shift right 4 times
        RRC                 ; so it moves to the low nibble
        RRC
        RRC
        CPI  0AH            ; is it more than 9 ?
        JNC  BCDERR         ; yes -> not BCD
        MOV  C,A            ; C = tens

        MOV  A,D            ; A = units (start of the total)
        INR  C              ; C = tens + 1, so the loop adds 10 'tens' times
ADD10:  DCR  C              ; one less ten to add
        JZ   BCDOUT         ; none left -> finished
        ADI  0AH            ; A = A + 10
        JMP  ADD10

BCDERR: MVI  A,0FFH         ; error
BCDOUT: STA  8202H          ; save the result
        RET


;------------------------- HEX -> ASCII ------------------------------
; Example: 3AH  ->  '3' = 33H , 'A' = 41H
; Idea: split the byte into two digits and turn each into a character.

HEXASC: LDA  8201H          ; A = input
        MOV  B,A            ; keep a copy in B

        RRC                 ; shift right 4 times
        RRC                 ; so the high digit moves down
        RRC
        RRC
        ANI  0FH            ; A = high digit
        CALL TOCHAR
        STA  8202H          ; save first character

        MOV  A,B
        ANI  0FH            ; A = low digit
        CALL TOCHAR
        STA  8203H          ; save second character
        RET

; TOCHAR: digit in A (0-F) -> ASCII character in A
;   0-9 : add 30H        (0 -> 30H '0')
;   A-F : add 30H + 07H  (A -> 41H 'A')

TOCHAR: CPI  0AH            ; is the digit 0-9 ?
        JC   ADD30          ; yes -> just add 30H
        ADI  07H            ; A-F need 7 more
ADD30:  ADI  30H
        RET


;------------------------- ASCII -> HEX ------------------------------
; Example: 'B' = 42H  ->  8202H = 0BH
; Only '0'-'9' (30H-39H) and 'A'-'F' (41H-46H) are accepted.
; Any other character -> 8202H = FFH.

ASCHEX: LDA  8201H          ; A = input character

        CPI  30H            ; below '0' ?
        JC   ASCERR         ; yes -> reject
        CPI  3AH            ; '0' to '9' ?
        JC   DIGIT          ; yes -> it is a digit
        CPI  41H            ; between '9' and 'A' ?
        JC   ASCERR         ; yes -> reject
        CPI  47H            ; after 'F' ?
        JNC  ASCERR         ; yes -> reject

        SUI  37H            ; 'A'-'F' -> 0AH-0FH
        JMP  ASCOUT

DIGIT:  SUI  30H            ; '0'-'9' -> 00H-09H
        JMP  ASCOUT

ASCERR: MVI  A,0FFH         ; error
ASCOUT: STA  8202H          ; save the result
        RET
