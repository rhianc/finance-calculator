(function (root) {
  'use strict';

  // The best and worst places, as two tables. Each row is one metro's typical home at its typical rent.
  // Picking a row loads that place into the page.
  var SHOWN = 10;

  function clean(cell) { return cell && typeof cell === 'object' ? cell : { text: cell }; }

  function fill(id, rows, onPick) {
    var body = document.getElementById(id);
    body.classList.remove('stale');
    body.replaceChildren();
    rows.forEach(function (row) {
      var tr = document.createElement('tr');
      var head = document.createElement('th');
      head.scope = 'row';
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'placebtn';
      button.textContent = row.at.city.name + ', ' + row.at.code;
      button.addEventListener('click', function () { onPick(row); });
      head.appendChild(button);
      tr.appendChild(head);
      row.cells.map(clean).forEach(function (cell) {
        var td = document.createElement('td');
        td.textContent = cell.text;
        if (cell.tone) td.className = cell.tone;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
  }

  // Best first and worst first, from rows with a `score`.
  function split(rows) {
    var sorted = rows.slice().sort(function (a, b) { return b.score - a.score; });
    var count = Math.min(SHOWN, Math.floor(sorted.length / 2));
    return { best: sorted.slice(0, count), worst: sorted.slice(-count).reverse() };
  }

  root.Places = { fill: fill, split: split };
})(typeof globalThis !== 'undefined' ? globalThis : this);
