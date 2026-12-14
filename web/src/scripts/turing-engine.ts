interface TuringWasmModule {
    HEAPF64: Float64Array;
    _set_params(a: number, b: number, du: number, dv: number): void;
    _init_simulation(): void;
    _step_simulation(stepsPerFrame: number): void;
    _get_u_array(): number;
}

declare global {
    interface Window {
        createTuringModule?: (options?: {
            locateFile?: (path: string) => string;
        }) => Promise<TuringWasmModule>;
    }
}

interface Preset {
    a: number;
    b: number;
    du: number;
    dv: number;
}

const PRESETS: Record<string, Preset> = {
    alpha: { a: 0.10, b: 0.90, du: 1.00, dv: 10.00 },
    beta:  { a: 0.08, b: 1.05, du: 0.90, dv: 10.00 },
    gamma: { a: 0.08, b: 1.05, du: 0.90, dv: 9.50 },
    delta: { a: 0.08, b: 0.82, du: 1.00, dv: 11.00 },
};

const PARULA: readonly [number, number, number][] = [
    [53, 42, 135],
    [15, 92, 221],
    [18, 125, 216],
    [7, 156, 207],
    [33, 175, 171],
    [97, 189, 126],
    [173, 195, 75],
    [234, 196, 24],
    [249, 251, 14],
];

const GRID_SIZE = 100;
const STEPS_PER_FRAME = 80;
const DT = 0.01;

function loadEmscriptenScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const existing = document.getElementById('wasm-brusselator-script') as HTMLScriptElement | null;
        if (existing) {
            if (window.createTuringModule) {
                resolve();
                return;
            }
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error('Failed to load WASM glue script')), { once: true });
            return;
        }

        const script = document.createElement('script');
        script.id = 'wasm-brusselator-script';
        script.src = src;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`Failed to load ${src}`));
        document.body.appendChild(script);
    });
}

export async function mountTuringWorkbench(root: HTMLElement): Promise<void> {
    const canvas = root.querySelector<HTMLCanvasElement>('[data-turing-canvas]');
    const hud = root.querySelector<HTMLDivElement>('[data-turing-hud]');
    const downloadBtn = root.querySelector<HTMLButtonElement>('[data-turing-download]');
    const applyBtn = root.querySelector<HTMLButtonElement>('[data-turing-apply]');
    const resetBtn = root.querySelector<HTMLButtonElement>('[data-turing-reset]');
    const pauseBtn = root.querySelector<HTMLButtonElement>('[data-turing-pause]');

    const inputA = root.querySelector<HTMLInputElement>('[data-param="a"]');
    const inputB = root.querySelector<HTMLInputElement>('[data-param="b"]');
    const inputDu = root.querySelector<HTMLInputElement>('[data-param="du"]');
    const inputDv = root.querySelector<HTMLInputElement>('[data-param="dv"]');

    const valA = root.querySelector<HTMLElement>('[data-param-value="a"]');
    const valB = root.querySelector<HTMLElement>('[data-param-value="b"]');
    const valDu = root.querySelector<HTMLElement>('[data-param-value="du"]');
    const valDv = root.querySelector<HTMLElement>('[data-param-value="dv"]');

    if (!canvas || !hud || !inputA || !inputB || !inputDu || !inputDv) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const readParams = (): Preset => ({
        a: parseFloat(inputA.value),
        b: parseFloat(inputB.value),
        du: parseFloat(inputDu.value),
        dv: parseFloat(inputDv.value),
    });

    const syncSliderLabels = (p: Preset): void => {
        inputA.value = p.a.toFixed(2);
        inputB.value = p.b.toFixed(2);
        inputDu.value = p.du.toFixed(2);
        inputDv.value = p.dv.toFixed(2);
        if (valA) valA.textContent = p.a.toFixed(2);
        if (valB) valB.textContent = p.b.toFixed(2);
        if (valDu) valDu.textContent = p.du.toFixed(2);
        if (valDv) valDv.textContent = p.dv.toFixed(2);
    };

    for (const [input, display] of [
        [inputA, valA],
        [inputB, valB],
        [inputDu, valDu],
        [inputDv, valDv],
    ] as const) {
        input.addEventListener('input', () => {
            if (display) display.textContent = parseFloat(input.value).toFixed(2);
        });
    }

    await loadEmscriptenScript('/wasm/turing/brusselator.js');
    if (!window.createTuringModule) {
        hud.textContent = 'STATUS: WASM ERROR';
        return;
    }

    const wasm = await window.createTuringModule({
        locateFile: (path: string) =>
            path.endsWith('.wasm') ? '/wasm/turing/brusselator.wasm' : path,
    });

    const imgData = ctx.createImageData(GRID_SIZE, GRID_SIZE);
    const totalCells = GRID_SIZE * GRID_SIZE;

    let isPaused = false;
    let frameCount = 0;
    let rafId: number | null = null;

    const updatePauseButton = (): void => {
        if (!pauseBtn) return;
        pauseBtn.textContent = isPaused ? '▶ Resume' : '⏸ Pause';
        pauseBtn.classList.toggle('bg-beige', isPaused);
        pauseBtn.classList.toggle('text-rosy-brown', isPaused);
        pauseBtn.classList.toggle('bg-midnight-green', !isPaused);
        pauseBtn.classList.toggle('text-beige', !isPaused);
    };

    const applyParams = (p: Preset, reset = false): void => {
        wasm._set_params(p.a, p.b, p.du, p.dv);
        if (reset) {
            wasm._init_simulation();
            frameCount = 0;
        }
    };

    applyBtn?.addEventListener('click', () => {
        applyParams(readParams(), false);
    });

    resetBtn?.addEventListener('click', () => {
        applyParams(readParams(), true);
    });

    pauseBtn?.addEventListener('click', () => {
        isPaused = !isPaused;
        updatePauseButton();
    });

    downloadBtn?.addEventListener('click', () => {
        const link = document.createElement('a');
        link.download = `simulab_turing_${Date.now()}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    });

    root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.preset;
            if (!key || !(key in PRESETS)) return;
            const preset = PRESETS[key];
            syncSliderLabels(preset);
            applyParams(preset, true);
            if (isPaused) {
                isPaused = false;
                updatePauseButton();
            }
        });
    });

    // Initial state
    syncSliderLabels(PRESETS.alpha);
    applyParams(PRESETS.alpha, true);

    canvas.classList.remove('opacity-0');
    hud.classList.remove('opacity-0');
    downloadBtn?.classList.remove('opacity-0');

    const renderLoop = (): void => {
        const simTime = (frameCount * STEPS_PER_FRAME * DT).toFixed(1);
        hud.textContent =
            `FRAME : ${frameCount.toString().padStart(5, '0')}\n` +
            `TIME  : ${simTime} s\n` +
            `STATUS: ${isPaused ? 'PAUSED' : 'RUNNING'}`;

        if (isPaused) {
            rafId = requestAnimationFrame(renderLoop);
            return;
        }

        wasm._step_simulation(STEPS_PER_FRAME);
        const ptr = wasm._get_u_array();
        const offset = ptr >> 3;
        const uArray = wasm.HEAPF64.subarray(offset, offset + totalCells);

        frameCount++;

        let minVal = Infinity;
        let maxVal = -Infinity;
        let sum = 0;

        for (let i = 0; i < totalCells; i++) {
            const val = uArray[i];
            if (val < minVal) minVal = val;
            if (val > maxVal) maxVal = val;
            sum += val;
        }

        // Guard against numerical blow-up when exploring extreme parameters
        if (Number.isNaN(minVal) || !Number.isFinite(maxVal) || maxVal > 20 || minVal < -5) {
            wasm._init_simulation();
            frameCount = 0;
            rafId = requestAnimationFrame(renderLoop);
            return;
        }

        const mean = sum / totalCells;
        const visMin = mean - 1.2;
        const visMax = mean + 1.2;
        const range = Math.max(0.001, visMax - visMin);

        for (let i = 0; i < totalCells; i++) {
            const t = Math.max(0, Math.min(1, (uArray[i] - visMin) / range));
            const idxColor = t * 8;
            const idx1 = Math.floor(idxColor);
            const idx2 = Math.min(8, idx1 + 1);
            const fract = idxColor - idx1;

            const c1 = PARULA[idx1];
            const c2 = PARULA[idx2];

            const px = i * 4;
            imgData.data[px] = Math.round(c1[0] + (c2[0] - c1[0]) * fract);
            imgData.data[px + 1] = Math.round(c1[1] + (c2[1] - c1[1]) * fract);
            imgData.data[px + 2] = Math.round(c1[2] + (c2[2] - c1[2]) * fract);
            imgData.data[px + 3] = 255;
        }

        ctx.putImageData(imgData, 0, 0);
        rafId = requestAnimationFrame(renderLoop);
    };

    renderLoop();

    window.addEventListener(
        'pagehide',
        () => {
            if (rafId !== null) cancelAnimationFrame(rafId);
        },
        { once: true }
    );
}
