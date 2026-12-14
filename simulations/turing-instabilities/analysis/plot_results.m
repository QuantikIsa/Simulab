%--------------------------------------------------
% 2.1 Visualización del patrón
%--------------------------------------------------
clc; clear; close all;

script_dir = fileparts(mfilename('fullpath'));
data_dir   = fullfile(script_dir, '..', 'data');
fig_dir    = fullfile(script_dir, '..', 'figures');
if ~exist(fig_dir, 'dir'), mkdir(fig_dir); end

L = 100;
num_frames = 10;

% Preasignamos la matriz 3D para guardar los frames (LxL x tiempo)
u_all = zeros(L, L, num_frames);

% Importamos los frames
for i = 1:num_frames
    filename = fullfile(data_dir, sprintf('u_%d.dat', i));
    if isfile(filename)
        u_all(:, :, i) = load(filename);
    else
        fprintf('Archivo no encontrado: %s\n', filename);
    end
end

% Calculamos los extremos globales de concentración para no reescalar colores
u_min = min(u_all(:));
u_max = max(u_all(:));

% Animación
fig1 = figure('Name', 'Evolución del patrón u(x,y)');
for i = 1:num_frames
    imagesc(u_all(:, :, i), [u_min, u_max]);

    colormap('parula');
    colorbar;

    title(sprintf('Activator Field u(x, y) — Frame %d', i));
    xlabel('x (pixels)');
    ylabel('y (pixels)');

    drawnow; % Renderizamos el frame
    pause(0.1);
end

% Guardamos el estado final (Frame 10)
print(fig1, fullfile(fig_dir, 'pattern_final.png'), '-dpng', '-r200');


%--------------------------------------------------
% 2.2 Evolución temporal de la perturbación
%--------------------------------------------------
amp = load(fullfile(data_dir, 'amplitude.dat'));
t   = load(fullfile(data_dir, 'time.dat'));

% Representamos la amplitud en escala semilogarítmica (semilogy)
fig2 = figure('Name', 'Crecimiento de la perturbación');
semilogy(t, amp, 'b-', 'LineWidth', 1.5);
hold on; grid on;
xlabel('Time t (s)');
ylabel('Perturbation Amplitude A(t)');
title('Exponential Growth (Semilogarithmic Scale)');

% Seleccionamos el régimen lineal (descartamos el régimen transitorio inicial y la fase final)
t_ini = 10;
t_fin = 135;

% Extraemos los datos solo de ese intervalo
indices = (t >= t_ini) & (t <= t_fin);
t_ajuste = t(indices);
amp_ajuste = amp(indices);

% Realizamos el ajuste lineal
p = polyfit(t_ajuste, log(amp_ajuste), 1);
lambda_sim = p(1);

fprintf('Tasa de crecimiento en simulación (lambda) = %.4f\n', lambda_sim);

% Representamos la recta del ajuste sobre los datos originales (y deshacemos el log)
recta_ajuste = exp(polyval(p, t_ajuste));

plot(t_ajuste, recta_ajuste, 'r--', 'LineWidth', 2);
legend('Simulation data A(t)', sprintf('Exponential fit (\\lambda = %.4f)', lambda_sim), 'Location', 'southeast');

% Guardamos la gráfica de crecimiento exponencial
print(fig2, fullfile(fig_dir, 'growth_rate.png'), '-dpng', '-r200');
