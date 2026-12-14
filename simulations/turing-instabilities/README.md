# Inestabilidades de Turing — Modelo de Reacción-Difusión de Brusselator (2D)

Simulación numérica en C y análisis matemático de la formación de patrones espaciales mediante **inestabilidades de Turing**. A través del estudio del modelo de reacción-difusión de Brusselator en una red bidimensional, se demuestra tanto computacional como analíticamente cómo un sistema en un estado estacionario inicialmente homogéneo puede romper su simetría espacial debido a la interacción competitiva entre un activador de difusión lenta y un inhibidor de difusión rápida, dando lugar a la morfogénesis de patrones espaciales.

---

## 1. Modelo matemático

Las ecuaciones dinámicas para la concentración del activador ($u$) y del inhibidor ($v$) vienen dadas por el sistema de reacción-difusión:

$$\frac{\partial u}{\partial t} = D_u \nabla^2 u + a - u + u^2 v$$

$$\frac{\partial v}{\partial t} = D_v \nabla^2 v + b - u^2 v$$

El estado estacionario homogéneo del sistema (equilibrio en ausencia de difusión) es:

$$(u_0, v_0) = \left(a + b,\; \frac{b}{(a + b)^2}\right)$$

La condición fundamental para la emergencia de patrones espaciales es que el inhibidor difunda mucho más rápido que el activador ($D_v \gg D_u$).

> **Nota técnica sobre nomenclatura:** En la literatura de sistemas dinámicos no lineales, esta forma trimolecular reducida se conoce estrictamente como el **modelo de Schnakenberg**, perteneciente a la misma familia autocatalítica ($2U + V \to 3U$) que el oscilador químico Brusselator de Prigogine–Lefever y gobernado por el mismo mecanismo morfogénico LALI.

---

## 2. Algoritmo numérico y decisiones de diseño (`src/brusselator.c`)

El código en C (`src/brusselator.c`) está estructurado como una única fuente de verdad capaz de compilar tanto a binario nativo (`gcc`) como a WebAssembly (`emcc` mediante `#ifdef __EMSCRIPTEN__`):

* **Discretización espacial y temporal:** El dominio se discretiza en una red bidimensional de $100 \times 100$. La integración temporal se realiza mediante el **método numérico de Euler explícito** con paso $dt = 0.01\ \text{s}$ hasta $T = 200\ \text{s}$ ($20\,000$ pasos), garantizando la estabilidad numérica.
* **Laplaciano discreto y significado físico:** El término de difusión espacial se calcula en cada nodo comparando la concentración de la celda con la de sus cuatro vecinas directas. Por la **Ley de Fick**, si el laplaciano es positivo el flujo neto de materia es hacia dentro de la celda; si es negativo, la celda central está más concentrada que su entorno y el flujo neto es hacia el exterior.
* **Condiciones periódicas de contorno:** Los bordes de la matriz están conectados topológicamente (geometría toroidal), evitando alteraciones artificiales en los márgenes de la simulación.
* **Perturbación inicial realista (Box-Muller):** Partiendo del estado estacionario homogéneo $(u_0, v_0)$, se introduce ruido gaussiano $\mathcal{N}(0, \sigma^2)$ con desviación típica $\sigma = 10^{-3}$ implementado mediante la **transformada de Box-Muller**, evitando usar un generador uniforme simple.
* **Gestión de memoria en C:** Dado que el tamaño de la red es una constante conocida ($L = 100$), las matrices bidimensionales se declaran como variables estáticas (`static`) en lugar de reservar memoria dinámica con `malloc`. Esto aloja las matrices fuera de la pila (*stack*), previniendo desbordamientos y manteniendo un código limpio.
* **Reproducibilidad:** La ruptura inicial de la simetría espacial depende de la semilla del generador aleatorio. Por ello, aunque la escala espacial $k_{\max}$ y la tasa teórica $\lambda_{\max}$ están fijadas por el modelo, la posición exacta de las manchas y el ajuste empírico de $\lambda$ presentan ligeras fluctuaciones entre ejecuciones. El binario nativo acepta una semilla determinista por línea de comandos (`--seed`, por defecto `42`).

Durante la ejecución nativa se exportan la amplitud temporal de la perturbación $A(t)$ (desviación cuadrática media RMS respecto al equilibrio), el vector de tiempos y 10 capturas (*frames*) espaciales del campo $u(x,y)$ cada $2000$ pasos temporales.

---

## 3. Compilación y ejecución

### Simulación numérica en C (nativa)

Compila con `gcc -std=c11 -O3 -Wall -Wextra -Werror` y genera los archivos `.dat` reproducibles en `data/`:

```bash
make
make run            # Ejecuta con la semilla determinista por defecto (SEED=42)
make run SEED=123   # Opcional: especificar otra semilla aleatoria
