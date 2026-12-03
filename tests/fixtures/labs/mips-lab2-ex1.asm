.data
p1 : .asciiz "Enter the first integer: "
p2 : .asciiz "Enter the second integer: "
p3 : .asciiz "result : "
nl : .asciiz "\n"


.text
main: 
    li $v0, 4
    la $a0, p1
    syscall

    li $v0, 5
    syscall
    
    move $t0, $v0

    li $v0, 4
    la $a0, p2
    syscall


    li $v0, 5
    syscall
    
    move $t1, $v0


    li $v0, 4
    la $a0, p3
    syscall

    add $a0, $t0, $t1

    li $v0, 1
    syscall

    li $v0, 4
    la $a0, nl
    syscall
    

    li $v0, 10
    syscall
