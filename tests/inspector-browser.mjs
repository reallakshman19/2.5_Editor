import assert from 'node:assert/strict';

// Open/close the actual Inspector toggle. The compact workspace intentionally
// leaves the panel closed until properties are requested, keeping picks clear.
export async function inspector(page,open=true){
 const toggle=page.locator('#hifi-inspector-toggle'),shell=page.locator('#hifi-inspector-shell');
 if(await toggle.getAttribute('aria-expanded')!==String(open))await toggle.click();
 await page.waitForFunction(open=>!document.getElementById('hifi-inspector-shell').classList.contains('collapsed')===open,open);
 assert.equal(await toggle.getAttribute('aria-expanded'),String(open));
 if(open)await shell.locator('#hifi-viewer-inspector').waitFor({state:'visible'});
}
