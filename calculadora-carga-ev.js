class CalculadoraCargaEV extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._initialized = false;
    this._hass = null;
    this._config = {};

    this._minutosTotales = 0;
    this._tabActiva = 'fin';
    this._arrastrandoParo = false;
    this._bloqueoParoHasta = 0;
    this._primeraLecturaParo = true;
    this._batTocado = false;
    this._ampTocado = false;
  }

  static getStubConfig() {
    return {
      battery_entity: 'sensor.heidi_nivel_de_bateria',
      current_entity: 'number.cargadorve_local_charge_current',
      stop_soc_entity: 'input_number.cargador_ve_objetivo',
      charger_switch: 'switch.cargador_ve_switch',
      battery_capacity: 68.8,
      voltage: 230,
      efficiency: 0.90,
      balance_minutes: 10,
    };
  }

  setConfig(config) {
    this._config = {
      battery_entity: 'sensor.heidi_nivel_de_bateria',
      current_entity: 'number.cargadorve_local_charge_current',
      stop_soc_entity: 'input_number.cargador_ve_objetivo',
      charger_switch: 'switch.cargador_ve_switch',
      battery_capacity: 68.8,
      voltage: 230,
      efficiency: 0.90,
      balance_minutes: 10,
      default_current: 10,
      ...config,
    };

    if (this._initialized) {
      this._calcularTodo();
      this._actualizarDesdeHass();
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._initialized) {
      this._render();
      this._initialized = true;
    }
    this._actualizarDesdeHass();
  }

  getCardSize() {
    return 7;
  }

  _dos(n) {
    const s = String(n);
    return s.length < 2 ? '0' + s : s;
  }

  _numeroValido(estadoStr) {
    if (!estadoStr || estadoStr === 'unavailable' || estadoStr === 'unknown') return null;
    const n = parseFloat(estadoStr);
    return Number.isNaN(n) ? null : n;
  }

  _render() {
    const ahora = new Date();
    const horaInicial = `${this._dos(ahora.getHours())}:${this._dos(ahora.getMinutes())}`;

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          --ev-card: var(--card-background-color, #ffffff);
          --ev-inset: var(--primary-background-color, #f3f4f6);
          --ev-line: var(--divider-color, #e5e7eb);
          --ev-ink: var(--primary-text-color, #111827);
          --ev-mute: var(--secondary-text-color, #6b7280);
          --ev-track: var(--divider-color, #d1d5db);
          --ev-accent: var(--success-color, #16a34a);
          --ev-sky: var(--info-color, #0284c7);
          --ev-warn: var(--warning-color, #b45309);
          display: block;
          font-family: var(--paper-font-body1_-_font-family, system-ui, -apple-system, sans-serif);
          color: var(--ev-ink);
          -webkit-tap-highlight-color: transparent;
        }

        * {
          box-sizing: border-box;
        }

        .wrapper {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        ha-card {
          background: var(--ev-card);
          border-radius: var(--ha-card-border-radius, 16px);
          border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--ev-line));
          padding: 16px;
          position: relative;
          overflow: hidden;
        }

        ha-card.compact {
          padding: 12px;
        }

        ha-card.center {
          text-align: center;
        }

        .top-bar {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 4px;
        }

        .top-bar.sky { background: var(--ev-sky); }
        .top-bar.accent { background: var(--ev-accent); }

        .row-between {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          margin-bottom: 4px;
        }

        .col {
          display: flex;
          flex-direction: column;
        }

        .col-end {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          line-height: 1.2;
        }

        .label-upper {
          font-size: 12px;
          font-weight: 700;
          color: var(--ev-mute);
          text-transform: uppercase;
          letter-spacing: 0.04em;
          display: flex;
          align-items: center;
          gap: 4px;
        }

        .sub-status {
          font-size: 12px;
          color: var(--ev-mute);
          margin-top: 4px;
        }

        .val-big {
          font-size: 24px;
          font-weight: 700;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-ink);
        }

        .val-big.sky { color: var(--ev-sky); }

        .unit-sm {
          font-size: 14px;
          color: var(--ev-mute);
          margin-left: 2px;
        }

        .unit-accent {
          font-size: 14px;
          color: var(--ev-accent);
          margin-left: 2px;
        }

        .kwh-sub {
          font-size: 12px;
          font-weight: 400;
          color: var(--ev-mute);
        }

        .kwh-diff {
          color: var(--ev-accent);
          font-weight: 700;
          margin-left: 4px;
        }

        .range-limits {
          display: flex;
          justify-content: space-between;
          font-size: 12px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-mute);
        }

        .msg-mono {
          font-size: 12px;
          color: var(--ev-mute);
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          margin: 6px 0 0 0;
          word-break: break-word;
        }

        .msg-mono:empty {
          display: none;
        }

        .aviso {
          color: var(--ev-warn);
          background: color-mix(in srgb, var(--ev-warn) 12%, transparent);
          border: 1px solid color-mix(in srgb, var(--ev-warn) 30%, transparent);
          font-size: 12px;
          font-weight: 700;
          padding: 8px 12px;
          border-radius: 8px;
          margin-top: 8px;
        }

        .aviso.flex-center {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        }

        .hidden {
          display: none !important;
        }

        .mb-3 { margin-bottom: 12px; }

        .divider-top {
          padding-top: 12px;
          border-top: 1px solid var(--ev-line);
        }

        /* Sliders */
        input[type=range] {
          -webkit-appearance: none;
          appearance: none;
          width: 100%;
          background: transparent;
          margin: 8px 0;
        }
        input[type=range]:focus { outline: none; }
        input[type=range]::-webkit-slider-runnable-track {
          width: 100%;
          height: 8px;
          cursor: pointer;
          background: var(--ev-track);
          border-radius: 9999px;
        }
        input[type=range]::-moz-range-track {
          width: 100%;
          height: 8px;
          cursor: pointer;
          background: var(--ev-track);
          border-radius: 9999px;
        }
        input[type=range]::-webkit-slider-thumb {
          -webkit-appearance: none;
          height: 28px;
          width: 28px;
          border-radius: 50%;
          background: var(--ev-accent);
          cursor: pointer;
          margin-top: -10px;
          box-shadow: 0 0 12px color-mix(in srgb, var(--ev-accent) 40%, transparent);
          border: 2px solid var(--ev-card);
        }
        input[type=range]::-moz-range-thumb {
          height: 24px;
          width: 24px;
          border-radius: 50%;
          background: var(--ev-accent);
          cursor: pointer;
          box-shadow: 0 0 12px color-mix(in srgb, var(--ev-accent) 40%, transparent);
          border: 2px solid var(--ev-card);
        }
        #sliderObjetivo::-webkit-slider-thumb,
        #sliderParo::-webkit-slider-thumb {
          background: var(--ev-sky);
          box-shadow: 0 0 12px color-mix(in srgb, var(--ev-sky) 40%, transparent);
        }
        #sliderParo::-moz-range-thumb,
        #sliderObjetivo::-moz-range-thumb {
          background: var(--ev-sky);
          box-shadow: 0 0 12px color-mix(in srgb, var(--ev-sky) 40%, transparent);
        }

        /* Caja de potencia */
        .power-box {
          display: flex;
          justify-content: space-between;
          font-size: 12px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          background: var(--ev-inset);
          padding: 10px;
          border-radius: 12px;
          border: 1px solid var(--ev-line);
          margin-top: 4px;
        }

        .power-box .mute { color: var(--ev-mute); }
        .power-box .bold-ink { color: var(--ev-ink); font-weight: 700; margin-top: 2px; }
        .power-box .bold-accent { color: var(--ev-accent); font-weight: 700; margin-top: 2px; }
        .text-right { text-align: right; }
        .text-left { text-align: left; }

        /* Tiempo de carga */
        .time-title {
          font-size: 12px;
          font-weight: 700;
          color: var(--ev-mute);
          text-transform: uppercase;
          letter-spacing: 0.08em;
          margin: 0 0 4px 0;
        }

        .time-display {
          display: flex;
          align-items: baseline;
          justify-content: center;
          gap: 4px;
        }

        .time-num {
          font-size: 36px;
          font-weight: 900;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-ink);
        }

        .time-unit {
          font-size: 18px;
          font-weight: 500;
          color: var(--ev-mute);
        }

        .mr-2 { margin-right: 8px; }

        .no-charge {
          color: var(--ev-mute);
          font-weight: 600;
          padding: 8px 0;
        }

        /* Pestañas y planificador */
        .tabs {
          display: flex;
          background: var(--ev-inset);
          border-radius: 8px;
          padding: 4px;
          margin-bottom: 12px;
          border: 1px solid var(--ev-line);
          gap: 4px;
        }

        .tab {
          flex: 1;
          padding: 8px 4px;
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          border-radius: 6px;
          border: none;
          background: transparent;
          color: var(--ev-mute);
          cursor: pointer;
          transition: background 0.15s, color 0.15s;
        }

        .tab.activa {
          color: var(--ev-ink);
          background: var(--ev-card);
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
        }

        .planner-panel {
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
          background: var(--ev-inset);
          padding: 12px;
          border-radius: 12px;
          border: 1px solid var(--ev-line);
        }

        .planner-col-left {
          display: flex;
          flex-direction: column;
          width: 50%;
          padding-right: 8px;
          border-right: 1px solid var(--ev-line);
        }

        .planner-col-right {
          display: flex;
          flex-direction: column;
          width: 50%;
          padding-left: 12px;
        }

        .mini-label {
          font-size: 10px;
          font-weight: 700;
          color: var(--ev-mute);
          text-transform: uppercase;
          letter-spacing: 0.04em;
          margin-bottom: 4px;
        }

        .result-hour {
          font-size: 24px;
          font-weight: 900;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-accent);
        }

        .day-badge {
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          color: var(--ev-mute);
          letter-spacing: 0.05em;
          margin-top: 4px;
        }

        input[type="time"] {
          width: 100%;
          background: transparent;
          border: none;
          font-size: 20px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-ink);
          color-scheme: light dark;
          padding: 0;
        }

        input[type="time"]:focus {
          outline: none;
          color: var(--ev-accent);
        }
      </style>

      <div class="wrapper">
        <!-- 1. Límite de parada en HA -->
        <ha-card>
          <div class="top-bar sky"></div>
          <div class="row-between">
            <div class="col">
              <span class="label-upper">Parar la carga al llegar a</span>
              <span id="estadoCarga" class="sub-status">Leyendo cargador…</span>
            </div>
            <div class="val-big sky">
              <span id="valParo">80</span><span class="unit-sm">%</span>
            </div>
          </div>
          <input type="range" id="sliderParo" min="80" max="100" step="1" value="80">
          <div class="range-limits"><span>80%</span><span>100%</span></div>
          <p id="msgParo" class="msg-mono"></p>
          <p id="notaParo" class="aviso hidden"></p>
        </ha-card>

        <!-- 2. Sliders de simulación / estado -->
        <ha-card>
          <div class="mb-3">
            <div class="row-between">
              <span class="label-upper">Batería Actual</span>
              <div class="col-end">
                <div class="val-big"><span id="valActual">20</span><span class="unit-sm">%</span></div>
                <span id="kwhActual" class="kwh-sub"></span>
              </div>
            </div>
            <input type="range" id="sliderActual" min="0" max="100" step="1" value="20">
          </div>

          <div class="mb-3">
            <div class="row-between">
              <span class="label-upper">Objetivo de Carga</span>
              <div class="col-end">
                <div class="val-big sky"><span id="valObjetivo">80</span><span class="unit-sm">%</span></div>
                <span class="kwh-sub"><span id="kwhObjetivo"></span><span id="kwhFalta" class="kwh-diff"></span></span>
              </div>
            </div>
            <input type="range" id="sliderObjetivo" min="0" max="100" step="1" value="80">
          </div>

          <div class="divider-top">
            <div class="row-between">
              <span class="label-upper">
                <svg width="16" height="16" style="color: var(--ev-accent)" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.381z" clip-rule="evenodd" />
                </svg>
                Intensidad
              </span>
              <div class="val-big">
                <span id="valAmperios">10</span><span class="unit-accent">A</span>
              </div>
            </div>
            <input type="range" id="sliderAmperios" min="6" max="32" step="1" value="10">

            <div class="power-box">
              <div class="col">
                <span class="mute">Potencia de red</span>
                <span class="bold-ink"><span id="valKwRed">2.30</span> kW</span>
              </div>
              <div class="col text-right">
                <span class="mute">En batería (-10%)</span>
                <span class="bold-accent"><span id="valKwBat">2.07</span> kW</span>
              </div>
            </div>
          </div>
        </ha-card>

        <!-- 3. Tiempo estimado -->
        <ha-card class="center">
          <div class="top-bar accent"></div>
          <h2 class="time-title">Tiempo de carga</h2>

          <div id="contenedorTiempo" class="time-display">
            <span id="tiempoHoras" class="time-num">00</span>
            <span class="time-unit mr-2">h</span>
            <span id="tiempoMinutos" class="time-num">00</span>
            <span class="time-unit">m</span>
          </div>

          <div id="msgNoCarga" class="no-charge hidden">No es necesario cargar</div>

          <div id="avisoBalanceo" class="aviso flex-center hidden">
            <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
            </svg>
            <span>Incluye +10 min por balanceo de celdas</span>
          </div>
        </ha-card>

        <!-- 4. Planificador horario -->
        <ha-card class="compact">
          <div class="tabs">
            <button id="btnTabFin" class="tab activa" type="button">A qué hora termina</button>
            <button id="btnTabInicio" class="tab" type="button">A qué hora empiezo</button>
          </div>

          <div id="panelFin" class="planner-panel">
            <div class="planner-col-left">
              <label class="mini-label" for="inputHoraInicio">Si enchufo a las:</label>
              <input type="time" id="inputHoraInicio" value="${horaInicial}">
            </div>
            <div class="planner-col-right text-right">
              <span class="mini-label">Termina a las:</span>
              <div id="resultadoFin" class="result-hour">--:--</div>
              <div id="diaFin" class="day-badge">Mismo día</div>
            </div>
          </div>

          <div id="panelInicio" class="planner-panel hidden">
            <div class="planner-col-left text-left">
              <span class="mini-label">Enchufar a las:</span>
              <div id="resultadoInicio" class="result-hour">--:--</div>
              <div id="diaInicio" class="day-badge">Mismo día</div>
            </div>
            <div class="planner-col-right text-right">
              <label class="mini-label" for="inputHoraFin">Si termina a las:</label>
              <input type="time" id="inputHoraFin" class="text-right" value="${horaInicial}">
            </div>
          </div>
        </ha-card>
      </div>
    `;

    this._cacheElements();
    this._bindEvents();
    this._els.sliderAmperios.value = this._config.default_current;
    this._calcularTodo();
  }

  _cacheElements() {
    const $ = (id) => this.shadowRoot.getElementById(id);
    this._els = {
      sliderParo: $('sliderParo'),
      valParo: $('valParo'),
      estadoCarga: $('estadoCarga'),
      msgParo: $('msgParo'),
      notaParo: $('notaParo'),

      sliderActual: $('sliderActual'),
      sliderObjetivo: $('sliderObjetivo'),
      sliderAmperios: $('sliderAmperios'),

      valActual: $('valActual'),
      valObjetivo: $('valObjetivo'),
      kwhActual: $('kwhActual'),
      kwhObjetivo: $('kwhObjetivo'),
      kwhFalta: $('kwhFalta'),
      valAmperios: $('valAmperios'),
      valKwRed: $('valKwRed'),
      valKwBat: $('valKwBat'),

      contenedorTiempo: $('contenedorTiempo'),
      tiempoHoras: $('tiempoHoras'),
      tiempoMinutos: $('tiempoMinutos'),
      msgNoCarga: $('msgNoCarga'),
      avisoBalanceo: $('avisoBalanceo'),

      btnTabFin: $('btnTabFin'),
      btnTabInicio: $('btnTabInicio'),
      panelFin: $('panelFin'),
      panelInicio: $('panelInicio'),
      inputHoraInicio: $('inputHoraInicio'),
      resultadoFin: $('resultadoFin'),
      diaFin: $('diaFin'),
      inputHoraFin: $('inputHoraFin'),
      resultadoInicio: $('resultadoInicio'),
      diaInicio: $('diaInicio'),
    };
  }

  _bindEvents() {
    const e = this._els;

    // Batería actual
    const onActual = () => {
      this._batTocado = true;
      this._calcularTodo();
      this._actualizarNotaParo();
    };
    e.sliderActual.addEventListener('input', onActual);
    e.sliderActual.addEventListener('change', onActual);

    // Objetivo
    const onObj = () => this._calcularTodo();
    e.sliderObjetivo.addEventListener('input', onObj);
    e.sliderObjetivo.addEventListener('change', onObj);

    // Amperios
    const onAmp = () => {
      this._ampTocado = true;
      this._calcularTodo();
    };
    e.sliderAmperios.addEventListener('input', onAmp);
    e.sliderAmperios.addEventListener('change', onAmp);

    // Límite de parada en HA
    e.sliderParo.addEventListener('input', () => {
      this._arrastrandoParo = true;
      this._aplicarParoUI(parseInt(e.sliderParo.value, 10));
    });
    e.sliderParo.addEventListener('change', () => {
      this._arrastrandoParo = false;
      this._guardarParoHA(parseInt(e.sliderParo.value, 10));
    });

    // Planificador horario
    e.inputHoraInicio.addEventListener('input', () => this._actualizarPlanificador());
    e.inputHoraInicio.addEventListener('change', () => this._actualizarPlanificador());
    e.inputHoraFin.addEventListener('input', () => this._actualizarPlanificador());
    e.inputHoraFin.addEventListener('change', () => this._actualizarPlanificador());

    e.btnTabFin.addEventListener('click', () => this._cambiarTab('fin'));
    e.btnTabInicio.addEventListener('click', () => this._cambiarTab('inicio'));
  }

  _aplicarParoUI(n) {
    const e = this._els;
    e.sliderParo.value = n;
    e.valParo.textContent = n;
    e.sliderObjetivo.value = n;
    this._calcularTodo();
    this._actualizarNotaParo();
  }

  _actualizarNotaParo() {
    const e = this._els;
    const n = parseInt(e.sliderParo.value, 10);
    const bat = parseInt(e.sliderActual.value, 10);
    let texto = '';

    if (n >= 100) {
      texto = 'Al 100% no se para: la carga termina sola y balancea.';
    } else if (n <= bat) {
      texto = `El objetivo no supera la batería actual (${bat}%): la carga no se parará.`;
    }

    e.notaParo.textContent = texto;
    e.notaParo.classList.toggle('hidden', !texto);
  }

  _guardarParoHA(valor) {
    const e = this._els;
    if (!this._hass) {
      e.msgParo.textContent = 'Sin conexión con Home Assistant.';
      return;
    }

    this._bloqueoParoHasta = Date.now() + 4000;
    this._hass
      .callService('input_number', 'set_value', {
        entity_id: this._config.stop_soc_entity,
        value: valor,
      })
      .then(() => {
        e.msgParo.textContent = `Guardado: parará al ${valor}%`;
      })
      .catch((err) => {
        e.msgParo.textContent = `No se pudo guardar (${err?.message || 'error'})`;
      });
  }

  _actualizarDesdeHass() {
    if (!this._hass || !this._hass.states || !this._els) return;
    const states = this._hass.states;
    const e = this._els;

    // 1. Estado del interruptor del cargador
    const sw = states[this._config.charger_switch];
    if (sw) {
      if (sw.state === 'on') e.estadoCarga.textContent = 'Carga encendida';
      else if (sw.state === 'off') e.estadoCarga.textContent = 'Carga apagada';
      else e.estadoCarga.textContent = `Cargador: ${sw.state}`;
    } else {
      e.estadoCarga.textContent = 'Cargador: sin entidad';
    }

    // 2. Batería actual del coche
    if (!this._batTocado) {
      const batEnt = states[this._config.battery_entity];
      const batVal = batEnt ? this._numeroValido(batEnt.state) : null;
      if (batVal !== null && batVal >= 0 && batVal <= 100) {
        const nivel = Math.round(batVal);
        if (parseInt(e.sliderActual.value, 10) !== nivel) {
          e.sliderActual.value = nivel;
          if (parseInt(e.sliderObjetivo.value, 10) < nivel) {
            e.sliderObjetivo.value = nivel;
          }
          this._calcularTodo();
        }
      }
    }

    // 3. Intensidad del cargador
    if (!this._ampTocado) {
      const ampEnt = states[this._config.current_entity];
      const ampVal = ampEnt ? this._numeroValido(ampEnt.state) : null;
      if (ampVal !== null) {
        const min = parseInt(e.sliderAmperios.min, 10);
        const max = parseInt(e.sliderAmperios.max, 10);
        const amp = Math.max(min, Math.min(max, Math.round(ampVal)));
        if (parseInt(e.sliderAmperios.value, 10) !== amp) {
          e.sliderAmperios.value = amp;
          this._calcularTodo();
        }
      }
    }

    // 4. Límite de parada (input_number)
    if (!this._arrastrandoParo && Date.now() >= this._bloqueoParoHasta) {
      const objEnt = states[this._config.stop_soc_entity];
      const objVal = objEnt ? this._numeroValido(objEnt.state) : null;
      if (objVal === null) {
        e.msgParo.textContent = `No leo ${this._config.stop_soc_entity}. ¿Está creado (80–100)?`;
      } else {
        const n = Math.max(80, Math.min(100, Math.round(objVal)));
        if (this._primeraLecturaParo || String(n) !== e.sliderParo.value) {
          this._aplicarParoUI(n);
        }
        this._primeraLecturaParo = false;
        if (e.msgParo.textContent.startsWith('No leo')) {
          e.msgParo.textContent = '';
        }
      }
    }

    this._actualizarNotaParo();
  }

  _calcularTodo() {
    const e = this._els;
    const cap = Number(this._config.battery_capacity) || 68.8;
    const volt = Number(this._config.voltage) || 230;
    const eff = Number(this._config.efficiency) || 0.90;
    const balMin = Number(this._config.balance_minutes) || 10;

    const pctAct = parseInt(e.sliderActual.value, 10);
    let pctObj = parseInt(e.sliderObjetivo.value, 10);
    const amperios = parseInt(e.sliderAmperios.value, 10);

    if (pctObj < pctAct) {
      e.sliderObjetivo.value = pctAct;
      pctObj = pctAct;
    }

    e.valActual.textContent = pctAct;
    e.valObjetivo.textContent = pctObj;

    const kwhAct = (pctAct / 100) * cap;
    const kwhObj = (pctObj / 100) * cap;
    const kwhDif = kwhObj - kwhAct;

    e.kwhActual.textContent = `${kwhAct.toFixed(1)} kWh`;
    e.kwhObjetivo.textContent = `${kwhObj.toFixed(1)} kWh`;
    e.kwhFalta.textContent = kwhDif > 0.05 ? `(+${kwhDif.toFixed(1)})` : '';
    e.valAmperios.textContent = amperios;

    const kwRed = (amperios * volt) / 1000;
    const kwBat = kwRed * eff;
    e.valKwRed.textContent = kwRed.toFixed(2);
    e.valKwBat.textContent = kwBat.toFixed(2);

    const pctRestante = pctObj - pctAct;
    this._minutosTotales = 0;

    if (pctRestante > 0) {
      e.contenedorTiempo.classList.remove('hidden');
      e.msgNoCarga.classList.add('hidden');

      const kwhNecesarios = (pctRestante / 100) * cap;
      const horas = kwhNecesarios / kwBat;
      this._minutosTotales = Math.round(horas * 60);

      if (pctObj === 100) {
        this._minutosTotales += balMin;
        e.avisoBalanceo.classList.remove('hidden');
      } else {
        e.avisoBalanceo.classList.add('hidden');
      }

      e.tiempoHoras.textContent = this._dos(Math.floor(this._minutosTotales / 60));
      e.tiempoMinutos.textContent = this._dos(this._minutosTotales % 60);
    } else {
      e.contenedorTiempo.classList.add('hidden');
      e.msgNoCarga.classList.remove('hidden');
      e.avisoBalanceo.classList.add('hidden');
    }

    this._actualizarPlanificador();
  }

  _diferenciaDias(fechaA, fechaB) {
    const a = new Date(fechaA.getFullYear(), fechaA.getMonth(), fechaA.getDate());
    const b = new Date(fechaB.getFullYear(), fechaB.getMonth(), fechaB.getDate());
    return Math.round((b - a) / 86400000);
  }

  _actualizarPlanificador() {
    const e = this._els;
    if (this._minutosTotales === 0) {
      e.resultadoFin.textContent = '--:--';
      e.diaFin.textContent = '-';
      e.resultadoInicio.textContent = '--:--';
      e.diaInicio.textContent = '-';
      return;
    }

    const base = new Date();

    if (this._tabActiva === 'fin') {
      if (!e.inputHoraInicio.value) return;
      const [h, m] = e.inputHoraInicio.value.split(':').map(Number);
      const inicio = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0);
      const fin = new Date(inicio.getTime() + this._minutosTotales * 60000);

      e.resultadoFin.textContent = `${this._dos(fin.getHours())}:${this._dos(fin.getMinutes())}`;
      const diff = this._diferenciaDias(inicio, fin);
      e.diaFin.textContent = diff === 0 ? 'Mismo día' : diff === 1 ? 'Día siguiente' : `En ${diff} días`;
    } else {
      if (!e.inputHoraFin.value) return;
      const [h, m] = e.inputHoraFin.value.split(':').map(Number);
      const fin = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0);
      const inicio = new Date(fin.getTime() - this._minutosTotales * 60000);

      e.resultadoInicio.textContent = `${this._dos(inicio.getHours())}:${this._dos(inicio.getMinutes())}`;
      const diff = this._diferenciaDias(inicio, fin);
      e.diaInicio.textContent = diff === 0 ? 'Mismo día' : diff === 1 ? 'Día anterior' : `Hace ${diff} días`;
    }
  }

  _cambiarTab(tab) {
    this._tabActiva = tab;
    const esFin = tab === 'fin';
    const e = this._els;

    e.btnTabFin.classList.toggle('activa', esFin);
    e.btnTabInicio.classList.toggle('activa', !esFin);
    e.panelFin.classList.toggle('hidden', !esFin);
    e.panelInicio.classList.toggle('hidden', esFin);

    this._actualizarPlanificador();
  }
}

customElements.define('calculadora-carga-ev', CalculadoraCargaEV);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'calculadora-carga-ev',
  name: 'Calculadora Carga EV',
  description: 'Calculadora de tiempo, potencia y horario de carga para VE con control de límite en Home Assistant.',
  preview: true,
});
