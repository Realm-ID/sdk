package dev.realmid.sdk.split;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.math.BigInteger;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.function.Function;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.*;

/**
 * dudect-style timing test of the constant-time ladder (R27); ported from sdk/go ctexp_dudect_test.go.
 * Tagged "dudect": excluded from `gradle test`, run with `./gradlew dudect`.
 * Knobs (env): DUDECT_N measurements per class (default 3000), DUDECT_T |t| limit (default 10).
 *
 * Two gate subjects, BOTH with a FRESH random base (< modulus) drawn per call in BOTH classes, prepared outside
 * the timed region (fixed secret, varying public message); both must pass:
 *   exp3  class A = fixed LOW-weight exponent (3), class B = fresh random exponent
 *   avsb  two fixed full-weight random exponents A and B drawn at startup (neither class varies its exponent)
 * Interleaved randomly; per-call ns; crops at 50/75/90/97 percentiles plus uncropped; Welch t; max |t| must stay
 * under the limit. A leaky square-and-multiply positive control, measured on exp3 the same way, must reach
 * |t| >= 10 or the verdict is vacuous. A JIT warm-up precedes every measurement.
 *
 * Why the base varies (sdk DECISIONS 2026-12-14 for ts, 2026-12-16 for this port): with ONE base for a whole run
 * the fixed class replays an identical trace of intermediate values on every call, and some shared-runner CPUs run
 * an exactly repeated trace measurably slower. ts showed it on Intel Xeon runners (a constant base failed there, a
 * random base passed everywhere). That this is the Java cause too is LIKELY, NOT PROVEN: the Java job logged no
 * CPU before this change. The limit, N and the attempt count are unchanged.
 *
 * Noise: on a shared CI host one run can read max|t| >> 10 on identical code (1.28 and 11.19 on one commit).
 * The verdict is therefore the MINIMUM over up to DUDECT_RUNS (default 3) independent measurements, stopping at
 * the first under the limit (dudect's own advice for noisy hosts). A real data-dependent leak is in EVERY run,
 * so the minimum stays high; a scheduling spike is in one. The positive control is ONE run: the leak scores
 * ~1900 against a limit of 10, so noise cannot hide it, and extra control runs would only add job time (the
 * Java CI job has a 25 minute cap; one measurement took ~100 s on the runner, so the worst case, both subjects
 * at all 3 attempts plus the control, is about 12 minutes).
 */
@Tag("dudect")
class CtExpDudectTest {
    interface ExpFn { BigInteger apply(BigInteger base, BigInteger exp, BigInteger mod); }

    /** Where each class's exponent comes from; the base is always drawn fresh per call, see {@link #randomBase}. */
    record Subject(Supplier<BigInteger> fixedExp, Supplier<BigInteger> randomExp) { }

    static final SecureRandom R = new SecureRandom();
    static final BigInteger THREE = BigInteger.valueOf(3);
    /** Two fixed full-weight exponents drawn once at startup: the A-vs-B subject varies neither class's exponent. */
    static final BigInteger EXP_A = new BigInteger(2048, R).setBit(2047);
    static final BigInteger EXP_B = new BigInteger(2048, R).setBit(2047);

    static int env(String name, int def) {
        String s = System.getenv(name);
        if (s != null) try { int n = Integer.parseInt(s); if (n > 0) return n; } catch (NumberFormatException ignored) { }
        return def;
    }

    static double welchT(double[] a, double[] b) {
        double ma = mean(a), mb = mean(b);
        double den = Math.sqrt(var(a, ma) / a.length + var(b, mb) / b.length);
        return den == 0 ? 0 : (ma - mb) / den;
    }

    static double mean(double[] x) { double s = 0; for (double v : x) s += v; return s / x.length; }

    static double var(double[] x, double m) { double s = 0; for (double v : x) s += (v - m) * (v - m); return s / (x.length - 1); }

    static double maxT(double[] fixed, double[] random) {
        double[] all = new double[fixed.length + random.length];
        System.arraycopy(fixed, 0, all, 0, fixed.length);
        System.arraycopy(random, 0, all, fixed.length, random.length);
        Arrays.sort(all);
        double best = Math.abs(welchT(fixed, random));
        for (double p : new double[]{0.5, 0.75, 0.9, 0.97}) {
            double cut = all[(int) (p * (all.length - 1))];
            double[] f = Arrays.stream(fixed).filter(v -> v <= cut).toArray();
            double[] r = Arrays.stream(random).filter(v -> v <= cut).toArray();
            if (f.length > 10 && r.length > 10) best = Math.max(best, Math.abs(welchT(f, r)));
        }
        return best;
    }

    static BigInteger modulus() {
        return new BigInteger(2048, R).setBit(0).setBit(2047);
    }

