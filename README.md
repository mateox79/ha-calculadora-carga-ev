# Calculadora Carga EV para Home Assistant

[![Abrir en HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=mateox79&repository=ha-calculadora-carga-ev&category=plugin)

Tarjeta personalizada para Home Assistant, con **editor visual integrado**, que calcula para tu vehículo eléctrico:

- el **tiempo de carga** restante,
- la **energía** consumida de la red,
- el **coste estimado**,
- las **horas de inicio y fin** de la carga,

y además permite fijar el **porcentaje límite de parada** de la carga.

![Captura de la tarjeta](img/Screenshot_20261213_223056_Home%20Assistant.jpg)

---

## Contenido

1. [Instalación](#1-instalación)
2. [Configuración](#2-configuración)
3. [Opciones](#3-opciones)
4. [Parada automática de la carga (Blueprint)](#4-parada-automática-de-la-carga-blueprint)
5. [Problemas frecuentes](#5-problemas-frecuentes)

---

## 1. Instalación

### Con HACS o el Marketplace de Home Assistant (recomendado)

1. Pulsa el botón **Abrir en HACS** de arriba, o añade `https://github.com/mateox79/ha-calculadora-carga-ev` como repositorio personalizado de tipo **Dashboard**.
2. Descarga la tarjeta.
3. Recarga el navegador con la caché limpia. En la app del móvil: **Ajustes → Restablecer caché del frontend**.

### Manual

1. Descarga `calculadora-carga-ev.js` y cópialo en `config/www/`.
2. Añade el recurso en **Ajustes → Paneles de control → ⋮ → Recursos**:
   - URL: `/local/calculadora-carga-ev.js`
   - Tipo: **Módulo JavaScript**
3. Recarga el navegador con la caché limpia.

---

## 2. Configuración

### Con el editor visual

**Editar panel → + Añadir tarjeta → Calculadora Carga EV** y elige tus entidades.

### Con YAML

Ejemplo completo:

```yaml
type: custom:calculadora-carga-ev
battery_entity: sensor.deepal_nivel_de_bateria
current_entity: number.cargadorve_local_charge_current
stop_soc_entity: input_number.cargador_ve_objetivo
charger_switch: switch.cargador_ve_switch
price_entity: sensor.precio_kwh
fixed_price: 0.15
currency: "€"
battery_capacity: 68.8
max_current: 18
voltage: 230
efficiency: 0.90
balance_minutes: 10
```

Ejemplo mínimo, sin el control de parada:

```yaml
type: custom:calculadora-carga-ev
show_stop_control: false
battery_entity: sensor.bateria_coche
battery_capacity: 60.0
fixed_price: 0.15
```

---

## 3. Opciones

| Opción | Ejemplo | Descripción |
| --- | --- | --- |
| `battery_entity` | `sensor.bateria_coche` | Sensor con el porcentaje actual de batería del coche. |
| `battery_capacity` | `68.8` | Capacidad de la batería en kWh. |
| `current_entity` | `number.cargadorve_local_charge_current` | Entidad `number` que fija la corriente de carga (A) del cargador. |
| `max_current` | `18` | Corriente máxima de carga en amperios. |
| `voltage` | `230` | Tensión de red en voltios. |
| `efficiency` | `0.90` | Rendimiento de la carga, entre 0 y 1 (0.90 = 90 %). |
| `balance_minutes` | `10` | Minutos de margen para el balanceo de celdas al llegar al 100 %. |
| `price_entity` | `sensor.precio_kwh` | Sensor con el precio del kWh. |
| `fixed_price` | `0.15` | Precio fijo del kWh. |
| `currency` | `"€"` | Símbolo de la moneda que se muestra. |
| `charger_switch` | `switch.cargador_ve_switch` | Interruptor que activa o corta la carga. |
| `stop_soc_entity` | `input_number.cargador_ve_objetivo` | Ayudante numérico con el porcentaje límite de parada. |
| `show_stop_control` | `false` | Si es `false`, oculta el control del porcentaje de parada. |

---

## 4. Parada automática de la carga (Blueprint)

La tarjeta fija el porcentaje límite, pero quien corta la corriente es una automatización. Este repositorio incluye un Blueprint que lo hace.

1. Crea un ayudante en **Ajustes → Dispositivos y servicios → Ayudantes → + Crear ayudante → Número**:
   - **Nombre:** `Cargador VE Objetivo` (`input_number.cargador_ve_objetivo`)
   - **Mínimo:** `80` · **Máximo:** `100` · **Paso:** `1` · **Unidad:** `%`
2. Importa el Blueprint con un clic:

   [![Importar Blueprint](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmateox79%2Fha-calculadora-carga-ev%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fparar_carga_ev.yaml)

3. Crea una automatización desde el Blueprint y selecciona:
   - el sensor de batería del coche,
   - el ayudante `input_number.cargador_ve_objetivo`,
   - el interruptor del cargador,
   - opcionalmente, un servicio de notificación, por ejemplo `notify.mobile_app_tu_movil`.

**Qué hace el Blueprint:**

- Apaga el interruptor del cargador cuando la batería alcanza o supera el porcentaje objetivo.
- Con el objetivo en **100 %** no corta la corriente, para que el coche termine y balancee las celdas.
- Si el sensor de batería no está disponible, no corta la carga.
- Envía una notificación al móvil si configuras el servicio.

---

## 5. Problemas frecuentes

**La tarjeta no aparece en la lista de tarjetas.**
Comprueba que el recurso está registrado como *Módulo JavaScript* y recarga con la caché limpia.

**La tarjeta muestra un error de configuración.**
Revisa que los nombres de las entidades existen en **Herramientas para desarrolladores → Estados**.

**No se corta la carga al llegar al objetivo.**
Comprueba que has creado la automatización a partir del Blueprint (importarlo no basta) y que el objetivo no está en 100 %.

---

## Contribuir

Los comentarios y las propuestas son bienvenidos en [Issues](https://github.com/mateox79/ha-calculadora-carga-ev/issues).
