# Calculadora Carga EV (Home Assistant Lovelace Card)

Tarjeta personalizada para calcular tiempo, potencia y horas de inicio/fin de carga de vehículo eléctrico con control del límite de parada (`input_number`).

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=mateox79&repository=ha-calculadora-carga-ev&category=plugin)


## Instalación con HACS

1. Abre **HACS > Frontend** en Home Assistant.
2. Pulsa el menú superior derecho (**⋮**) > **Repositorios personalizados**.
3. Pega la URL de este repositorio y selecciona categoría **Dashboard** (o *Lovelace*).
4. Descarga la tarjeta y recarga la caché del navegador.

## Configuración YAML

```yaml
type: custom:calculadora-carga-ev
battery_entity: sensor.heidi_nivel_de_bateria
current_entity: number.cargadorve_local_charge_current
stop_soc_entity: input_number.cargador_ve_objetivo
charger_switch: switch.cargador_ve_switch
battery_capacity: 68.8
voltage: 230
efficiency: 0.90
balance_minutes: 10
