/* Gibson Assembly calculator.
 * All maths runs in the browser; this file performs no network requests.
 * The calculation API is exposed for tests as window.GibsonCalc and module.exports.
 */
(function () {
    'use strict';

    var STORAGE_KEY = 'ga-settings-v1';
    var DEFAULTS = {
        vRxn: 20.0,
        vMix: 15.0,
        mCap: 50,
        vMin: 0.5
    };

    function toNumber(value) {
        if (value === null || value === undefined) {
            return NaN;
        }
        if (typeof value === 'number') {
            return value;
        }
        var text = String(value).trim();
        if (text === '') {
            return NaN;
        }
        return Number(text);
    }

    function numberOr(value, fallback) {
        if (value === undefined || value === null) {
            return fallback;
        }
        return toNumber(value);
    }

    function optionalNumber(value) {
        if (value === undefined || value === null || String(value).trim() === '') {
            return null;
        }
        return toNumber(value);
    }

    function roundTo(value, digits) {
        var factor = Math.pow(10, digits);
        return Math.round(value * factor) / factor;
    }

    function formatFixed(value, digits) {
        if (value === null || value === undefined || !isFinite(value)) {
            return '—';
        }
        return Number(value).toFixed(digits);
    }

    function massToFmol(massNg, lengthBp) {
        if (!isFinite(massNg) || !isFinite(lengthBp) || lengthBp <= 0) {
            return 0;
        }
        return (massNg * 1e6) / (lengthBp * 650);
    }

    function recommendedRatio(lengthBp, insertCount) {
        if (isFinite(lengthBp) && lengthBp > 0 && lengthBp < 200) {
            return 5;
        }
        return insertCount <= 2 ? 3 : 2;
    }

    /* Round raw DNA volumes to 0.1 µL units without overflowing V_avail.
       rawDnaVolumes[0] is the vector, the rest are inserts. */
    function roundVolumes(vAvail, rawDnaVolumes) {
        var avail = toNumber(vAvail);
        if (!isFinite(avail) || avail < 0) {
            avail = 0;
        }
        var raws = (rawDnaVolumes || []).map(function (value) {
            var parsed = toNumber(value);
            return isFinite(parsed) && parsed > 0 ? parsed : 0;
        });

        var totalUnits = Math.round(avail * 10);
        if (raws.length === 0) {
            return { dna: [], water: totalUnits / 10 };
        }
        var rawSum = raws.reduce(function (sum, value) { return sum + value; }, 0);
        var rawWater = avail - rawSum;

        /* Case A: enough water remains, so independent rounding is safe. */
        if (rawWater >= 0.05) {
            var roundedUnits = raws.map(function (value) { return Math.round(value * 10); });
            var roundedSum = roundedUnits.reduce(function (sum, value) { return sum + value; }, 0);
            if (roundedSum <= totalUnits) {
                return {
                    dna: roundedUnits.map(function (units) { return units / 10; }),
                    water: (totalUnits - roundedSum) / 10
                };
            }
        }

        /* Case B: largest remainder method, water is exactly 0. */
        var scaled = raws.map(function (value) { return value * 10; });
        var units = scaled.map(function (value) { return Math.floor(value); });
        var assigned = units.reduce(function (sum, value) { return sum + value; }, 0);
        var remainder = totalUnits - assigned;

        if (remainder > 0) {
            var order = scaled.map(function (value, index) {
                return { index: index, fraction: value - Math.floor(value) };
            }).sort(function (a, b) {
                return b.fraction - a.fraction || a.index - b.index;
            });
            for (var i = 0; i < remainder; i += 1) {
                if (order.length === 0) {
                    break;
                }
                units[order[i % order.length].index] += 1;
            }
        } else if (remainder < 0) {
            /* Defensive fallback for raw inputs that already exceed V_avail. */
            var guard = 0;
            while (remainder < 0 && guard < 100000) {
                var largestIndex = -1;
                var largestValue = -1;
                for (var j = 0; j < units.length; j += 1) {
                    if (units[j] > largestValue) {
                        largestValue = units[j];
                        largestIndex = j;
                    }
                }
                if (largestIndex < 0 || largestValue <= 0) {
                    break;
                }
                units[largestIndex] -= 1;
                remainder += 1;
                guard += 1;
            }
        }

        return {
            dna: units.map(function (value) { return value / 10; }),
            water: 0
        };
    }

    function cleanName(value, fallback) {
        var text = value === undefined || value === null ? '' : String(value).trim();
        return text === '' ? fallback : text;
    }

    function calculate(input) {
        input = input || {};
        var vRxn = numberOr(input.vRxn, DEFAULTS.vRxn);
        var vMix = numberOr(input.vMix, DEFAULTS.vMix);
        if (isFinite(vRxn)) {
            vRxn = roundTo(vRxn, 1);
        }
        if (isFinite(vMix)) {
            vMix = roundTo(vMix, 1);
        }
        var mCap = numberOr(input.mCap, DEFAULTS.mCap);
        var vMin = numberOr(input.vMin, DEFAULTS.vMin);
        var vectorInput = input.vector || {};
        var insertInputs = Array.isArray(input.inserts) ? input.inserts : [];

        var errors = [];
        function addError(field, message) {
            errors.push({ field: field, message: message });
        }
        var vAvail = roundTo(vRxn - vMix, 1);

        if (!isFinite(vRxn) || vRxn <= 0) {
            addError('vRxn', 'Total reaction volume must be greater than 0 µL.');
        }
        if (!isFinite(vMix) || vMix < 0) {
            addError('vMix', 'GA master mix volume must be 0 µL or more.');
        }
        if (isFinite(vRxn) && isFinite(vMix) && vMix >= vRxn) {
            addError('vMix', 'GA master mix must be smaller than the total reaction volume.');
        }
        if (isFinite(vAvail) && vAvail < 0.1) {
            addError('vMix', 'At least 0.1 µL must remain for DNA and water.');
        }
        if (!isFinite(mCap) || mCap <= 0) {
            addError('mCap', 'Vector mass cap must be greater than 0 ng.');
        }
        if (!isFinite(vMin) || vMin <= 0) {
            addError('vMin', 'Minimum pipetting volume must be greater than 0 µL.');
        }

        var vectorName = cleanName(vectorInput.name, 'Vector');
        var vectorLength = toNumber(vectorInput.length);
        var vectorConc = toNumber(vectorInput.conc);
        var vectorA230 = optionalNumber(vectorInput.a230);
        if (!isFinite(vectorLength) || vectorLength <= 0) {
            addError('vector.length', 'Vector length must be greater than 0 bp.');
        }
        if (!isFinite(vectorConc) || vectorConc <= 0) {
            addError('vector.conc', 'Vector concentration must be greater than 0 ng/µL.');
        }
        if (vectorA230 !== null && (!isFinite(vectorA230) || vectorA230 <= 0)) {
            addError('vector.a230', 'Vector A260/A230 must be greater than 0 when entered.');
        }

        if (insertInputs.length === 0) {
            addError('inserts', 'Add at least one insert.');
        }

        var inserts = insertInputs.map(function (raw, index) {
            var label = 'Insert ' + (index + 1);
            var name = cleanName(raw && raw.name, label);
            var length = toNumber(raw && raw.length);
            var conc = toNumber(raw && raw.conc);
            var ratio = toNumber(raw && raw.ratio);
            var a230 = optionalNumber(raw && raw.a230);
            if (!isFinite(length) || length <= 0) {
                addError('inserts.' + index + '.length', name + ': length must be greater than 0 bp.');
            }
            if (!isFinite(conc) || conc <= 0) {
                addError('inserts.' + index + '.conc', name + ': concentration must be greater than 0 ng/µL.');
            }
            if (!isFinite(ratio) || ratio <= 0) {
                addError('inserts.' + index + '.ratio', name + ': molar ratio must be greater than 0.');
            }
            if (a230 !== null && (!isFinite(a230) || a230 <= 0)) {
                addError('inserts.' + index + '.a230', name + ': A260/A230 must be greater than 0 when entered.');
            }
            return {
                name: name,
                length: length,
                conc: conc,
                ratio: ratio,
                a230: a230
            };
        });

        var settings = {
            vRxn: vRxn,
            vMix: vMix,
            vAvail: vAvail,
            mCap: mCap,
            vMin: vMin
        };

        if (errors.length > 0) {
            return {
                ok: false,
                errors: errors,
                settings: settings
            };
        }

        var kValues = inserts.map(function (insert) {
            return insert.ratio * (insert.length / vectorLength) * (vectorConc / insert.conc);
        });
        var kSum = 1 + kValues.reduce(function (sum, value) { return sum + value; }, 0);

        var vectorRaw = Math.min(vAvail / kSum, mCap / vectorConc);
        var insertRaw = kValues.map(function (k) { return k * vectorRaw; });
        var rawDna = [vectorRaw].concat(insertRaw);

        var rounded = roundVolumes(vAvail, rawDna);
        var vectorVolume = roundTo(rounded.dna[0], 1);
        var insertVolumes = rounded.dna.slice(1).map(function (value) { return roundTo(value, 1); });
        var water = roundTo(rounded.water, 1);
        var controlWater = roundTo(Math.max(0, vAvail - vectorVolume), 1);

        var vectorMass = vectorVolume * vectorConc;
        var vectorFmol = massToFmol(vectorMass, vectorLength);

        var computedInserts = inserts.map(function (insert, index) {
            var volume = insertVolumes[index];
            var mass = volume * insert.conc;
            var fmol = massToFmol(mass, insert.length);
            return {
                name: insert.name,
                length: insert.length,
                conc: insert.conc,
                ratio: insert.ratio,
                a230: insert.a230,
                k: kValues[index],
                raw: insertRaw[index],
                volume: volume,
                mass: mass,
                fmol: fmol,
                actualRatio: vectorFmol > 0 ? fmol / vectorFmol : null
            };
        });

        var totalMass = vectorMass + computedInserts.reduce(function (sum, insert) {
            return sum + insert.mass;
        }, 0);
        var totalFmol = vectorFmol + computedInserts.reduce(function (sum, insert) {
            return sum + insert.fmol;
        }, 0);
        var totalPmol = totalFmol / 1000;

        var warnings = [];
        function addWarning(code, severity, title, detail) {
            warnings.push({ code: code, severity: severity, title: title, detail: detail });
        }

        /* 1. Pipetting below the accurate volume, with a dilution suggestion. */
        if (vectorRaw > 0 && vectorRaw < vMin) {
            var vectorDilution = Math.ceil(1.0 / vectorRaw);
            var vectorDetail = vectorName + ' needs ' + vectorRaw.toFixed(2) + ' µL raw, below ' +
                vMin + ' µL. Dilute it ' + vectorDilution + '-fold, re-measure, and calculate again.';
            if (vectorVolume === 0) {
                vectorDetail += ' The rounded volume is 0.0 µL — do not pipette 0.0 µL.';
            }
            addWarning('PIPETTE_LOW', 'warning', 'Vector volume below the accurate pipetting limit', vectorDetail);
        }
        computedInserts.forEach(function (insert, index) {
            if (insert.raw > 0 && insert.raw < vMin) {
                var dilution = Math.ceil(1.0 / insert.raw);
                var detail = insert.name + ' needs ' + insert.raw.toFixed(2) + ' µL raw, below ' +
                    vMin + ' µL. Dilute it ' + dilution + '-fold, re-measure, and calculate again.';
                if (insert.volume === 0) {
                    detail += ' The rounded volume is 0.0 µL — do not pipette 0.0 µL.';
                }
                addWarning('PIPETTE_LOW', 'warning', 'Insert volume below the accurate pipetting limit', detail);
            }
            if (insert.raw > 0 && insert.volume === 0) {
                addWarning(
                    'ROUNDED_TO_ZERO',
                    'caution',
                    'Insert rounds to 0.0 µL',
                    insert.name + ' would be rounded to 0.0 µL. Do not add 0.0 µL: dilute the sample and recalculate.'
                );
            }
        });
        if (vectorRaw > 0 && vectorVolume === 0) {
            addWarning(
                'ROUNDED_TO_ZERO',
                'caution',
                'Vector rounds to 0.0 µL',
                vectorName + ' would be rounded to 0.0 µL. Do not add 0.0 µL: dilute the sample and recalculate.'
            );
        }

        /* 2. Low vector input. */
        if (vectorFmol < 10 || vectorMass < 25) {
            addWarning(
                'VECTOR_LOW',
                'warning',
                'Low vector input',
                'Vector input is ' + vectorMass.toFixed(2) + ' ng (' + vectorFmol.toFixed(2) +
                ' fmol). Aim for at least 25 ng and 10 fmol; large plasmids may assemble less efficiently.'
            );
        }

        /* 3. Total DNA outside the recommended window. */
        if (totalPmol < 0.02 || totalPmol > 0.5) {
            addWarning(
                'TOTAL_PMOL',
                'warning',
                'Total DNA outside 0.02–0.5 pmol',
                'The plan contains ' + totalPmol.toFixed(5) + ' pmol of DNA in total. ' +
                'Adjust the vector cap or volumes to return to 0.02–0.5 pmol.'
            );
        }

        /* 4. Absolute A260/A230 salt load, only for components that were entered. */
        var a230Components = [];
        if (vectorA230 !== null) {
            a230Components.push({
                name: vectorName,
                volume: vectorVolume,
                a230: vectorA230,
                conc: vectorConc
            });
        }
        computedInserts.forEach(function (insert) {
            if (insert.a230 !== null) {
                a230Components.push({
                    name: insert.name,
                    volume: insert.volume,
                    a230: insert.a230,
                    conc: insert.conc
                });
            }
        });
        a230Components.forEach(function (component) {
            var tubeA230 = component.conc / (50 * component.a230);
            if (tubeA230 > 0.8) {
                addWarning(
                    'A230_TUBE',
                    'caution',
                    'High guanidine salt in ' + component.name,
                    component.name + ' has an estimated absolute A230 of ' + tubeA230.toFixed(2) +
                    ' (> 0.8). Consider desalting this sample before assembly.'
                );
            }
        });
        if (a230Components.length > 0) {
            var weightedA230 = a230Components.reduce(function (sum, component) {
                return sum + component.volume * component.a230;
            }, 0) / vRxn;
            if (weightedA230 > 0.2) {
                addWarning(
                    'A230_RXN',
                    'caution',
                    'High guanidine salt load in the reaction',
                    'The weighted reaction A230 is ' + weightedA230.toFixed(2) +
                    ' (> 0.20), based on the components with A260/A230 entered. ' +
                    'Use 2–3 µL for transformation or desalt the DNA first.'
                );
            }
        }

        /* 5. Short inserts need a higher molar ratio. */
        computedInserts.forEach(function (insert) {
            if (insert.length < 200 && insert.ratio < 5) {
                addWarning(
                    'SHORT_INSERT',
                    'warning',
                    'Short insert at a low molar ratio',
                    insert.name + ' is ' + insert.length + ' bp at ' + insert.ratio +
                    ':1. Inserts under 200 bp are easily digested by T5 exonuclease; use 5:1.'
                );
            }
        });

        var rows = [];
        rows.push({
            component: vectorName,
            control: vectorVolume,
            reaction: vectorVolume,
            mass: vectorMass,
            fmol: vectorFmol,
            ratio: null
        });
        computedInserts.forEach(function (insert) {
            rows.push({
                component: insert.name,
                control: 0,
                reaction: insert.volume,
                mass: insert.mass,
                fmol: insert.fmol,
                ratio: insert.actualRatio
            });
        });
        rows.push({
            component: 'Water',
            control: controlWater,
            reaction: water,
            mass: null,
            fmol: null,
            ratio: null
        });
        rows.push({
            component: 'GA master mix',
            control: vMix,
            reaction: vMix,
            mass: null,
            fmol: null,
            ratio: null
        });
        rows.push({
            component: 'Total',
            control: vRxn,
            reaction: vRxn,
            mass: totalMass,
            fmol: totalFmol,
            ratio: null
        });

        return {
            ok: true,
            settings: settings,
            vector: {
                name: vectorName,
                length: vectorLength,
                conc: vectorConc,
                a230: vectorA230,
                raw: vectorRaw,
                volume: vectorVolume,
                mass: vectorMass,
                fmol: vectorFmol
            },
            inserts: computedInserts,
            water: water,
            controlWater: controlWater,
            totalPmol: totalPmol,
            rows: rows,
            warnings: warnings
        };
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function buildClipboard(result) {
        if (!result || !result.ok || !Array.isArray(result.rows)) {
            return { html: '', text: '' };
        }
        var settings = result.settings;
        var summary = 'Reaction ' + formatFixed(settings.vRxn, 1) + ' µL · GA master mix ' +
            formatFixed(settings.vMix, 1) + ' µL · available ' + formatFixed(settings.vAvail, 1) +
            ' µL · vector cap ' + formatFixed(settings.mCap, 1) + ' ng';

        var headers = ['Component', 'Vector only (µL)', 'Vector + Insert (µL)', 'Mass (ng)', 'fmol', 'Ratio (I:V)'];
        var textRows = result.rows.map(function (row) {
            return [
                row.component,
                formatFixed(row.control, 1),
                formatFixed(row.reaction, 1),
                formatFixed(row.mass, 2),
                formatFixed(row.fmol, 2),
                formatFixed(row.ratio, 3)
            ].join('\t');
        });
        var text = [headers.join('\t')].concat(textRows).join('\n');

        var border = 'border:1px solid #999999;padding:4px 8px;';
        var headStyle = border + 'background:#eeeeee;font-weight:bold;text-align:left;';
        var numStyle = border + 'text-align:right;white-space:nowrap;';
        var cellStyle = border + 'text-align:left;';
        var html = '<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#222222;">' +
            '<p style="margin:0 0 4pt;"><strong>Gibson Assembly — ' +
            escapeHtml(formatFixed(settings.vRxn, 1)) + ' µL reaction</strong></p>' +
            '<p style="margin:0 0 8pt;">' + escapeHtml(summary) + '</p>' +
            '<table style="border-collapse:collapse;border:1px solid #999999;font-size:11pt;">' +
            '<thead><tr>' + headers.map(function (header) {
                return '<th style="' + headStyle + '">' + escapeHtml(header) + '</th>';
            }).join('') + '</tr></thead><tbody>';

        result.rows.forEach(function (row) {
            var isTotal = row.component === 'Total';
            var rowStyle = isTotal ? 'background:#f2f2f2;font-weight:bold;' : '';
            html += '<tr style="' + rowStyle + '">' +
                '<td style="' + cellStyle + '">' + escapeHtml(row.component) + '</td>' +
                '<td style="' + numStyle + '">' + escapeHtml(formatFixed(row.control, 1)) + '</td>' +
                '<td style="' + numStyle + '">' + escapeHtml(formatFixed(row.reaction, 1)) + '</td>' +
                '<td style="' + numStyle + '">' + escapeHtml(formatFixed(row.mass, 2)) + '</td>' +
                '<td style="' + numStyle + '">' + escapeHtml(formatFixed(row.fmol, 2)) + '</td>' +
                '<td style="' + numStyle + '">' + escapeHtml(formatFixed(row.ratio, 3)) + '</td>' +
                '</tr>';
        });

        html += '</tbody></table>' +
            '<p style="margin:8pt 0 0;font-size:9pt;color:#555555;">' +
            'Volumes rounded to 0.1 µL; masses, fmol and ratios use the rounded volumes (650 Da/bp).' +
            '</p></div>';

        return { html: html, text: text };
    }

    var api = {
        calculate: calculate,
        roundVolumes: roundVolumes,
        buildClipboard: buildClipboard
    };

    if (typeof window !== 'undefined') {
        window.GibsonCalc = api;
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }

    /* ---------------------------------------------------------------------
       Browser UI. Guarded so Node can require the calculation API directly.
       --------------------------------------------------------------------- */
    if (typeof document === 'undefined') {
        return;
    }

    function init() {
        var root = document.querySelector('[data-ga-tool]');
        if (!root) {
            return;
        }
        var form = document.getElementById('ga-form');
        var inputs = {
            vRxn: document.getElementById('ga-vrxn'),
            vMix: document.getElementById('ga-vmix'),
            vAvail: document.getElementById('ga-vavail'),
            mCap: document.getElementById('ga-mcap'),
            vMin: document.getElementById('ga-vmin'),
            vectorName: document.getElementById('ga-vname'),
            vectorLength: document.getElementById('ga-vlen'),
            vectorConc: document.getElementById('ga-vconc'),
            vectorA230: document.getElementById('ga-va230')
        };
        var insertBox = document.getElementById('ga-inserts');
        var addButton = document.getElementById('ga-add-insert');
        var resetButton = document.getElementById('ga-reset');
        var results = document.getElementById('ga-results');
        var summary = document.getElementById('ga-summary');
        var statsBox = document.getElementById('ga-stats');
        var tableBody = document.getElementById('ga-table-body');
        var warningsBox = document.getElementById('ga-warnings');
        var errorsBox = document.getElementById('ga-errors');
        var copyButton = document.getElementById('ga-copy');
        var copyStatus = document.getElementById('ga-copy-status');
        var insertRows = [];
        var lastResult = null;
        var recalcTimer = null;

        function readInput(element) {
            return toNumber(element.value);
        }

        function updateAvailable() {
            var vRxn = readInput(inputs.vRxn);
            var vMix = readInput(inputs.vMix);
            if (isFinite(vRxn) && isFinite(vMix)) {
                var roundedRxn = roundTo(vRxn, 1);
                var roundedMix = roundTo(vMix, 1);
                inputs.vAvail.value = formatFixed(roundTo(roundedRxn - roundedMix, 1), 1);
            } else {
                inputs.vAvail.value = '';
            }
        }

        function saveSettings() {
            var saved = {
                vRxn: readInput(inputs.vRxn),
                vMix: readInput(inputs.vMix),
                mCap: readInput(inputs.mCap),
                vMin: readInput(inputs.vMin)
            };
            try {
                window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
            } catch (error) {
                /* Private mode or storage disabled: keep working with defaults. */
            }
        }

        function loadSettings() {
            var saved = null;
            try {
                saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
            } catch (error) {
                saved = null;
            }
            if (!saved || typeof saved !== 'object') {
                return;
            }
            if (typeof saved.vRxn === 'number' && isFinite(saved.vRxn) && saved.vRxn > 0) {
                inputs.vRxn.value = String(saved.vRxn);
            }
            if (typeof saved.vMix === 'number' && isFinite(saved.vMix) && saved.vMix >= 0) {
                inputs.vMix.value = String(saved.vMix);
            }
            if (typeof saved.mCap === 'number' && isFinite(saved.mCap) && saved.mCap > 0) {
                inputs.mCap.value = String(saved.mCap);
            }
            if (typeof saved.vMin === 'number' && isFinite(saved.vMin) && saved.vMin > 0) {
                inputs.vMin.value = String(saved.vMin);
            }
        }

        function nextInsertNumber() {
            var highest = 0;
            insertRows.forEach(function (row) {
                var match = /^Insert\s+(\d+)$/i.exec(row.nameInput.value.trim());
                if (match) {
                    highest = Math.max(highest, parseInt(match[1], 10));
                }
            });
            return highest + 1;
        }

        function makeField(field, labelText, type) {
            var label = document.createElement('label');
            label.className = 'ga-field ga-field-' + field;
            var text = document.createElement('span');
            text.className = 'ga-field-label';
            text.textContent = labelText;
            label.appendChild(text);

            var input = document.createElement('input');
            input.type = type;
            input.setAttribute('data-field', field);
            input.autocomplete = 'off';
            if (type === 'number') {
                input.inputMode = 'decimal';
                input.min = '0';
                input.step = field === 'length' ? '1' : 'any';
            } else {
                input.spellcheck = false;
            }
            label.appendChild(input);
            return { label: label, input: input };
        }

        function updateAutoRatios() {
            insertRows.forEach(function (row) {
                if (row.ratioInput.getAttribute('data-auto') === 'true') {
                    var length = readInput(row.lengthInput);
                    var ratio = recommendedRatio(length, insertRows.length);
                    row.ratioInput.value = String(ratio);
                    row.autoBadge.textContent = 'Auto ' + ratio + ':1';
                    row.autoBadge.hidden = false;
                } else {
                    row.autoBadge.hidden = true;
                }
            });
        }

        function updateRemoveButtons() {
            insertRows.forEach(function (row) {
                row.removeButton.disabled = insertRows.length <= 1;
            });
        }

        function reindexRows() {
            insertRows.forEach(function (row, index) {
                row.element.setAttribute('data-insert-index', String(index));
                row.indexLabel.setAttribute('data-insert-index', String(index));
                row.indexLabel.textContent = 'Insert ' + (index + 1);
                if (row.nameAuto) {
                    row.nameInput.value = 'Insert ' + (index + 1);
                }
            });
            updateRemoveButtons();
        }

        function createRow(data) {
            data = data || {};
            var element = document.createElement('div');
            element.className = 'ga-insert';
            element.setAttribute('data-insert', '');

            var head = document.createElement('div');
            head.className = 'ga-insert-head';
            var indexLabel = document.createElement('span');
            indexLabel.className = 'ga-insert-index';
            indexLabel.setAttribute('data-insert-index', String(insertRows.length));
            indexLabel.textContent = 'Insert ' + (insertRows.length + 1);
            var removeButton = document.createElement('button');
            removeButton.type = 'button';
            removeButton.className = 'ga-btn ga-btn-ghost ga-remove';
            removeButton.setAttribute('data-remove', '');
            removeButton.textContent = 'Remove';
            head.appendChild(indexLabel);
            head.appendChild(removeButton);
            element.appendChild(head);

            var grid = document.createElement('div');
            grid.className = 'ga-grid ga-insert-grid';

            var nameField = makeField('name', 'Name', 'text');
            nameField.input.value = data.name !== undefined ? String(data.name) : 'Insert ' + nextInsertNumber();
            grid.appendChild(nameField.label);

            var lengthField = makeField('length', 'Length (bp)', 'number');
            if (data.length !== undefined && data.length !== null) {
                lengthField.input.value = String(data.length);
            }
            grid.appendChild(lengthField.label);

            var concField = makeField('conc', 'Concentration (ng/µL)', 'number');
            if (data.conc !== undefined && data.conc !== null) {
                concField.input.value = String(data.conc);
            }
            grid.appendChild(concField.label);

            var ratioField = makeField('ratio', 'Ratio (I:V)', 'number');
            ratioField.input.setAttribute('data-auto', 'true');
            var autoBadge = document.createElement('em');
            autoBadge.className = 'ga-auto-badge';
            autoBadge.setAttribute('data-auto-badge', '');
            autoBadge.textContent = 'Auto';
            ratioField.label.querySelector('.ga-field-label').appendChild(autoBadge);
            if (data.ratio !== undefined && data.ratio !== null) {
                ratioField.input.value = String(data.ratio);
                ratioField.input.setAttribute('data-auto', 'false');
            }
            grid.appendChild(ratioField.label);

            var a230Field = makeField('a230', 'A260/A230 (optional)', 'number');
            if (data.a230 !== undefined && data.a230 !== null) {
                a230Field.input.value = String(data.a230);
            }
            grid.appendChild(a230Field.label);

            element.appendChild(grid);
            insertBox.appendChild(element);

            var row = {
                element: element,
                indexLabel: indexLabel,
                removeButton: removeButton,
                nameInput: nameField.input,
                lengthInput: lengthField.input,
                concInput: concField.input,
                ratioInput: ratioField.input,
                a230Input: a230Field.input,
                autoBadge: autoBadge,
                nameAuto: data.name === undefined,
                ratioAuto: data.ratio === undefined
            };
            insertRows.push(row);

            nameField.input.addEventListener('input', function () {
                row.nameAuto = false;
            });
            lengthField.input.addEventListener('input', function () {
                if (row.ratioInput.getAttribute('data-auto') === 'true') {
                    updateAutoRatios();
                }
            });
            ratioField.input.addEventListener('input', function () {
                if (ratioField.input.value.trim() === '') {
                    return;
                }
                ratioField.input.setAttribute('data-auto', 'false');
                autoBadge.hidden = true;
            });
            ratioField.input.addEventListener('change', function () {
                if (ratioField.input.value.trim() === '') {
                    ratioField.input.setAttribute('data-auto', 'true');
                    updateAutoRatios();
                }
            });

            reindexRows();
            updateAutoRatios();
        }

        function removeRow(row) {
            var index = insertRows.indexOf(row);
            if (index < 0 || insertRows.length <= 1) {
                return;
            }
            insertRows.splice(index, 1);
            row.element.parentNode.removeChild(row.element);
            reindexRows();
            updateAutoRatios();
            scheduleRecalc();
        }

        function collect() {
            return {
                vRxn: readInput(inputs.vRxn),
                vMix: readInput(inputs.vMix),
                mCap: readInput(inputs.mCap),
                vMin: readInput(inputs.vMin),
                vector: {
                    name: inputs.vectorName.value,
                    length: readInput(inputs.vectorLength),
                    conc: readInput(inputs.vectorConc),
                    a230: inputs.vectorA230.value.trim() === '' ? '' : readInput(inputs.vectorA230)
                },
                inserts: insertRows.map(function (row) {
                    return {
                        name: row.nameInput.value,
                        length: readInput(row.lengthInput),
                        conc: readInput(row.concInput),
                        ratio: readInput(row.ratioInput),
                        a230: row.a230Input.value.trim() === '' ? '' : readInput(row.a230Input)
                    };
                })
            };
        }

        function resolveField(field) {
            if (field === 'vRxn') { return inputs.vRxn; }
            if (field === 'vMix') { return inputs.vMix; }
            if (field === 'mCap') { return inputs.mCap; }
            if (field === 'vMin') { return inputs.vMin; }
            if (field === 'vector.length') { return inputs.vectorLength; }
            if (field === 'vector.conc') { return inputs.vectorConc; }
            if (field === 'vector.a230') { return inputs.vectorA230; }
            var match = /^inserts\.(\d+)\.(\w+)$/.exec(field);
            if (match) {
                var row = insertRows[parseInt(match[1], 10)];
                if (!row) {
                    return null;
                }
                var map = {
                    length: row.lengthInput,
                    conc: row.concInput,
                    ratio: row.ratioInput,
                    a230: row.a230Input
                };
                return map[match[2]] || null;
            }
            return null;
        }

        function clearInvalid() {
            var marked = form.querySelectorAll('[aria-invalid="true"]');
            Array.prototype.forEach.call(marked, function (element) {
                element.removeAttribute('aria-invalid');
            });
        }

        function showErrors(errors) {
            errorsBox.textContent = '';
            var title = document.createElement('p');
            title.className = 'ga-errors-title';
            title.textContent = 'Please fix the following:';
            errorsBox.appendChild(title);
            var list = document.createElement('ul');
            errors.forEach(function (error) {
                var item = document.createElement('li');
                item.textContent = error.message;
                list.appendChild(item);
                var input = resolveField(error.field);
                if (input) {
                    input.setAttribute('aria-invalid', 'true');
                }
            });
            errorsBox.appendChild(list);
            errorsBox.hidden = false;
        }

        function addStat(label, value, hint) {
            var card = document.createElement('div');
            card.className = 'ga-stat';
            var labelElement = document.createElement('span');
            labelElement.className = 'ga-stat-label';
            labelElement.textContent = label;
            var valueElement = document.createElement('span');
            valueElement.className = 'ga-stat-value';
            valueElement.textContent = value;
            card.appendChild(labelElement);
            card.appendChild(valueElement);
            if (hint) {
                var hintElement = document.createElement('span');
                hintElement.className = 'ga-stat-hint';
                hintElement.textContent = hint;
                card.appendChild(hintElement);
            }
            statsBox.appendChild(card);
        }

        function renderResult(result) {
            var settings = result.settings;
            summary.textContent = formatFixed(settings.vRxn, 1) + ' µL reaction · ' +
                formatFixed(settings.vMix, 1) + ' µL GA master mix · ' +
                formatFixed(settings.vAvail, 1) + ' µL available · vector cap ' +
                formatFixed(settings.mCap, 1) + ' ng';

            statsBox.textContent = '';
            addStat(
                'Vector: ' + result.vector.name,
                formatFixed(result.vector.mass, 2) + ' ng',
                formatFixed(result.vector.fmol, 2) + ' fmol · ' + formatFixed(result.vector.volume, 1) + ' µL'
            );
            result.inserts.forEach(function (insert) {
                addStat(
                    'Insert: ' + insert.name,
                    insert.actualRatio === null ? 'n/a' : formatFixed(insert.actualRatio, 3) + ' I:V',
                    formatFixed(insert.mass, 2) + ' ng · ' + formatFixed(insert.fmol, 2) + ' fmol · ' +
                    formatFixed(insert.volume, 1) + ' µL'
                );
            });
            addStat(
                'Total DNA',
                formatFixed(result.totalPmol, 5) + ' pmol',
                formatFixed(settings.vRxn, 1) + ' µL reaction'
            );

            tableBody.textContent = '';
            result.rows.forEach(function (row) {
                var tr = document.createElement('tr');
                if (row.component === 'Total') {
                    tr.className = 'ga-row-total';
                }
                [
                    row.component,
                    formatFixed(row.control, 1),
                    formatFixed(row.reaction, 1),
                    formatFixed(row.mass, 2),
                    formatFixed(row.fmol, 2),
                    formatFixed(row.ratio, 3)
                ].forEach(function (value) {
                    var td = document.createElement('td');
                    td.textContent = value;
                    tr.appendChild(td);
                });
                tableBody.appendChild(tr);
            });

            warningsBox.textContent = '';
            if (result.warnings.length === 0) {
                var ok = document.createElement('p');
                ok.className = 'ga-ok';
                ok.textContent = 'All checks passed.';
                warningsBox.appendChild(ok);
            } else {
                result.warnings.forEach(function (warning) {
                    var item = document.createElement('div');
                    item.className = 'ga-warning ga-severity-' + (warning.severity || 'warning');
                    var code = document.createElement('span');
                    code.className = 'ga-warning-code';
                    code.textContent = warning.code;
                    var title = document.createElement('strong');
                    title.className = 'ga-warning-title';
                    title.textContent = warning.title;
                    var detail = document.createElement('p');
                    detail.className = 'ga-warning-detail';
                    detail.textContent = warning.detail;
                    item.appendChild(code);
                    item.appendChild(title);
                    item.appendChild(detail);
                    warningsBox.appendChild(item);
                });
            }

            copyStatus.textContent = '';
            results.hidden = false;
        }

        function runCalculation() {
            updateAvailable();
            clearInvalid();
            var result = calculate(collect());
            if (!result.ok) {
                showErrors(result.errors);
                results.hidden = true;
                lastResult = null;
                return;
            }
            errorsBox.hidden = true;
            errorsBox.textContent = '';
            lastResult = result;
            renderResult(result);
        }

        function scheduleRecalc() {
            if (results.hidden) {
                return;
            }
            if (recalcTimer !== null) {
                window.clearTimeout(recalcTimer);
            }
            recalcTimer = window.setTimeout(function () {
                recalcTimer = null;
                runCalculation();
            }, 200);
        }

        function setCopyStatus(message) {
            copyStatus.textContent = message;
        }

        function fallbackCopy(text) {
            var area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.top = '-1000px';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            var copied = false;
            try {
                copied = document.execCommand('copy');
            } catch (error) {
                copied = false;
            }
            document.body.removeChild(area);
            return copied;
        }

        function copyForOneNote() {
            if (!lastResult) {
                setCopyStatus('Calculate a plan first.');
                return;
            }
            var payload = buildClipboard(lastResult);
            var clipboard = navigator.clipboard;
            if (clipboard && typeof clipboard.write === 'function' && typeof window.ClipboardItem === 'function') {
                var item = new window.ClipboardItem({
                    'text/html': new Blob([payload.html], { type: 'text/html' }),
                    'text/plain': new Blob([payload.text], { type: 'text/plain' })
                });
                clipboard.write([item]).then(function () {
                    setCopyStatus('Copied rich text and plain text.');
                }).catch(function () {
                    if (fallbackCopy(payload.text)) {
                        setCopyStatus('Copied plain text only; the browser blocked rich clipboard access.');
                    } else {
                        setCopyStatus('Copy failed. Select the table and copy it manually.');
                    }
                });
                return;
            }
            if (fallbackCopy(payload.text)) {
                setCopyStatus('Copied plain text only; rich clipboard is not available in this browser.');
            } else {
                setCopyStatus('Copy failed. Select the table and copy it manually.');
            }
        }

        function restoreDefaults() {
            inputs.vRxn.value = String(DEFAULTS.vRxn);
            inputs.vMix.value = String(DEFAULTS.vMix);
            inputs.mCap.value = String(DEFAULTS.mCap);
            inputs.vMin.value = String(DEFAULTS.vMin);
            inputs.vectorName.value = 'Vector';
            inputs.vectorLength.value = '';
            inputs.vectorConc.value = '';
            inputs.vectorA230.value = '';
            inputs.vectorName.removeAttribute('aria-invalid');
            inputs.vectorLength.removeAttribute('aria-invalid');
            inputs.vectorConc.removeAttribute('aria-invalid');
            inputs.vectorA230.removeAttribute('aria-invalid');
            inputs.vRxn.removeAttribute('aria-invalid');
            inputs.vMix.removeAttribute('aria-invalid');
            inputs.mCap.removeAttribute('aria-invalid');
            inputs.vMin.removeAttribute('aria-invalid');

            insertRows.slice().forEach(function (row) {
                insertRows.splice(insertRows.indexOf(row), 1);
                row.element.parentNode.removeChild(row.element);
            });
            createRow({});
            updateAvailable();
            updateAutoRatios();
            saveSettings();
            errorsBox.hidden = true;
            errorsBox.textContent = '';
            results.hidden = true;
            lastResult = null;
            copyStatus.textContent = '';
        }

        loadSettings();
        updateAvailable();
        createRow({});

        form.addEventListener('submit', function (event) {
            event.preventDefault();
            runCalculation();
        });

        form.addEventListener('input', function (event) {
            updateAvailable();
            if (event.target && event.target.getAttribute('data-field') === 'length') {
                updateAutoRatios();
            }
            saveSettings();
            scheduleRecalc();
        });

        addButton.addEventListener('click', function () {
            createRow();
            updateAutoRatios();
            scheduleRecalc();
        });

        insertBox.addEventListener('click', function (event) {
            var button = event.target.closest('[data-remove]');
            if (!button) {
                return;
            }
            var element = button.closest('[data-insert]');
            var row = insertRows.filter(function (candidate) {
                return candidate.element === element;
            })[0];
            if (row) {
                removeRow(row);
            }
        });

        resetButton.addEventListener('click', function () {
            restoreDefaults();
        });

        copyButton.addEventListener('click', function () {
            copyForOneNote();
        });

        window.addEventListener('beforeunload', function () {
            if (recalcTimer !== null) {
                window.clearTimeout(recalcTimer);
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
