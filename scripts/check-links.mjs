#!/usr/bin/env node
/**
 * The built page must have no way out: no links, no remote resources, and no web address other
 * than the few below, which are plain text inside the libraries and are never opened or fetched.
 */
import { readFileSync } from 'node:fs';

const PLAIN_TEXT = [
  // Names of the SVG and HTML formats, needed to create such elements. Not addresses to visit.
  /^http:\/\/www\.w3\.org\/(1999\/xhtml|1999\/xlink|2000\/svg|1998\/Math\/MathML)$/,
  // Text of Svelte's own error messages.
  /^https:\/\/svelte\.dev\/e\/[a-z_]+$/,
  // PapaParse's licence notice, which its licence requires to stay.
  /^https:\/\/github\.com\/mholt\/PapaParse$/,
];
const FORBIDDEN = [
  [/<a\s/i, 'a link element'],
  [/\b(?:href|src|action|srcset)\s*=\s*["'`]?(?:https?:)?\/\//i, 'an attribute with an address'],
  [/@import|url\(\s*["']?(?:https?:)?\/\//i, 'a remote style or font'],
  [
    /\bwindow\.open\(|\blocation\.(?:assign|replace)\(|\blocation(?:\.href)?\s*=(?!=)/,
    'code that opens an address',
  ],
];

const which = process.argv.slice(2);
let failed = false;
for (const edition of which.length ? which : ['full', 'lite']) {
  const html = readFileSync(`dist/${edition}/index.html`, 'utf8');
  const problems = FORBIDDEN.filter(([re]) => re.test(html)).map(([, what]) => what);
  const found = new Set(html.match(/https?:\/\/[^"'`<>\\\s)]*/g) ?? []);
  const kept = [...found].filter((u) => PLAIN_TEXT.some((re) => re.test(u)));
  problems.push(...[...found].filter((u) => !kept.includes(u)));
  if (problems.length) {
    failed = true;
    for (const p of problems) console.error(`✗ ${edition}: ${p}`);
  } else {
    console.log(
      `✓ ${edition}: no links or remote resources; ${kept.length} addresses in plain text`,
    );
  }
}
process.exit(failed ? 1 : 0);
