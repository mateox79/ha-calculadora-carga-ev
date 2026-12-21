# Calculadora Carga EV (Home Assistant)

[![Abrir en HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=mateox79&repository=ha-calculadora-carga-ev&category=plugin)

Tarjeta personalizada para Home Assistant, con **editor visual**, que calcula para tu coche eléctrico:

- ⏱️ **Tiempo de carga** (con minutos extra de balanceo al 100 %).
- ⚡ **Potencia** de red y la que llega a la batería.
- 💶 **Coste estimado** de la carga.
- 🕒 **Hora de fin** (si enchufo a las…) u **hora de inicio** (si quiero que termine a las…).
- 🔋 **Parar la carga al llegar a un %** *(opcional)*.
- ⏰ **Parar la carga a una hora** *(opcional)*: **una sola vez** o **todos los días**, lo eliges en la propia tarjeta.
- 🟢 **Estado del cargador** bien visible: una insignia verde si hay un cargador encendido, gris si está apagado.

La tarjeta tiene **dos zonas** bien separadas:

| Zona | Qué es |
|---|---|
| **Cargador y parada automática** *(fondo azulado)* | Lo que **sí actúa** sobre el cargador: estado, parar por %, parar por hora. Los cambios se aplican al pulsar **Guardar cambios**. |
| **Calculadora** *(borde discontinuo)* | Solo **simulación**: batería, objetivo, intensidad, tiempo, horarios y coste. No cambia nada en el cargador. |

![Captura](https://github.com/mateox79/ha-calculadora-carga-ev/raw/cce44821bf955f48bc984173c56e1135d025fcb5/img/Screenshot_20261213_223056_Home%20Assistant.jpg)

> **Importante:** una tarjeta solo se ve en pantalla; no puede apagar nada si cierras la app. Por eso, para que la carga **pare de verdad**, cada opción de parada necesita su **ayudante** (donde la tarjeta guarda el ajuste) y su **automatización** (la que apaga el cargador). Abajo tienes todos los pasos.

---

## Índice

1. [Qué quieres usar](#1-qué-quieres-usar)
2. [Instalar la tarjeta](#2-instalar-la-tarjeta)
3. [Añadir la tarjeta al panel](#3-añadir-la-tarjeta-al-panel)
4. [Opción A: solo calculadora (sin parar nada)](#4-opción-a-solo-calculadora-sin-parar-nada)
5. [Opción B: parar al llegar a un porcentaje](#5-opción-b-parar-al-llegar-a-un-porcentaje)
6. [Opción C: parar a una hora (una vez o cada día)](#6-opción-c-parar-a-una-hora-una-vez-o-cada-día)
7. [Cómo crear una automatización desde un blueprint](#7-cómo-crear-una-automatización-desde-un-blueprint)
8. [Todas las opciones de la tarjeta](#8-todas-las-opciones-de-la-tarjeta)
9. [Ejemplos de YAML](#9-ejemplos-de-yaml)
10. [Problemas frecuentes](#10-problemas-frecuentes)

---

## 1. Qué quieres usar

Puedes usar solo una parte. Elige y salta a ese apartado:

| Quiero… | Necesito | Apartado |
|---|---|---|
| Solo calcular tiempo, coste y horarios | Nada más que la tarjeta | [4](#4-opción-a-solo-calculadora-sin-parar-nada) |
| Que la carga pare al llegar a un % (ej. 80 %) | 1 ayudante + 1 automatización | [5](#5-opción-b-parar-al-llegar-a-un-porcentaje) |
| Que la carga pare a una hora (ej. 07:00) | 2 ayudantes + 1 automatización | [6](#6-opción-c-parar-a-una-hora-una-vez-o-cada-día) |
| Las dos paradas a la vez | Todo lo anterior | [5](#5-opción-b-parar-al-llegar-a-un-porcentaje) y [6](#6-opción-c-parar-a-una-hora-una-vez-o-cada-día) |

Cada parada se activa o desactiva con **su propio interruptor** en el editor visual de la tarjeta.

> Requisitos: Home Assistant **2024.10 o superior** y [HACS](https://hacs.xyz) instalado.

---

## 2. Instalar la tarjeta

1. Pulsa el botón azul **Abrir en HACS** de arriba. (O en HACS: ⋮ → *Repositorios personalizados* → pega `https://github.com/mateox79/ha-calculadora-carga-ev` → tipo **Dashboard**.)
2. Pulsa **Descargar**.
3. **Recarga la caché del navegador** (en el móvil, cierra del todo la app y vuelve a abrirla).

---

## 3. Añadir la tarjeta al panel

1. Abre el panel donde la quieras y pulsa el lápiz ✏️ (**Editar panel**).
2. Pulsa **+ Añadir tarjeta** y busca **Calculadora Carga EV**.
3. Rellena las entidades en el **editor visual** (todas son opcionales: si las dejas vacías, la tarjeta funciona como simulador manual).
4. Pulsa **Guardar**.

> **Importante:** en la zona *Cargador y parada automática*, mover el deslizador, cambiar la hora o elegir *Una vez / Cada día* **no cambia nada todavía**. Los cambios quedan como borrador (verás *«Hay cambios sin guardar»*) hasta que pulses **Guardar cambios**. Si te equivocas, **Descartar** vuelve a lo que había guardado.

---

## 4. Opción A: solo calculadora (sin parar nada)

No necesitas ayudantes ni automatizaciones. En el editor visual:

1. Desactiva **«Mostrar bloque de límite de parada automática (por %)»**. (Solo oculta el bloque en la tarjeta: **no desactiva ninguna automatización**; mira el aviso de abajo.)
2. Deja desactivado **«Mostrar bloque de parada a una hora»**.
3. Rellena, si quieres que se lea solo del coche: el sensor de batería, la intensidad del cargador y el sensor de precio.
4. Ajusta la capacidad de tu batería (kWh), la tensión y la eficiencia.

> ⚠️ **Ocultar un bloque en la tarjeta no desactiva su automatización.** Las automatizaciones de parada (por % y por hora) funcionan por su cuenta en Home Assistant, aunque la tarjeta no las muestre. Si ya tenías la parada por % creada y la dejaste, por ejemplo, en 90 %, seguirá parando al llegar al 90 % aunque ocultes el bloque. Para quitarla de verdad, haz **una** de estas cosas:
>
> - Antes de ocultar el bloque, pon el deslizador **«Parar la carga al llegar a»** en **100 %** (con 100 % no corta nada).
> - O desactiva la automatización en **Ajustes → Automatizaciones y escenas** (interruptor de la lista).
> - O bórrala.
>
> Con la parada por hora ocurre igual: déjala en **No parar** o desactiva su automatización.

---

## 5. Opción B: parar al llegar a un porcentaje

La tarjeta tiene un deslizador **«Parar la carga al llegar a»**. Al pulsar **Guardar cambios** guarda el valor en un ayudante, y una automatización apaga el cargador cuando la batería llega a ese %.

### Paso 1. Crear el ayudante (número)

1. Ve a **Ajustes → Dispositivos y servicios → Ayudantes**.
2. Pulsa **+ Crear ayudante → Número**.
3. Rellena:
   - **Nombre:** `Cargador VE Objetivo`
   - **Mínimo:** `80` · **Máximo:** `100` · **Paso:** `1`
   - **Unidad de medida:** `%`
4. Pulsa **Crear**. Se crea la entidad `input_number.cargador_ve_objetivo`.

> 💡 El identificador sale del nombre. Para comprobarlo: pulsa el ayudante → ⚙️ → mira **ID de la entidad**. Si te sale otro, usa ese en los pasos siguientes.

### Paso 2. Importar el blueprint

Pulsa este botón (te abrirá tu Home Assistant):

[![Importar blueprint](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmateox79%2Fha-calculadora-carga-ev%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fparar_carga_ev.yaml)

Pulsa **Vista previa** y luego **Importar blueprint**.

### Paso 3. Crear la automatización

Sigue la guía de la [sección 7](#7-cómo-crear-una-automatización-desde-un-blueprint) y elige el blueprint de **parar carga EV al alcanzar porcentaje**. Te pedirá:

| Campo | Qué poner |
|---|---|
| Sensor de batería del coche | El sensor del % de batería de tu coche. |
| Objetivo de parada | El ayudante `input_number.cargador_ve_objetivo`. |
| Interruptores del cargador | El interruptor de tu cargador. Si tienes **dos o más cargadores, elige todos**: al llegar al objetivo se apagarán los que estén encendidos. |
| Móviles a avisar *(opcional)* | Un desplegable con los móviles que tienen la app de Home Assistant. Puedes elegir **uno o varios**. Si no quieres aviso, déjalo vacío. |

**Cómo decide cuándo parar:** corta cuando la batería **cruza** el objetivo mientras carga (por ejemplo, pasa de 79 % a 80 % con el objetivo en 80 %). Si pones un objetivo que ya está por debajo de la batería actual, no corta nada. En el aviso del móvil te dice qué cargadores ha parado.

> Si fijas el objetivo en **100 %**, la automatización no corta la corriente: el coche termina solo y balancea las celdas.

> Para recibir avisos, tu móvil debe tener una entidad `notify.…` (se crea sola con la app). Para comprobarlo: **Ajustes → Dispositivos y servicios → Dispositivos →** tu móvil → debe aparecer una entidad `notify`.

### Paso 4. Activarlo en la tarjeta

En el editor visual de la tarjeta:

1. Activa **«Mostrar bloque de límite de parada automática (por %)»**.
2. En **«Ayudante límite de parada»** elige `input_number.cargador_ve_objetivo`.
3. En **«Interruptor del cargador»** elige tu interruptor. Si tienes dos cargadores, elige el segundo en **«Interruptor del segundo cargador»** (la tarjeta muestra el estado de los dos).
4. *(Opcional)* **«Mínimo del deslizador de parada»**: el valor más bajo que se podrá elegir (por defecto 80 %).

---

## 6. Opción C: parar a una hora (una vez o cada día)

La tarjeta muestra un bloque **«Parar la carga a las»** con la hora y tres botones:

| Botón | Qué hace |
|---|---|
| **No parar** | No para por hora (el ajuste queda guardado pero apagado). |
| **Una vez** | Para la carga a esa hora **una sola vez** y se vuelve a poner en *No parar*. Ideal para “hoy quiero que acabe a las 7:00”. |
| **Cada día** | Para la carga **todos los días** a esa hora. Ideal para una rutina fija. |

Además, la tarjeta te avisa de a qué batería llegarías a esa hora si enchufas ahora, y si **no llegarías al objetivo** que has marcado.

### Paso 1. Crear el ayudante de la hora

1. **Ajustes → Dispositivos y servicios → Ayudantes → + Crear ayudante → Fecha y/o hora**.
2. Rellena:
   - **Nombre:** `Cargador VE Hora parada`
   - Activa **Hora** y **desactiva Fecha** (tiene que ser **solo hora**).
3. Pulsa **Crear**. Se crea `input_datetime.cargador_ve_hora_parada`.

### Paso 2. Crear el ayudante del modo

1. **Ajustes → Dispositivos y servicios → Ayudantes → + Crear ayudante → Lista desplegable** (*Dropdown*).
2. Rellena:
   - **Nombre:** `Cargador VE Modo parada`
   - **Opciones**: escribe estas tres, **tal cual** (mayúsculas y tilde incluidas), una a una, pulsando Intro (o el botón de añadir) después de cada una. Puedes copiar cada línea:

     ```
     Desactivada
     Una vez
     Cada día
     ```
3. Pulsa **Crear**. Se crea `input_select.cargador_ve_modo_parada`.
4. *(Recomendado)* Ábrelo y deja seleccionada **Desactivada**.

> ⚠️ Si las opciones no se llaman exactamente así, la tarjeta y la automatización no se entenderán. La tarjeta te avisará con un mensaje.

### Paso 3. Importar el blueprint

[![Importar blueprint](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmateox79%2Fha-calculadora-carga-ev%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fparar_carga_hora_ev.yaml)

Pulsa **Vista previa** y luego **Importar blueprint**.

### Paso 4. Crear la automatización

Sigue la [sección 7](#7-cómo-crear-una-automatización-desde-un-blueprint) y elige **«Parar carga EV a una hora»**. Te pedirá:

| Campo | Qué poner |
|---|---|
| Ayudante de hora de parada | `input_datetime.cargador_ve_hora_parada` |
| Ayudante de modo de parada | `input_select.cargador_ve_modo_parada` |
| Interruptores del cargador | El interruptor de tu cargador. Si tienes **dos o más cargadores, elige todos**: a la hora de parada se apagan los que estén encendidos. |
| Móviles a avisar *(opcional)* | Un desplegable con los móviles que tienen la app de Home Assistant. Puedes elegir **uno o varios**. Si no quieres aviso, déjalo vacío. |

**Qué te avisa el móvil:** qué cargadores se han parado y si la programación sigue activa («Cada día») o se ha desactivado («Una vez»). Si a esa hora no había ninguna carga en marcha, el aviso lo dice.

> Para recibir avisos, tu móvil debe tener una entidad `notify.…` (se crea sola con la app). Para comprobarlo: **Ajustes → Dispositivos y servicios → Dispositivos →** tu móvil → debe aparecer una entidad `notify`.

### Paso 5. Activarlo en la tarjeta

En el editor visual de la tarjeta:

1. Activa **«Mostrar bloque de parada a una hora»**.
2. Elige el **ayudante hora de parada** (`input_datetime…`).
3. Elige el **ayudante modo de parada** (`input_select…`).

### Cómo se usa

1. Pon la hora en el campo grande de la derecha.
2. Pulsa **Una vez** o **Cada día**.
3. Debajo verás un mensaje, por ejemplo: *«Sin guardar · Parará mañana a las 07:30 y después se desactivará»*.
4. Pulsa **Guardar cambios**. Hasta entonces es solo un borrador. Al guardar, el «Sin guardar» desaparece.

---

## 7. Cómo crear una automatización desde un blueprint

Vale para los dos blueprints:

1. Ve a **Ajustes → Automatizaciones y escenas**.
2. Pulsa **+ Crear automatización**.
3. Elige tu blueprint en la lista (**«Parar carga EV…»** o **«Parar carga EV a una hora…»**).
4. Rellena los campos que te pide (selecciona las entidades en los desplegables).
5. Pulsa **Guardar** y ponle un nombre.
6. Comprueba que está **activada** (el interruptor de la lista, en azul).

> El texto de los menús puede variar un poco según tu versión de Home Assistant.

---

## 8. Todas las opciones de la tarjeta

Todas se rellenan desde el editor visual. En YAML son estas:

| Opción | Por defecto | Para qué sirve |
|---|---|---|
| `show_stop_control` | `true` | Muestra el bloque **parar por %**. |
| `show_stop_time` | `false` | Muestra el bloque **parar a una hora**. |
| `battery_entity` | — | Sensor de batería del coche (%). |
| `current_entity` | — | Intensidad del cargador (A). |
| `stop_soc_entity` | — | Ayudante `input_number` del límite de parada (%). |
| `charger_switch` | — | Interruptor del cargador (se usa para mostrar si está encendido). |
| `charger_switch_2` | — | Segundo interruptor de cargador (opcional). La tarjeta muestra el estado de los dos. |
| `stop_time_entity` | — | Ayudante `input_datetime` (solo hora) de la parada por hora. |
| `stop_time_mode_entity` | — | Ayudante `input_select` con `Desactivada` / `Una vez` / `Cada día`. |
| `price_entity` | — | Sensor del precio de la electricidad (€/kWh). |
| `fixed_price` | `0.15` | Precio por defecto si no hay sensor. |
| `currency` | `€` | Símbolo de moneda. |
| `battery_capacity` | `60.0` | Capacidad útil de la batería (kWh). |
| `voltage` | `230` | Tensión de red (V). |
| `efficiency` | `0.90` | Eficiencia de carga (0.90 = 90 %). |
| `balance_minutes` | `10` | Minutos extra de balanceo al cargar al 100 %. |
| `min_stop_soc` | `80` | Mínimo del deslizador de parada (%). |
| `min_current` | `6` | Mínimo del deslizador de intensidad (A). |
| `max_current` | `32` | Máximo del deslizador de intensidad (A). |
| `default_current` | `10` | Intensidad que aparece al abrir (A). |

---

## 9. Ejemplos de YAML

**Completo (parar por % y por hora):**

```yaml
type: custom:calculadora-carga-ev
show_stop_control: true
show_stop_time: true
battery_entity: sensor.deepal_nivel_de_bateria
current_entity: number.cargadorve_local_charge_current
stop_soc_entity: input_number.cargador_ve_objetivo
charger_switch: switch.cargador_ve_switch
stop_time_entity: input_datetime.cargador_ve_hora_parada
stop_time_mode_entity: input_select.cargador_ve_modo_parada
price_entity: sensor.precio_kwh
fixed_price: 0.15
currency: "€"
battery_capacity: 68.8
voltage: 230
efficiency: 0.90
balance_minutes: 10
```

**Solo parar a una hora (sin parar por %):**

```yaml
type: custom:calculadora-carga-ev
show_stop_control: false
show_stop_time: true
stop_time_entity: input_datetime.cargador_ve_hora_parada
stop_time_mode_entity: input_select.cargador_ve_modo_parada
battery_entity: sensor.bateria_coche
battery_capacity: 60.0
fixed_price: 0.15
```

**Solo calculadora:**

```yaml
type: custom:calculadora-carga-ev
show_stop_control: false
battery_entity: sensor.bateria_coche
battery_capacity: 60.0
fixed_price: 0.15
```

---

## 10. Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| No aparece la tarjeta al añadirla | Recarga la caché del navegador (o cierra y abre la app). |
| *«No leo input_datetime…»* | El ayudante no existe o su ID es distinto. Revisa el ID en **Ayudantes → ⚙️**. Debe ser de **solo hora**. |
| *«No leo un modo válido…»* | Las opciones del desplegable no se llaman exactamente `Desactivada`, `Una vez`, `Cada día`. |
| La tarjeta muestra “Parará…” pero no para | Falta la **automatización** (sección 7), o está desactivada, o has elegido otro interruptor. |
| Con **Una vez**, mañana no para | Es lo normal: tras parar se pone en *No parar*. Usa **Cada día** si quieres repetir. |
| No me llega el aviso al móvil | Comprueba que tu móvil sale marcado en **Móviles a avisar** y que la app tiene las notificaciones permitidas en el móvil. |
| Tengo una automatización creada con una versión antigua del blueprint | Bórrala y créala de nuevo con el blueprint actualizado (los campos de interruptores y de móviles han cambiado). |
| Oculté el bloque de parada por % y sigue parando | Ocultar el bloque no desactiva la automatización. Pon el objetivo en **100 %** antes de ocultarlo, o desactiva/borra la automatización (apartado 4). |
| No veo qué cargador está encendido | Arriba a la derecha de la zona *Cargador y parada automática* hay una insignia: **verde** *«Carga encendida (nombre)»*, **gris** *«Carga apagada»*, **ámbar** si falta un interruptor. Solo aparece si has elegido el interruptor del cargador en el editor. |
| Muevo el deslizador o cambio la hora y no pasa nada | Es lo normal: hay que pulsar **Guardar cambios**. Hasta entonces es un borrador. |
| Pulso «Guardar cambios» y sale un error | Revisa que los ayudantes existen y están elegidos en el editor visual. Los cambios siguen pendientes hasta que se guarden. |
| La hora no se guarda | Comprueba que el ayudante de hora no tenga *Fecha* activada. |
| En el editor no veo los campos de hora | Activa antes **«Mostrar bloque de parada a una hora»**: los campos aparecen al activarlo. |
| La estimación “llegarías a ≈X %” no coincide | Es aproximada: supone intensidad constante, enchufando ahora y sin tener en cuenta la curva de carga del coche. |

### Notas

- La parada por hora se comprueba al **minuto** exacto de la hora elegida.
- Si en ese momento el coche ya está parado o desenchufado, el interruptor se apaga igualmente y, en modo **Una vez**, el ajuste se desactiva.
- Si Home Assistant está reiniciándose justo a la hora de parada, esa parada no se ejecutará.
