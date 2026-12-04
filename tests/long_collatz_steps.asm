; Programa longo: sequencia de Collatz iniciando em n = 6 (passos = 8, pico = 16)
set r0, 6
set r1, 0
set r2, 1
set r3, 2
set r4, 3
mov r10, r0
set r11, 0

collatz_loop:
gte r5, r2, r0
ifgoto r5, finish
lt r6, r10, r0
ifgoto r6, update_peak
goto check_parity

update_peak:
mov r10, r0

check_parity:
div r7, r0, r3
mul r8, r7, r3
sub r9, r0, r8
ifgoto r9, odd_branch
mov r0, r7
goto step_done

odd_branch:
mul r0, r0, r4
add r0, r0, r2
add r11, r11, r2

step_done:
add r1, r1, r2
goto collatz_loop

finish:
set r12, 0
store r0, r12
set r12, 1
store r1, r12
set r12, 2
store r10, r12
set r12, 3
store r11, r12
print r0
print r1
print r10
print r11
