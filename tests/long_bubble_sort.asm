; Programa longo: ordenacao Bubble Sort na RAM [30, 10, 40, 20] -> [10, 20, 30, 40]
set r0, 0
set r1, 30
store r1, r0
set r0, 1
set r1, 10
store r1, r0
set r0, 2
set r1, 40
store r1, r0
set r0, 3
set r1, 20
store r1, r0

set r10, 1
set r11, 3
set r2, 0

outer_loop:
gte r8, r2, r11
ifgoto r8, print_setup
set r3, 0
sub r12, r11, r2

inner_loop:
gte r8, r3, r12
ifgoto r8, outer_next
add r4, r3, r10
load r5, r3
load r6, r4
lt r9, r6, r5
ifgoto r9, swap_items
goto inner_next

swap_items:
store r6, r3
store r5, r4

inner_next:
add r3, r3, r10
goto inner_loop

outer_next:
add r2, r2, r10
goto outer_loop

print_setup:
set r2, 0
set r13, 4

print_loop:
gte r8, r2, r13
ifgoto r8, done
load r5, r2
print r5
add r2, r2, r10
goto print_loop

done:
mov r0, r13
