.data
    name : .asciiz "name : PLOTO"
    ID : .asciiz "code : i mean who gaf"
    course : .asciiz "course : CSE321-computer-organization"
    nl : .asciiz "\n"

.text
main:
    li $v0, 4
    la $a0, name
    syscall
    
    # newline
    
    la $a0, nl
    syscall
    
    
    la $a0, ID
    syscall
    
    
    
    la $a0, nl
    syscall
    
    
    la $a0, course
    syscall

    

    li $v0, 10
    syscall
