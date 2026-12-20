"""
Quantitative validation and figure generation for the Bloch Sphere module.
Reads deterministic CLI output from data/ and writes publication-ready plots
matching the SimuLab palette into figures/ and web/public/figures/bloch/.
"""

from pathlib import Path
import shutil
import numpy as np
import matplotlib.pyplot as plt

# SimuLab color palette
BEIGE = "#F7F4D5"
DARK_GREEN = "#0A3323"
MIDNIGHT = "#105666"
MOSS = "#839958"
ROSY = "#D3968C"

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
FIG_DIR = ROOT / "figures"
WEB_FIG_DIR = ROOT.parent.parent / "web" / "public" / "figures" / "bloch"

TOL = 1e-12


def load_identities(path: Path):
    identities, infidelities, norm_errors = [], [], []
    with path.open() as f:
        next(f)
        for line in f:
            parts = line.strip().split()
            identities.append(parts[0])
            infidelities.append(float(parts[2]))
            norm_errors.append(float(parts[3]))
    return identities, np.array(infidelities), np.array(norm_errors)


def validate_and_plot():
    FIG_DIR.mkdir(parents=True, exist_ok=True)
    WEB_FIG_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Verify gate identities and norm conservation
    ids, infid, norm_err = load_identities(DATA_DIR / "identities.dat")
    trace = np.loadtxt(DATA_DIR / "circuit_trace.dat", skiprows=1)
    trace_norm_err = np.max(np.abs(trace[:, 12] - 1.0))

    max_infid = float(np.max(infid))
    max_norm_err = float(max(np.max(norm_err), trace_norm_err))

    print(f"[CHECK] Max algebraic identity infidelity : {max_infid:.3e} (tol < {TOL:.0e})")
    print(f"[CHECK] Max norm conservation error       : {max_norm_err:.3e} (tol < {TOL:.0e})")
    assert max_infid < TOL, f"Identity check failed: {max_infid}"
    assert max_norm_err < TOL, f"Norm conservation failed: {max_norm_err}"

    # 2. Verify Born rule convergence
    born = np.loadtxt(DATA_DIR / "born_shots.dat", skiprows=1)
    shots = born[:, 0]
    emp_p0, emp_p1 = born[:, 1], born[:, 2]
    th_p0, th_p1 = born[0, 3], born[0, 4]
    final_err = abs(emp_p0[-1] - th_p0)
    sigma_final = np.sqrt(th_p0 * th_p1 / shots[-1])
    print(f"[CHECK] Born rule P(|0>) after {int(shots[-1])} shots: emp={emp_p0[-1]:.5f}, th={th_p0:.5f}, |err|={final_err:.5f} (1σ={sigma_final:.5f})")
    assert final_err < 4.0 * sigma_final, "Born rule deviation exceeds 4 sigma"

    plt.rcParams.update({
        "font.family": "monospace",
        "axes.edgecolor": DARK_GREEN,
        "axes.linewidth": 1.6,
        "xtick.color": DARK_GREEN,
        "ytick.color": DARK_GREEN,
        "text.color": DARK_GREEN,
    })

    # --- Figure 1: Born Rule Convergence ---
    fig, ax = plt.subplots(figsize=(6.8, 4.4), dpi=180)
    fig.patch.set_facecolor(BEIGE)
    ax.set_facecolor("#FCFBF0")

    sigma_band = np.sqrt(th_p0 * th_p1 / shots)
    ax.fill_between(shots, th_p0 - 2 * sigma_band, th_p0 + 2 * sigma_band,
                    color=MOSS, alpha=0.22, label=r"$\pm 2\sigma$ binomial envelope")
    ax.axhline(th_p0, color=DARK_GREEN, linestyle="--", linewidth=1.6,
               label=rf"Theoretical $P(|0\rangle) = |\alpha|^2 = {th_p0:.4f}$")
    ax.plot(shots, emp_p0, color=MIDNIGHT, linewidth=2.0,
            label=r"Empirical $P(|0\rangle)$ (C11 CLI)")

    ax.axhline(th_p1, color=ROSY, linestyle="--", linewidth=1.4,
               label=rf"Theoretical $P(|1\rangle) = |\beta|^2 = {th_p1:.4f}$")
    ax.plot(shots, emp_p1, color="#A16F67", linewidth=1.8,
            label=r"Empirical $P(|1\rangle)$")

    ax.set_xscale("log")
    ax.set_ylim(-0.02, 1.04)
    ax.set_xlabel("Number of Projective Measurements (N)", fontweight="bold")
    ax.set_ylabel("Outcome Probability", fontweight="bold")
    ax.set_title("Born Rule Convergence — Circuit H·T·H |0⟩", fontweight="bold", pad=10)
    ax.grid(True, which="both", linestyle=":", alpha=0.45, color=DARK_GREEN)
    ax.legend(fontsize=7.5, frameon=True, facecolor=BEIGE, edgecolor=DARK_GREEN, loc="center right")

    fig1_path = FIG_DIR / "born_convergence.png"
    fig.tight_layout()
    fig.savefig(fig1_path, facecolor=BEIGE)
    plt.close(fig)

    # --- Figure 2: Gate Identities & Norm Error ---
    unique_ids = ["H2=I", "HZH=X", "S2=Z", "T2=S"]
    labels = [r"$H^2 = I$", r"$HZH = X$", r"$S^2 = Z$", r"$T^2 = S$"]
    max_infid_per_id = [
        max(1e-17, float(np.max([infid[i] for i, name in enumerate(ids) if name == u])))
        for u in unique_ids
    ]
    max_norm_per_id = [
        max(1e-17, float(np.max([norm_err[i] for i, name in enumerate(ids) if name == u])))
        for u in unique_ids
    ]

    x = np.arange(len(unique_ids))
    width = 0.35

    fig, ax = plt.subplots(figsize=(6.8, 4.4), dpi=180)
    fig.patch.set_facecolor(BEIGE)
    ax.set_facecolor("#FCFBF0")

    ax.bar(x - width / 2, max_infid_per_id, width, color=MIDNIGHT, edgecolor=DARK_GREEN, linewidth=1.4,
           label=r"Max infidelity $1 - |\langle \psi_{\mathrm{ref}} | \psi \rangle|^2$")
    ax.bar(x + width / 2, max_norm_per_id, width, color=MOSS, edgecolor=DARK_GREEN, linewidth=1.4,
           label=r"Max norm error $|\|\psi\|^2 - 1|$")
    ax.axhline(TOL, color=ROSY, linestyle="--", linewidth=1.8, label=r"Tolerance threshold ($10^{-12}$)")

    ax.set_yscale("log")
    ax.set_ylim(1e-17, 1e-10)
    ax.set_xticks(x)
    ax.set_xticklabels(labels, fontweight="bold")
    ax.set_ylabel("Absolute Numerical Error (log scale)", fontweight="bold")
    ax.set_title("SU(2) Gate Identities & Unitarity Verification", fontweight="bold", pad=10)
    ax.grid(True, axis="y", linestyle=":", alpha=0.45, color=DARK_GREEN)
    ax.legend(fontsize=8, frameon=True, facecolor=BEIGE, edgecolor=DARK_GREEN, loc="upper right")

    fig2_path = FIG_DIR / "gate_identities.png"
    fig.tight_layout()
    fig.savefig(fig2_path, facecolor=BEIGE)
    plt.close(fig)

    # Sync figures to web/public/figures/bloch/
    for src_fig in (fig1_path, fig2_path):
        shutil.copy2(src_fig, WEB_FIG_DIR / src_fig.name)

    print(f"[OK] Saved figures to {FIG_DIR} and {WEB_FIG_DIR}")


if __name__ == "__main__":
    validate_and_plot()
