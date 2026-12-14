#include <stdlib.h>
#include <math.h>

#ifdef __EMSCRIPTEN__
#include <emscripten.h>
#define EXPORT EMSCRIPTEN_KEEPALIVE
#else
#include <stdio.h>
#include <string.h>
#define EXPORT
#endif

// Valores para la simulación
#define L 100           // Tamaño de la red (LxL)
#define T_TOTAL 200.0   // Tiempo total de simulación
#define SIGMA 0.001     // Desviación estándar para la perturbación inicial (10^-3)
#define PI 3.14159265358979323846

double DU = 1.0;        // Coeficiente de difusión del activador (u)
double DV = 10.0;       // Coeficiente de difusión del inhibidor (v)
double A = 0.1;         // Tasa de producción constante a
double B = 0.9;         // Tasa de control del inhibidor b
double DT = 0.01;       // Paso temporal (dt)

static double u[L][L];
static double v[L][L];
static double next_u[L][L];
static double next_v[L][L];

// GENERACIÓN DE RUIDO GAUSSIANO
// Implementación del algoritmo de Box-Muller para generar las perturbaciones
double generar_ruido_gaussiano(double media, double sigma) {
    double u1 = (double)rand() / RAND_MAX;
    double u2 = (double)rand() / RAND_MAX;

    if (u1 <= 1e-7) u1 = 1e-7; // Evitamos un log(0)

    double z0 = sqrt(-2.0 * log(u1)) * cos(2.0 * PI * u2);
    return media + z0 * sigma;
}

// FUNCIÓN DE EXPORTACIÓN para JS
// Permite cambiar los parámetros de la simulación desde el navegador
EXPORT
void set_params(double new_a, double new_b, double new_du, double new_dv) {
    A = new_a;
    B = new_b;
    DU = new_du;
    DV = new_dv;
}

// FUNCIÓN DE INICIALIZACIÓN
// Inicializa las matrices u y v con valores iniciales y perturbaciones aleatorias
EXPORT
void init_simulation(void) {
    // Cálculo del estado estacionario homogéneo (equilibrio sin difusión)
    double u0 = A + B;
    double v0 = B / (pow(A + B, 2));

    // Introducimos pequeñas perturbaciones aleatorias para activar los modos inestables
    for (int i = 0; i < L; i++) {
        for (int j = 0; j < L; j++) {
            // Se añade ruido gaussiano de media 0 y sigma 10^-3
            u[i][j] = u0 + generar_ruido_gaussiano(0.0, SIGMA);
            v[i][j] = v0 + generar_ruido_gaussiano(0.0, SIGMA);
        }
    }
}

// FUNCIÓN DE PASO
// Calcula el bloque de iteraciones y devuelve el control al navegador para que pueda renderizar la simulación
EXPORT
void step_simulation(int pasos_por_frame) {
    double lap_u, lap_v;

    for (int paso = 0; paso < pasos_por_frame; paso++) {
        // Calcular laplacianos y actualizar (Método de Euler)
        for (int i = 0; i < L; i++) {
            for (int j = 0; j < L; j++) {
                // Condiciones de contorno periódicas
                int i_mas = (i + 1) % L;
                int i_menos = (i - 1 + L) % L;
                int j_mas = (j + 1) % L;
                int j_menos = (j - 1 + L) % L;

                // Cálculo del laplaciano discreto
                lap_u = u[i_mas][j] + u[i_menos][j] + u[i][j_mas] + u[i][j_menos] - 4.0 * u[i][j];
                lap_v = v[i_mas][j] + v[i_menos][j] + v[i][j_mas] + v[i][j_menos] - 4.0 * v[i][j];

                double u_cuadrado_v = u[i][j] * u[i][j] * v[i][j];

                // Ecuaciones de reacción-difusión discretizadas por el método de Euler explícito
                next_u[i][j] = u[i][j] + DT * (DU * lap_u + A - u[i][j] + u_cuadrado_v);
                next_v[i][j] = v[i][j] + DT * (DV * lap_v + B - u_cuadrado_v);
            }
        }

        // Actualizamos el estado del "tejido"
        for (int i = 0; i < L; i++) {
            for (int j = 0; j < L; j++) {
                u[i][j] = next_u[i][j];
                v[i][j] = next_v[i][j];
            }
        }
    }
}

// EXPORTAR MEMORIA
// Devuelve el puntero de la matriz para que JS la dibuje
EXPORT
double* get_u_array(void) {
    return &u[0][0];
}

#ifndef __EMSCRIPTEN__
int main(int argc, char *argv[]) {
    unsigned int seed = 42U;
    const char *out_dir = "data";

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--seed") == 0 && i + 1 < argc) {
            seed = (unsigned int)strtoul(argv[++i], NULL, 10);
        } else if (strcmp(argv[i], "--out") == 0 && i + 1 < argc) {
            out_dir = argv[++i];
        }
    }

    double u0 = A + B;
    double amplitud;

    int num_pasos = (int)(T_TOTAL / DT + 0.5);
    int intervalo_guardado = 2000; // Frecuencia de exportación para guardar un frame cada 2000 pasos

    srand(seed);
    init_simulation();

    // Apertura de archivos para almacenar los datos
    char amp_path[512];
    char time_path[512];
    snprintf(amp_path, sizeof(amp_path), "%s/amplitude.dat", out_dir);
    snprintf(time_path, sizeof(time_path), "%s/time.dat", out_dir);

    FILE *f_amp = fopen(amp_path, "w");
    FILE *f_time = fopen(time_path, "w");

    if (f_amp == NULL || f_time == NULL) {
        printf("Error al crear los archivos de salida principales.\n");
        if (f_amp != NULL) fclose(f_amp);
        if (f_time != NULL) fclose(f_time);
        return 1;
    }

    int n_archivos = 1; // Contador para nombrar los archivos u_i.dat

    // Integración (Método de Euler explícito)
    for (int paso = 1; paso <= num_pasos; paso++) {
        double suma_cuadrados = 0.0; // Acumulador para la perturbación RMS

        for (int i = 0; i < L; i++) {
            for (int j = 0; j < L; j++) {
                // Acumulamos la desviación
                double diff = u[i][j] - u0;
                suma_cuadrados += (diff * diff);
            }
        }

        // Cálculo de la amplitud, desviación cuadrática media (RMS) respecto al equilibrio
        amplitud = sqrt(suma_cuadrados / (L * L));
        fprintf(f_amp, "%f\n", amplitud);
        fprintf(f_time, "%f\n", paso * DT);

        step_simulation(1);

        // Guardamos los frames
        if (paso % intervalo_guardado == 0 && n_archivos <= 10) {
            char filename[512];
            snprintf(filename, sizeof(filename), "%s/u_%d.dat", out_dir, n_archivos);
            FILE *f_u = fopen(filename, "w");
            if (f_u != NULL) {
                for (int i = 0; i < L; i++) {
                    for (int j = 0; j < L; j++)
                        fprintf(f_u, "%f ", u[i][j]);
                    fprintf(f_u, "\n");
                }
                fclose(f_u);
                printf("Guardado frame %d en t=%.2fs\n", n_archivos, paso * DT);
            } else {
                printf("Error al guardar el frame %d\n", n_archivos);
            }
            n_archivos++;
        }
    }

    fclose(f_amp);
    fclose(f_time);
    printf("Simulación completa\n");

    return 0;
}
#endif