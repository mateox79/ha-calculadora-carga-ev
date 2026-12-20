const EV_CARD_DEFAULTS = {
  show_stop_control: true,
  show_stop_time: false,
  battery_entity: '',
  current_entity: '',
  stop_soc_entity: '',
  charger_switch: '',
  stop_time_entity: '',
  stop_time_mode_entity: '',
  price_entity: '',
  fixed_price: 0.15,
  currency: '€',
  battery_capacity: 60.0,
  voltage: 230,
  efficiency: 0.90,
  balance_minutes: 10,
  min_stop_soc: 80,
  min_current: 6,
  max_current: 32,
  default_current: 10,
};

class CalculadoraCargaEV extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._initialized = false;
    this._hass = null;
    this._config = { ...EV_CARD_DEFAULTS };

    this._minutosTotales = 0;
    this._tabActiva = 'fin';
    this._arrastrandoParo = false;
    this._bloqueoParoHasta = 0;
    this._primeraLecturaParo = true;
    this._batTocado = false;
    this._ampTocado = false;
    this._precioTocado = false;
    this._horaInicioTocada = false;
    this._horaFinTocada = false;

    // Parada a una hora
    this._horaParo = '';
    this._modoHora = '';
    this._editandoHora = false;
    this._bloqueoHoraHasta = 0;
    this._bloqueoModoHasta = 0;
    this._errorHora = '';
  }

  static getConfigElement() {
    return document.createElement('calculadora-carga-ev-editor');
  }

  static getStubConfig() {
    return {
      show_stop_control: true,
      battery_capacity: 60.0,
      voltage: 230,
      efficiency: 0.90,
      balance_minutes: 10,
      fixed_price: 0.15,
      currency: '€',
      min_stop_soc: 80,
      min_current: 6,
      max_current: 32,
      default_current: 10,
    };
  }

  setConfig(config) {
    const clean = Object.fromEntries(
      Object.entries(config || {}).filter(([, v]) => v !== undefined)
    );
    this._config = { ...EV_CARD_DEFAULTS, ...clean };
    this._precioTocado = false;
    this._primeraLecturaParo = true;

    if (this._initialized) {
      this._aplicarLimitesConfig();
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
    const base = this._config.show_stop_control === false ? 5 : 6;
    return this._config.show_stop_time === true ? base + 1 : base;
  }

  // Tamaño en vistas de tipo "secciones": ancho completo por defecto, alto según contenido.
  getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto',
    };
  }

  _dos(n) {
    const s = String(n);
    return s.length < 2 ? '0' + s : s;
  }

  _numeroValido(estadoStr) {
    if (estadoStr === null || estadoStr === undefined) return null;
    const str = String(estadoStr).trim();
    if (!str || str === 'unavailable' || str === 'unknown') return null;
    const n = parseFloat(str);
    return Number.isNaN(n) ? null : n;
  }

  _sincronizarSliderPrecio(valor) {
    const e = this._els;
    if (!e || !e.sliderPrecio) return;
    const clamped = Math.max(0, Math.min(0.5, Number(valor) || 0));
    e.sliderPrecio.value = clamped;
  }

  _aplicarLimitesConfig() {
    const e = this._els;
    if (!e) return;

    const mostrarParo = this._config.show_stop_control !== false;
    if (e.seccionParo) {
      e.seccionParo.classList.toggle('hidden', !mostrarParo);
    }
    if (e.seccionHora) {
      e.seccionHora.classList.toggle('hidden', this._config.show_stop_time !== true);
    }

    const minStop = Math.max(50, Math.min(95, Number(this._config.min_stop_soc) || 80));
    e.sliderParo.min = minStop;
    e.labelMinParo.textContent = `${minStop}%`;
    if (parseInt(e.sliderParo.value, 10) < minStop) {
      e.sliderParo.value = minStop;
      e.valParo.textContent = minStop;
    }

    const minAmp = Math.max(1, Number(this._config.min_current) || 6);
    const maxAmp = Math.max(minAmp + 1, Number(this._config.max_current) || 32);
    e.sliderAmperios.min = minAmp;
    e.sliderAmperios.max = maxAmp;

    if (!this._ampTocado) {
      const defAmp = Math.max(minAmp, Math.min(maxAmp, Number(this._config.default_current) || 10));
      e.sliderAmperios.value = defAmp;
    }

    if (!this._precioTocado) this._restaurarPrecio();

    e.unidadMonedaInput.textContent = `${this._config.currency || '€'}/kWh`;
  }

  _render() {
    const ahora = new Date();
    const horaInicial = `${this._dos(ahora.getHours())}:${this._dos(ahora.getMinutes())}`;
    const minStop = Math.max(50, Math.min(95, Number(this._config.min_stop_soc) || 80));
    const minAmp = Math.max(1, Number(this._config.min_current) || 6);
    const maxAmp = Math.max(minAmp + 1, Number(this._config.max_current) || 32);
    const defAmp = Math.max(minAmp, Math.min(maxAmp, Number(this._config.default_current) || 10));
    const precioIni = Number.isNaN(Number(this._config.fixed_price)) ? 0.15 : Number(this._config.fixed_price);
    const moneda = this._config.currency || '€';
    const ocultarParoClass = this._config.show_stop_control === false ? 'hidden' : '';
    const ocultarHoraClass = this._config.show_stop_time === true ? '' : 'hidden';

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          --ev-card: var(--card-background-color, #ffffff);
          --ev-inset: var(--primary-background-color, #f4f5f7);
          --ev-line: var(--divider-color, #e5e7eb);
          --ev-ink: var(--primary-text-color, #111827);
          --ev-mute: var(--secondary-text-color, #6b7280);
          --ev-track: var(--divider-color, #d1d5db);
          --ev-accent: #16a34a;
          --ev-sky: #0284c7;
          --ev-amber: #ea580c;
          --ev-warn: #b45309;
          display: block;
          font-family: var(--paper-font-body1_-_font-family, system-ui, -apple-system, sans-serif);
          color: var(--ev-ink);
          -webkit-tap-highlight-color: transparent;
        }

        * {
          box-sizing: border-box;
        }

        ha-card {
          background: var(--ev-card);
          border-radius: var(--ha-card-border-radius, 16px);
          border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--ev-line));
          padding: 14px 14px 12px 14px;
          position: relative;
          overflow: hidden;
        }

        .top-bar {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 4px;
          background: var(--ev-accent);
        }

        .section {
          padding-bottom: 8px;
          margin-bottom: 8px;
          border-bottom: 1px solid var(--ev-line);
        }

        .section-tight {
          margin-bottom: 6px;
        }

        .row-between {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
        }

        .row-top {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
        }

        .col {
          display: flex;
          flex-direction: column;
        }

        .col-end {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          line-height: 1.15;
        }

        .label-upper {
          font-size: 11px;
          font-weight: 700;
          color: var(--ev-mute);
          text-transform: uppercase;
          letter-spacing: 0.04em;
          display: flex;
          align-items: center;
          gap: 4px;
        }

        .sub-status {
          font-size: 11px;
          color: var(--ev-mute);
          margin-top: 2px;
        }

        .val-big {
          font-size: 20px;
          font-weight: 800;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-ink);
          line-height: 1.1;
        }

        .val-big.sky { color: var(--ev-sky); }
        .val-big.amber { color: var(--ev-amber); }

        .unit-sm {
          font-size: 12px;
          font-weight: 600;
          color: var(--ev-mute);
          margin-left: 2px;
        }

        .unit-amber {
          font-size: 12px;
          font-weight: 600;
          color: var(--ev-amber);
          margin-left: 2px;
        }

        .kwh-sub {
          font-size: 11px;
          font-weight: 500;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-mute);
          margin-top: 2px;
        }

        .kwh-diff {
          color: var(--ev-accent);
          font-weight: 700;
          margin-left: 3px;
        }

        .cost-inline {
          font-size: 12px;
          font-weight: 800;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-accent);
          margin-top: 2px;
        }

        .range-limits {
          display: flex;
          justify-content: space-between;
          font-size: 10px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-mute);
          margin-top: -2px;
        }

        .msg-mono {
          font-size: 11px;
          color: var(--ev-mute);
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          margin: 4px 0 0 0;
          word-break: break-word;
        }

        .msg-mono:empty {
          display: none;
        }

        .aviso {
          color: var(--ev-warn);
          background: color-mix(in srgb, #f59e0b 14%, transparent);
          border: 1px solid color-mix(in srgb, #f59e0b 35%, transparent);
          font-size: 11px;
          font-weight: 700;
          padding: 6px 10px;
          border-radius: 8px;
          margin-top: 6px;
        }

        .aviso.flex-center {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
        }

        .hidden {
          display: none !important;
        }

        .btn-reset {
          font: inherit;
          font-size: 10px;
          font-weight: 700;
          text-transform: none;
          letter-spacing: 0;
          color: var(--ev-sky);
          background: transparent;
          border: 1px solid color-mix(in srgb, var(--ev-sky) 45%, transparent);
          border-radius: 9999px;
          padding: 1px 8px;
          cursor: pointer;
        }

        .btn-reset:active {
          background: color-mix(in srgb, var(--ev-sky) 14%, transparent);
        }

        /* Sliders compactos */
        input[type=range] {
          -webkit-appearance: none;
          appearance: none;
          width: 100%;
          background: transparent;
          margin: 5px 0;
          height: 20px;
        }
        input[type=range]:focus { outline: none; }
        input[type=range]::-webkit-slider-runnable-track {
          width: 100%;
          height: 6px;
          cursor: pointer;
          background: var(--ev-track);
          border-radius: 9999px;
        }
        input[type=range]::-moz-range-track {
          width: 100%;
          height: 6px;
          cursor: pointer;
          background: var(--ev-track);
          border-radius: 9999px;
        }
        input[type=range]::-webkit-slider-thumb {
          -webkit-appearance: none;
          height: 20px;
          width: 20px;
          border-radius: 50%;
          background: var(--ev-accent);
          cursor: pointer;
          margin-top: -7px;
          box-shadow: 0 1px 5px rgba(0, 0, 0, 0.22);
          border: 2px solid var(--ev-card);
        }
        input[type=range]::-moz-range-thumb {
          height: 18px;
          width: 18px;
          border-radius: 50%;
          background: var(--ev-accent);
          cursor: pointer;
          box-shadow: 0 1px 5px rgba(0, 0, 0, 0.22);
          border: 2px solid var(--ev-card);
        }

        #sliderObjetivo::-webkit-slider-thumb,
        #sliderParo::-webkit-slider-thumb {
          background: var(--ev-sky);
        }
        #sliderParo::-moz-range-thumb,
        #sliderObjetivo::-moz-range-thumb {
          background: var(--ev-sky);
        }

        #sliderPrecio {
          margin-bottom: 0;
        }
        #sliderPrecio::-webkit-slider-thumb {
          background: var(--ev-amber);
        }
        #sliderPrecio::-moz-range-thumb {
          background: var(--ev-amber);
        }

        /* Input de precio integrado en cabecera */
        .price-edit-wrap {
          display: inline-flex;
          align-items: baseline;
          justify-content: flex-end;
        }

        .price-input {
          width: 64px;
          background: transparent;
          border: none;
          border-bottom: 1px dashed color-mix(in srgb, var(--ev-amber) 45%, transparent);
          color: var(--ev-amber);
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 20px;
          font-weight: 800;
          text-align: right;
          padding: 0 2px;
          line-height: 1.1;
          -moz-appearance: textfield;
        }

        .price-input::-webkit-outer-spin-button,
        .price-input::-webkit-inner-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }

        .price-input:focus {
          outline: none;
          border-bottom-color: var(--ev-amber);
          background: color-mix(in srgb, var(--ev-amber) 8%, transparent);
          border-radius: 4px;
        }

        /* Caja de potencia compacta */
        .power-box {
          display: flex;
          justify-content: space-between;
          font-size: 11px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          background: var(--ev-inset);
          padding: 7px 10px;
          border-radius: 10px;
          border: 1px solid var(--ev-line);
          margin-top: 2px;
        }

        .power-box .mute { color: var(--ev-mute); }
        .power-box .bold-ink { color: var(--ev-ink); font-weight: 700; margin-top: 1px; }
        .power-box .bold-accent { color: var(--ev-accent); font-weight: 700; margin-top: 1px; }
        .text-right { text-align: right; }
        .text-left { text-align: left; }

        /* Tiempo de carga centrado */
        .time-block {
          text-align: center;
          padding: 8px 0;
          border-top: 1px solid var(--ev-line);
          margin-top: 8px;
        }

        .time-title {
          font-size: 10px;
          font-weight: 700;
          color: var(--ev-mute);
          text-transform: uppercase;
          letter-spacing: 0.08em;
          margin: 0 0 2px 0;
        }

        .time-display {
          display: flex;
          align-items: baseline;
          justify-content: center;
          gap: 3px;
        }

        .time-num {
          font-size: 28px;
          font-weight: 900;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-ink);
          line-height: 1.05;
        }

        .time-unit {
          font-size: 14px;
          font-weight: 600;
          color: var(--ev-mute);
        }

        .mr-2 { margin-right: 6px; }

        .no-charge {
          color: var(--ev-mute);
          font-size: 13px;
          font-weight: 600;
          padding: 4px 0;
        }

        /* Pestañas y planificador */
        .planner-wrap {
          border-top: 1px solid var(--ev-line);
          padding-top: 8px;
        }

        .tabs {
          display: flex;
          background: var(--ev-inset);
          border-radius: 8px;
          padding: 3px;
          margin-bottom: 8px;
          border: 1px solid var(--ev-line);
          gap: 3px;
        }

        .tab {
          flex: 1;
          padding: 6px 4px;
          font-size: 10px;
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
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
        }

        .planner-panel {
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
          background: var(--ev-inset);
          padding: 8px 10px;
          border-radius: 10px;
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
          padding-left: 10px;
        }

        .mini-label {
          font-size: 9px;
          font-weight: 700;
          color: var(--ev-mute);
          text-transform: uppercase;
          letter-spacing: 0.04em;
          margin-bottom: 2px;
        }

        .result-hour {
          font-size: 20px;
          font-weight: 900;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-accent);
          line-height: 1.1;
        }

        .day-badge {
          font-size: 9px;
          font-weight: 700;
          text-transform: uppercase;
          color: var(--ev-mute);
          letter-spacing: 0.04em;
          margin-top: 2px;
        }

        input[type="time"] {
          width: 100%;
          background: transparent;
          border: none;
          font-size: 17px;
          font-weight: 600;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-ink);
          color-scheme: light dark;
          padding: 0;
        }

        input[type="time"]:focus {
          outline: none;
          color: var(--ev-accent);
        }

        /* Parada a una hora */
        #inputHoraParo {
          width: 112px;
          text-align: right;
          font-size: 20px;
          font-weight: 800;
          color: var(--ev-sky);
        }

        #inputHoraParo:focus {
          color: var(--ev-sky);
        }

        .tabs-modo {
          margin: 6px 0 2px 0;
        }

        /* Bloque de precio abajo del todo */
        .price-wrap {
          border-top: 1px solid var(--ev-line);
          padding-top: 8px;
          margin-top: 8px;
        }
      </style>

      <ha-card>
        <div class="top-bar"></div>

        <!-- 1. Límite de parada opcional -->
        <div id="seccionParo" class="section ${ocultarParoClass}">
          <div class="row-top">
            <div class="col">
              <span class="label-upper">Parar la carga al llegar a</span>
              <span id="estadoCarga" class="sub-status">Leyendo cargador…</span>
            </div>
            <div class="val-big sky">
              <span id="valParo">${minStop}</span><span class="unit-sm">%</span>
            </div>
          </div>
          <input type="range" id="sliderParo" min="${minStop}" max="100" step="1" value="${minStop}">
          <div class="range-limits"><span id="labelMinParo">${minStop}%</span><span>100%</span></div>
          <p id="msgParo" class="msg-mono"></p>
          <p id="notaParo" class="aviso hidden"></p>
        </div>

        <!-- 1b. Parada a una hora (opcional) -->
        <div id="seccionHora" class="section ${ocultarHoraClass}">
          <div class="row-between">
            <span class="label-upper">Parar la carga a las</span>
            <input type="time" id="inputHoraParo" value="07:00">
          </div>
          <div class="tabs tabs-modo">
            <button id="btnModoOff" class="tab activa" type="button" data-modo="Desactivada">No parar</button>
            <button id="btnModoUna" class="tab" type="button" data-modo="Una vez">Una vez</button>
            <button id=
