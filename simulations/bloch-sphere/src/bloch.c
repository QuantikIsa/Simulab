#include <stdlib.h>
#include <math.h>
#include <stdint.h>

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#define EXPORT EMSCRIPTEN_KEEPALIVE
#else
#include <stdio.h>
#include <string.h>
#define EXPORT
#endif

#define MAX_GATES 12
#define STEP_STRIDE 12
#define AXIS_STRIDE 4
#define PI 3.14159265358979323846
#define INV_SQRT2 0.70710678118654752440

/* Gate type IDs */
#define GATE_X  0
#define GATE_Y  1
#define GATE_Z  2
#define GATE_H  3
#define GATE_S  4
#define GATE_T  5
#define GATE_RX 6
#define GATE_RY 7
#define GATE_RZ 8

/* Initial state IDs */
#define INIT_ZERO   0
#define INIT_ONE    1
#define INIT_PLUS   2
#define INIT_MINUS  3
#define INIT_PLUS_I 4

typedef struct {
    double re;
    double im;
} Complex;

typedef struct {
    Complex alpha;
    Complex beta;
} QubitState;

typedef struct {
    int type;
    double angle_deg;
} GateOp;

static int g_init_state = INIT_ZERO;
static int g_num_gates = 0;
static GateOp g_circuit[MAX_GATES];

/*
 * Contiguous flat buffers exposed to WebAssembly via HEAPF64:
 * step_results[k]: [alpha_re, alpha_im, beta_re, beta_im, bx, by, bz, theta, phi, p0, p1, norm2]
 * gate_axes[k]:    [nx, ny, nz, angle_rad]
 */
static double g_step_results[(MAX_GATES + 1) * STEP_STRIDE];
static double g_gate_axes[MAX_GATES * AXIS_STRIDE];

/* Deterministic xorshift64* PRNG for cross-platform reproducibility */
static uint64_t g_rng_state = 42ULL;

static double rng_uniform(void) {
    uint64_t x = g_rng_state;
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    g_rng_state = x;
    uint64_t val = x * 2685821657736338717ULL;
    return (double)(val >> 11) * (1.0 / 9007199254740992.0);
}

static Complex c_add(Complex a, Complex b) {
    Complex r = { a.re + b.re, a.im + b.im };
    return r;
}

static Complex c_mul(Complex a, Complex b) {
    Complex r = {
        a.re * b.re - a.im * b.im,
        a.re * b.im + a.im * b.re
    };
    return r;
}

static double c_abs2(Complex a) {
    return a.re * a.re + a.im * a.im;
}

static QubitState make_init_state(int id) {
    QubitState s;
    switch (id) {
        case INIT_ONE:
            s.alpha = (Complex){ 0.0, 0.0 };
            s.beta  = (Complex){ 1.0, 0.0 };
            break;
        case INIT_PLUS:
            s.alpha = (Complex){ INV_SQRT2, 0.0 };
            s.beta  = (Complex){ INV_SQRT2, 0.0 };
            break;
        case INIT_MINUS:
            s.alpha = (Complex){ INV_SQRT2, 0.0 };
            s.beta  = (Complex){ -INV_SQRT2, 0.0 };
            break;
        case INIT_PLUS_I:
            s.alpha = (Complex){ INV_SQRT2, 0.0 };
            s.beta  = (Complex){ 0.0, INV_SQRT2 };
            break;
        case INIT_ZERO:
        default:
            s.alpha = (Complex){ 1.0, 0.0 };
            s.beta  = (Complex){ 0.0, 0.0 };
            break;
    }
    return s;
}

static void get_gate_matrix_and_axis(
    int type,
    double angle_deg,
    Complex m[2][2],
    double axis[4]
) {
    double rad = angle_deg * PI / 180.0;
    double c = cos(rad * 0.5);
    double s = sin(rad * 0.5);

    switch (type) {
        case GATE_X:
            m[0][0] = (Complex){ 0.0, 0.0 }; m[0][1] = (Complex){ 1.0, 0.0 };
            m[1][0] = (Complex){ 1.0, 0.0 }; m[1][1] = (Complex){ 0.0, 0.0 };
            axis[0] = 1.0; axis[1] = 0.0; axis[2] = 0.0; axis[3] = PI;
            break;
        case GATE_Y:
            m[0][0] = (Complex){ 0.0, 0.0 }; m[0][1] = (Complex){ 0.0, -1.0 };
            m[1][0] = (Complex){ 0.0, 1.0 }; m[1][1] = (Complex){ 0.0, 0.0 };
            axis[0] = 0.0; axis[1] = 1.0; axis[2] = 0.0; axis[3] = PI;
            break;
        case GATE_Z:
            m[0][0] = (Complex){ 1.0, 0.0 }; m[0][1] = (Complex){ 0.0, 0.0 };
            m[1][0] = (Complex){ 0.0, 0.0 }; m[1][1] = (Complex){ -1.0, 0.0 };
            axis[0] = 0.0; axis[1] = 0.0; axis[2] = 1.0; axis[3] = PI;
            break;
        case GATE_H:
            m[0][0] = (Complex){ INV_SQRT2, 0.0 }; m[0][1] = (Complex){ INV_SQRT2, 0.0 };
            m[1][0] = (Complex){ INV_SQRT2, 0.0 }; m[1][1] = (Complex){ -INV_SQRT2, 0.0 };
            axis[0] = INV_SQRT2; axis[1] = 0.0; axis[2] = INV_SQRT2; axis[3] = PI;
            break;
        case GATE_S:
            m[0][0] = (Complex){ 1.0, 0.0 }; m[0][1] = (Complex){ 0.0, 0.0 };
            m[1][0] = (Complex){ 0.0, 0.0 }; m[1][1] = (Complex){ 0.0, 1.0 };
            axis[0] = 0.0; axis[1] = 0.0; axis[2] = 1.0; axis[3] = PI * 0.5;
            break;
        case GATE_T:
            m[0][0] = (Complex){ 1.0, 0.0 }; m[0][1] = (Complex){ 0.0, 0.0 };
            m[1][0] = (Complex){ 0.0, 0.0 }; m[1][1] = (Complex){ INV_SQRT2, INV_SQRT2 };
            axis[0] = 0.0; axis[1] = 0.0; axis[2] = 1.0; axis[3] = PI * 0.25;
            break;
        case GATE_RX:
            m[0][0] = (Complex){ c, 0.0 };   m[0][1] = (Complex){ 0.0, -s };
            m[1][0] = (Complex){ 0.0, -s };  m[1][1] = (Complex){ c, 0.0 };
            axis[0] = 1.0; axis[1] = 0.0; axis[2] = 0.0; axis[3] = rad;
            break;
        case GATE_RY:
            m[0][0] = (Complex){ c, 0.0 };   m[0][1] = (Complex){ -s, 0.0 };
            m[1][0] = (Complex){ s, 0.0 };   m[1][1] = (Complex){ c, 0.0 };
            axis[0] = 0.0; axis[1] = 1.0; axis[2] = 0.0; axis[3] = rad;
            break;
        case GATE_RZ:
        default:
            m[0][0] = (Complex){ c, -s };    m[0][1] = (Complex){ 0.0, 0.0 };
            m[1][0] = (Complex){ 0.0, 0.0 }; m[1][1] = (Complex){ c, s };
            axis[0] = 0.0; axis[1] = 0.0; axis[2] = 1.0; axis[3] = rad;
            break;
    }
}

static QubitState apply_matrix(QubitState s, Complex m[2][2]) {
    QubitState out;
    out.alpha = c_add(c_mul(m[0][0], s.alpha), c_mul(m[0][1], s.beta));
    out.beta  = c_add(c_mul(m[1][0], s.alpha), c_mul(m[1][1], s.beta));
    return out;
}

static void store_step(int step_idx, QubitState s) {
    double p0 = c_abs2(s.alpha);
    double p1 = c_abs2(s.beta);
    double norm2 = p0 + p1;

    double bx = 2.0 * (s.alpha.re * s.beta.re + s.alpha.im * s.beta.im);
    double by = 2.0 * (s.alpha.re * s.beta.im - s.alpha.im * s.beta.re);
    double bz = p0 - p1;

    double bz_clamped = bz > 1.0 ? 1.0 : (bz < -1.0 ? -1.0 : bz);
    double theta = acos(bz_clamped);
    double phi = atan2(by, bx);
    if (phi < 0.0) phi += 2.0 * PI;
    if (hypot(bx, by) < 1e-12) phi = 0.0;

    double *dst = &g_step_results[step_idx * STEP_STRIDE];
    dst[0]  = s.alpha.re;
    dst[1]  = s.alpha.im;
    dst[2]  = s.beta.re;
    dst[3]  = s.beta.im;
    dst[4]  = bx;
    dst[5]  = by;
    dst[6]  = bz;
    dst[7]  = theta;
    dst[8]  = phi;
    dst[9]  = p0;
    dst[10] = p1;
    dst[11] = norm2;
}

EXPORT
void bloch_seed_rng(unsigned int seed) {
    g_rng_state = (seed == 0U) ? 42ULL : (uint64_t)seed;
}

