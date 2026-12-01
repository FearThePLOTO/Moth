main:   addi $a0, $zero, 3
        jal  count
        j    done
count:  addi $sp, $sp, -4
        sw   $ra, 0($sp)
        beq  $a0, $zero, out
        addi $a0, $a0, -1
        jal  count
out:    lw   $ra, 0($sp)
        addi $sp, $sp, 4
        jr   $ra
done:
