'use strict';
// The menu in three shapes, set by header.ut in data-nav: "wide" (a tree), "rail" (icons that open a list
// beside them) and "bar" (icons along the bottom of a phone). Also the page trail, tabs, search and light/dark.
L.require('ui').then(ui => ui.menu.load().then(tree => {
	const root = document.documentElement, path = L.env.dispatchpath;
	const kids = node => ui.menu.getChildren(node);
	const here = parts => parts.every((part, i) => path[i] == part);
	const nav = document.getElementById('sidebar'), menu = nav.querySelector('ul'), crumbs = document.getElementById('crumbs');
	const icons = {
		home: 'home', status: 'signal', system: 'cpu', network: 'net', services: 'services', vpn: 'key', nas: 'storage',
		overview: 'home', routes: 'route', routing: 'route', nftables: 'shield', iptables: 'shield', firewall: 'shield', logs: 'page', processes: 'cpu',
		channel_analysis: 'wifi', realtime: 'traffic', usteer: 'devices', admin: 'key', 'package-manager': 'storage', opkg: 'storage', startup: 'ok', crontab: 'clock', mounts: 'storage',
		flash: 'save', reboot: 'restart', accent: 'mode', interfaces: 'port', wifi: 'wifi', wireless: 'wifi', dhcp: 'devices', dns: 'globe', diagnostics: 'signal'
	};
	const icon = name => E('i', { class: 'i-' + (icons[name] || 'page') });
	const link = (node, parts, ...inner) =>
		E('a', Object.assign({ href: L.url(...parts) }, here(parts) ? { class: 'active', 'aria-current': 'page' } : {}), inner.concat(E('span', {}, [ _(node.title) ])));
	const open = (li, on) => {
		li.classList.toggle('open', on);
		li.querySelector('button').setAttribute('aria-expanded', on);
	};
	const pages = [];
	const page = (parts, names) => pages.push(E('a', { href: L.url(...parts) }, [ E('b', {}, [ names.at(-1) ]), E('small', {}, [ names.slice(0, -1).join(' \u203a ') ]) ]));

	for (const mode of kids(tree))
		for (const top of kids(mode)) {
			const parts = [ mode.name, top.name ], title = _(top.title), subs = kids(top);
			if (top.name == 'logout')
				continue;
			if (!subs.length) {
				page(parts, [ title ]);
				menu.append(E('li', { title }, [ link(top, parts, icon(top.name)) ]));
				continue;
			}
			const li = E('li', { class: here(parts) ? 'current' : '' }, [
				E('button', { type: 'button', popovertarget: 'menu-' + top.name }, [ icon(top.name), E('span', {}, [ title ]) ]),
				E('ul', { id: 'menu-' + top.name }, [ E('li', { class: 'name' }, [ title ]) ].concat(subs.map(sub => {
					const url = parts.concat(sub.name), tabs = kids(top.children[sub.name]); // not kids(sub): for an alias those are its target's
					page(url, [ title, _(sub.title) ]);
					const row = E('li', {}, [ link(sub, url, icon(sub.name)) ]);
					if (tabs.length > 1) {
						row.append(
							E('button', { type: 'button', 'aria-label': _(sub.title), click: () => open(row, !row.classList.contains('open')) }),
							E('ul', {}, tabs.map(tab => {
								page(url.concat(tab.name), [ title, _(sub.title), _(tab.title) ]);
								return E('li', {}, [ link(tab, url.concat(tab.name)) ]);
							})));
						open(row, here(url));
					}
					return row;
				})))
			]);
			li.classList.toggle('open', here(parts));
			menu.append(li);
		}

	// Wide: the lists open in place. Rail and bar: they are popovers, which the browser closes by itself.
	const groups = [ ...menu.children ].filter(li => li.querySelector(':scope > button'));
	const shape = () => groups.forEach(li => {
		const wide = root.dataset.nav == 'wide';
		li.lastElementChild.toggleAttribute('popover', !wide);
		li.firstElementChild.setAttribute('aria-expanded', wide && li.classList.contains('open'));
	});
	for (const li of groups) {
		const [ button, list ] = li.children;
		let preview = false; // opened by pointing at it, not by a click
		button.addEventListener('click', ev => {
			if (root.dataset.nav == 'wide')
				open(li, !li.classList.contains('open'));
			else if (preview)
				ev.preventDefault();
			preview = false;
		});
		list.addEventListener('toggle', ev => button.setAttribute('aria-expanded', ev.newState == 'open'));
		li.addEventListener('pointerenter', ev => {
			if (ev.pointerType != 'mouse' || root.dataset.nav != 'rail' || list.matches(':popover-open'))
				return;
			list.showPopover({ source: button });
			preview = true;
		});
		const hide = () => {
			if (list.matches(':popover-open'))
				list.hidePopover();
			preview = false;
		};
		li.addEventListener('pointerleave', () => preview && hide());
		li.addEventListener('focusout', ev => ev.relatedTarget && !li.contains(ev.relatedTarget) && root.dataset.nav != 'wide' && hide());
	}
	shape();
	new MutationObserver(shape).observe(root, { attributeFilter: [ 'data-nav' ] });

	document.getElementById('nav-size').addEventListener('click', () => {
		localStorage.setItem('deadsec-nav', root.dataset.nav == 'wide' ? 'rail' : 'wide');
		deadsecNav();
	});

	document.getElementById('mode').addEventListener('click', () => {
		const light = localStorage.getItem('deadsec-mode') == 'light';
		localStorage.setItem('deadsec-mode', light ? 'dark' : 'light');
		deadsecMode();
	});

	// Search: every page by name, tabs last
	pages.sort((a, b) => a.pathname.split('/').length - b.pathname.split('/').length);
	const input = E('input', { type: 'search', placeholder: _('Search pages'), 'aria-label': _('Search pages') });
	const box = E('dialog', { id: 'find', 'aria-label': _('Search pages') }, [ input, E('button', { type: 'button', class: 'btn', click: () => box.close() }, [ _('Close') ]), E('div', {}, pages) ]);
	const shown = () => pages.filter(p => !p.hidden);
	const search = () => {
		input.value = '';
		pages.forEach(p => p.hidden = false);
		box.showModal();
	};
	input.addEventListener('input', () => {
		const plain = text => text.toLowerCase().replaceAll('-', '');
		const words = plain(input.value).split(/\s+/);
		pages.forEach(p => p.hidden = !words.every(w => plain(p.textContent).includes(w)));
	});
	box.addEventListener('click', ev => ev.target == box && box.close());
	box.addEventListener('keydown', ev => {
		const list = shown(), at = list.indexOf(document.activeElement), step = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
		if (step && list.length) {
			ev.preventDefault();
			(at + step < 0 ? input : list[Math.min(at + step, list.length - 1)]).focus();
		}
		else if (ev.key == 'Enter' && document.activeElement == input)
			list[0]?.click();
	});
	document.body.append(box);
	document.getElementById('search').addEventListener('click', search);
	document.addEventListener('keydown', ev => {
		const typing = ev.target.closest('input, textarea, select, [contenteditable]');
		if (!box.open && !document.body.classList.contains('modal-overlay-active') && ((ev.key == 'k' && (ev.ctrlKey || ev.metaKey)) || (ev.key == '/' && !typing))) {
			ev.preventDefault();
			search();
		}
	});

	// Trail to this page; its tabs, and tabs inside those
	const tabs = document.getElementById('tabmenu'), trail = [];
	let node = tree;
	for (let i = 0; node && i < path.length; i++) {
		node = (node.children || {})[path[i]];
		if (node?.title && i)
			trail.push(E('span', {}, [ _(node.title) ]));
		const items = (node && i >= 2) ? kids(node) : [];
		if (items.length)
			tabs.append(E('ul', { class: 'tabs' }, items.map(t =>
				E('li', { class: path[i + 1] == t.name ? 'active' : '' }, [ E('a', { href: L.url(...path.slice(0, i + 1), t.name) }, [ _(t.title) ]) ]))));
	}
	if (trail.length)
		crumbs.replaceChildren(...trail);
}));