EXPORT
void bloch_reset(int init_state_id) {
    if (init_state_id < INIT_ZERO || init_state_id > INIT_PLUS_I) {
        init_state_id = INIT_ZERO;
    }
    g_init_state = init_state_id;
}

EXPORT
void bloch_clear_gates(void) {
    g_num_gates = 0;
}

EXPORT
int bloch_add_gate(int gate_type, double angle_deg) {
    if (g_num_gates >= MAX_GATES) {
        return -1;
    }
    if (gate_type < GATE_X || gate_type > GATE_RZ) {
        return -1;
    }
    g_circuit[g_num_gates].type = gate_type;
    g_circuit[g_num_gates].angle_deg = angle_deg;
    g_num_gates++;
    return g_num_gates;
}

EXPORT
int bloch_remove_gate(int index) {
    if (index < 0 || index >= g_num_gates) {
        return -1;
    }
    for (int i = index; i < g_num_gates - 1; i++) {
        g_circuit[i] = g_circuit[i + 1];
    }
    g_num_gates--;
    return g_num_gates;
}

EXPORT
void bloch_evaluate(void) {
    QubitState current = make_init_state(g_init_state);
    store_step(0, current);

    for (int i = 0; i < g_num_gates; i++) {
        Complex m[2][2];
        double axis[4];
        get_gate_matrix_and_axis(g_circuit[i].type, g_circuit[i].angle_deg, m, axis);

        double *ax_dst = &g_gate_axes[i * AXIS_STRIDE];
        ax_dst[0] = axis[0];
        ax_dst[1] = axis[1];
        ax_dst[2] = axis[2];
        ax_dst[3] = axis[3];

        current = apply_matrix(current, m);
        store_step(i + 1, current);
    }
}

EXPORT
int bloch_get_num_gates(void) {
    return g_num_gates;
}

EXPORT
double* bloch_get_steps_ptr(void) {
    return g_step_results;
}

EXPORT
double* bloch_get_axes_ptr(void) {
    return g_gate_axes;
}

EXPORT
int bloch_measure_once(int step_idx) {
    if (step_idx < 0 || step_idx > g_num_gates) {
        step_idx = g_num_gates;
    }
    double p0 = g_step_results[step_idx * STEP_STRIDE + 9];
    return (rng_uniform() < p0) ? 0 : 1;
}

EXPORT
int bloch_measure_shots(int step_idx, int n_shots) {
    if (step_idx < 0 || step_idx > g_num_gates) {
        step_idx = g_num_gates;
    }
    if (n_shots <= 0) {
        return 0;
    }
    double p0 = g_step_results[step_idx * STEP_STRIDE + 9];
    int count_zero = 0;
    for (int i = 0; i < n_shots; i++) {
        if (rng_uniform() < p0) {
            count_zero++;
        }
    }
    return count_zero;
}

#ifndef __EMSCRIPTEN__
static double state_infidelity(QubitState a, QubitState b) {
    /* |<a|b>|^2 = |a0* b0 + a1* b1|^2 */
    double re = (a.alpha.re * b.alpha.re + a.alpha.im * b.alpha.im) +
                (a.beta.re  * b.beta.re  + a.beta.im  * b.beta.im);
    double im = (a.alpha.re * b.alpha.im - a.alpha.im * b.alpha.re) +
                (a.beta.re  * b.beta.im  - a.beta.im  * b.beta.re);
    double fidelity = re * re + im * im;
    return fabs(1.0 - fidelity);
}

static QubitState eval_sequence(int init_id, const int *gates, int n_gates) {
    QubitState s = make_init_state(init_id);
    for (int i = 0; i < n_gates; i++) {
        Complex m[2][2];
        double axis[4];
        get_gate_matrix_and_axis(gates[i], 0.0, m, axis);
        s = apply_matrix(s, m);
    }
    return s;
}

