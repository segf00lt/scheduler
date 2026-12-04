; Calcula 2^3 = 8 em um laco curto
set r0, 1
set r1, 2
set r2, 3
set r3, 1

loop:
lt r4, r2, r3
ifgoto r4, fim
mul r0, r0, r1
sub r2, r2, r3
goto loop

fim:
print r0
