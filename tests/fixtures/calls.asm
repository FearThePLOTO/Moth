main:   addi $a0, $zero, 3
        jal  double
        addi $t1, $v0, 0
        jal  double
        addi $t2, $v0, 0
        j    done
double: addu $v0, $a0, $a0
        addu $a0, $v0, $zero
        jr   $ra
done:
