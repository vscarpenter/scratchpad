// @ts-check
/* At 768px and wider the navigation already offers the views, Home, and
   Settings, so the list's title row takes the folder switcher and the list
   menu, and the row that held them hides. The switcher then names where you
   are. Narrower screens keep the full header, so the two controls move back
   when the window narrows. */
'use strict';
{
  /** @typedef {{ init(onChange: () => void): void, isWide(): boolean }} ListHeadApi */

  const wide = matchMedia('(min-width: 768px)');

  /** @param {string} id @returns {HTMLElement | null} */
  const byId = (id) => document.getElementById(id);

  function place() {
    const switcher = byId('folder-switcher-btn')?.parentElement;
    const overflow = byId('list-menu-btn')?.parentElement;
    const heading = document.querySelector('.chronicle-sidebar-heading');
    const about = byId('open-about');
    const home = byId('folder-navigation');
    const row = byId('list-header');
    if (!switcher || !overflow || !heading || !about || !home || !row) return;
    if (wide.matches) {
      heading.prepend(switcher);
      about.before(overflow);
    } else {
      home.append(switcher);
      row.append(overflow);
    }
  }

  /** @param {() => void} onChange runs after the controls move, to close menus and re-render. */
  function init(onChange) {
    place();
    wide.addEventListener('change', () => {
      place();
      onChange();
    });
  }

  /** @type {Window & typeof globalThis & { ScratchpadListHead?: ListHeadApi }} */
  const root = window;
  root.ScratchpadListHead = Object.freeze({ init, isWide: () => wide.matches });
}