    /** A fresh public base in [0, mod): drawn per call, in both classes, outside the timed region. */
    static BigInteger randomBase(BigInteger mod) {
        return new BigInteger(mod.bitLength(), R).mod(mod);
    }

    /** Subject exp3: fixed low-weight exponent 3 against a fresh random exponent. */
    static Subject exp3(BigInteger mod) { return new Subject(() -> THREE, () -> randomExp(mod)); }

    /** Subject A-vs-B: two fixed full-weight exponents, neither class varies its exponent. */
    static Subject avsb(BigInteger mod) { return new Subject(() -> EXP_A, () -> EXP_B); }

    static double measure(ExpFn fn, Function<BigInteger, Subject> subjectFor, int n) {
        BigInteger mod = modulus();
        Subject subject = subjectFor.apply(mod);
        BigInteger sink = BigInteger.ZERO;
        for (int i = 0; i < Math.max(300, n / 5); i++) { // JIT warm-up, both classes
            sink = sink.xor(fn.apply(randomBase(mod), (i % 2 == 0 ? subject.fixedExp() : subject.randomExp()).get(), mod));
        }
        double[] fixed = new double[n], random = new double[n];
        int nf = 0, nr = 0;
        while (nf < n || nr < n) {
            boolean useFixed = R.nextBoolean();
            if (useFixed && nf >= n) useFixed = false;
            else if (!useFixed && nr >= n) useFixed = true;
            BigInteger base = randomBase(mod); // prepared outside the timed region
            BigInteger exp = (useFixed ? subject.fixedExp() : subject.randomExp()).get();
            long t0 = System.nanoTime();
            BigInteger out = fn.apply(base, exp, mod);
            long d = System.nanoTime() - t0;
            sink = sink.xor(out);
            if (useFixed) fixed[nf++] = d; else random[nr++] = d;
        }
        assertNotNull(sink);
        return maxT(fixed, random);
    }

    /** Smallest max|t| over up to {@code runs} measurements, stopping early once one is under {@code limit}. */
    static double minOverRuns(ExpFn fn, Function<BigInteger, Subject> subjectFor, int n, int runs, double limit) {
        double best = Double.MAX_VALUE;
        for (int i = 0; i < runs; i++) {
            best = Math.min(best, measure(fn, subjectFor, n));
            if (best < limit) break;
        }
        return best;
    }

    static BigInteger randomExp(BigInteger mod) {
        return new BigInteger(mod.subtract(BigInteger.ONE).bitLength(), R).mod(mod.subtract(BigInteger.ONE)).add(BigInteger.ONE);
    }

    /** POSITIVE CONTROL: square-and-multiply that skips the multiply on a zero bit. */
    static BigInteger leaky(BigInteger base, BigInteger exp, BigInteger mod) {
        BigInteger r = BigInteger.ONE;
        for (int i = exp.bitLength() - 1; i >= 0; i--) {
            r = r.multiply(r).mod(mod);
            if (exp.testBit(i)) r = r.multiply(base).mod(mod);
        }
        return r;
    }

    @Test
    void harnessDetectsLeak() {
        double got = measure(CtExpDudectTest::leaky, CtExpDudectTest::exp3, env("DUDECT_N", 3000));
        System.out.printf("DUDECT positive control (leaky square-and-multiply): max|t|=%.1f%n", got);
        assertTrue(got >= 10, "harness is blind: leaky control gave max|t|=" + got + "; the verdict would be vacuous");
    }

    @Test
    void ctExpIsConstantTime() {
        BigInteger mod = modulus();
        BigInteger base = mod.shiftRight(3), e = randomExp(mod);
        assertEquals(base.modPow(e, mod), CtExp.exp(base, e, mod), "CtExp wrong; refusing to time it");
        assertEquals(base.modPow(THREE, mod), CtExp.exp(base, THREE, mod), "CtExp(3) wrong; refusing to time it");
        double limit = env("DUDECT_T", 10);
        int n = env("DUDECT_N", 3000), runs = env("DUDECT_RUNS", 3);
        double tv = minOverRuns(CtExp::exp, CtExpDudectTest::exp3, n, runs, limit);
        System.out.printf("DUDECT ctExp exp3 fixed-vs-random: max|t|=%.2f (limit %.0f)%n", tv, limit);
        double ab = minOverRuns(CtExp::exp, CtExpDudectTest::avsb, n, runs, limit);
        System.out.printf("DUDECT ctExp A-vs-B: max|t|=%.2f (limit %.0f)%n", ab, limit);
        assertTrue(tv < limit, "CtExp timing depends on the exponent (exp3): max|t|=" + tv);
        assertTrue(ab < limit, "CtExp timing depends on the exponent (A-vs-B): max|t|=" + ab);
    }
}
