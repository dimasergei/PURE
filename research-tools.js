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
      function clear() {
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
          if (node.name && ['INPUT', 'SELECT'].includes(node.tagName)) values[node.name] = node.value;
        }
        try {
          const answer = calculators[kind](values);
          if (kind === 'dilution') {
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
      form.addEventListener('change', () => { clear(); conversionUnits(); });
      form.addEventListener('reset', () => {
        clear();
        // Native reset applies default values after its event has run.
        queueMicrotask(() => conversionUnits(initialConversionUnits));
      });
      conversionUnits();
      clear();
      for (const button of form.querySelectorAll('button[type="submit"],input[type="submit"]')) button.disabled = false;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connect, { once: true });
  else connect();
})();
