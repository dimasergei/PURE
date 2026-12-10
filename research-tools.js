/* Local-only laboratory calculator interface. Inputs are neither stored nor transmitted. */
(function() {
  'use strict';
  const api = window.PureLabCalculations;
  if (!api) return;
  const calculators = Object.freeze({
    'unit-converter': api.convertUnits,
    'mass-concentration': api.massConcentration,
    'molar-concentration': api.molarConcentration,
    'peptide-molecular-weight': api.peptideMolecularWeight,
    dilution: api.dilution
  });

  function showDilutionRows(result, answer) {
    const container = document.createElement('div');
    container.className = 'guide-table';
    container.tabIndex = 0;
    container.setAttribute('role', 'region');
    container.setAttribute('aria-label', 'Serial dilution results');
    const table = document.createElement('table');
    table.createCaption().textContent = 'Calculated concentrations and volumes after onward transfer';
    const header = table.createTHead().insertRow();
    for (const label of ['Stage', 'Transfer (' + answer.unit + ')', 'Diluent (' + answer.unit + ')',
      'Remaining (' + answer.unit + ')', 'Cumulative factor', 'Concentration (' + answer.concentrationUnit + ')']) {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = label;
      header.append(cell);
    }
    const body = table.createTBody();
    for (const values of answer.rows) {
      const row = body.insertRow();
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = String(values.stage);
      row.append(heading);
      for (const key of ['transfer', 'diluent', 'remaining', 'factor', 'concentration']) row.insertCell().textContent = api.formatNumber(values[key]);
    }
    container.append(table);
    result.append(container);
  }

  function connect() {
    for (const form of document.querySelectorAll('form[data-lab-tool]')) {
      const kind = form.dataset.labTool;
      const result = form.querySelector('[data-lab-result]');
      const error = form.querySelector('[data-lab-error]');
      if (form.dataset.labBound === 'true' || !Object.prototype.hasOwnProperty.call(calculators, kind) || !result || !error) continue;
      form.dataset.labBound = 'true';
      form.noValidate = true;

      function field(name) { return form.elements.namedItem(name); }
      const initialConversionUnits = kind === 'unit-converter' ? {
        fromUnit: field('fromUnit') && field('fromUnit').value,
        toUnit: field('toUnit') && field('toUnit').value
      } : null;
      let exportUrl;
      function setDilutionMode() {
        const mode = field('dilutionMode');
        if (kind !== 'dilution' || !mode) return;
        for (const panel of form.querySelectorAll('[data-dilution-single],[data-dilution-serial]')) {
          const serial = panel.hasAttribute('data-dilution-serial');
          panel.hidden = serial !== (mode.value === 'serial');
          for (const input of panel.querySelectorAll('input,select')) input.disabled = panel.hidden;
        }
      }
      function addMassExport(answer) {
        if (typeof URL.createObjectURL !== 'function') return;
        const content = [
          'PURE Peptide Molecular Weight Calculator',
          'Average molar mass (g/mol): ' + answer.value.toFixed(4),
          answer.equation, answer.note,
          'Constants: https://www.matrixscience.com/help/aa_help.html',
          'Elemental masses: https://www.unimod.org/masses.html',
          'Method: https://getpurelabs.com/research-tools/peptide-molecular-weight'
        ].join('\n') + '\n';
        exportUrl = URL.createObjectURL(new Blob([content], {type: 'text/plain;charset=utf-8'}));
        const link = document.createElement('a');
        link.href = exportUrl;
        link.download = 'pure-average-peptide-mass.txt';
        link.textContent = 'Download result and method as a text file';
        result.append(link);
      }
      function clear() {
        if (exportUrl) { URL.revokeObjectURL(exportUrl); exportUrl = null; }
        result.hidden = true;
        error.hidden = true;
        result.textContent = '';
        error.textContent = '';
        for (const node of form.querySelectorAll('[aria-invalid="true"]')) node.removeAttribute('aria-invalid');
      }
      function conversionUnits(preferred) {
        if (kind !== 'unit-converter') return;
        const dimension = field('dimension');
        const group = dimension && api.units[dimension.value];
        if (!group || !['mass', 'volume'].includes(dimension.value)) return;
        for (const name of ['fromUnit', 'toUnit']) {
          const select = field(name);
          if (!select) continue;
          const previous = preferred ? preferred[name] : select.value;
          const currentOptions = Array.from(select.options, option => option.value);
          const keys = Object.keys(group);
          if (currentOptions.join('|') !== keys.join('|')) {
            select.textContent = '';
            for (const key of keys) {
              const option = document.createElement('option');
              option.value = key;
              option.textContent = group[key].label;
              select.appendChild(option);
            }
          }
          select.value = Object.prototype.hasOwnProperty.call(group, previous) ? previous : keys[name === 'toUnit' ? 1 : 0];
        }
      }
      function paragraph(text, className) {
        const node = document.createElement('p');
        node.className = className;
        node.textContent = text;
        result.appendChild(node);
      }
      function calculate(event) {
        event.preventDefault();
        clear();
        const values = {};
        for (const node of form.elements) {
          if (!node.disabled && node.name && ['INPUT', 'SELECT'].includes(node.tagName)) values[node.name] = node.value;
        }
        try {
          const serial = kind === 'dilution' && values.dilutionMode === 'serial';
          const answer = serial ? api.serialDilution(values) : calculators[kind](values);
          if (serial) {
            paragraph('Starting stock remaining: ' + api.formatNumber(answer.stockRemaining) + ' ' + answer.unit, 'lab-result-value');
            showDilutionRows(result, answer);
          } else if (kind === 'dilution') {
            paragraph('Stock solution: ' + api.formatNumber(answer.stockVolume) + ' ' + answer.unit, 'lab-result-value');
            paragraph('Diluent: ' + api.formatNumber(answer.diluentVolume) + ' ' + answer.unit + '. Final solution volume: ' + api.formatNumber(answer.finalVolume) + ' ' + answer.unit + '.', 'lab-result-value');
          } else {
            paragraph(api.formatNumber(answer.value) + ' ' + answer.unit, 'lab-result-value');
          }
          paragraph(answer.equation, 'lab-result-formula');
          paragraph(answer.note, 'lab-result-note');
          paragraph(kind === 'peptide-molecular-weight'
            ? 'The estimate uses tabulated average residue masses and is rounded to four decimal places.'
            : 'Displayed results use up to 12 significant digits. They do not express the accuracy or uncertainty of your measurements.', 'lab-result-note');
          if (kind === 'peptide-molecular-weight') addMassExport(answer);
          result.hidden = false;
        } catch (problem) {
          error.textContent = problem instanceof api.CalculationError ? problem.message : 'The calculation could not be completed. Check the quantities and selected units.';
          error.hidden = false;
          const invalid = problem && problem.field ? field(problem.field) : null;
          if (invalid) {
            invalid.setAttribute('aria-invalid', 'true');
            invalid.focus();
          }
        }
      }

      form.addEventListener('submit', calculate);
      form.addEventListener('input', clear);
      form.addEventListener('change', () => { clear(); conversionUnits(); setDilutionMode(); });
      form.addEventListener('reset', () => {
        clear();
        // Native reset applies default values after its event has run.
        queueMicrotask(() => { conversionUnits(initialConversionUnits); setDilutionMode(); });
      });
      conversionUnits();
      setDilutionMode();
      clear();
      for (const button of form.querySelectorAll('button[type="submit"],input[type="submit"]')) button.disabled = false;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connect, { once: true });
  else connect();
})();
