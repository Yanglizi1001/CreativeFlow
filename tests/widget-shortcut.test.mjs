import test from 'node:test';
import assert from 'node:assert/strict';
import shortcut from '../electron/widget-shortcut.cjs';

test('renderer and desktop accept two-key shortcuts and retain existing combinations',()=>{
  const samples=[
    [{key:'j',code:'KeyJ',ctrlKey:true},'Ctrl+J'],
    [{key:'F8',code:'F8',shiftKey:true},'Shift+F8'],
    [{key:'3',code:'Digit3',altKey:true},'Alt+3'],
    [{key:'J',code:'KeyJ',ctrlKey:true,altKey:true,shiftKey:true},'Ctrl+Alt+Shift+J']
  ];
  for(const [event,expected] of samples) {
    const actual=shortcut.widgetShortcutFromEvent(event);
    assert.equal(actual,expected);
    assert.ok(shortcut.validWidgetShortcut(actual));
  }
});

test('shortcut recording rejects modifiers alone, duplicate modifiers and unmodified keys',()=>{
  for(const key of ['J','Ctrl','Ctrl+Ctrl+J','Shift+F13','Ctrl+J+K','Win+J'])
    assert.equal(shortcut.validWidgetShortcut(key),false,key);
  assert.ok(shortcut.validWidgetShortcut(''));
  for(const event of [{key:'j'},{key:'Shift',shiftKey:true},{key:'j',ctrlKey:true,isComposing:true},
    {key:'j',ctrlKey:true,repeat:true},{key:'j',metaKey:true,ctrlKey:true}])
    assert.equal(shortcut.widgetShortcutFromEvent(event),null);
});
