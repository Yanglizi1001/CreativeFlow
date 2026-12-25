import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('../src/daily.css',import.meta.url),'utf8');
function rules(selector) {
  return [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)]
    .filter(([,s])=>s.trim()===selector).map(([, ,body])=>body).join(';').replace(/\s+/g,' ');
}
test('daily tabs reserve equal side tracks and a fixed first row in both views',()=>{
  const header=rules('.daily-head');
  assert.match(header,/grid-template-columns:minmax\(0,1fr\) 200px minmax\(0,1fr\)/);
  assert.match(header,/grid-template-rows:44px/);
  assert.equal(header.match(/grid-template-columns:/g).length,1);
  const tabs=rules('.daily-head .daily-tabs');
  assert.match(tabs,/grid-column:2;grid-row:1/);
  assert.match(tabs,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(tabs,/height:38px/);
  assert.match(rules('.daily-date'),/grid-column:1\/-1;grid-row:2/);
});
