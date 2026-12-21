const EV_CARD_DEFAULTS = {
  show_stop_control: true,
  show_stop_time: false,
  battery_entity: '',
  current_entity: '',
  stop_soc_entity: '',
  charger_switch: '',
  charger_switch_2: '',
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
    this._stopSocReal = null;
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

    // Borradores de la parada: no se guardan hasta pulsar "Guardar cambios".
    this._tocadoParo = false;
    this._errorParo = '';
    this._horaBorrador = null;
    this._modoBorrador = null;
    this._pendParo = false;
    this._pendHora = false;
    this._pendModo = false;
    this._guardando = false;
    this._textoGuardado = '';
    this._timerGuardado = null;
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
    this._stopSocReal = null;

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

  _setText(el, texto) {
    if (el && el.textContent !== texto) {
      el.textContent = texto;
    }
  }

  _setHidden(el, ocultar) {
    if (el && el.classList.contains('hidden') !== ocultar) {
      el.classList.toggle('hidden', ocultar);
    }
  }

  _obtenerInterruptoresCargador() {
    const lista = [this._config.charger_switch, this._config.charger_switch_2]
      .map((s) => (typeof s === 'string' ? s.trim() : ''))
      .filter(Boolean);
    return [...new Set(lista)];
  }

  _nombreEntidad(entityId, stateObj) {
    return (stateObj && stateObj.attributes && stateObj.attributes.friendly_name) || entityId;
  }

  _actualizarEstadoCarga(states) {
    const e = this._els;
    const switches = this._obtenerInterruptoresCargador();
    if (switches.length === 0) {
      this._setText(e.estadoCarga, 'Modo simulación manual');
      this._pintarBadgeCarga('sim');
      return;
    }

    if (switches.length === 1) {
      const id = switches[0];
      const sw = states[id];
      let texto;
      let clase;
      if (!sw) {
        texto = `No existe ${id}`;
        clase = 'warn';
      } else if (sw.state === 'on') {
        texto = 'Carga encendida';
        clase = 'on';
      } else if (sw.state === 'off') {
        texto = 'Carga apagada';
        clase = 'off';
      } else {
        texto = `Cargador: ${sw.state}`;
        clase = 'warn';
      }
      this._setText(e.estadoCarga, texto);
      this._pintarBadgeCarga(clase);
      return;
    }

    const encendidos = [];
    const apagados = [];
    const otros = [];
    const faltantes = [];

    switches.forEach((id) => {
      const sw = states[id];
      if (!sw) {
        faltantes.push(id);
      } else {
        const nombre = this._nombreEntidad(id, sw);
        if (sw.state === 'on') encendidos.push(nombre);
        else if (sw.state === 'off') apagados.push(nombre);
        else otros.push(`${nombre}: ${sw.state}`);
      }
    });

    const avisosExtra = [...faltantes.map((id) => `No existe ${id}`), ...otros];
    let texto;
    if (encendidos.length > 0) {
      texto = `Carga encendida (${encendidos.join(', ')})`;
      if (avisosExtra.length > 0) texto += ` · ${avisosExtra.join(' · ')}`;
    } else if (avisosExtra.length === 0) {
      texto = 'Carga apagada';
    } else if (apagados.length > 0) {
      texto = `Carga apagada (${apagados.join(', ')}) · ${avisosExtra.join(' · ')}`;
    } else {
      texto = avisosExtra.join(' · ');
    }

    this._setText(e.estadoCarga, texto);
    this._pintarBadgeCarga(encendidos.length > 0 ? 'on' : avisosExtra.length === 0 ? 'off' : 'warn');
  }

  _pintarBadgeCarga(clase) {
    const b = this._els && this._els.badgeCarga;
    if (!b) return;
    ['sim', 'on', 'off', 'warn'].forEach((c) => {
      if (b.classList.contains(c) !== (c === clase)) b.classList.toggle(c, c === clase);
    });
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
    this._setHidden(e.seccionParo, !mostrarParo);
    this._setHidden(e.seccionHora, this._config.show_stop_time !== true);

    // Panel del cargador: visible si hay algún bloque de parada o algún interruptor configurado.
    const hayBloques = mostrarParo || this._config.show_stop_time === true;
    const hayInterruptores = this._obtenerInterruptoresCargador().length > 0;
    this._setHidden(e.panelParada, !(hayBloques || hayInterruptores));
    this._setHidden(e.barraGuardar, !hayBloques);
    this._setHidden(e.subPanelParada, !hayBloques);
    this._setText(e.tituloPanelParada, hayBloques ? 'Cargador y parada automática' : 'Cargador');

    const minStop = Math.max(50, Math.min(95, Number(this._config.min_stop_soc) || 80));
    e.sliderParo.min = minStop;
    this._setText(e.labelMinParo, `${minStop}%`);
    if (parseInt(e.sliderParo.value, 10) < minStop) {
      e.sliderParo.value = minStop;
      this._setText(e.valParo, String(minStop));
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

    this._setText(e.unidadMonedaInput, `${this._config.currency || '€'}/kWh`);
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
          min-width: 0;
        }

        .col-end {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          line-height: 1.15;
          flex-shrink: 0;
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
          overflow-wrap: anywhere;
        }

        .val-big {
          font-size: 20px;
          font-weight: 800;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          color: var(--ev-ink);
          line-height: 1.1;
          flex-shrink: 0;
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

        /* Paneles: parada automática (actúa sobre el cargador) y calculadora (solo simulación) */
        .panel {
          border-radius: 12px;
          padding: 10px 12px 8px 12px;
          margin-top: 10px;
        }

        .panel-parada {
          background: color-mix(in srgb, var(--ev-sky) 6%, var(--ev-card));
          border: 1px solid color-mix(in srgb, var(--ev-sky) 30%, transparent);
          border-left: 4px solid var(--ev-sky);
        }

        .panel-calc {
          border: 1px dashed var(--ev-line);
          background: transparent;
        }

        .panel-head {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
          margin-bottom: 8px;
        }

        .panel-sub {
          font-size: 10px;
          color: var(--ev-mute);
          margin-top: 2px;
        }

        .panel-parada .section {
          border-bottom: none;
          padding-bottom: 4px;
          margin-bottom: 6px;
        }

        .panel-parada .section + .section {
          border-top: 1px solid var(--ev-line);
          padding-top: 8px;
        }

        /* Estado del cargador, bien visible */
        .badge-carga {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          max-width: 62%;
          padding: 5px 11px;
          border-radius: 9999px;
          border: 1px solid transparent;
          font-size: 12px;
          font-weight: 800;
          line-height: 1.2;
          text-align: right;
        }

        .badge-carga .dot {
          flex: none;
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: currentColor;
        }

        .badge-carga.sim,
        .badge-carga.off {
          color: var(--ev-mute);
          background: var(--ev-inset);
          border-color: var(--ev-line);
        }

        .badge-carga.on {
          color: var(--ev-accent);
          background: color-mix(in srgb, var(--ev-accent) 15%, transparent);
          border-color: color-mix(in srgb, var(--ev-accent) 45%, transparent);
        }

        .badge-carga.on .dot {
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--ev-accent) 28%, transparent);
        }

        .badge-carga.warn {
          color: var(--ev-warn);
          background: color-mix(in srgb, #f59e0b 14%, transparent);
          border-color: color-mix(in srgb, #f59e0b 40%, transparent);
        }

        /* Barra de guardar cambios */
        .save-bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-top: 8px;
          padding-top: 8px;
          border-top: 1px solid var(--ev-line);
        }

        .save-hint {
          font-size: 11px;
          font-weight: 600;
          color: var(--ev-mute);
        }

        .save-bar.pendiente .save-hint {
          color: var(--ev-warn);
          font-weight: 800;
        }

        .save-actions {
          display: flex;
          gap: 6px;
          margin-left: auto;
        }

        .btn-primary {
          font: inherit;
          font-size: 12px;
          font-weight: 800;
          color: #fff;
          background: var(--ev-sky);
          border: none;
          border-radius: 9999px;
          padding: 7px 14px;
          cursor: pointer;
        }

        .btn-primary:disabled {
          opacity: 0.4;
          cursor: default;
        }

        .btn-ghost {
          font: inherit;
          font-size: 12px;
          font-weight: 700;
          color: var(--ev-mute);
          background: transparent;
          border: 1px solid var(--ev-line);
          border-radius: 9999px;
          padding: 6px 12px;
          cursor: pointer;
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

        <!-- PANEL 1: cargador y parada automática (actúa sobre el cargador) -->
        <div id="panelParada" class="panel panel-parada">
          <div class="panel-head">
            <div class="col">
              <span id="tituloPanelParada" class="label-upper">Cargador y parada automática</span>
              <span id="subPanelParada" class="panel-sub">Estos ajustes sí cambian lo que hace el cargador</span>
            </div>
            <span id="badgeCarga" class="badge-carga sim"><span class="dot"></span><span id="estadoCarga">Leyendo cargador…</span></span>
          </div>

        <!-- 1. Límite de parada opcional -->
        <div id="seccionParo" class="section ${ocultarParoClass}">
          <div class="row-top">
            <div class="col">
              <span class="label-upper">Parar la carga al llegar a</span>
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
            <button id="btnModoDia" class="tab" type="button" data-modo="Cada día">Cada día</button>
          </div>
          <p id="msgHora" class="msg-mono"></p>
          <p id="notaHora" class="aviso hidden"></p>
        </div>

          <div id="barraGuardar" class="save-bar">
            <span id="textoGuardar" class="save-hint">Sin cambios pendientes</span>
            <div class="save-actions">
              <button id="btnDescartar" class="btn-ghost hidden" type="button">Descartar</button>
              <button id="btnGuardar" class="btn-primary" type="button" disabled>Guardar cambios</button>
            </div>
          </div>
        </div>

        <!-- PANEL 2: calculadora (solo simulación) -->
        <div class="panel panel-calc">
          <div class="panel-head">
            <div class="col">
              <span class="label-upper">Calculadora</span>
              <span class="panel-sub">Solo simulación: no cambia nada en el cargador</span>
            </div>
          </div>

        <!-- 2. Batería actual -->
        <div class="section-tight">
          <div class="row-top">
            <span class="label-upper" style="padding-top: 4px;">
              Batería actual
              <button id="btnReset" class="btn-reset hidden" type="button" title="Volver a los valores del coche, del sensor y de la configuración">↺ Restablecer</button>
            </span>
            <div class="col-end">
              <div class="val-big"><span id="valActual">20</span><span class="unit-sm">%</span></div>
              <span id="kwhActual" class="kwh-sub"></span>
            </div>
          </div>
          <input type="range" id="sliderActual" min="0" max="100" step="1" value="20">
        </div>

        <!-- 3. Objetivo de carga -->
        <div class="section-tight">
          <div class="row-top">
            <span class="label-upper" style="padding-top: 4px;">Objetivo de carga</span>
            <div class="col-end">
              <div class="val-big sky"><span id="valObjetivo">${minStop}</span><span class="unit-sm">%</span></div>
              <span class="kwh-sub"><span id="kwhObjetivo"></span><span id="kwhFalta" class="kwh-diff"></span></span>
            </div>
          </div>
          <input type="range" id="sliderObjetivo" min="0" max="100" step="1" value="${minStop}">
        </div>

        <!-- 4. Intensidad y potencia -->
        <div>
          <div class="row-between">
            <span class="label-upper">
              <svg width="13" height="13" style="color: var(--ev-accent)" fill="currentColor" viewBox="0 0 20 20">
                <path fill-rule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10A1 1 0 018 18v-5H4a1 1 0 01-.82-1.573l7-10a1 1 0 011.12-.381z" clip-rule="evenodd" />
              </svg>
              Intensidad
            </span>
            <div class="val-big">
              <span id="valAmperios">${defAmp}</span><span class="unit-sm">A</span>
            </div>
          </div>
          <input type="range" id="sliderAmperios" min="${minAmp}" max="${maxAmp}" step="1" value="${defAmp}">

          <div class="power-box">
            <div class="col">
              <span class="mute">Potencia de red</span>
              <span class="bold-ink"><span id="valKwRed">2.30</span> kW</span>
            </div>
            <div class="col text-right">
              <span class="mute">En batería (<span id="labelEficiencia">-10%</span>)</span>
              <span class="bold-accent"><span id="valKwBat">2.07</span> kW</span>
            </div>
          </div>
        </div>

        <!-- 5. Tiempo de carga -->
        <div class="time-block">
          <h2 class="time-title">Tiempo de carga</h2>

          <div id="contenedorTiempo" class="time-display">
            <span id="tiempoHoras" class="time-num">00</span>
            <span class="time-unit mr-2">h</span>
            <span id="tiempoMinutos" class="time-num">00</span>
            <span class="time-unit">m</span>
          </div>

          <div id="msgNoCarga" class="no-charge hidden">No es necesario cargar</div>

          <div id="avisoBalanceo" class="aviso flex-center hidden">
            <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
            </svg>
            <span>Incluye +<span id="labelMinBalanceo">10</span> min por balanceo de celdas</span>
          </div>
        </div>

        <!-- 6. Planificador horario -->
        <div class="planner-wrap">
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
        </div>

        <!-- 7. Precio de la energía y coste (abajo del todo) -->
        <div class="price-wrap">
          <div class="row-top">
            <span class="label-upper" style="padding-top: 4px;">Precio de la energía</span>
            <div class="col-end">
              <div class="price-edit-wrap">
                <input type="number" id="inputPrecio" class="price-input" step="0.0001" min="0" value="${precioIni}">
                <span id="unidadMonedaInput" class="unit-amber">${moneda}/kWh</span>
              </div>
              <span id="valCosteTotal" class="cost-inline">0.00 ${moneda}</span>
            </div>
          </div>
          <input type="range" id="sliderPrecio" min="0" max="0.50" step="0.01" value="${Math.min(0.5, Math.max(0, precioIni))}">
        </div>
        </div>
      </ha-card>
    `;

    this._cacheElements();
    this._bindEvents();
    this._aplicarLimitesConfig();
    this._calcularTodo();
  }

  _cacheElements() {
    const $ = (id) => this.shadowRoot.getElementById(id);
    this._els = {
      seccionParo: $('seccionParo'),
      sliderParo: $('sliderParo'),
      valParo: $('valParo'),
      labelMinParo: $('labelMinParo'),
      estadoCarga: $('estadoCarga'),
      msgParo: $('msgParo'),
      notaParo: $('notaParo'),

      sliderActual: $('sliderActual'),
      sliderObjetivo: $('sliderObjetivo'),
      sliderPrecio: $('sliderPrecio'),
      sliderAmperios: $('sliderAmperios'),

      valActual: $('valActual'),
      valObjetivo: $('valObjetivo'),
      kwhActual: $('kwhActual'),
      kwhObjetivo: $('kwhObjetivo'),
      kwhFalta: $('kwhFalta'),
      valAmperios: $('valAmperios'),
      valKwRed: $('valKwRed'),
      valKwBat: $('valKwBat'),
      labelEficiencia: $('labelEficiencia'),

      contenedorTiempo: $('contenedorTiempo'),
      tiempoHoras: $('tiempoHoras'),
      tiempoMinutos: $('tiempoMinutos'),
      msgNoCarga: $('msgNoCarga'),
      inputPrecio: $('inputPrecio'),
      unidadMonedaInput: $('unidadMonedaInput'),
      valCosteTotal: $('valCosteTotal'),
      avisoBalanceo: $('avisoBalanceo'),
      labelMinBalanceo: $('labelMinBalanceo'),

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
      btnReset: $('btnReset'),
      seccionHora: $('seccionHora'),
      inputHoraParo: $('inputHoraParo'),
      btnModoOff: $('btnModoOff'),
      btnModoUna: $('btnModoUna'),
      btnModoDia: $('btnModoDia'),
      msgHora: $('msgHora'),
      notaHora: $('notaHora'),
      panelParada: $('panelParada'),
      tituloPanelParada: $('tituloPanelParada'),
      subPanelParada: $('subPanelParada'),
      badgeCarga: $('badgeCarga'),
      barraGuardar: $('barraGuardar'),
      textoGuardar: $('textoGuardar'),
      btnGuardar: $('btnGuardar'),
      btnDescartar: $('btnDescartar'),
    };
  }

  _bindEvents() {
    const e = this._els;

    const onActual = () => {
      this._batTocado = true;
      this._calcularTodo();
      this._actualizarNotaParo();
      this._actualizarBotonReset();
    };
    e.sliderActual.addEventListener('input', onActual);
    e.sliderActual.addEventListener('change', onActual);

    const onObj = () => this._calcularTodo();
    e.sliderObjetivo.addEventListener('input', onObj);
    e.sliderObjetivo.addEventListener('change', onObj);

    const onAmp = () => {
      this._ampTocado = true;
      this._calcularTodo();
      this._actualizarBotonReset();
    };
    e.sliderAmperios.addEventListener('input', onAmp);
    e.sliderAmperios.addEventListener('change', onAmp);

    // El deslizador de parada solo prepara el cambio: se guarda con "Guardar cambios".
    e.sliderParo.addEventListener('input', () => {
      this._arrastrandoParo = true;
      this._tocadoParo = true;
      this._errorParo = '';
      this._aplicarParoUI(parseInt(e.sliderParo.value, 10));
      this._evaluarPendientes();
    });
    e.sliderParo.addEventListener('change', () => {
      this._arrastrandoParo = false;
      this._tocadoParo = true;
      this._evaluarPendientes();
    });

    const onPrecioSlider = () => {
      this._precioTocado = true;
      e.inputPrecio.value = parseFloat(e.sliderPrecio.value).toFixed(2);
      this._calcularTodo();
      this._actualizarBotonReset();
    };
    e.sliderPrecio.addEventListener('input', onPrecioSlider);
    e.sliderPrecio.addEventListener('change', onPrecioSlider);

    // Mientras se escribe, el campo es del usuario (aunque esté vacío un instante):
    // así una actualización de HA no le pisa lo que está tecleando.
    e.inputPrecio.addEventListener('input', () => {
      this._precioTocado = true;
      this._sincronizarSliderPrecio(e.inputPrecio.value);
      this._calcularTodo();
      this._actualizarBotonReset();
    });
    // Al terminar de editar: si queda vacío, se vuelve al precio fijo (y luego al sensor si existe).
    e.inputPrecio.addEventListener('change', () => {
      if (e.inputPrecio.value.trim() === '') {
        this._precioTocado = false;
        this._restaurarPrecio();
        this._actualizarDesdeHass();
      }
      this._sincronizarSliderPrecio(e.inputPrecio.value);
      this._calcularTodo();
      this._actualizarBotonReset();
    });

    const onHoraInicio = () => {
      this._horaInicioTocada = true;
      this._actualizarPlanificador();
      this._actualizarBotonReset();
    };
    const onHoraFin = () => {
      this._horaFinTocada = true;
      this._actualizarPlanificador();
      this._actualizarBotonReset();
    };
    ['focus', 'input', 'change'].forEach((ev) => {
      e.inputHoraInicio.addEventListener(ev, onHoraInicio);
      e.inputHoraFin.addEventListener(ev, onHoraFin);
    });

    e.btnReset.addEventListener('click', () => this._restablecerValores());

    // Parada a una hora: la hora y el modo se preparan aquí y se guardan con "Guardar cambios".
    e.inputHoraParo.addEventListener('focus', () => {
      this._editandoHora = true;
    });
    e.inputHoraParo.addEventListener('blur', () => {
      this._editandoHora = false;
    });
    e.inputHoraParo.addEventListener('change', () => {
      this._editandoHora = false;
      this._borradorHora(e.inputHoraParo.value);
    });
    [e.btnModoOff, e.btnModoUna, e.btnModoDia].forEach((btn) => {
      btn.addEventListener('click', () => this._borradorModo(btn.dataset.modo));
    });
    e.btnGuardar.addEventListener('click', () => this._guardarCambios());
    e.btnDescartar.addEventListener('click', () => this._descartarCambios());

    e.btnTabFin.addEventListener('click', () => this._cambiarTab('fin'));
    e.btnTabInicio.addEventListener('click', () => this._cambiarTab('inicio'));
  }

  _restaurarPrecio() {
    const e = this._els;
    if (!e) return;
    const fijo = Number(this._config.fixed_price);
    const precioVal = Number.isNaN(fijo) ? 0.15 : fijo;
    e.inputPrecio.value = String(precioVal);
    this._sincronizarSliderPrecio(precioVal);
  }

  _horaActualStr() {
    const a = new Date();
    return `${this._dos(a.getHours())}:${this._dos(a.getMinutes())}`;
  }

  // Mantiene las horas por defecto = "ahora" mientras el usuario no las haya tocado.
  // Devuelve true si ha cambiado alguna.
  _refrescarHorasPorDefecto() {
    const e = this._els;
    if (!e) return false;
    const ahora = this._horaActualStr();
    let cambio = false;
    if (!this._horaInicioTocada && e.inputHoraInicio.value !== ahora) {
      e.inputHoraInicio.value = ahora;
      cambio = true;
    }
    if (!this._horaFinTocada && e.inputHoraFin.value !== ahora) {
      e.inputHoraFin.value = ahora;
      cambio = true;
    }
    return cambio;
  }

  _hayCambiosManuales() {
    return (
      this._batTocado ||
      this._ampTocado ||
      this._precioTocado ||
      this._horaInicioTocada ||
      this._horaFinTocada
    );
  }

  _actualizarBotonReset() {
    const e = this._els;
    if (!e || !e.btnReset) return;
    this._setHidden(e.btnReset, !this._hayCambiosManuales());
  }

  // Vuelve a los valores "en vivo": coche, cargador, sensor de precio y ayudante de parada.
  _restablecerValores() {
    const e = this._els;
    if (!e) return;

    this._batTocado = false;
    this._ampTocado = false;
    this._precioTocado = false;
    this._horaInicioTocada = false;
    this._horaFinTocada = false;
    this._primeraLecturaParo = true;
    this._bloqueoParoHasta = 0;
    this._stopSocReal = null;

    if (!this._config.battery_entity) e.sliderActual.value = 20;

    this._aplicarLimitesConfig(); // intensidad por defecto y precio fijo
    e.sliderObjetivo.value = e.sliderParo.value;
    this._refrescarHorasPorDefecto();
    this._calcularTodo();
    this._actualizarDesdeHass(); // sobrescribe con coche, cargador, sensor y parada si existen
    this._actualizarBotonReset();
  }

  _aplicarParoUI(n) {
    const e = this._els;
    e.sliderParo.value = n;
    this._setText(e.valParo, String(n));
    e.sliderObjetivo.value = n;
    this._calcularTodo();
    this._actualizarNotaParo();
  }

  _actualizarNotaParo() {
    const e = this._els;
    const n = parseInt(e.sliderParo.value, 10);
    const bat = parseInt(e.sliderActual.value, 10);
    const minStop = parseInt(e.sliderParo.min, 10) || 80;
    const hayDesfase = !this._arrastrandoParo && this._stopSocReal !== null && this._stopSocReal < minStop;
    const efectivo = hayDesfase ? this._stopSocReal : n;
    const avisos = [];

    if (hayDesfase) {
      avisos.push(
        `El ayudante real está al ${this._stopSocReal}% (por debajo del mínimo del deslizador: ${minStop}%).`
      );
    }

    if (efectivo >= 100) {
      avisos.push('Al 100% no se para: la carga termina sola y balancea.');
    } else if (efectivo <= bat) {
      const detalle = hayDesfase ? ` (${efectivo}%)` : '';
      avisos.push(`El objetivo${detalle} no supera la batería actual (${bat}%): la carga no se parará.`);
    } else if (hayDesfase) {
      avisos.push(`La automatización parará al ${this._stopSocReal}% si cruza ese nivel.`);
    }

    const texto = avisos.join(' ');
    this._setText(e.notaParo, texto);
    this._setHidden(e.notaParo, !texto);
  }

  _textoLimite(valor) {
    return valor >= 100 ? 'sin límite de parada (100%)' : `parará al ${valor}%`;
  }

  // Cada función de guardado devuelve una promesa con true (guardado) o false (error).
  _guardarParoHA(valor) {
    const e = this._els;
    this._errorParo = '';
    if (!this._config.stop_soc_entity) {
      this._errorParo = 'Configura un input_number en el editor visual para guardar el límite.';
      this._setText(e.msgParo, this._errorParo);
      return Promise.resolve(false);
    }
    if (!this._hass) {
      this._errorParo = 'Sin conexión con Home Assistant.';
      this._setText(e.msgParo, this._errorParo);
      return Promise.resolve(false);
    }

    const domain = this._config.stop_soc_entity.split('.')[0] || 'input_number';
    this._bloqueoParoHasta = Date.now() + 4000;
    return this._hass
      .callService(domain, 'set_value', {
        entity_id: this._config.stop_soc_entity,
        value: valor,
      })
      .then(() => {
        this._stopSocReal = valor;
        this._tocadoParo = false;
        this._setText(e.msgParo, `Guardado: ${this._textoLimite(valor)}`);
        this._actualizarNotaParo();
        return true;
      })
      .catch((err) => {
        this._bloqueoParoHasta = 0;
        this._errorParo = `No se pudo guardar (${err?.message || 'error'})`;
        this._setText(e.msgParo, this._errorParo);
        this._actualizarNotaParo();
        return false;
      });
  }

  /* ---------- Parada a una hora ---------- */

  // Valida HH:MM y devuelve "HH:MM" normalizado, o null.
  _normalizarHora(valor) {
    if (!valor) return null;
    const match = String(valor).trim().match(/^(\d{1,2}):(\d{2})/);
    const horas = match ? Number(match[1]) : -1;
    const minutos = match ? Number(match[2]) : -1;
    if (!match || horas < 0 || horas > 23 || minutos < 0 || minutos > 59) return null;
    return `${this._dos(horas)}:${this._dos(minutos)}`;
  }

  _guardarHoraParoHA(valor) {
    if (!valor) return Promise.resolve(false);
    const hhmm = this._normalizarHora(valor);
    if (!hhmm) {
      this._errorHora = 'Formato de hora no válido (usa HH:MM).';
      this._actualizarMsgHora();
      return Promise.resolve(false);
    }
    if (!this._config.stop_time_entity) {
      this._errorHora = 'Selecciona un input_datetime (solo hora) en el editor visual.';
      this._actualizarMsgHora();
      return Promise.resolve(false);
    }
    if (!this._hass) {
      this._errorHora = 'Sin conexión con Home Assistant.';
      this._actualizarMsgHora();
      return Promise.resolve(false);
    }

    this._bloqueoHoraHasta = Date.now() + 4000;
    return this._hass
      .callService('input_datetime', 'set_datetime', {
        entity_id: this._config.stop_time_entity,
        time: `${hhmm}:00`,
      })
      .then(() => {
        this._horaParo = hhmm;
        this._horaBorrador = null;
        return true;
      })
      .catch((err) => {
        this._bloqueoHoraHasta = 0;
        this._errorHora = `No se pudo guardar la hora (${err?.message || 'error'})`;
        this._actualizarMsgHora();
        return false;
      });
  }

  _guardarModoHoraHA(modo) {
    if (!this._config.stop_time_mode_entity) {
      this._errorHora = 'Selecciona un input_select en el editor visual para elegir "Una vez" o "Cada día".';
      this._actualizarMsgHora();
      return Promise.resolve(false);
    }
    if (!this._hass) {
      this._errorHora = 'Sin conexión con Home Assistant.';
      this._actualizarMsgHora();
      return Promise.resolve(false);
    }

    this._bloqueoModoHasta = Date.now() + 4000;
    return this._hass
      .callService('input_select', 'select_option', {
        entity_id: this._config.stop_time_mode_entity,
        option: modo,
      })
      .then(() => {
        this._modoHora = modo;
        this._modoBorrador = null;
        return true;
      })
      .catch((err) => {
        this._bloqueoModoHasta = 0;
        this._errorHora = `No se pudo cambiar el modo (${err?.message || 'error'})`;
        this._actualizarMsgHora();
        return false;
      });
  }

  /* ---------- Cambios pendientes y botón "Guardar cambios" ---------- */

  _borradorHora(valor) {
    const hhmm = this._normalizarHora(valor);
    if (!hhmm) {
      if (valor) {
        this._errorHora = 'Formato de hora no válido (usa HH:MM).';
        this._actualizarMsgHora();
      }
      return;
    }
    this._errorHora = '';
    this._horaBorrador = hhmm;
    this._evaluarPendientes();
  }

  _borradorModo(modo) {
    this._errorHora = '';
    this._modoBorrador = modo;
    this._pintarModoHora();
    this._evaluarPendientes();
  }

  // Recalcula qué hay sin guardar (comparando con lo que hay guardado en Home Assistant).
  _evaluarPendientes() {
    const e = this._els;
    if (!e || !e.sliderParo) return;
    const mostrarParo = this._config.show_stop_control !== false;
    const mostrarHora = this._config.show_stop_time === true;

    let pendParo = false;
    if (mostrarParo && this._tocadoParo) {
      const minStop = parseInt(e.sliderParo.min, 10) || 80;
      const valor = parseInt(e.sliderParo.value, 10);
      const base = this._stopSocReal === null ? null : Math.max(minStop, Math.min(100, this._stopSocReal));
      if (base !== null && valor === base) this._tocadoParo = false;
      else pendParo = true;
    }

    if (this._horaBorrador !== null && this._horaBorrador === this._horaParo) this._horaBorrador = null;
    if (this._modoBorrador !== null && this._modoBorrador === this._modoHora) this._modoBorrador = null;

    this._pendParo = pendParo;
    this._pendHora = mostrarHora && this._horaBorrador !== null;
    this._pendModo = mostrarHora && this._modoBorrador !== null;

    if (mostrarParo) {
      if (pendParo) {
        this._setText(
          e.msgParo,
          this._errorParo || `Sin guardar: ${this._textoLimite(parseInt(e.sliderParo.value, 10))}`
        );
      } else if (e.msgParo.textContent.startsWith('Sin guardar')) {
        this._setText(e.msgParo, '');
      }
    }

    this._actualizarBarraGuardar();
    this._actualizarMsgHora();
  }

  _hayPendientes() {
    return this._pendParo || this._pendHora || this._pendModo;
  }

  _actualizarBarraGuardar() {
    const e = this._els;
    if (!e || !e.btnGuardar) return;
    const pend = this._hayPendientes();
    e.btnGuardar.disabled = !pend || this._guardando;
    this._setHidden(e.btnDescartar, !pend || this._guardando);

    let texto;
    if (this._guardando) texto = 'Guardando…';
    else if (pend) texto = 'Hay cambios sin guardar';
    else texto = this._textoGuardado || 'Sin cambios pendientes';
    this._setText(e.textoGuardar, texto);

    if (e.barraGuardar.classList.contains('pendiente') !== pend) {
      e.barraGuardar.classList.toggle('pendiente', pend);
    }
  }

  _mostrarGuardado() {
    this._textoGuardado = 'Cambios guardados ✓';
    this._actualizarBarraGuardar();
    if (this._timerGuardado) clearTimeout(this._timerGuardado);
    this._timerGuardado = setTimeout(() => {
      this._textoGuardado = '';
      this._timerGuardado = null;
      this._actualizarBarraGuardar();
    }, 3000);
  }

  async _guardarCambios() {
    const e = this._els;
    if (!e || this._guardando || !this._hayPendientes()) return;

    const hacerParo = this._pendParo;
    const hacerHora = this._pendHora;
    const hacerModo = this._pendModo;
    const valorParo = parseInt(e.sliderParo.value, 10);

    this._guardando = true;
    this._errorHora = '';
    this._textoGuardado = '';
    this._actualizarBarraGuardar();

    let ok = true;
    if (hacerParo) ok = (await this._guardarParoHA(valorParo)) && ok;
    if (hacerHora) ok = (await this._guardarHoraParoHA(this._horaBorrador)) && ok;
    if (hacerModo) ok = (await this._guardarModoHoraHA(this._modoBorrador)) && ok;

    this._guardando = false;
    this._evaluarPendientes();
    if (ok) this._mostrarGuardado();
  }

  // Vuelve a los valores que hay guardados en Home Assistant.
  _descartarCambios() {
    const e = this._els;
    if (!e) return;
    this._arrastrandoParo = false;
    this._tocadoParo = false;
    this._errorParo = '';
    this._horaBorrador = null;
    this._modoBorrador = null;
    this._errorHora = '';
    this._primeraLecturaParo = true;
    this._bloqueoParoHasta = 0;
    this._bloqueoHoraHasta = 0;
    this._bloqueoModoHasta = 0;
    if (this._horaParo) e.inputHoraParo.value = this._horaParo;
    this._actualizarDesdeHass();
    this._pintarModoHora();
    this._evaluarPendientes();
  }

  _pintarModoHora() {
    const e = this._els;
    if (!e || !e.btnModoOff) return;
    const modo = this._modoBorrador !== null ? this._modoBorrador : this._modoHora;
    e.btnModoOff.classList.toggle('activa', modo === 'Desactivada');
    e.btnModoUna.classList.toggle('activa', modo === 'Una vez');
    e.btnModoDia.classList.toggle('activa', modo === 'Cada día');
  }

  // Próxima vez que se alcanza HH:MM (hoy si aún no ha pasado, si no mañana).
  _proximaParada(hora) {
    const [h, m] = hora.split(':').map(Number);
    const ahora = new Date();
    const fecha = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), h, m, 0);
    const hoy = fecha.getTime() > ahora.getTime();
    if (!hoy) fecha.setDate(fecha.getDate() + 1);
    return { fecha, hoy };
  }

  _actualizarMsgHora() {
    const e = this._els;
    if (!e || !e.msgHora || this._config.show_stop_time !== true) return;

    let textoMsg = '';
    let textoNota = '';
    const horaEf = this._horaBorrador !== null ? this._horaBorrador : this._horaParo;
    const modoEf = this._modoBorrador !== null ? this._modoBorrador : this._modoHora;

    if (this._errorHora) {
      textoMsg = this._errorHora;
    } else if (!this._config.stop_time_entity) {
      textoMsg = 'Selecciona un input_datetime (solo hora) en el editor visual.';
    } else if (!this._config.stop_time_mode_entity) {
      textoMsg = 'Selecciona un input_select en el editor visual para elegir "Una vez" o "Cada día".';
    } else if (!horaEf) {
      textoMsg = `No leo ${this._config.stop_time_entity}. ¿Está creado y es solo de hora?`;
    } else if (!modoEf) {
      textoMsg = `No leo un modo válido en ${this._config.stop_time_mode_entity}. Sus opciones deben ser: Desactivada, Una vez, Cada día.`;
    } else if (modoEf === 'Desactivada') {
      textoMsg = 'La carga no se parará por hora.';
    } else {
      const { fecha, hoy } = this._proximaParada(horaEf);
      textoMsg =
        modoEf === 'Una vez'
          ? `Parará ${hoy ? 'hoy' : 'mañana'} a las ${horaEf} y después se desactivará.`
          : `Parará todos los días a las ${horaEf}.`;

      // Estimación: batería a la que llegarías a esa hora si enchufaras ahora.
      const cap = Number(this._config.battery_capacity) || 60.0;
      const volt = Number(this._config.voltage) || 230;
      const eff = Number(this._config.efficiency) || 0.9;
      const amp = parseInt(e.sliderAmperios.value, 10);
      const bat = parseInt(e.sliderActual.value, 10);
      const obj = parseInt(e.sliderObjetivo.value, 10);
      const minutos = (fecha.getTime() - Date.now()) / 60000;
      if (cap > 0 && !Number.isNaN(amp) && !Number.isNaN(bat) && minutos > 0) {
        const kwBat = (amp * volt * eff) / 1000;
        const ganado = ((kwBat * (minutos / 60)) / cap) * 100;
        const soc = Math.min(100, Math.round(bat + ganado));
        textoMsg += ` Enchufando ahora y con ${amp} A llegarías a ≈${soc}%.`;
        if (obj > bat && soc < obj) {
          textoNota = `A esa hora no habrá llegado al objetivo del ${obj}%.`;
        }
      }
    }

    if ((this._pendHora || this._pendModo) && (textoMsg.startsWith('Parará') || textoMsg.startsWith('La carga no'))) {
      textoMsg = `Sin guardar · ${textoMsg}`;
    }

    this._setText(e.msgHora, textoMsg);
    this._setText(e.notaHora, textoNota);
    this._setHidden(e.notaHora, !textoNota);
  }

  _actualizarDesdeHass() {
    if (!this._hass || !this._hass.states || !this._els) return;
    const states = this._hass.states;
    const e = this._els;
    const mostrarParo = this._config.show_stop_control !== false;
    const mostrarHora = this._config.show_stop_time === true;

    // 0. Horas por defecto = ahora (mientras no se hayan tocado)
    if (this._refrescarHorasPorDefecto()) this._actualizarPlanificador();

    // 1. Estado del interruptor o interruptores del cargador
    if (mostrarParo) {
      this._actualizarEstadoCarga(states);
    }

    // 2. Batería actual del coche
    if (!this._batTocado && this._config.battery_entity) {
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
    if (!this._ampTocado && this._config.current_entity) {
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

    // 4. Precio kWh desde sensor (si está configurado y no editado manualmente)
    if (!this._precioTocado && this._config.price_entity) {
      const priceEnt = states[this._config.price_entity];
      const priceVal = priceEnt ? this._numeroValido(priceEnt.state) : null;
      if (priceVal !== null && priceVal >= 0) {
        if (parseFloat(e.inputPrecio.value) !== priceVal) {
          e.inputPrecio.value = priceVal;
          this._sincronizarSliderPrecio(priceVal);
          this._calcularTodo();
        }
      }
    }

    // 5. Límite de parada (input_number / number)
    if (mostrarParo) {
      if (!this._config.stop_soc_entity) {
        this._stopSocReal = null;
        this._setText(e.msgParo, 'Selecciona un input_number en el editor visual para automatizar el paro.');
      } else if (Date.now() >= this._bloqueoParoHasta) {
        const objEnt = states[this._config.stop_soc_entity];
        const objVal = objEnt ? this._numeroValido(objEnt.state) : null;
        if (objVal === null) {
          this._stopSocReal = null;
          this._setText(e.msgParo, `No leo ${this._config.stop_soc_entity}. ¿Está creado?`);
        } else {
          const minStop = parseInt(e.sliderParo.min, 10) || 80;
          const rawRound = Math.round(objVal);
          this._stopSocReal = rawRound;
          const n = Math.max(minStop, Math.min(100, rawRound));
          // Si hay un cambio sin guardar o se está arrastrando, no se pisa el deslizador.
          if (!this._arrastrandoParo && !this._tocadoParo) {
            if (this._primeraLecturaParo || String(n) !== e.sliderParo.value) {
              this._aplicarParoUI(n);
            }
            this._primeraLecturaParo = false;
          }
          if (e.msgParo.textContent.startsWith('No leo') || e.msgParo.textContent.startsWith('Selecciona')) {
            this._setText(e.msgParo, '');
          }
        }
      }

      this._actualizarNotaParo();
    }

    // 6. Parada a una hora (input_datetime + input_select)
    if (mostrarHora) {
      if (this._config.stop_time_entity && Date.now() >= this._bloqueoHoraHasta) {
        const ent = states[this._config.stop_time_entity];
        const m = ent && typeof ent.state === 'string' ? ent.state.match(/^(\d{1,2}):(\d{2})/) : null;
        if (m) {
          const hh = `${this._dos(m[1])}:${m[2]}`;
          this._horaParo = hh;
          // Si hay un cambio sin guardar o se está editando, no se pisa el campo.
          if (!this._editandoHora && this._horaBorrador === null && e.inputHoraParo.value !== hh) {
            e.inputHoraParo.value = hh;
          }
        } else {
          this._horaParo = '';
        }
      }

      if (this._config.stop_time_mode_entity && Date.now() >= this._bloqueoModoHasta) {
        const ent = states[this._config.stop_time_mode_entity];
        const validos = ['Desactivada', 'Una vez', 'Cada día'];
        this._modoHora = ent && validos.includes(ent.state) ? ent.state : '';
        this._pintarModoHora();
      }

      this._actualizarMsgHora();
    }

    this._evaluarPendientes();
  }

  _calcularTodo() {
    const e = this._els;
    const cap = Number(this._config.battery_capacity) || 60.0;
    const volt = Number(this._config.voltage) || 230;
    const eff = Number(this._config.efficiency) || 0.90;
    const balMin = this._config.balance_minutes !== undefined && this._config.balance_minutes !== null
      ? Number(this._config.balance_minutes)
      : 10;
    const moneda = this._config.currency || '€';

    const pctAct = parseInt(e.sliderActual.value, 10);
    let pctObj = parseInt(e.sliderObjetivo.value, 10);
    const amperios = parseInt(e.sliderAmperios.value, 10);

    if (pctObj < pctAct) {
      e.sliderObjetivo.value = pctAct;
      pctObj = pctAct;
    }

    this._setText(e.valActual, String(pctAct));
    this._setText(e.valObjetivo, String(pctObj));

    const kwhAct = (pctAct / 100) * cap;
    const kwhObj = (pctObj / 100) * cap;
    const kwhDif = kwhObj - kwhAct;

    this._setText(e.kwhActual, `${kwhAct.toFixed(1)} kWh`);
    this._setText(e.kwhObjetivo, `${kwhObj.toFixed(1)} kWh`);
    this._setText(e.kwhFalta, kwhDif > 0.05 ? `(+${kwhDif.toFixed(1)})` : '');
    this._setText(e.valAmperios, String(amperios));

    const perdidaPct = Math.round((1 - eff) * 100);
    this._setText(e.labelEficiencia, perdidaPct > 0 ? `-${perdidaPct}%` : '100%');
    this._setText(e.labelMinBalanceo, String(balMin));

    const kwRed = (amperios * volt) / 1000;
    const kwBat = kwRed * eff;
    this._setText(e.valKwRed, kwRed.toFixed(2));
    this._setText(e.valKwBat, kwBat.toFixed(2));

    const pctRestante = pctObj - pctAct;
    const precioKwh = Math.max(0, parseFloat(e.inputPrecio.value) || 0);
    this._minutosTotales = 0;

    if (pctRestante > 0) {
      this._setHidden(e.contenedorTiempo, false);
      this._setHidden(e.msgNoCarga, true);

      const kwhNecesarios = (pctRestante / 100) * cap;
      const kwhRedTotal = kwhNecesarios / eff;
      const horas = kwhNecesarios / kwBat;
      this._minutosTotales = Math.round(horas * 60);

      if (pctObj === 100 && balMin > 0) {
        this._minutosTotales += balMin;
        this._setHidden(e.avisoBalanceo, false);
      } else {
        this._setHidden(e.avisoBalanceo, true);
      }

      this._setText(e.tiempoHoras, this._dos(Math.floor(this._minutosTotales / 60)));
      this._setText(e.tiempoMinutos, this._dos(this._minutosTotales % 60));

      const costeTotal = kwhRedTotal * precioKwh;
      this._setText(e.valCosteTotal, `${costeTotal.toFixed(2)} ${moneda}`);
    } else {
      this._setHidden(e.contenedorTiempo, true);
      this._setHidden(e.msgNoCarga, false);
      this._setHidden(e.avisoBalanceo, true);
      this._setText(e.valCosteTotal, `0.00 ${moneda}`);
    }

    this._actualizarMsgHora();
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
      this._setText(e.resultadoFin, '--:--');
      this._setText(e.diaFin, '-');
      this._setText(e.resultadoInicio, '--:--');
      this._setText(e.diaInicio, '-');
      return;
    }

    const base = new Date();

    if (this._tabActiva === 'fin') {
      if (!e.inputHoraInicio.value) return;
      const [h, m] = e.inputHoraInicio.value.split(':').map(Number);
      const inicio = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0);
      const fin = new Date(inicio.getTime() + this._minutosTotales * 60000);

      this._setText(e.resultadoFin, `${this._dos(fin.getHours())}:${this._dos(fin.getMinutes())}`);
      const diff = this._diferenciaDias(inicio, fin);
      this._setText(e.diaFin, diff === 0 ? 'Mismo día' : diff === 1 ? 'Día siguiente' : `En ${diff} días`);
    } else {
      if (!e.inputHoraFin.value) return;
      const [h, m] = e.inputHoraFin.value.split(':').map(Number);
      const fin = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, m, 0);
      // Si esa hora de fin ya ha pasado hoy, se entiende que es la de mañana.
      if (fin.getTime() <= base.getTime()) fin.setDate(fin.getDate() + 1);
      const inicio = new Date(fin.getTime() - this._minutosTotales * 60000);

      this._setText(e.resultadoInicio, `${this._dos(inicio.getHours())}:${this._dos(inicio.getMinutes())}`);

      if (inicio.getTime() < base.getTime() - 60000) {
        // No hay tiempo suficiente: indicar cuándo terminaría (y qué día) si se enchufa ahora.
        const realFin = new Date(base.getTime() + this._minutosTotales * 60000);
        const diffFin = this._diferenciaDias(base, realFin);
        const diaRealFin =
          diffFin <= 0 ? '' : diffFin === 1 ? ' de mañana' : ` (en ${diffFin} días)`;
        this._setText(
          e.diaInicio,
          `Ya pasó: enchufando ahora termina a las ${this._dos(realFin.getHours())}:${this._dos(realFin.getMinutes())}${diaRealFin}`
        );
      } else {
        const diff = this._diferenciaDias(base, inicio);
        this._setText(e.diaInicio, diff <= 0 ? 'Hoy' : diff === 1 ? 'Mañana' : `En ${diff} días`);
      }
    }
  }

  _cambiarTab(tab) {
    this._tabActiva = tab;
    const esFin = tab === 'fin';
    const e = this._els;

    e.btnTabFin.classList.toggle('activa', esFin);
    e.btnTabInicio.classList.toggle('activa', !esFin);
    this._setHidden(e.panelFin, !esFin);
    this._setHidden(e.panelInicio, esFin);

    this._refrescarHorasPorDefecto();
    this._actualizarPlanificador();
  }
}

/* ==================== EDITOR VISUAL (UI) ==================== */

const EDITOR_SCHEMA = [
  {
    name: 'show_stop_control',
    selector: { boolean: {} },
  },
  {
    name: 'show_stop_time',
    selector: { boolean: {} },
  },
  {
    name: 'battery_entity',
    selector: { entity: { domain: ['sensor', 'number', 'input_number'] } },
  },
  {
    name: 'current_entity',
    selector: { entity: { domain: ['number', 'input_number', 'sensor'] } },
  },
  {
    name: 'stop_soc_entity',
    selector: { entity: { domain: ['input_number', 'number'] } },
  },
  {
    name: 'charger_switch',
    selector: { entity: { domain: ['switch', 'input_boolean'] } },
  },
  {
    name: 'charger_switch_2',
    selector: { entity: { domain: ['switch', 'input_boolean'] } },
  },
  {
    name: 'stop_time_entity',
    selector: { entity: { domain: ['input_datetime'] } },
  },
  {
    name: 'stop_time_mode_entity',
    selector: { entity: { domain: ['input_select'] } },
  },
  {
    name: 'price_entity',
    selector: { entity: { domain: ['sensor', 'input_number', 'number'] } },
  },
  {
    name: 'fixed_price',
    selector: { number: { min: 0, max: 10, step: 0.0001, mode: 'box' } },
  },
  {
    name: 'currency',
    selector: { text: {} },
  },
  {
    name: 'battery_capacity',
    selector: { number: { min: 1, max: 300, step: 0.1, mode: 'box', unit_of_measurement: 'kWh' } },
  },
  {
    name: 'voltage',
    selector: { number: { min: 100, max: 400, step: 1, mode: 'box', unit_of_measurement: 'V' } },
  },
  {
    name: 'efficiency',
    selector: { number: { min: 0.5, max: 1.0, step: 0.01, mode: 'box' } },
  },
  {
    name: 'balance_minutes',
    selector: { number: { min: 0, max: 60, step: 1, mode: 'box', unit_of_measurement: 'min' } },
  },
  {
    name: 'min_stop_soc',
    selector: { number: { min: 50, max: 95, step: 5, mode: 'box', unit_of_measurement: '%' } },
  },
  {
    name: 'min_current',
    selector: { number: { min: 1, max: 32, step: 1, mode: 'box', unit_of_measurement: 'A' } },
  },
  {
    name: 'max_current',
    selector: { number: { min: 6, max: 80, step: 1, mode: 'box', unit_of_measurement: 'A' } },
  },
  {
    name: 'default_current',
    selector: { number: { min: 1, max: 80, step: 1, mode: 'box', unit_of_measurement: 'A' } },
  },
];

const EDITOR_LABELS = {
  show_stop_control: 'Mostrar bloque de límite de parada automática (por %)',
  show_stop_time: 'Mostrar bloque de parada a una hora (una vez / cada día)',
  battery_entity: 'Sensor de batería del coche (%)',
  current_entity: 'Entidad de intensidad del cargador (A)',
  stop_soc_entity: 'Ayudante límite de parada (input_number)',
  charger_switch: 'Interruptor del cargador (switch)',
  charger_switch_2: 'Interruptor del segundo cargador (opcional)',
  stop_time_entity: 'Ayudante hora de parada (input_datetime, solo hora)',
  stop_time_mode_entity: 'Ayudante modo de parada (input_select)',
  price_entity: 'Sensor de precio electricidad (opcional, €/kWh)',
  fixed_price: 'Precio fijo por defecto (si no hay sensor)',
  currency: 'Símbolo de moneda (€, $, £...)',
  battery_capacity: 'Capacidad útil de la batería (kWh)',
  voltage: 'Tensión de red (V)',
  efficiency: 'Eficiencia de carga (ej. 0.90 = 90%)',
  balance_minutes: 'Minutos extra de balanceo al 100%',
  min_stop_soc: 'Mínimo del deslizador de parada (%)',
  min_current: 'Intensidad mínima del deslizador (A)',
  max_current: 'Intensidad máxima del deslizador (A)',
  default_current: 'Intensidad por defecto al abrir (A)',
};

class CalculadoraCargaEVEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
    this._hass = null;
    this._form = null;
  }

  connectedCallback() {
    if (window.loadCardHelpers) {
      window.loadCardHelpers();
    }
    this._render();
  }

  setConfig(config) {
    this._config = { ...EV_CARD_DEFAULTS, ...(config || {}) };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) {
      this._form.hass = hass;
    }
  }

  _getSchema() {
    const ocultos = new Set();
    if (this._config.show_stop_control === false) {
      ['stop_soc_entity', 'charger_switch', 'charger_switch_2', 'min_stop_soc'].forEach((k) => ocultos.add(k));
    }
    if (this._config.show_stop_time !== true) {
      ['stop_time_entity', 'stop_time_mode_entity'].forEach((k) => ocultos.add(k));
    }
    if (ocultos.size === 0) return EDITOR_SCHEMA;
    return EDITOR_SCHEMA.filter((item) => !ocultos.has(item.name));
  }

  _render() {
    if (!this._form) {
      this.shadowRoot.innerHTML = `
        <style>
          :host {
            display: block;
            padding: 8px 0;
          }
          .hint {
            font-size: 12px;
            color: var(--secondary-text-color);
            margin-bottom: 12px;
            line-height: 1.4;
          }
        </style>
        <div class="hint">
          Selecciona las entidades de tu vehículo y cargador(es). Todos los campos de entidad son opcionales: si los dejas vacíos, la tarjeta funcionará en modo simulador manual.
        </div>
      `;

      this._form = document.createElement('ha-form');
      this._form.computeLabel = (schema) => EDITOR_LABELS[schema.name] || schema.name;
      this._form.addEventListener('value-changed', (ev) => {
        ev.stopPropagation();
        const visibleKeys = new Set(this._getSchema().map((item) => item.name));
        const incoming = ev.detail.value || {};
        const combinado = {};

        // Conserva 'type' y los campos que actualmente no están visibles en el formulario.
        Object.entries(this._config).forEach(([k, v]) => {
          if (k === 'type' || !visibleKeys.has(k)) {
            combinado[k] = v;
          }
        });
        // Para los campos visibles manda lo que devuelve ha-form: así borrar una entidad opcional la elimina.
        visibleKeys.forEach((k) => {
          if (k in incoming) {
            combinado[k] = incoming[k];
          }
        });

        // Guardamos solo lo que el usuario ha cambiado respecto a los valores por defecto,
        // para que el YAML no se llene de claves innecesarias.
        const newConfig = {};
        Object.entries(combinado).forEach(([k, v]) => {
          if (k === 'type') {
            newConfig[k] = v;
            return;
          }
          if (v === undefined || v === null || v === '') return;
          if (k in EV_CARD_DEFAULTS && v === EV_CARD_DEFAULTS[k]) return;
          newConfig[k] = v;
        });
        this._config = { ...EV_CARD_DEFAULTS, ...newConfig };
        this._form.schema = this._getSchema();
        this._form.data = this._config;
        this.dispatchEvent(
          new CustomEvent('config-changed', {
            detail: { config: newConfig },
            bubbles: true,
            composed: true,
          })
        );
      });

      this.shadowRoot.appendChild(this._form);
    }

    this._form.schema = this._getSchema();
    this._form.hass = this._hass;
    this._form.data = this._config;
  }
}

customElements.define('calculadora-carga-ev', CalculadoraCargaEV);
customElements.define('calculadora-carga-ev-editor', CalculadoraCargaEVEditor);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'calculadora-carga-ev',
  name: 'Calculadora Carga EV',
  description: 'Calculadora de tiempo, potencia, coste y horario de carga para VE con soporte para uno o dos cargadores y parada por porcentaje y/o por hora en Home Assistant.',
  preview: true,
});
