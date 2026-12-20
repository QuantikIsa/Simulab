# Single-Qubit Quantum Circuit & Bloch Sphere (`bloch-sphere`)

Self-contained C11 solver and validation suite for exact single-qubit statevector evolution in $\mathrm{SU}(2)$, its geometric representation on the Bloch sphere in $\mathrm{SO}(3)$, and projective measurement sampling under the Born rule.

## Physical Model

A pure single-qubit state is represented as a normalized complex vector in $\mathbb{C}^2$:

$$
|\psi\rangle = \alpha|0\rangle + \beta|1\rangle, \qquad |\alpha|^2 + |\beta|^2 = 1
$$

Its Bloch vector $\vec{r} = (x, y, z) \in S^2$ is computed from the Pauli expectation values:

$$
x = 2\operatorname{Re}(\alpha^*\beta), \qquad y = 2\operatorname{Im}(\alpha^*\beta), \qquad z = |\alpha|^2 - |\beta|^2
$$

Supported unitary operations include Pauli gates ($X, Y, Z$), Hadamard ($H$), phase gates ($S, T$), and arbitrary axis rotations $R_x(\theta)$, $R_y(\theta)$, $R_z(\theta)$ for circuits up to 12 gates.

## Build, Run & Validate

```bash
cd simulations/bloch-sphere
make
make run SEED=42 SHOTS=10000
python3 analysis/validate_bloch.py
```

## Compile WebAssembly Module

Requires Emscripten (`emcc`):

```bash
make wasm
```
