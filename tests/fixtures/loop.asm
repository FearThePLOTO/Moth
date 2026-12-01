        li   $t0, 0
        li   $t1, 5
loop:   add  $t0, $t0, $t1
        addi $t1, $t1, -1
        bne  $t1, $zero, loop
        j    end
end:
