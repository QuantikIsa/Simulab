%--------------------------------------------------
% 3.1 Estabilidad sin difusión: autovalores del Jacobiano
%--------------------------------------------------
clc; clear; close all;

script_dir = fileparts(mfilename('fullpath'));
fig_dir    = fullfile(script_dir, '..', 'figures');
if ~exist(fig_dir, 'dir'), mkdir(fig_dir); end

a = 0.1;
b = 0.9;

% Construcción de matriz Jacobiana evaluada en el estado estacionario
J11 = (b - a) / (a + b);
J12 = (a + b)^2;
J21 = -2 * b / (a + b);
J22 = -(a + b)^2;

J = [J11, J12;
     J21, J22];

disp('Matriz Jacobiana J:');
disp(J);

% Calculamos los autovalores (parte real -> amplificación, imaginaria -> carácter oscilatorio)
autovalores_J = eig(J);

disp('Autovalores del Jacobiano J:');
disp(autovalores_J);

% Verificamos las estabilidades
if all(real(autovalores_J) < 0)
    disp('Conclusión: La parte real de ambos autovalores es estrictamente NEGATIVA.');
    disp('El estado estacionario es estable en ausencia de difusión.');
else
    disp('Conclusión: La parte real no es negativa (No debería ocurrir)');
end


%--------------------------------------------------
% 3.2 Estabilidad con difusión: barrido en número de onda
%--------------------------------------------------
Du = 1.0;
Dv = 10.0;

% Definimos el número de onda k
num_puntos = 500;
k_vals = linspace(0, 2, num_puntos);

% Aquí guardamos la parte real
lambda_k = zeros(1, num_puntos);

% Calculamos los autovalores M(k) para cada k
for i = 1:num_puntos
    k = k_vals(i);

    % Matriz de difusión en el espacio de Fourier
    D = [Du * k^2, 0;
         0, Dv * k^2];

    % Matriz de estabilidad lineal total M(k)
    M_k = J - D;
    autovalores = eig(M_k);

    % Guardamos el autovalor dominante (la mayor parte real) -> determina si ese modo k crece o decae
    lambda_k(i) = max(real(autovalores));
end

% Encontramos el modo más inestable k_max
[max_lambda, idx_max] = max(lambda_k);
k_max = k_vals(idx_max);

fprintf('El valor k_max que maximiza el crecimiento es: %.4f rad/píxel\n', k_max);
fprintf('La tasa de crecimiento máxima predicha (lambda_max) es: %.4f\n', max_lambda);

% Representación gráfica de la inestabilidad
fig = figure('Name', 'Relación de dispersión lambda(k)');
plot(k_vals, lambda_k, 'b-', 'LineWidth', 2);
hold on; grid on;

% Dibujamos un punto rojo en el máximo
plot(k_max, max_lambda, 'ro', 'MarkerSize', 8, 'MarkerFaceColor', 'r');
% Dibujamos una línea horizontal en el cero para ver cuándo se vuelve inestable
plot([k_vals(1), k_vals(end)], [0, 0], 'k--', 'LineWidth', 1);

xlabel('Wavenumber k (rad/pixel)');
ylabel('Dominant Eigenvalue Real Part Re(\lambda)');
title('Dispersion Relation \lambda(k) — Turing Instability');
legend('Dispersion relation \lambda(k)', 'k_{max} (Most unstable mode)', 'Stability threshold (\lambda = 0)', 'Location', 'southwest');

% Guardamos la figura de relación de dispersión
print(fig, fullfile(fig_dir, 'dispersion_relation.png'), '-dpng', '-r200');
