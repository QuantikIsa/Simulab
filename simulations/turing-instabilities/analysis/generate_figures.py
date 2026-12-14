"""
Réplica en Python de plot_results.m y stability_analysis.m.
Genera las figuras en inglés dentro de ../figures/ a partir de ../data/.
"""

from pathlib import Path
import numpy as np
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
FIG_DIR = BASE_DIR / "figures"
FIG_DIR.mkdir(exist_ok=True)

# Paleta Parula equivalente a MATLAB y al visor WebAssembly
PARULA_STOPS = [
    (53 / 255, 42 / 255, 135 / 255),
    (15 / 255, 92 / 255, 221 / 255),
    (18 / 255, 125 / 255, 216 / 255),
    (7 / 255, 156 / 255, 207 / 255),
    (33 / 255, 175 / 255, 171 / 255),
    (97 / 255, 189 / 255, 126 / 255),
    (173 / 255, 195 / 255, 75 / 255),
    (234 / 255, 196 / 255, 24 / 255),
    (249 / 255, 251 / 255, 14 / 255),
]
PARULA_CMAP = LinearSegmentedColormap.from_list("parula", PARULA_STOPS)

plt.rcParams.update({
    "axes.grid": True,
    "grid.alpha": 0.3,
    "savefig.dpi": 200,
    "savefig.bbox": "tight",
})


def plot_results() -> float:
    # 2.1 Visualización del patrón (rango global fijo)
    frames = [np.loadtxt(DATA_DIR / f"u_{i}.dat") for i in range(1, 11)]
    u_min = min(f.min() for f in frames)
    u_max = max(f.max() for f in frames)

    fig, ax = plt.subplots(figsize=(6, 5.2))
    im = ax.imshow(frames[-1], origin="upper", vmin=u_min, vmax=u_max, cmap=PARULA_CMAP)
    fig.colorbar(im, ax=ax)
    ax.grid(False)
    ax.set_title("Activator Field u(x, y) — Frame 10")
    ax.set_xlabel("x (pixels)")
    ax.set_ylabel("y (pixels)")
    fig.savefig(FIG_DIR / "pattern_final.png")
    plt.close(fig)

    # 2.2 Evolución temporal de la perturbación y ajuste exponencial
    t = np.loadtxt(DATA_DIR / "time.dat")
    amp = np.loadtxt(DATA_DIR / "amplitude.dat")

    indices = (t >= 10.0) & (t <= 135.0)
    p = np.polyfit(t[indices], np.log(amp[indices]), 1)
    lambda_sim = float(p[0])
    recta_ajuste = np.exp(np.polyval(p, t[indices]))

    fig, ax = plt.subplots(figsize=(7, 4.8))
    ax.semilogy(t, amp, "b-", lw=1.6, label="Simulation data A(t)")
    ax.semilogy(
        t[indices], recta_ajuste, "r--", lw=2.0,
        label=rf"Exponential fit ($\lambda = {lambda_sim:.4f}$)"
    )
    ax.set_title("Exponential Growth (Semilogarithmic Scale)")
    ax.set_xlabel("Time t (s)")
    ax.set_ylabel("Perturbation Amplitude A(t)")
    ax.legend(loc="lower right")
    fig.savefig(FIG_DIR / "growth_rate.png")
    plt.close(fig)

    return lambda_sim


def stability_analysis() -> tuple[float, float]:
    # 3.1 Matriz Jacobiana sin difusión
    a, b = 0.1, 0.9
    J = np.array([
        [(b - a) / (a + b), (a + b) ** 2],
        [-2.0 * b / (a + b), -(a + b) ** 2],
    ])

    # 3.2 Relación de dispersión con difusión
    du, dv = 1.0, 10.0
    k_vals = np.linspace(0.0, 2.0, 500)
    lambda_k = np.empty_like(k_vals)

    for i, k in enumerate(k_vals):
        D = np.diag([du * k**2, dv * k**2])
        M_k = J - D
        lambda_k[i] = np.max(np.real(np.linalg.eigvals(M_k)))

    idx_max = int(np.argmax(lambda_k))
    k_max = float(k_vals[idx_max])
    max_lambda = float(lambda_k[idx_max])

    fig, ax = plt.subplots(figsize=(7, 4.8))
    ax.plot(k_vals, lambda_k, "b-", lw=2.0, label=r"Dispersion relation $\lambda(k)$")
    ax.plot(k_max, max_lambda, "ro", ms=7, label=r"$k_{max}$ (Most unstable mode)")
    ax.axhline(0.0, color="k", ls="--", lw=1.1, label=r"Stability threshold ($\lambda = 0$)")
    ax.set_title(r"Dispersion Relation $\lambda(k)$ — Turing Instability")
    ax.set_xlabel("Wavenumber k (rad/pixel)")
    ax.set_ylabel(r"Dominant Eigenvalue Real Part $\mathrm{Re}(\lambda)$")
    ax.set_xlim(0.0, 2.0)
    ax.legend(loc="lower left")
    fig.savefig(FIG_DIR / "dispersion_relation.png")
    plt.close(fig)

    return k_max, max_lambda


if __name__ == "__main__":
    lam_sim = plot_results()
    k_max, lam_max = stability_analysis()
    print(f"Tasa de crecimiento en simulación (lambda) = {lam_sim:.4f}")
    print(f"k_max = {k_max:.4f} rad/pixel | lambda_max = {lam_max:.4f}")
