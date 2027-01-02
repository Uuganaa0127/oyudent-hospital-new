'use strict';
// One version for the Flutter shell and the two integrated desktop packages.
const fs = require('node:fs');
const path = require('node:path');

function readVersion(source = fs.readFileSync(path.join(__dirname, '..', 'pubspec.yaml'), 'utf8')) {
  const lines = source.split(/\r?\n/).filter(line => /^version\s*:/.test(line));
  const match = lines.length === 1 &&
    /^version:\s*((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))\+([1-9]\d*)\s*(?:#.*)?$/.exec(lines[0]);
  if (!match || [...match[1].split('.'), match[2]].some(component => Number(component) > 65534)) {
    throw new Error('Expected one numeric pubspec version MAJOR.MINOR.PATCH+BUILD with Windows-compatible components.');
  }
  return {app_name:'oyudent_clinic', version:match[1], build_number:match[2], package_name:'oyudent_clinic'};
}

if (require.main === module) console.log(JSON.stringify(readVersion()));
module.exports = {readVersion};
