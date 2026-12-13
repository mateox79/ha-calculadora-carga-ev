const EV_CARD_DEFAULTS = {
  battery_entity: '',
  current_entity: '',
  stop_soc_entity: '',
  charger_switch: '',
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
  }

  static getConfigElement() {
    return document.createElement('calculadora-carga-ev-editor');
  }

  static getStubConfig() {
    return {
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
    return 8;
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

  _aplicarLimitesConfig() {
    const e = this._els;
    if (!e) return;

    const minStop = Math.max(50, Math.min(95, Number(this._config.min_stop_soc) || 80));
    e.sliderParo.min = minStop;
    e.labelMinParo.textContent = `${minStop}\%`; if (parseInt(e.sliderParo.value, 10) < minStop) { e.sliderParo.value = minStop; e.valParo.textContent = minStop; }  const minAmp = Math.max(1, Number(this._config.min_current) \vert{}\vert{} 6); const maxAmp = Math.max(minAmp + 1, Number(this._config.max_current) \vert{}\vert{} 32); e.sliderAmperios.min = minAmp; e.sliderAmperios.max = maxAmp;  if (!this._ampTocado) { const defAmp = Math.max(minAmp, Math.min(maxAmp, Number(this._config.default_current) \vert{}\vert{} 10)); e.sliderAmperios.value = defAmp; }  if (!this._precioTocado) { const fijo = Number(this._config.fixed_price); e.inputPrecio.value = Number.isNaN(fijo) ? '0.15' : String(fijo); }  e.unidadMonedaInput.textContent = `${this._config.currency || '€'}/kWh`;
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
          margin-top: 10px;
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

        /* Tiempo de carga y coste */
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

        .cost-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 8px;
          background: var(--ev-inset);
          border: 1px solid var(--ev-line);
          border-radius: 12px;
          padding: 10px 8px;
          margin-top: 12px;
          text-align: center;
        }

        .cost-item {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }

        .cost-item + .cost-item {
          border-left: 1px solid var(--ev-line);
        }

        .cost-label {
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          color: var(--ev-mute);
          letter-spacing: 0.03em;
          margin-bottom: 3px;
        }

        .cost-val {
          font-size: 14px;
          font-weight: 700;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-ink);
        }

        .cost-val.accent {
          color: var(--ev-accent);
          font-size: 15px;
        }

        .price-input-wrap {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 2px;
        }

        .price-input {
          width: 58px;
          background: var(--ev-card);
          border: 1px solid var(--ev-line);
          border-radius: 6px;
          color: var(--ev-ink);
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 13px;
          font-weight: 700;
          text-align: center;
          padding: 2px 4px;
        }

        .price-input:focus {
          outline: none;
          border-color: var(--ev-accent);
        }

        .price-unit {
          font-size: 10px;
          color: var(--ev-mute);
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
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
          color: var(--ev-mute
