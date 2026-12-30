# Modelo de simulación v1

El simulador de AQUA OS responde preguntas del tipo "¿qué pasaría si…?" con un modelo basado en reglas y balances de masa, no con números aleatorios. Sus resultados son **hipotéticos**: sirven para comparar escenarios entre sí bajo los mismos supuestos, no para afirmar lo que ocurrirá en el acuario. El código está en `frontend/src/simulation/` (`engine.ts`, `model.ts`, `compat.ts`, `species.ts`) y todos los coeficientes se pueden revisar y ajustar desde la propia interfaz, al final de la sección Simulador.

## Qué distingue la interfaz

Cada valor lleva su procedencia. Es **medido** lo que viene de un sensor o de una tira registrada (en el modo DEMO aparece como DEMO). Es **estimado** lo que se calcula a partir de mediciones y de la configuración, como el amoníaco libre (tira + pH + temperatura) o el oxígeno mientras no haya sensor. Es **hipotético** todo lo que sale del simulador. El modo simulación cambia el aspecto de toda la aplicación (retícula de plano técnico y acentos color tiza) para que nunca se confunda con el monitoreo en vivo.

## Punto de partida

El escenario A ("acuario actual") toma la población, el filtro, el volumen y la rutina de cambios de agua de la configuración del acuario, y las condiciones químicas de las mediciones más recientes: temperatura y pH del sensor si está en línea, y KH, nitrato, nitrito y amonio de la última tira. Lo que falta se rellena con un valor supuesto que el panel "Supuestos y parámetros" muestra con la palabra *supuesto*, junto con la antigüedad de la tira usada. Esas condiciones se congelan al abrir el simulador para que el escenario base no cambie con cada lectura; el enlace "Actualizar con las últimas mediciones" las vuelve a tomar.

## Población y alimentación

En lugar de la regla de "un litro por centímetro de pez", cada especie aporta según su **tamaño adulto**, su **forma corporal** y su **metabolismo**. La masa de un adulto se estima con la relación longitud–peso `W = k · L³`, con un factor `k` por especie (un neón esbelto tiene k ≈ 0.009 y un pez dorado ≈ 0.025). La necesidad diaria de alimento es una fracción de esa biomasa (1.5 % por defecto, ajustable) multiplicada por el factor metabólico de la especie.

La ración del escenario puede ser proporcional a la población (por defecto conserva la proporción que hoy da el usuario) o una cantidad fija. El alimento que excede 1.3 veces la necesidad se considera no consumido y pasa a la materia orgánica en descomposición.

## Ciclo del nitrógeno

El amonio excretado se calcula con la estimación usual en acuicultura: **TAN = alimento consumido × fracción de proteína × 0.092**. La materia orgánica (restos, alimento sobrante, un pez muerto) se degrada a una tasa diaria y libera nitrógeno y consume oxígeno.

La nitrificación ocurre en dos pasos (amonio → nitrito → nitrato), cada uno con cinética de saturación: `velocidad = capacidad × C / (Ks + C)`. La capacidad depende de la superficie colonizable del material biológico (litros de material × superficie específica), de la tasa de nitrificación por metro cuadrado, de la temperatura mediante un factor Q₁₀, de la madurez de la colonia, del porcentaje de funcionamiento del filtro y de una inhibición por pH bajo. Durante un corte, la nitrificación se detiene; si dura más que el margen configurado, la colonia pierde una fracción por hora y se recupera gradualmente en las dos semanas siguientes.

El nitrato se acumula y se retira con los cambios de agua, que el modelo aplica de forma periódica e instantánea (el agua nueva aporta el nitrato y el KH configurados para el agua de reposición). Las plantas absorben primero amonio y después nitrato, en proporción a su abundancia y a las horas de luz.

## Amoníaco libre, KH y pH

La fracción tóxica del amonio se calcula con la constante de disociación dependiente de la temperatura (pKa = 0.09018 + 2729.92 / T, Emerson y colaboradores, 1975). La nitrificación consume 7.14 g de alcalinidad por gramo de nitrógeno, así que el KH baja con el tiempo; el pH se estima con la relación clásica KH–CO₂ manteniendo el CO₂ constante. Por eso un escenario con mucha carga y sin cambios de agua muestra una caída del pH, que a su vez frena la nitrificación.

## Oxígeno disuelto

La saturación depende de la temperatura (ajuste polinómico de las tablas de solubilidad). El oxígeno se repone por reaireación, con un coeficiente que crece con el recambio del filtro, y se consume por la respiración de los peces (corregida con Q₁₀), la nitrificación (4.57 g O₂ por g de N) y la descomposición orgánica. Si el filtro se apaga, solo queda la reaireación superficial.

## Espacio y compatibilidad

La **ocupación espacial** es un índice heurístico: la suma de longitud² × actividad de cada pez, dividida entre la planta útil del acuario (largo × ancho × fracción libre de decoración). Un pez muy activo, como el pez cebra, pide más espacio que su tamaño sugiere; uno sedentario, menos.

La **compatibilidad** revisa que las especies compartan un rango de temperatura y que el escenario esté dentro de él, el pH de partida, los grupos mínimos de especies gregarias, el número de machos territoriales, la depredación por tamaño (un depredador come peces de menos del 40 % de su longitud), los mordedores de aletas frente a especies de aletas largas, el temperamento y el tamaño mínimo de acuario de cada especie. Cada advertencia explica el motivo.

## Semáforo del escenario

El escenario se clasifica con las mismas reglas que la carga biológica en vivo, aplicadas a los valores más desfavorables de la proyección (pico de amoníaco y nitrito, máximo de nitrato, mínimo de oxígeno) más el uso del filtro y la ocupación espacial. El resultado final es el peor entre esa clasificación y la de compatibilidad. El índice 0–100 combina el factor más alto (60 %) con el promedio ponderado (40 %); sirve para ordenar escenarios, no es una medida física.

## Limitaciones conocidas

El modelo no representa la fotosíntesis diaria ni las variaciones de CO₂, la reproducción ni el crecimiento de los peces, el estrés o la mortalidad, el fósforo, las algas más allá de un índice cualitativo, ni la mezcla imperfecta del agua. Los datos de especies son orientativos y varían según la variedad y la fuente. Los coeficientes del filtro biológico son conservadores para acuarios domésticos y conviene calibrarlos con mediciones propias: por ejemplo, comparar la evolución real del nitrato entre dos cambios de agua con la que predice el escenario A y ajustar la superficie específica o la tasa de nitrificación hasta que coincidan.

## Cómo validarlo en el proyecto

Una forma sencilla de darle soporte experimental es registrar tiras dos veces por semana durante un mes sin cambiar la rutina, y comparar esos valores con la proyección del escenario A en la gráfica de la sección. Si la diferencia es sistemática, se ajustan los parámetros y se documenta el cambio. Mientras eso no ocurra, la interfaz mantiene la etiqueta de hipotético en todo resultado.
