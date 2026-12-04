; Contagem regressiva simples de 3 ate 0
set r0, 3
set r1, 1

loop:
print r0
sub r0, r0, r1
lt r2, r0, r1
ifgoto r2, fim
goto loop

fim:
print r0
