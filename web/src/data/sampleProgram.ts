export const sampleProgram = `.data
msg:    .asciiz "Hello from Moth!\\n"

.text
.globl main
main:
    li    $v0, 4        # print string
    la    $a0, msg
    syscall

    li    $v0, 10       # exit
    syscall
`
