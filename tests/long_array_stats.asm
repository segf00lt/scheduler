; Programa longo: estatisticas de vetor em RAM (soma, media, min e max)
set r0, 0
set r1, 12
store r1, r0
set r0, 1
set r1, 7
store r1, r0
set r0, 2
set r1, 25
store r1, r0
set r0, 3
set r1, 4
store r1, r0
set r0, 4
set r1, 18
store r1, r0
set r0, 5
set r1, 14
store r1, r0

set r2, 0
set r3, 6
set r4, 1
set r5, 0
load r6, r2
load r7, r2

scan_loop:
gte r8, r2, r3
ifgoto r8, finish
load r9, r2
add r5, r5, r9
lt r10, r9, r6
ifgoto r10, save_min
goto check_max

save_min:
mov r6, r9

check_max:
lt r11, r7, r9
ifgoto r11, save_max
goto next_idx

save_max:
mov r7, r9

next_idx:
add r2, r2, r4
goto scan_loop

finish:
div r12, r5, r3
print r5
print r12
print r6
print r7
