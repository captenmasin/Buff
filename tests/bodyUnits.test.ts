import assert from 'node:assert/strict';
import test from 'node:test';
import { feetAndInchesFromInches, formatWeight, inchesFromFeetAndInches, measurementFromCm, measurementToCm, poundsFromStonesAndPounds, stonesAndPoundsFromPounds, weightFromKg, weightToKg } from '../resources/js/bodyUnits.ts';

test('converts between total inches and separate feet and inches fields', () => {
    assert.deepEqual(feetAndInchesFromInches(70.1), { feet: 5, inches: 10.1 });
    assert.equal(inchesFromFeetAndInches(5, 10.1), 70.1);
    assert.deepEqual(feetAndInchesFromInches(''), { feet: '', inches: '' });
    assert.equal(inchesFromFeetAndInches('', ''), '');
});

test('converts circumference measurements between centimeters and inches', () => {
    assert.equal(measurementFromCm(100, 'in'), 39.4);
    assert.equal(measurementToCm(39.4, 'in'), 100.1);
    assert.equal(measurementToCm('', 'in'), '');
});

test('stones and pounds use total pounds for calculations and kilograms for storage', () => {
    assert.equal(weightFromKg(80, 'st_lb'), 176.4);
    assert.deepEqual(stonesAndPoundsFromPounds(176.4), {stones: 12, pounds: 8.4});
    assert.equal(poundsFromStonesAndPounds(12, 8.4), 176.4);
    assert.equal(weightToKg(176.4, 'st_lb'), 80);
    assert.equal(weightToKg('', 'st_lb'), '');
    assert.equal(weightFromKg(null, 'st_lb'), null);
});

test('rounding pounds carries into stones without displaying fourteen pounds', () => {
    assert.deepEqual(stonesAndPoundsFromPounds(167.96), {stones: 12, pounds: 0});
    assert.equal(formatWeight(167.96, 'st_lb'), '12 st 0 lb');
    assert.equal(formatWeight(-14.5, 'st_lb'), '−1 st 0.5 lb');
    assert.equal(formatWeight(0, 'st_lb'), '0 st 0 lb');
    assert.equal(formatWeight('', 'st_lb'), '--');
    assert.equal(formatWeight(Number.NaN, 'st_lb'), '--');
    assert.deepEqual(stonesAndPoundsFromPounds(''), {stones: '', pounds: ''});
    assert.equal(poundsFromStonesAndPounds('', ''), '');
    assert.equal(poundsFromStonesAndPounds('', 5), 5);
    assert.equal(poundsFromStonesAndPounds(12, ''), 168);
});
