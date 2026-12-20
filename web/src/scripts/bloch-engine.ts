interface BlochWasmModule {
    HEAPF64: Float64Array;
    _bloch_seed_rng(seed: number): void;
    _bloch_reset(initStateId: number): void;
    _bloch_clear_gates(): void;
    _bloch_add_gate(gateType: number, angleDeg: number): number;
    _bloch_remove_gate(index: number): number;
    _bloch_evaluate(): void;
    _bloch_get_num_gates(): number;
    _bloch_get_steps_ptr(): number;
    _bloch_get_axes_ptr(): number;
    _bloch_measure_once(stepIdx: number): number;
    _bloch_measure_shots(stepIdx: number, nShots: number): number;
}

declare global {
    interface Window {
        createBlochModule?: (options?: {
            locateFile?: (path: string) => string;
        }) => Promise<BlochWasmModule>;
    }
}

type GateName = 'X' | 'Y' | 'Z' | 'H' | 'S' | 'T' | 'Rx' | 'Ry' | 'Rz';

interface Vec3 {
    x: number;
    y: number;
    z: number;
}

interface StepSnapshot {
    alphaRe: number;
    alphaIm: number;
    betaRe: number;
    betaIm: number;
    bx: number;
    by: number;
    bz: number;
    theta: number;
    phi: number;
    p0: number;
    p1: number;
    norm2: number;
}

interface GateAxis {
    nx: number;
    ny: number;
    nz: number;
    angle: number;
}

interface GateItem {
    type: GateName;
    typeId: number;
    angleDeg: number;
    label: string;
    desc: string;
}

interface ActiveAnim {
    fromStep: number;
    toStep: number;
    gateIndex: number;
    direction: 1 | -1;
    startTime: number;
    duration: number;
}

const MAX_GATES = 12;
const STEP_STRIDE = 12;
const AXIS_STRIDE = 4;
const SPEEDS = [0.5, 1, 2] as const;

const INIT_LABELS = ['|0⟩', '|1⟩', '|+⟩', '|-⟩', '|+i⟩'] as const;

const GATE_IDS: Record<GateName, number> = {
    X: 0,
    Y: 1,
    Z: 2,
    H: 3,
    S: 4,
    T: 5,
    Rx: 6,
    Ry: 7,
    Rz: 8,
};

function makeGateItem(type: GateName, angleDeg = 0): GateItem {
    const typeId = GATE_IDS[type];
    switch (type) {
        case 'X':
            return { type, typeId, angleDeg: 0, label: 'X', desc: 'X: 180° rotation around X-axis (Bit Flip)' };
        case 'Y':
            return { type, typeId, angleDeg: 0, label: 'Y', desc: 'Y: 180° rotation around Y-axis (Bit + Phase Flip)' };
        case 'Z':
            return { type, typeId, angleDeg: 0, label: 'Z', desc: 'Z: 180° rotation around Z-axis (Phase Flip)' };
        case 'H':
            return { type, typeId, angleDeg: 0, label: 'H', desc: 'H: 180° rotation around (X+Z)/√2 axis' };
        case 'S':
            return { type, typeId, angleDeg: 0, label: 'S', desc: 'S: +90° (π/2) rotation around Z-axis' };
        case 'T':
            return { type, typeId, angleDeg: 0, label: 'T', desc: 'T: +45° (π/4) rotation around Z-axis' };
        case 'Rx': {
            const sign = angleDeg >= 0 ? '+' : '';
            return { type, typeId, angleDeg, label: `Rx(${angleDeg}°)`, desc: `Rx(${sign}${angleDeg}°): ${sign}${angleDeg}° rotation around X-axis` };
        }
        case 'Ry': {
            const sign = angleDeg >= 0 ? '+' : '';
            return { type, typeId, angleDeg, label: `Ry(${angleDeg}°)`, desc: `Ry(${sign}${angleDeg}°): ${sign}${angleDeg}° rotation around Y-axis` };
        }
        case 'Rz': {
            const sign = angleDeg >= 0 ? '+' : '';
            return { type, typeId, angleDeg, label: `Rz(${angleDeg}°)`, desc: `Rz(${sign}${angleDeg}°): ${sign}${angleDeg}° rotation around Z-axis` };
        }
    }
}

interface PresetDef {
    initIdx: number;
    gates: Array<{ type: GateName; angleDeg?: number }>;
}

const PRESETS: Record<string, PresetDef> = {
    hzh:          { initIdx: 0, gates: [{ type: 'H' }, { type: 'Z' }, { type: 'H' }] },
    interference: { initIdx: 0, gates: [{ type: 'H' }, { type: 'T' }, { type: 'H' }] },
    phasewalk:    { initIdx: 0, gates: [{ type: 'H' }, { type: 'S' }, { type: 'T' }, { type: 'X' }] },
    customrot:    { initIdx: 0, gates: [{ type: 'Ry', angleDeg: 60 }, { type: 'Rz', angleDeg: 90 }, { type: 'Rx', angleDeg: 45 }] },
};

function rotateRodrigues(v: Vec3, n: Vec3, angle: number): Vec3 {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const dot = v.x * n.x + v.y * n.y + v.z * n.z;
    const cx = n.y * v.z - n.z * v.y;
    const cy = n.z * v.x - n.x * v.z;
    const cz = n.x * v.y - n.y * v.x;
    return {
        x: v.x * c + cx * s + n.x * dot * (1 - c),
        y: v.y * c + cy * s + n.y * dot * (1 - c),
        z: v.z * c + cz * s + n.z * dot * (1 - c),
    };
}

