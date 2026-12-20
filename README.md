# SimuLab — Modular Computational Physics Laboratory

[![CI](https://github.com/QuantikIsa/Simulab/actions/workflows/ci.yml/badge.svg)](https://github.com/QuantikIsa/Simulab/actions/workflows/ci.yml)
[![Live Showcase](https://img.shields.io/badge/Live-simulab--qisa.vercel.app-105666?style=flat&logo=vercel&logoColor=F7F4D5)](https://simulab-qisa.vercel.app/)
[![License: MIT](https://img.shields.io/badge/License-MIT-839958.svg)](LICENSE)

**Language / Idioma:** [English](#english) · [Español](#español)

---

<a id="english"></a>

## English

**SimuLab** is a modular repository of numerical physics simulations written in **C**, validated with **MATLAB / GNU Octave / Python**, and presented through a lightweight **Astro + WebAssembly** web showcase.

* **Live Showcase:** [simulab-qisa.vercel.app](https://simulab-qisa.vercel.app/)
* **Portfolio:** [quantikisa.vercel.app](https://quantikisa.vercel.app)

### Repository Architecture

The monorepo strictly decouples the numerical physics core from the web presentation layer so each simulation can be audited, compiled, and reproduced independently:

```text
simulab/
├── .github/workflows/ci.yml        # Automated C11 build/run + Astro static build
├── simulations/                    # Self-contained computational physics modules
│   ├── turing-instabilities/       # 2D Brusselator reaction-diffusion (C11 + WASM)
│   └── bloch-sphere/               # Single-qubit SU(2) circuit & Bloch sphere (C11 + WASM)
└── web/                            # Static Astro 7 showcase (Vercel Root Directory)
    ├── public/wasm/                # Compiled WebAssembly modules
    ├── public/figures/             # Static figures served to simulation reports
    └── src/
        ├── content/simulations/    # MDX simulation reports (KaTeX rendered at build time)
        ├── components/             # Zero-framework UI components & WASM workbenches
        ├── scripts/                # Native TypeScript WebAssembly controllers
        └── pages/simulations/      # Dynamic routes generated via Content Collections
```

### Indexed Simulations

| Module | Physical Model & Numerical Method | Core Stack | Validation |
| :--- | :--- | :--- | :--- |
| [`turing-instabilities`](simulations/turing-instabilities/) | 2D Brusselator reaction-diffusion ($100 \times 100$ periodic lattice, explicit Euler $\Delta t = 0.01\ \text{s}$, 5-point discrete Laplacian, Box-Muller Gaussian noise $\sigma = 10^{-3}$) | C11, WebAssembly, MATLAB/Octave, Python | Linear stability via Jacobian ($\lambda_{1,2} = -0.1000 \pm 0.9950i$), dispersion relation $\lambda(k)$ ($k_{\max} = 0.5651$, $\lambda_{\max} = 0.0572$) vs. empirical fit ($\lambda_{\text{emp}} \approx 0.0520$) |
| [`bloch-sphere`](simulations/bloch-sphere/) | Single-qubit quantum circuit & 3D Bloch sphere (exact $2\times 2$ $\mathrm{SU}(2)$ unitary algebra for $X, Y, Z, H, S, T, R_x, R_y, R_z$, $\mathrm{SO}(3)$ geodesic arcs, `xorshift64*` Born-rule sampling) | C11, WebAssembly, Python | Norm conservation ($\vert{}\Vert{}\psi\Vert{}^2 - 1\vert{} < 10^{-12}$), algebraic gate identities ($H^2=I$, $HZH=X$, $S^2=Z$, $T^2=S$), Born-rule convergence over $10\,000$ shots |

*Architecture designed to host upcoming modules in statistical mechanics, electrodynamics, and quantum computing without refactoring the repository or web routing.*

### Quick Start & Reproducibility

#### 1. Native C11 Solvers & Validation

Requires `gcc` (C11) and `make`. Generated `.dat` files are gitignored and deterministically reproducible via `--seed`.

```bash
cd simulations/turing-instabilities   # or simulations/bloch-sphere
make
make run              # Runs with deterministic SEED=42
make run SEED=123     # Optional custom seed
```

Recompile a WebAssembly module (requires Emscripten `emcc`):

```bash
make wasm
```

#### 2. Local Web Showcase (Astro)

Requires **Node.js ≥ 22**.

```bash
cd web
npm ci
npm run dev           # Local preview at http://localhost:4321
npm run build         # Static production build in web/dist/
```

---

<a id="español"></a>

## Español

**SimuLab** es un repositorio modular de simulaciones de física computacional implementadas en **C**, validadas con **MATLAB / GNU Octave / Python** y presentadas mediante una interfaz web ligera en **Astro + WebAssembly**.

* **Demo en vivo:** [simulab-qisa.vercel.app](https://simulab-qisa.vercel.app/)
* **Portfolio:** [quantikisa.vercel.app](https://quantikisa.vercel.app)

### Arquitectura del repositorio

El monorepo separa de forma estricta el núcleo numérico de física computacional de la capa web, permitiendo auditar, compilar y reproducir cada simulación de manera independiente:

```text
simulab/
├── .github/workflows/ci.yml        # Compilación/ejecución automática en C11 + build de Astro
├── simulations/                    # Módulos autocontenidos de física computacional
│   ├── turing-instabilities/       # Reacción-difusión de Brusselator 2D (C11 + WASM)
│   └── bloch-sphere/               # Circuito cuántico de un qubit y esfera de Bloch (C11 + WASM)
└── web/                            # Interfaz estática en Astro 7 (Root Directory en Vercel)
    ├── public/wasm/                # Módulos WebAssembly compilados
    ├── public/figures/             # Figuras estáticas servidas en las fichas
    └── src/
        ├── content/simulations/    # Memorias MDX (ecuaciones KaTeX en tiempo de compilación)
        ├── components/             # Componentes UI sin framework y visores interactivos WASM
        ├── scripts/                # Controladores WebAssembly en TypeScript nativo
        └── pages/simulations/      # Rutas dinámicas generadas con Content Collections
```

### Simulaciones indexadas

| Módulo | Modelo físico y método numérico | Stack principal | Validación |
| :--- | :--- | :--- | :--- |
| [`turing-instabilities`](simulations/turing-instabilities/) | Reacción-difusión de Brusselator en 2D (red periódica $100 \times 100$, Euler explícito $\Delta t = 0.01\ \text{s}$, laplaciano discreto de 5 puntos, ruido gaussiano Box-Muller $\sigma = 10^{-3}$) | C11, WebAssembly, MATLAB/Octave, Python | Estabilidad lineal con matriz Jacobiana ($\lambda_{1,2} = -0.1000 \pm 0.9950i$), relación de dispersión $\lambda(k)$ ($k_{\max} = 0.5651$, $\lambda_{\max} = 0.0572$) frente a ajuste empírico ($\lambda_{\text{emp}} \approx 0.0520$) |
| [`bloch-sphere`](simulations/bloch-sphere/) | Circuito cuántico de un qubit y esfera de Bloch 3D (álgebra unitaria exacta $2\times 2$ en $\mathrm{SU}(2)$ para $X, Y, Z, H, S, T, R_x, R_y, R_z$, arcos geodésicos en $\mathrm{SO}(3)$ y muestreo de Born con `xorshift64*`) | C11, WebAssembly, Python | Conservación de la norma ($|\|\psi\|^2 - 1| < 10^{-12}$), identidades algebraicas ($H^2=I$, $HZH=X$, $S^2=Z$, $T^2=S$) y convergencia de la regla de Born en $10\,000$ medidas |

*Estructura diseñada para incorporar futuras simulaciones de mecánica estadística, electrodinámica y computación cuántica sin refactorizar el repositorio ni el enrutado web.*

### Inicio rápido y reproducibilidad

#### 1. Solvers nativos en C11 y validación

Requiere `gcc` (C11) y `make`. Los archivos `.dat` generados están excluidos en `.gitignore` y son reproducibles de forma determinista mediante `--seed`.

```bash
cd simulations/turing-instabilities   # o simulations/bloch-sphere
make
make run              # Ejecuta con semilla determinista SEED=42
make run SEED=123     # Semilla personalizada opcional
```

Recompilar un módulo WebAssembly (requiere Emscripten `emcc`):

```bash
make wasm
```

#### 2. Interfaz web local (Astro)

Requiere **Node.js ≥ 22**.

```bash
cd web
npm ci
npm run dev           # Vista previa local en http://localhost:4321
npm run build         # Build estático de producción en web/dist/
```

---

## Author / Autoría

**Isabel Villar García** — Physics & Computational Science Portfolio: [quantikisa.vercel.app](https://quantikisa.vercel.app)

## License / Licencia

MIT License — see [LICENSE](LICENSE).
