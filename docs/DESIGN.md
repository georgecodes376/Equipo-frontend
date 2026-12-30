# Dirección de diseño: Bio-digital aquatic interface

## Punto de partida

Las dos referencias cumplen papeles distintos. El artículo de Acuario Natur definió el **contenido**: los parámetros que tiene sentido vigilar en un acuario inteligente (pH y química general, temperatura, turbidez, conductividad o TDS), la idea de alertas tempranas ante cambios críticos, la automatización como posibilidad futura y la advertencia de que la tecnología no sustituye el mantenimiento ni los cambios de agua. Por eso la interfaz recuerda las pruebas de tiras pendientes y modela los cambios de agua en lugar de prometer que el sistema lo resuelve todo.

El artículo de Muzli definió la **calidad visual**. De los cinco ejemplos señalados se tomaron principios, no composiciones:

- **Hynex Healthcare** aportó la idea de un fondo oscuro con iluminación localizada. En AQUA OS el único brillo real es el de la lámpara activa del semáforo de carga biológica, para que sea lo primero que se ve.
- **Lumos Energy** aportó la integración de un elemento visual del entorno con información técnica. Aquí se convirtió en el corte del acuario de la vista general.
- **Aeros Climate Control** aportó la vista del espacio físico junto a controles precisos y gráficas de línea finas. De ahí salen las sondas cableadas a sus lecturas y las gráficas de 2 px.
- **El panel de ciberseguridad** aportó la estructura de monitoreo operativo con acentos verdes precisos: la línea de tiempo del centro de alertas, la ruta de comunicación de los sensores y el punto lima de "en vivo".
- **LifeStats** aportó las capas translúcidas, que aquí se usan con moderación: solo la cabecera fija, los tooltips de las gráficas y los avisos emergentes tienen efecto de vidrio.

## Concepto

La interfaz se piensa como el instrumental de un laboratorio oceanográfico. El elemento memorable es el **corte transversal del acuario** de la vista general, y todo en él es un dato. Los peces están dibujados a escala con su tamaño adulto respecto al largo real del tanque, así que la sobrepoblación se ve. El tono del agua y la cantidad de partículas siguen la turbidez medida, y las plantas siguen la configuración. Cada sonda tiene el color de su estado de comunicación y un cable que sube, recorre una bandeja propia y baja hasta su lectura, como en un diagrama de instrumentación. Las rutas se calcularon para que ningún cable cruce a otro.

El resto de la interfaz es deliberadamente sobria para que ese elemento destaque. Por eso no hay filas de tarjetas idénticas. Las lecturas forman un riel continuo y las gráficas de evolución son un *strip chart* científico: filas apiladas, cada una con su escala, un solo eje de tiempo y una sola línea de lectura compartida. En Análisis del agua, la última prueba se representa como la tira física, con sus cuadros coloreados según la escala de la marca.

## Sistema visual

**Color.** El fondo abisal `#04161A` tiene matiz verde-azul real, no es un negro neutro. Las superficies suben por `#072227` y `#0C2F35`, y la tinta principal es `#E3F4EF`. El turquesa `#2FE0C2` es el acento de interacción y marca. El lima `#C8F25A` se reserva para la señal en vivo, y el color tiza `#E6DCC0` es exclusivo del modo simulación. Los estados (normal `#0AAC23`, atención `#FBB315`, crítico `#E5484D`) se usan solo para estados y siempre van con icono y palabra. Los cuatro colores de escenario (A `#30ADD6`, B `#7FB125`, C `#D85891`, D `#8E71D6`) se validaron con el script de la guía de visualización sobre el fondo real: pasan todas las pruebas de separación para daltonismo en todos los pares.

**Tipografía.** Se usa una sola familia, Archivo variable, y el **ancho** construye la jerarquía. La marca y las lecturas grandes van expandidas, como la rotulación de un instrumento, mientras que el texto corrido va en ancho normal y las etiquetas densas semicondensadas. Los nombres científicos de las especies van en cursiva, como exige la nomenclatura binomial. No hay etiquetas en mayúsculas sostenidas ni tipografía monoespaciada decorativa.

**Forma.** Los radios siguen la jerarquía: 22 px para las piezas principales, 14 px para los paneles, 9 px para los controles y 6 px para las etiquetas.

**Movimiento.** Hay un único momento orquestado, el arranque, donde el logotipo se dibuja y las comprobaciones reales aparecen en orden. Después solo se mueven cosas que representan actividad: la vida del acuario, el pulso del indicador en vivo y las transiciones que responden a una acción. Todo respeta la preferencia de reducir movimiento y puede desactivarse en Ajustes.

## Sistemas de significado

**Estados.** Normal, atención, crítico y sin datos usan siempre la misma combinación de color, icono y palabra en todas las secciones.

**Procedencia.** Medido se marca con un punto sólido, estimado con un anillo, hipotético con un rombo, configurado con un cuadro y DEMO con una etiqueta rayada. Así nunca se confunde una medición con un cálculo ni un dato de prueba con uno real.

**Modos.** El monitoreo en vivo y el modo simulación tienen aspecto distinto en toda la aplicación. La simulación usa cabecera rayada, retícula de plano técnico de fondo, acento tiza, peces hipotéticos dibujados solo con contorno punteado y semáforos con marco punteado.

## Escritura

Los textos están en español sencillo y en voz activa. Los botones dicen lo que hacen ("Registrar prueba", "Guardar como escenario B", "Reconocer"). Los estados vacíos y de error explican qué pasó y qué hacer, por ejemplo: "Canal previsto. Al conectar el sensor aparecerá aquí automáticamente". Los resultados que no son mediciones lo dicen explícitamente.
