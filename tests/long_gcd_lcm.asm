; Programa longo: calculo de MDC (Euclides) e MMC para dois pares (48,18) e (35,14)
set r0, 48
set r1, 18
mov r2, r0
mov r3, r1
set r10, 0
set r11, 1

gcd1_loop:
gte r4, r10, r3
ifgoto r4, gcd1_done
div r5, r2, r3
mul r6, r5, r3
sub r7, r2, r6
mov r2, r3
mov r3, r7
goto gcd1_loop

gcd1_done:
div r8, r0, r2
mul r9, r8, r1
store r2, r10
store r9, r11
print r2
print r9

set r0, 35
set r1, 14
mov r2, r0
mov r3, r1

gcd2_loop:
gte r4, r10, r3
ifgoto r4, gcd2_done
div r5, r2, r3
mul r6, r5, r3
sub r7, r2, r6
mov r2, r3
mov r3, r7
goto gcd2_loop

gcd2_done:
div r8, r0, r2
mul r9, r8, r1
set r12, 2
store r2, r12
set r12, 3
store r9, r12
print r2
print r9
