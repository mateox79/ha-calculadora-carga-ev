# Calculadora Carga EV (Home Assistant)

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=mateox79&repository=ha-calculadora-carga-ev&category=plugin)

Tarjeta personalizada para Home Assistant con **editor visual integrado** que calcula tiempo de carga, energía consumida de red, **coste estimado** y horas de inicio/fin para vehículos eléctricos, además de fijar el porcentaje límite de parada.

---

## 1. Instalación de la tarjeta

1. Pulsa el botón azul superior **Open your Home Assistant instance...** (o añade `https://github.com/mateox79/ha-calculadora-carga-ev` como repositorio personalizado tipo **Dashboard** en HACS).
2. Descarga la tarjeta y recarga la caché del navegador.
3. En tu panel, pulsa **Editar panel > + Añadir tarjeta > Calculadora Carga EV** y selecciona tus entidades desde el **editor visual**.

---

## 2. Automatización de paro automático (Blueprint)

Si quieres que Home Assistant detenga la carga al alcanzar el porcentaje seleccionado en el control superior de la tarjeta:

1. Crea un ayudante en **Ajustes > Dispositivos y servicios > Ayudantes > + Crear ayudante > Número**:
   - **Nombre:** `Cargador VE Objetivo` (`input_number.cargador_ve_objetivo`)
   - **Mínimo:** `80` · **Máximo:** `100` · **Paso:** `1` · **Unidad:** `%`
  

puedes usar este código de ejemplo propio,  para la automatización en YAML O usar un plano (blueprint)

```yaml
alias: Cargador VE - parar al llegar al objetivo
triggers:
  - trigger: state
    entity_id:
      - sensor.deepal_nivel_de_bateria
conditions:
  - condition: state
    entity_id: switch.cargador_ve_switch
    state: 'on'
  - condition: template
    value_template: '{{ states(''input_number.cargador_ve_objetivo'') | float(100) < 100 }}'
  - condition: template
    value_template: >
      {% set obj = states('input_number.cargador_ve_objetivo') | float(100) %}
      {% set antes = trigger.from_state.state | float(-1) %} {% set ahora =
      trigger.to_state.state | float(-1) %} {{ antes >= 0 and antes < obj <=
      ahora }}
actions:
  - action: switch.turn_off
    target:
      entity_id: switch.cargador_ve_switch
    data: {}
  - action: notify.mobile_app_fold8
    metadata: {}
    data:
      message: >-
        Carga detenida al {{ trigger.to_state.state | float(0) | round(0) | int
        }}%
      title: Deepal S05
mode: queued
```
   
3. Importa el Blueprint en 1 clic pulsando este botón:

[![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmateox79%2Fha-calculadora-carga-ev%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fparar_carga_ev.yaml)

3. Selecciona el sensor de batería de tu coche, el ayudante `input_number.cargador_ve_objetivo` y el interruptor del cargador. *(Al fijarlo en 100%, la automatización no corta la corriente para permitir que el coche termine y balancee celdas).*

---

## 3. Ejemplo de configuración YAML (opcional)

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
voltage: 230
efficiency: 0.90
balance_minutes: 10
`
```

Ejemplo de configuración YAML (opcional)
Opción para no usar el control de parada
```yaml

type: custom:calculadora-carga-ev
show_stop_control: false
battery_entity: sensor.bateria_coche
battery_capacity: 60.0
fixed_price: 0.15
```

![Screenshot](https://github.com/mateox79/ha-calculadora-carga-ev/blob/cce44821bf955f48bc984173c56e1135d025fcb5/img/Screenshot_20261213_223056_Home%20Assistant.jpg)



