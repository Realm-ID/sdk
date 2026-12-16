package dev.realmid.sdk.split;

import org.junit.jupiter.api.Test;

import java.math.BigInteger;
import java.util.HashSet;
import java.util.Set;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.*;

/** Ordinary (non-timing) checks of how the dudect harness draws its inputs; see CtExpDudectTest. */
class CtExpDudectInputsTest {
    @Test
    void basesAreBelowTheModulusAndVaryPerCall() {
        BigInteger mod = CtExpDudectTest.modulus();
        Set<BigInteger> seen = new HashSet<>();
        for (int i = 0; i < 200; i++) {
            BigInteger b = CtExpDudectTest.randomBase(mod);
            assertTrue(b.signum() >= 0 && b.compareTo(mod) < 0, "base outside [0, mod)");
            seen.add(b);
        }
        assertEquals(200, seen.size(), "bases must not repeat across calls");
    }

    @Test
    void exp3KeepsTheFixedExponentAndVariesTheOther() {
        BigInteger mod = CtExpDudectTest.modulus();
        CtExpDudectTest.Subject s = CtExpDudectTest.exp3(mod);
        for (int i = 0; i < 20; i++) assertEquals(BigInteger.valueOf(3), s.fixedExp().get());
        assertEquals(20, distinct(s.randomExp(), 20));
    }

    @Test
    void avsbUsesTwoDifferentFixedFullWeightExponents() {
        CtExpDudectTest.Subject s = CtExpDudectTest.avsb(CtExpDudectTest.modulus());
        assertEquals(1, distinct(s.fixedExp(), 20));
        assertEquals(1, distinct(s.randomExp(), 20));
        assertNotEquals(s.fixedExp().get(), s.randomExp().get());
        assertEquals(2048, s.fixedExp().get().bitLength());
        assertEquals(2048, s.randomExp().get().bitLength());
    }

    private static int distinct(Supplier<BigInteger> src, int n) {
        Set<BigInteger> seen = new HashSet<>();
        for (int i = 0; i < n; i++) seen.add(src.get());
        return seen.size();
    }
}
