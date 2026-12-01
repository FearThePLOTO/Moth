main:   jal  f
        addi $t1, $zero, 1
        j    done
f:      addu $t0, $ra, $zero
        jr   $t0
done:
