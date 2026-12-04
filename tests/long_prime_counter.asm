; Programa longo: conta e imprime todos os primos no intervalo [2, 15]
set r0, 2
set r1, 16
set r2, 1
set r3, 2
set r4, 0
set r12, 0

candidate_loop:
gte r5, r0, r1
ifgoto r5, summary
mov r6, r3

divisor_loop:
mul r7, r6, r6
lt r8, r0, r7
ifgoto r8, is_prime
div r9, r0, r6
mul r10, r9, r6
sub r11, r0, r10
gte r8, r12, r11
ifgoto r8, next_candidate
add r6, r6, r2
goto divisor_loop

is_prime:
store r0, r4
add r4, r4, r2
print r0

next_candidate:
add r0, r0, r2
goto candidate_loop

summary:
set r13, 0
set r14, 0

sum_primes_loop:
gte r5, r13, r4
ifgoto r5, finish
load r15, r13
add r14, r14, r15
add r13, r13, r2
goto sum_primes_loop

finish:
print r4
print r14