function formatKet(s: StepSnapshot): string {
    if (s.bz > 0.999) return '1.00|0⟩ + 0.00|1⟩';
    if (s.bz < -0.999) return '0.00|0⟩ + 1.00|1⟩';

    const magA = Math.sqrt(Math.max(0, s.p0));
    const magB = Math.sqrt(Math.max(0, s.p1));
    const phiA = Math.atan2(s.alphaIm, s.alphaRe);
    const phiB = Math.atan2(s.betaIm, s.betaRe);
    let relPhi = phiB - phiA;
    while (relPhi <= -Math.PI) relPhi += 2 * Math.PI;
    while (relPhi > Math.PI) relPhi -= 2 * Math.PI;

    const deg = Math.round((relPhi * 180) / Math.PI);
    if (Math.abs(deg) <= 1) return `${magA.toFixed(2)}|0⟩ + ${magB.toFixed(2)}|1⟩`;
    if (Math.abs(Math.abs(deg) - 180) <= 1) return `${magA.toFixed(2)}|0⟩ - ${magB.toFixed(2)}|1⟩`;
    if (deg === 90) return `${magA.toFixed(2)}|0⟩ + ${magB.toFixed(2)}i|1⟩`;
    if (deg === -90) return `${magA.toFixed(2)}|0⟩ - ${magB.toFixed(2)}i|1⟩`;
    const sign = deg >= 0 ? '+' : '-';
    return `${magA.toFixed(2)}|0⟩ + ${magB.toFixed(2)}e^(${sign}i${Math.abs(deg)}°)|1⟩`;
}

function setSignedBar(el: HTMLElement | null, val: number): void {
    if (!el) return;
    const clamped = Math.max(-1, Math.min(1, val));
    const pct = Math.abs(clamped) * 50;
    if (clamped >= 0) {
        el.style.left = '50%';
        el.style.width = `${pct.toFixed(1)}%`;
    } else {
        el.style.left = `${(50 - pct).toFixed(1)}%`;
        el.style.width = `${pct.toFixed(1)}%`;
    }
}

function loadEmscriptenScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const existing = document.getElementById('wasm-bloch-script') as HTMLScriptElement | null;
        if (existing) {
            if (window.createBlochModule) {
                resolve();
                return;
            }
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error('Failed to load Bloch WASM glue script')), { once: true });
            return;
        }

        const script = document.createElement('script');
        script.id = 'wasm-bloch-script';
        script.src = src;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`Failed to load ${src}`));
        document.body.appendChild(script);
    });
}

