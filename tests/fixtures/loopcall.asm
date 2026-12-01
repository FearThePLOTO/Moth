main:   addi $s0, $zero, 3
again:  jal  work
        addi $s0, $s0, -1
        bne  $s0, $zero, again
        j    done
work:   addu $v0, $a0, $a0
        jr   $ra
done:
 