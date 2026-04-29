import numpy as np
import matplotlib.pyplot as plt
arc_length_mm = 100
work_distance_mm = 200


# 1. Configuração da malha (Grid)
# Definimos o intervalo de x e y (ex: de 0.1 a 5 para evitar divisão por zero)
dx_elementos = np.ceil(arc_length_mm/10)
x = np.arange(1, 2*work_distance_mm, dx_elementos)
y = x
arc_points = np.arange(0, arc_length_mm, dx_elementos)

X, Y = np.meshgrid(x, y)

# 2. Cálculo dos valores (Z) nos centros dos elementos
# Para elementos finitos, calculamos o valor no meio de cada quadrado
Xc = (X[:-1, :-1] + X[1:, 1:]) / 2
Yc = (Y[:-1, :-1] + Y[1:, 1:]) / 2

list_Z= []
Z = np.zeros(Xc.shape)
for ii in arc_points:
    Z = Z + 100  / np.hypot(Xc, Yc-ii)

Z_log = np.log10(Z/Z.min())

# 3. Criação do gráfico
plt.figure(figsize=(10, 8))

# pcolormesh: X e Y são as bordas, Z são os valores internos
# cmap='RdYlBu_r': Azul para valores baixos, Vermelho para altos
# shading='flat': garante que cada quadrado tenha uma cor única
mesh = plt.pcolormesh(X, Y, Z_log, 
                      cmap='RdYlBu_r', 
                      shading='flat', 
                      edgecolors='white', 
                      linewidth=0.1)

# 4. Adicionar a barra de cores (Colorbar)
cbar = plt.colorbar(mesh)
cbar.set_label('Valor Calculado (Z)', fontsize=12)

# 5. Perfumaria (Títulos e Eixos)
plt.title('Simulação de Elementos Quadrangulares', fontsize=14)
plt.xlabel('Coordenada X', fontsize=12)
plt.ylabel('Coordenada Y', fontsize=12)

# Ajusta o layout para não cortar as legendas
plt.tight_layout()

# Exibir o resultado
plt.show()