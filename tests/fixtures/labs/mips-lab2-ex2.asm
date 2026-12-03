.data
label1 : .asciiz "Enter an integer: "
pos : .asciiz "Positive"
ne : .asciiz "Negative"
zr : .asciiz "Zero"
nl : .asciiz "\n"

.text

main:
    li $v0, 4
    la $a0, label1
    syscall

    li $v0, 5
    syscall

    bgt $v0, $0, lblPos
    blt $v0, $0, lblNe
    j zero



lblPos:
    la $a0, pos
    j endif

lblNe:
    la $a0, ne
    j endif

zero:
    la $a0, zr

endif:
    li $v0, 4
    syscall


    la $a0, nl 
    syscall

    li $v0, 10
    syscall