int main(int argc, char *argv[]) {
    unsigned int seed = 42U;
    int total_shots = 10000;
    const char *out_dir = "data";

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--seed") == 0 && i + 1 < argc) {
            seed = (unsigned int)strtoul(argv[++i], NULL, 10);
        } else if (strcmp(argv[i], "--shots") == 0 && i + 1 < argc) {
            total_shots = atoi(argv[++i]);
        } else if (strcmp(argv[i], "--out") == 0 && i + 1 < argc) {
            out_dir = argv[++i];
        }
    }

    bloch_seed_rng(seed);

    /* 1. Verify algebraic gate identities across basis states */
    char id_path[512];
    snprintf(id_path, sizeof(id_path), "%s/identities.dat", out_dir);
    FILE *f_id = fopen(id_path, "w");
    if (f_id == NULL) {
        fprintf(stderr, "Error: could not open %s\n", id_path);
        return 1;
    }
    fprintf(f_id, "identity init_state infidelity norm_error\n");

    const int seq_hh[]  = { GATE_H, GATE_H };
    const int seq_hzh[] = { GATE_H, GATE_Z, GATE_H };
    const int seq_x[]   = { GATE_X };
    const int seq_ss[]  = { GATE_S, GATE_S };
    const int seq_z[]   = { GATE_Z };
    const int seq_tt[]  = { GATE_T, GATE_T };
    const int seq_s[]   = { GATE_S };

    for (int st = INIT_ZERO; st <= INIT_PLUS_I; st++) {
        QubitState s_init = make_init_state(st);

        QubitState s_hh = eval_sequence(st, seq_hh, 2);
        fprintf(f_id, "H2=I %d %.16e %.16e\n", st,
                state_infidelity(s_hh, s_init),
                fabs(c_abs2(s_hh.alpha) + c_abs2(s_hh.beta) - 1.0));

        QubitState s_hzh = eval_sequence(st, seq_hzh, 3);
        QubitState s_x   = eval_sequence(st, seq_x, 1);
        fprintf(f_id, "HZH=X %d %.16e %.16e\n", st,
                state_infidelity(s_hzh, s_x),
                fabs(c_abs2(s_hzh.alpha) + c_abs2(s_hzh.beta) - 1.0));

        QubitState s_ss = eval_sequence(st, seq_ss, 2);
        QubitState s_z  = eval_sequence(st, seq_z, 1);
        fprintf(f_id, "S2=Z %d %.16e %.16e\n", st,
                state_infidelity(s_ss, s_z),
                fabs(c_abs2(s_ss.alpha) + c_abs2(s_ss.beta) - 1.0));

        QubitState s_tt = eval_sequence(st, seq_tt, 2);
        QubitState s_s  = eval_sequence(st, seq_s, 1);
        fprintf(f_id, "T2=S %d %.16e %.16e\n", st,
                state_infidelity(s_tt, s_s),
                fabs(c_abs2(s_tt.alpha) + c_abs2(s_tt.beta) - 1.0));
    }
    fclose(f_id);

    /* 2. Reference interference circuit: |0> -> H -> T -> H */
    bloch_reset(INIT_ZERO);
    bloch_clear_gates();
    bloch_add_gate(GATE_H, 0.0);
    bloch_add_gate(GATE_T, 0.0);
    bloch_add_gate(GATE_H, 0.0);
    bloch_evaluate();

    char trace_path[512];
    snprintf(trace_path, sizeof(trace_path), "%s/circuit_trace.dat", out_dir);
    FILE *f_trace = fopen(trace_path, "w");
    if (f_trace == NULL) {
        fprintf(stderr, "Error: could not open %s\n", trace_path);
        return 1;
    }
    fprintf(f_trace, "step alpha_re alpha_im beta_re beta_im bx by bz theta phi p0 p1 norm2\n");
    for (int k = 0; k <= g_num_gates; k++) {
        const double *r = &g_step_results[k * STEP_STRIDE];
        fprintf(f_trace, "%d %.12f %.12f %.12f %.12f %.12f %.12f %.12f %.12f %.12f %.12f %.12f %.15f\n",
                k, r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11]);
    }
    fclose(f_trace);

    /* 3. Born rule statistical convergence over N projective measurements */
    char born_path[512];
    snprintf(born_path, sizeof(born_path), "%s/born_shots.dat", out_dir);
    FILE *f_born = fopen(born_path, "w");
    if (f_born == NULL) {
        fprintf(stderr, "Error: could not open %s\n", born_path);
        return 1;
    }

    double p0_th = g_step_results[g_num_gates * STEP_STRIDE + 9];
    double p1_th = g_step_results[g_num_gates * STEP_STRIDE + 10];
    fprintf(f_born, "shot emp_p0 emp_p1 th_p0 th_p1\n");

    int c0 = 0;
    for (int n = 1; n <= total_shots; n++) {
        if (bloch_measure_once(g_num_gates) == 0) {
            c0++;
        }
        /* Record densely at small N and every 50 shots thereafter */
        if (n <= 100 || n % 50 == 0 || n == total_shots) {
            double emp0 = (double)c0 / (double)n;
            double emp1 = 1.0 - emp0;
            fprintf(f_born, "%d %.8f %.8f %.8f %.8f\n", n, emp0, emp1, p0_th, p1_th);
        }
    }
    fclose(f_born);

    printf("Bloch Sphere validation complete (seed=%u, shots=%d, P(|0>)=%.6f, emp=%.6f)\n",
           seed, total_shots, p0_th, (double)c0 / (double)total_shots);
    return 0;
}
#endif
