/**
 * Dropdown auto update for Google Sheets.
 *
 * Keeps dropdowns in sync with a list. Add, rename or delete an item on the
 * "Lists" sheet and every dropdown that uses it updates on its own.
 *
 * Setup:
 * 1. In your sheet: Extensions > Apps Script, paste this whole file, save.
 * 2. Reload the sheet. A "Dropdowns" menu shows up.
 * 3. Dropdowns > Set up. It makes a "Lists" sheet if you don't have one.
 * 4. On "Lists": row 1 is list names (like Status, Owner), items go under each.
 * 5. Edit CONFIG below to say which columns get which list.
 */

const CONFIG = {
  listSheet: 'Lists',
  // Which list feeds which column. sheet: tab name, column: letter, list: header on Lists, startRow: first data row.
  targets: [
    { sheet: 'Sheet1', column: 'B', list: 'Status', startRow: 2 },
  ],
  sortItems: true,       // sort the dropdown items A to Z
  allowOther: false,     // true = typing something not in the list is allowed (shows a warning)
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Dropdowns')
    .addItem('Set up', 'setup')
    .addItem('Update now', 'updateDropdowns')
    .addToUi();
}

// Runs by itself whenever you edit. Only rebuilds when the Lists sheet changed.
function onEdit(e) {
  if (e && e.range.getSheet().getName() === CONFIG.listSheet) updateDropdowns();
}

function setup() {
  const ss = SpreadsheetApp.getActive();
  let lists = ss.getSheetByName(CONFIG.listSheet);
  if (!lists) {
    lists = ss.insertSheet(CONFIG.listSheet);
    lists.getRange('A1:A4').setValues([['Status'], ['To do'], ['Doing'], ['Done']]);
    lists.getRange('1:1').setFontWeight('bold');
    lists.setFrozenRows(1);
  }
  updateDropdowns();
  ss.toast('Dropdowns are set up and will update when you change ' + CONFIG.listSheet + '.', 'Dropdowns', 5);
}

function updateDropdowns() {
  const ss = SpreadsheetApp.getActive();
  const lists = ss.getSheetByName(CONFIG.listSheet);
  if (!lists) return;

  const data = lists.getDataRange().getValues();
  const headers = data[0].map(String);

  CONFIG.targets.forEach(t => {
    const col = headers.indexOf(t.list);
    const sheet = ss.getSheetByName(t.sheet);
    if (col < 0 || !sheet) return;

    let items = data.slice(1).map(r => String(r[col]).trim()).filter(Boolean);
    items = [...new Set(items)];
    if (CONFIG.sortItems) items.sort((a, b) => a.localeCompare(b));
    if (!items.length) return;

    const rows = Math.max(sheet.getMaxRows() - t.startRow + 1, 1);
    const range = sheet.getRange(t.column + t.startRow + ':' + t.column + (t.startRow + rows - 1));
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(items, true)
      .setAllowInvalid(CONFIG.allowOther)
      .build();
    range.setDataValidation(rule);
  });
}