export async function mountBlochWorkbench(root: HTMLElement): Promise<void> {
    const canvas = root.querySelector<HTMLCanvasElement>('[data-bloch-canvas]');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const elGateCounter = root.querySelector<HTMLElement>('[data-gate-counter]');
    const elClearCircuit = root.querySelector<HTMLButtonElement>('[data-clear-circuit]');
    const elWireStep0 = root.querySelector<HTMLButtonElement>('[data-wire-step0]');
    const elWireGates = root.querySelector<HTMLElement>('[data-wire-gates]');
    const elWireEmpty = root.querySelector<HTMLElement>('[data-wire-empty]');
    const elPaletteHint = root.querySelector<HTMLElement>('[data-palette-hint]');
    const elRotSlider = root.querySelector<HTMLInputElement>('[data-rot-slider]');
    const elRotReadout = root.querySelector<HTMLElement>('[data-rot-readout]');

    const elBtnJumpStart = root.querySelector<HTMLButtonElement>('[data-btn-jump-start]');
    const elBtnPrev = root.querySelector<HTMLButtonElement>('[data-btn-prev]');
    const elBtnRun = root.querySelector<HTMLButtonElement>('[data-btn-run]');
    const elBtnNext = root.querySelector<HTMLButtonElement>('[data-btn-next]');
    const elBtnJumpEnd = root.querySelector<HTMLButtonElement>('[data-btn-jump-end]');
    const elBtnSpeed = root.querySelector<HTMLButtonElement>('[data-btn-speed]');

    const elBlochStepBadge = root.querySelector<HTMLElement>('[data-bloch-step-badge]');
    const elBlochCaption = root.querySelector<HTMLElement>('[data-bloch-caption]');
    const elCollapseBadge = root.querySelector<HTMLElement>('[data-collapse-badge]');
    const elResetView = root.querySelector<HTMLButtonElement>('[data-reset-view]');
    const elLoadingOverlay = root.querySelector<HTMLElement>('[data-bloch-loading]');

    const elNormBadge = root.querySelector<HTMLElement>('[data-norm-badge]');
    const elReadoutKet = root.querySelector<HTMLElement>('[data-readout-ket]');
    const elReadoutTheta = root.querySelector<HTMLElement>('[data-readout-theta]');
    const elReadoutPhi = root.querySelector<HTMLElement>('[data-readout-phi]');
    const elValX = root.querySelector<HTMLElement>('[data-val-x]');
    const elValY = root.querySelector<HTMLElement>('[data-val-y]');
    const elValZ = root.querySelector<HTMLElement>('[data-val-z]');
    const elBarX = root.querySelector<HTMLElement>('[data-bar-x]');
    const elBarY = root.querySelector<HTMLElement>('[data-bar-y]');
    const elBarZ = root.querySelector<HTMLElement>('[data-bar-z]');

    const elProb0Txt = root.querySelector<HTMLElement>('[data-prob-0-txt]');
    const elProb1Txt = root.querySelector<HTMLElement>('[data-prob-1-txt]');
    const elProb0Bar = root.querySelector<HTMLElement>('[data-prob-0-bar]');
    const elProb1Bar = root.querySelector<HTMLElement>('[data-prob-1-bar]');
    const elShotsTotal = root.querySelector<HTMLElement>('[data-shots-total]');
    const elLastOutcome = root.querySelector<HTMLElement>('[data-last-outcome]');
    const elShots0Cnt = root.querySelector<HTMLElement>('[data-shots-0-cnt]');
    const elShots1Cnt = root.querySelector<HTMLElement>('[data-shots-1-cnt]');
    const elShots0Emp = root.querySelector<HTMLElement>('[data-shots-0-emp]');
    const elShots1Emp = root.querySelector<HTMLElement>('[data-shots-1-emp]');
    const elShots0Th = root.querySelector<HTMLElement>('[data-shots-0-th]');
    const elShots1Th = root.querySelector<HTMLElement>('[data-shots-1-th]');
    const elHist0Bar = root.querySelector<HTMLElement>('[data-hist-0-bar]');
    const elHist1Bar = root.querySelector<HTMLElement>('[data-hist-1-bar]');
    const elMeasure1 = root.querySelector<HTMLButtonElement>('[data-measure-1]');
    const elMeasure100 = root.querySelector<HTMLButtonElement>('[data-measure-100]');
    const elClearShots = root.querySelector<HTMLButtonElement>('[data-clear-shots]');

    const elExecLogBody = root.querySelector<HTMLElement>('[data-exec-log-body]');

    await loadEmscriptenScript('/wasm/bloch/bloch.js');
    if (!window.createBlochModule) {
        if (elBlochCaption) elBlochCaption.textContent = 'STATUS: WASM ERROR';
        return;
    }

    const wasm = await window.createBlochModule({
        locateFile: (path: string) =>
            path.endsWith('.wasm') ? '/wasm/bloch/bloch.wasm' : path,
    });

    wasm._bloch_seed_rng((Date.now() & 0xffffffff) >>> 0);
    elLoadingOverlay?.classList.add('hidden');

    // Application state
    let initStateIdx = 0;
    let circuit: GateItem[] = [makeGateItem('H'), makeGateItem('T'), makeGateItem('H')];
    let steps: StepSnapshot[] = [];
    let axes: GateAxis[] = [];
    let currentStep = 3;

    let selectedRotDeg = 90;
    let speedIdx = 1;
    let isRunning = false;
    let activeAnim: ActiveAnim | null = null;

    let shots0 = 0;
    let shots1 = 0;
    let collapseFlashUntil = 0;
    let collapseOutcome: number | null = null;

    // 3D Orbit camera
    let camAzimuth = 0.68;
    let camElevation = 0.36;
    let isDragging = false;
    let lastDragX = 0;
    let lastDragY = 0;
    let rafId: number | null = null;

    const recomputeCircuit = (): void => {
        wasm._bloch_reset(initStateIdx);
        wasm._bloch_clear_gates();
        for (const g of circuit) {
            wasm._bloch_add_gate(g.typeId, g.angleDeg);
        }
        wasm._bloch_evaluate();

        const n = wasm._bloch_get_num_gates();
        const stepsOffset = wasm._bloch_get_steps_ptr() >> 3;
        const axesOffset = wasm._bloch_get_axes_ptr() >> 3;
        const heap = wasm.HEAPF64;

        steps = [];
        for (let k = 0; k <= n; k++) {
            const base = stepsOffset + k * STEP_STRIDE;
            steps.push({
                alphaRe: heap[base],
                alphaIm: heap[base + 1],
                betaRe: heap[base + 2],
                betaIm: heap[base + 3],
                bx: heap[base + 4],
                by: heap[base + 5],
                bz: heap[base + 6],
                theta: heap[base + 7],
                phi: heap[base + 8],
                p0: heap[base + 9],
                p1: heap[base + 10],
                norm2: heap[base + 11],
            });
        }

        axes = [];
        for (let k = 0; k < n; k++) {
            const base = axesOffset + k * AXIS_STRIDE;
            axes.push({
                nx: heap[base],
                ny: heap[base + 1],
                nz: heap[base + 2],
                angle: heap[base + 3],
            });
        }

        if (currentStep > n) {
            currentStep = n;
        }
    };

    const updateMeasurementUI = (p0: number, p1: number): void => {
        const total = shots0 + shots1;
        const emp0 = total > 0 ? (shots0 / total) * 100 : 0;
        const emp1 = total > 0 ? (shots1 / total) * 100 : 0;

        if (elShotsTotal) elShotsTotal.textContent = String(total);
        if (elShots0Cnt) elShots0Cnt.textContent = String(shots0);
        if (elShots1Cnt) elShots1Cnt.textContent = String(shots1);
        if (elShots0Emp) elShots0Emp.textContent = `${emp0.toFixed(1)}%`;
        if (elShots1Emp) elShots1Emp.textContent = `${emp1.toFixed(1)}%`;
        if (elShots0Th) elShots0Th.textContent = `${(p0 * 100).toFixed(1)}%`;
        if (elShots1Th) elShots1Th.textContent = `${(p1 * 100).toFixed(1)}%`;
        if (elHist0Bar) elHist0Bar.style.width = `${emp0.toFixed(1)}%`;
        if (elHist1Bar) elHist1Bar.style.width = `${emp1.toFixed(1)}%`;
    };

    const updateStateReadout = (vec: Vec3, exact: StepSnapshot | null): void => {
        const zClamped = Math.max(-1, Math.min(1, vec.z));
        const theta = exact ? exact.theta : Math.acos(zClamped);
        let phi = exact ? exact.phi : Math.atan2(vec.y, vec.x);
        if (!exact) {
            if (phi < 0) phi += 2 * Math.PI;
            if (Math.hypot(vec.x, vec.y) < 1e-3) phi = 0;
        }

        if (elReadoutTheta) {
            elReadoutTheta.textContent = `${((theta * 180) / Math.PI).toFixed(1)}° (${(theta / Math.PI).toFixed(2)}π)`;
        }
        if (elReadoutPhi) {
            elReadoutPhi.textContent = `${((phi * 180) / Math.PI).toFixed(1)}° (${(phi / Math.PI).toFixed(2)}π)`;
        }

        if (elValX) elValX.textContent = vec.x.toFixed(3);
        if (elValY) elValY.textContent = vec.y.toFixed(3);
        if (elValZ) elValZ.textContent = vec.z.toFixed(3);
        setSignedBar(elBarX, vec.x);
        setSignedBar(elBarY, vec.y);
        setSignedBar(elBarZ, vec.z);

        if (exact) {
            if (elReadoutKet) elReadoutKet.textContent = `|ψ⟩ = ${formatKet(exact)}`;
            if (elNormBadge) elNormBadge.textContent = `‖ψ‖² = ${exact.norm2.toFixed(4)}`;
        }

        const p0 = exact ? exact.p0 : Math.max(0, Math.min(1, (1 + zClamped) * 0.5));
        const p1 = exact ? exact.p1 : 1 - p0;
        if (elProb0Txt) elProb0Txt.textContent = `${(p0 * 100).toFixed(1)}%`;
        if (elProb1Txt) elProb1Txt.textContent = `${(p1 * 100).toFixed(1)}%`;
        if (elProb0Bar) elProb0Bar.style.width = `${(p0 * 100).toFixed(1)}%`;
        if (elProb1Bar) elProb1Bar.style.width = `${(p1 * 100).toFixed(1)}%`;

        updateMeasurementUI(p0, p1);
    };

    const stopPlayback = (): void => {
        isRunning = false;
        activeAnim = null;
    };

    const renderWire = (): void => {
        if (elGateCounter) elGateCounter.textContent = `${circuit.length} / ${MAX_GATES}`;
        if (elWireStep0) {
            elWireStep0.textContent = INIT_LABELS[initStateIdx];
            elWireStep0.className = `wire-node w-11 h-11 flex items-center justify-center font-bold text-xs ${
                currentStep === 0 && !activeAnim ? 'bg-midnight-green text-beige' : 'bg-dark-green text-beige'
            }`;
        }

        root.querySelectorAll<HTMLButtonElement>('[data-init]').forEach((btn) => {
            const isSel = Number(btn.dataset.init) === initStateIdx;
            btn.classList.toggle('bg-midnight-green', isSel);
            btn.classList.toggle('text-beige', isSel);
            btn.classList.toggle('bg-white', !isSel);
            btn.classList.toggle('text-dark-green', !isSel);
        });

        if (elWireGates) {
            elWireGates.innerHTML = '';
            elWireEmpty?.classList.toggle('hidden', circuit.length > 0);

            circuit.forEach((gate, idx) => {
                const stepNum = idx + 1;
                const wrap = document.createElement('div');
                wrap.className = 'flex flex-col items-center';

                let cls = 'gate-pending';
                if (activeAnim && activeAnim.gateIndex === idx) {
                    cls = 'gate-animating';
                } else if (!activeAnim && stepNum === currentStep) {
                    cls = 'gate-active';
                } else if (
                    stepNum < currentStep ||
                    (activeAnim && stepNum <= Math.min(activeAnim.fromStep, activeAnim.toStep))
                ) {
                    cls = 'gate-done';
                }

                const block = document.createElement('div');
                block.className = `wire-node min-w-[44px] h-11 px-1.5 flex items-center justify-center font-bold text-[11px] ${cls}`;
                block.title = `${gate.desc} — Click to jump to Step ${stepNum}`;
                block.textContent = gate.label;

                block.addEventListener('click', () => {
                    stopPlayback();
                    currentStep = stepNum;
                    refreshAllUI();
                });

                const rmBtn = document.createElement('button');
                rmBtn.type = 'button';
                rmBtn.className = 'rm-btn absolute -top-2 -right-2 w-4 h-4 bg-dark-green text-beige text-[10px] leading-none flex items-center justify-center border border-beige hover:bg-dark-rosy cursor-pointer';
                rmBtn.textContent = '×';
                rmBtn.title = 'Remove gate';
                rmBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    stopPlayback();
                    circuit.splice(idx, 1);
                    if (currentStep > idx) currentStep = Math.max(0, currentStep - 1);
                    recomputeCircuit();
                    refreshAllUI();
                });

                block.appendChild(rmBtn);

                const sub = document.createElement('span');
                sub.className = 'text-[9px] font-bold mt-1 opacity-75';
                sub.textContent = `S${stepNum}`;

                wrap.appendChild(block);
                wrap.appendChild(sub);
                elWireGates.appendChild(wrap);
            });
        }

        if (elBtnJumpStart) elBtnJumpStart.disabled = currentStep === 0 && !activeAnim;
        if (elBtnPrev) elBtnPrev.disabled = currentStep === 0 && !activeAnim;
        if (elBtnNext) elBtnNext.disabled = currentStep >= circuit.length && !activeAnim;
        if (elBtnJumpEnd) elBtnJumpEnd.disabled = currentStep >= circuit.length && !activeAnim;
        if (elBtnRun) elBtnRun.textContent = isRunning ? '⏸ PAUSE' : '▶ RUN';
    };

    const renderExecLog = (): void => {
        if (!elExecLogBody) return;
        elExecLogBody.innerHTML = '';

        for (let i = 0; i <= circuit.length; i++) {
            const s = steps[i];
            if (!s) continue;
            const isActive = !activeAnim && i === currentStep;
            const isAnim = activeAnim !== null && i === activeAnim.toStep;

            const tr = document.createElement('tr');
            tr.className = `cursor-pointer transition-colors ${
                isAnim
                    ? 'bg-rosy-brown/45 font-bold'
                    : isActive
                    ? 'bg-midnight-green text-beige font-bold'
                    : 'hover:bg-beige/80'
            }`;

            const gateName = i === 0 ? `INIT ${INIT_LABELS[initStateIdx]}` : circuit[i - 1].label;
            tr.innerHTML = `
                <td class="py-1.5 px-2">${i}</td>
                <td class="py-1.5 px-2 font-bold">${gateName}</td>
                <td class="py-1.5 px-2">(${s.bx.toFixed(2)}, ${s.by.toFixed(2)}, ${s.bz.toFixed(2)})</td>
                <td class="py-1.5 px-2 text-right">${(s.p1 * 100).toFixed(1)}%</td>
            `;

            tr.addEventListener('click', () => {
                stopPlayback();
                currentStep = i;
                refreshAllUI();
            });

            elExecLogBody.appendChild(tr);
        }
    };

    const updateBlochHeaderAndCaption = (): void => {
        const dispStep = activeAnim ? activeAnim.toStep : currentStep;
        if (elBlochStepBadge) elBlochStepBadge.textContent = `STEP ${dispStep} / ${circuit.length}`;

        if (!elBlochCaption) return;
        if (activeAnim) {
            elBlochCaption.textContent = circuit[activeAnim.gateIndex].desc;
        } else if (currentStep === 0) {
            elBlochCaption.textContent = `STEP 0: Initial state ${INIT_LABELS[initStateIdx]}`;
        } else {
            elBlochCaption.textContent = circuit[currentStep - 1].desc;
        }
    };

    const refreshAllUI = (): void => {
        renderWire();
        renderExecLog();
        updateBlochHeaderAndCaption();
        const s = steps[currentStep];
        if (s) {
            updateStateReadout({ x: s.bx, y: s.by, z: s.bz }, s);
        }
    };

    const startStepAnim = (fromStep: number, toStep: number): void => {
        const direction: 1 | -1 = toStep > fromStep ? 1 : -1;
        const gateIndex = direction > 0 ? fromStep : toStep;
        if (!circuit[gateIndex]) return;

        activeAnim = {
            fromStep,
            toStep,
            gateIndex,
            direction,
            startTime: performance.now(),
            duration: 620 / SPEEDS[speedIdx],
        };
        renderWire();
        renderExecLog();
        updateBlochHeaderAndCaption();
    };

    const stepNext = (): void => {
        if (activeAnim) {
            currentStep = activeAnim.toStep;
            activeAnim = null;
        }
        if (currentStep < circuit.length) {
            startStepAnim(currentStep, currentStep + 1);
        }
    };

    const stepPrev = (): void => {
        stopPlayback();
        if (currentStep > 0) {
            startStepAnim(currentStep, currentStep - 1);
        }
    };

    const toggleRun = (): void => {
        if (isRunning) {
            isRunning = false;
            renderWire();
            return;
        }
        if (circuit.length === 0) return;
        if (currentStep >= circuit.length) currentStep = 0;
        isRunning = true;
        if (!activeAnim) startStepAnim(currentStep, currentStep + 1);
    };

    // 3D Projection & Canvas 2D Renderer
    const resizeCanvas = (): void => {
        const parent = canvas.parentElement;
        if (!parent) return;
        const rect = parent.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.max(1, Math.floor(rect.width * dpr));
        canvas.height = Math.max(1, Math.floor(rect.height * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const project3D = (x: number, y: number, z: number, cx: number, cy: number, radius: number) => {
        const cosA = Math.cos(camAzimuth);
        const sinA = Math.sin(camAzimuth);
        const cosE = Math.cos(camElevation);
        const sinE = Math.sin(camElevation);

        const x1 = x * cosA - y * sinA;
        const y1 = x * sinA + y * cosA;
        const z1 = z;

        return {
            x: cx + y1 * radius,
            y: cy - (z1 * cosE - x1 * sinE) * radius,
            depth: x1 * cosE + z1 * sinE,
        };
    };

    const drawDepthCircle = (
        pointFn: (t: number) => Vec3,
        cx: number,
        cy: number,
        radius: number,
        frontColor: string,
        backColor: string,
        lw: number
    ): void => {
        const segs = 84;
        for (let i = 0; i < segs; i++) {
            const p0 = pointFn((i / segs) * Math.PI * 2);
            const p1 = pointFn(((i + 1) / segs) * Math.PI * 2);
            const s0 = project3D(p0.x, p0.y, p0.z, cx, cy, radius);
            const s1 = project3D(p1.x, p1.y, p1.z, cx, cy, radius);
            const depth = 0.5 * (s0.depth + s1.depth);

            ctx.save();
            ctx.beginPath();
            ctx.moveTo(s0.x, s0.y);
            ctx.lineTo(s1.x, s1.y);
            if (depth >= 0) {
                ctx.strokeStyle = frontColor;
                ctx.lineWidth = lw;
            } else {
                ctx.strokeStyle = backColor;
                ctx.lineWidth = lw * 0.8;
                ctx.setLineDash([3, 3]);
            }
            ctx.stroke();
            ctx.restore();
        }
    };

    const drawGateArc = (
        startVec: Vec3,
        axis: Vec3,
        angle: number,
        progress: number,
        cx: number,
        cy: number,
        radius: number,
        color: string,
        lw: number
    ): void => {
        const segs = Math.max(14, Math.ceil(Math.abs(angle * progress) * 24));
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i <= segs; i++) {
            const v = rotateRodrigues(startVec, axis, angle * (i / segs) * progress);
            const p = project3D(v.x, v.y, v.z, cx, cy, radius);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.stroke();
        ctx.restore();
    };

    const drawBloch = (now: number): void => {
        const parent = canvas.parentElement;
        if (!parent) return;
        const w = parent.clientWidth;
        const h = parent.clientHeight;
        if (w <= 0 || h <= 0) return;

        const cx = w * 0.5;
        const cy = h * 0.5;
        const radius = Math.min(w, h) * 0.36;

        const curSnap = steps[currentStep];
        let curVec: Vec3 = curSnap ? { x: curSnap.bx, y: curSnap.by, z: curSnap.bz } : { x: 0, y: 0, z: 1 };
        let animProg = 0;

        if (activeAnim) {
            const rawT = Math.min(1, (now - activeAnim.startTime) / activeAnim.duration);
            animProg = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

            const ax = axes[activeAnim.gateIndex];
            const fromSnap = steps[activeAnim.fromStep];
            if (ax && fromSnap) {
                curVec = rotateRodrigues(
                    { x: fromSnap.bx, y: fromSnap.by, z: fromSnap.bz },
                    { x: ax.nx, y: ax.ny, z: ax.nz },
                    ax.angle * activeAnim.direction * animProg
                );
                updateStateReadout(curVec, null);
            }

            if (rawT >= 1) {
                currentStep = activeAnim.toStep;
                const endSnap = steps[currentStep];
                if (endSnap) curVec = { x: endSnap.bx, y: endSnap.by, z: endSnap.bz };
                activeAnim = null;

                if (isRunning && currentStep < circuit.length) {
                    startStepAnim(currentStep, currentStep + 1);
                } else {
                    isRunning = false;
                    refreshAllUI();
                }
            }
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);

        // Outer sphere silhouette
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(247, 244, 213, 0.45)';
        ctx.fill();
        ctx.strokeStyle = '#0A3323';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Equator & meridians
        drawDepthCircle((t) => ({ x: Math.cos(t), y: Math.sin(t), z: 0 }), cx, cy, radius, 'rgba(10,51,35,0.55)', 'rgba(10,51,35,0.18)', 1.3);
        drawDepthCircle((t) => ({ x: Math.cos(t), y: 0, z: Math.sin(t) }), cx, cy, radius, 'rgba(10,51,35,0.22)', 'rgba(10,51,35,0.09)', 1.0);
        drawDepthCircle((t) => ({ x: 0, y: Math.cos(t), z: Math.sin(t) }), cx, cy, radius, 'rgba(10,51,35,0.22)', 'rgba(10,51,35,0.09)', 1.0);

        // Axes & pole labels
        const coordAxes = [
            { a: { x: -1.14, y: 0, z: 0 }, b: { x: 1.14, y: 0, z: 0 }, pos: '|+⟩ +X', neg: '|-⟩ -X' },
            { a: { x: 0, y: -1.14, z: 0 }, b: { x: 0, y: 1.14, z: 0 }, pos: '|+i⟩ +Y', neg: '|-i⟩ -Y' },
            { a: { x: 0, y: 0, z: -1.14 }, b: { x: 0, y: 0, z: 1.14 }, pos: '|0⟩ +Z', neg: '|1⟩ -Z' },
        ];

        ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        for (const ax of coordAxes) {
            const pa = project3D(ax.a.x, ax.a.y, ax.a.z, cx, cy, radius);
            const pb = project3D(ax.b.x, ax.b.y, ax.b.z, cx, cy, radius);
            ctx.strokeStyle = 'rgba(10, 51, 35, 0.42)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(pa.x, pa.y);
            ctx.lineTo(pb.x, pb.y);
            ctx.stroke();

            const lp = project3D(ax.b.x * 1.15, ax.b.y * 1.15, ax.b.z * 1.15, cx, cy, radius);
            const ln = project3D(ax.a.x * 1.15, ax.a.y * 1.15, ax.a.z * 1.15, cx, cy, radius);
            ctx.fillStyle = '#0A3323';
            ctx.fillText(ax.pos, lp.x, lp.y);
            ctx.fillStyle = 'rgba(10, 51, 35, 0.65)';
            ctx.fillText(ax.neg, ln.x, ln.y);
        }

        // Dashed rotation axis during active gate animation
        if (activeAnim) {
            const ax = axes[activeAnim.gateIndex];
            if (ax) {
                const a1 = project3D(-ax.nx * 1.24, -ax.ny * 1.24, -ax.nz * 1.24, cx, cy, radius);
                const a2 = project3D(ax.nx * 1.24, ax.ny * 1.24, ax.nz * 1.24, cx, cy, radius);
                ctx.save();
                ctx.setLineDash([6, 4]);
                ctx.strokeStyle = '#A16F67';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(a1.x, a1.y);
                ctx.lineTo(a2.x, a2.y);
                ctx.stroke();
                ctx.restore();
            }
        }

        // Geodesic trajectory arcs
        const doneCount = activeAnim ? Math.min(activeAnim.fromStep, activeAnim.toStep) : currentStep;
        for (let k = 0; k < doneCount; k++) {
            const sk = steps[k];
            const ax = axes[k];
            if (sk && ax) {
                drawGateArc({ x: sk.bx, y: sk.by, z: sk.bz }, { x: ax.nx, y: ax.ny, z: ax.nz }, ax.angle, 1.0, cx, cy, radius, '#839958', 2.8);
            }
        }
        if (activeAnim) {
            const sf = steps[activeAnim.fromStep];
            const ax = axes[activeAnim.gateIndex];
            if (sf && ax) {
                drawGateArc(
                    { x: sf.bx, y: sf.by, z: sf.bz },
                    { x: ax.nx, y: ax.ny, z: ax.nz },
                    ax.angle * activeAnim.direction,
                    animProg,
                    cx,
                    cy,
                    radius,
                    '#D3968C',
                    3.4
                );
            }
        }

        // Numbered step markers (0, 1, 2...)
        for (let k = 0; k <= doneCount; k++) {
            const sk = steps[k];
            if (!sk) continue;
            const pt = project3D(sk.bx, sk.by, sk.bz, cx, cy, radius);
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
            ctx.fillStyle = k === 0 ? '#0A3323' : '#F7F4D5';
            ctx.fill();
            ctx.strokeStyle = '#0A3323';
            ctx.lineWidth = 1.6;
            ctx.stroke();

            ctx.fillStyle = k === 0 ? '#F7F4D5' : '#0A3323';
            ctx.font = 'bold 9px "JetBrains Mono", monospace';
            ctx.fillText(String(k), pt.x, pt.y + 0.5);
        }

        // Equatorial projection
        const origin = project3D(0, 0, 0, cx, cy, radius);
        const tip = project3D(curVec.x, curVec.y, curVec.z, cx, cy, radius);
        const eq = project3D(curVec.x, curVec.y, 0, cx, cy, radius);

        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(16, 86, 102, 0.55)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(eq.x, eq.y);
        ctx.lineTo(origin.x, origin.y);
        ctx.stroke();
        ctx.restore();

        // State vector arrow
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.strokeStyle = '#105666';
        ctx.lineWidth = 3.5;
        ctx.stroke();

        const dx = tip.x - origin.x;
        const dy = tip.y - origin.y;
        if (Math.hypot(dx, dy) > 8) {
            const ang = Math.atan2(dy, dx);
            const hl = 11;
            ctx.beginPath();
            ctx.moveTo(tip.x, tip.y);
            ctx.lineTo(tip.x - hl * Math.cos(ang - 0.38), tip.y - hl * Math.sin(ang - 0.38));
            ctx.lineTo(tip.x - hl * Math.cos(ang + 0.38), tip.y - hl * Math.sin(ang + 0.38));
            ctx.closePath();
            ctx.fillStyle = '#105666';
            ctx.fill();
        }

        // Vector tip dot
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#D3968C';
        ctx.fill();
        ctx.strokeStyle = '#0A3323';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Measurement collapse flash
        if (now < collapseFlashUntil && collapseOutcome !== null) {
            const pole = project3D(0, 0, collapseOutcome === 0 ? 1 : -1, cx, cy, radius);
            const frac = (collapseFlashUntil - now) / 700;
            ctx.beginPath();
            ctx.arc(pole.x, pole.y, 10 + (1 - frac) * 18, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(211, 150, 140, ${frac.toFixed(2)})`;
            ctx.lineWidth = 3;
            ctx.stroke();
        } else if (collapseOutcome !== null && now >= collapseFlashUntil) {
            collapseOutcome = null;
            elCollapseBadge?.classList.add('hidden');
        }
    };

    // Event bindings
    const appendGate = (gate: GateItem): void => {
        if (circuit.length >= MAX_GATES) {
            if (elPaletteHint) elPaletteHint.textContent = `Max ${MAX_GATES} gates reached`;
            return;
        }
        const wasAtEnd = currentStep === circuit.length && !activeAnim;
        stopPlayback();
        circuit.push(gate);
        recomputeCircuit();
        if (wasAtEnd) {
            startStepAnim(circuit.length - 1, circuit.length);
        } else {
            refreshAllUI();
        }
    };

    root.querySelectorAll<HTMLButtonElement>('[data-gate]').forEach((btn) => {
        const type = btn.dataset.gate as GateName | undefined;
        if (!type || !(type in GATE_IDS)) return;
        const sample = makeGateItem(type);
        btn.addEventListener('mouseenter', () => {
            if (elPaletteHint) elPaletteHint.textContent = sample.desc;
        });
        btn.addEventListener('mouseleave', () => {
            if (elPaletteHint) elPaletteHint.textContent = 'Hover a gate for axis/angle';
        });
        btn.addEventListener('click', () => appendGate(makeGateItem(type)));
    });

    const syncRotAngleUI = (deg: number): void => {
        selectedRotDeg = deg;
        if (elRotSlider) elRotSlider.value = String(deg);
        const piFrac = (deg / 180).toFixed(2);
        const sign = deg >= 0 ? '+' : '';
        if (elRotReadout) elRotReadout.textContent = `${sign}${deg}° (${piFrac}π)`;

        root.querySelectorAll<HTMLButtonElement>('[data-deg]').forEach((pill) => {
            const active = Number(pill.dataset.deg) === deg;
            pill.classList.toggle('bg-midnight-green', active);
            pill.classList.toggle('text-beige', active);
            pill.classList.toggle('bg-white', !active);
            pill.classList.toggle('text-dark-green', !active);
        });
    };

    elRotSlider?.addEventListener('input', () => syncRotAngleUI(Number(elRotSlider.value)));
    root.querySelectorAll<HTMLButtonElement>('[data-deg]').forEach((pill) => {
        pill.addEventListener('click', () => syncRotAngleUI(Number(pill.dataset.deg)));
    });
    root.querySelectorAll<HTMLButtonElement>('[data-rot]').forEach((btn) => {
        const type = btn.dataset.rot as GateName | undefined;
        if (!type) return;
        btn.addEventListener('click', () => appendGate(makeGateItem(type, selectedRotDeg)));
    });

    root.querySelectorAll<HTMLButtonElement>('[data-init]').forEach((btn) => {
        btn.addEventListener('click', () => {
            stopPlayback();
            initStateIdx = Number(btn.dataset.init);
            recomputeCircuit();
            refreshAllUI();
        });
    });

    elWireStep0?.addEventListener('click', () => {
        stopPlayback();
        currentStep = 0;
        refreshAllUI();
    });

    root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.preset;
            if (!key || !(key in PRESETS)) return;
            const p = PRESETS[key];
            stopPlayback();
            initStateIdx = p.initIdx;
            circuit = p.gates.map((g) => makeGateItem(g.type, g.angleDeg ?? 0));
            currentStep = 0;
            recomputeCircuit();
            refreshAllUI();
            toggleRun();
        });
    });

    elClearCircuit?.addEventListener('click', () => {
        stopPlayback();
        circuit = [];
        currentStep = 0;
        recomputeCircuit();
        refreshAllUI();
    });

    elBtnJumpStart?.addEventListener('click', () => {
        stopPlayback();
        currentStep = 0;
        refreshAllUI();
    });
    elBtnPrev?.addEventListener('click', stepPrev);
    elBtnRun?.addEventListener('click', toggleRun);
    elBtnNext?.addEventListener('click', () => {
        isRunning = false;
        stepNext();
    });
    elBtnJumpEnd?.addEventListener('click', () => {
        stopPlayback();
        currentStep = circuit.length;
        refreshAllUI();
    });
    elBtnSpeed?.addEventListener('click', () => {
        speedIdx = (speedIdx + 1) % SPEEDS.length;
        elBtnSpeed.textContent = `SPD: ${SPEEDS[speedIdx]}×`;
    });

    elResetView?.addEventListener('click', () => {
        camAzimuth = 0.68;
        camElevation = 0.36;
    });

    const startOrbit = (x: number, y: number): void => {
        isDragging = true;
        lastDragX = x;
        lastDragY = y;
    };
    const moveOrbit = (x: number, y: number): void => {
        if (!isDragging) return;
        camAzimuth += (x - lastDragX) * 0.01;
        camElevation = Math.max(-1.35, Math.min(1.35, camElevation + (y - lastDragY) * 0.01));
        lastDragX = x;
        lastDragY = y;
    };
    const endOrbit = (): void => {
        isDragging = false;
    };

    const onMouseMove = (e: MouseEvent): void => moveOrbit(e.clientX, e.clientY);
    canvas.addEventListener('mousedown', (e) => startOrbit(e.clientX, e.clientY));
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', endOrbit);
    canvas.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) startOrbit(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
        if (isDragging && e.touches.length === 1) moveOrbit(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    window.addEventListener('touchend', endOrbit);

    // Measurement Lab (backed by C11 WASM RNG)
    elMeasure1?.addEventListener('click', () => {
        const s = steps[currentStep];
        if (!s) return;
        const out = wasm._bloch_measure_once(currentStep);
        if (out === 0) shots0++;
        else shots1++;
        if (elLastOutcome) elLastOutcome.textContent = `LAST: |${out}⟩`;
        updateMeasurementUI(s.p0, s.p1);

        collapseOutcome = out;
        collapseFlashUntil = performance.now() + 700;
        if (elCollapseBadge) {
            elCollapseBadge.textContent = `MEASURED → |${out}⟩`;
            elCollapseBadge.classList.remove('hidden');
        }
    });

    elMeasure100?.addEventListener('click', () => {
        const s = steps[currentStep];
        if (!s) return;
        const c0 = wasm._bloch_measure_shots(currentStep, 100);
        shots0 += c0;
        shots1 += 100 - c0;
        if (elLastOutcome) elLastOutcome.textContent = `100× (+${c0}|0⟩, +${100 - c0}|1⟩)`;
        updateMeasurementUI(s.p0, s.p1);
    });

    elClearShots?.addEventListener('click', () => {
        shots0 = 0;
        shots1 = 0;
        if (elLastOutcome) elLastOutcome.textContent = 'LAST: —';
        const s = steps[currentStep];
        if (s) updateMeasurementUI(s.p0, s.p1);
    });

    // Init & loop
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
    recomputeCircuit();
    syncRotAngleUI(90);
    refreshAllUI();

    const mainLoop = (now: number): void => {
        drawBloch(now);
        rafId = requestAnimationFrame(mainLoop);
    };
    rafId = requestAnimationFrame(mainLoop);

    window.addEventListener(
        'pagehide',
        () => {
            if (rafId !== null) cancelAnimationFrame(rafId);
            window.removeEventListener('resize', resizeCanvas);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', endOrbit);
            window.removeEventListener('touchend', endOrbit);
        },
        { once: true }
    );
}
