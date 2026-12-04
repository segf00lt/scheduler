; Grava e le valores na memoria RAM (10 + 5 = 15)
set r0, 0
set r1, 1
set r2, 10
set r3, 5
store r2, r0
store r3, r1
load r4, r0
load r5, r1
add r6, r4, r5
print r6
