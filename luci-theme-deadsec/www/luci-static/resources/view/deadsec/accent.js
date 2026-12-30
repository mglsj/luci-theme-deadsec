'use strict';
'require view';
'require uci';
'require rpc';
'require ui';

// The accent color of this router. One click applies and stores it, for every browser.
// Written directly: uci.save() would show LuCI's "Unsaved Changes" before the commit.
const add = rpc.declare({ object: 'uci', method: 'add', params: [ 'config', 'type', 'name', 'values' ], reject: true });
const set = rpc.declare({ object: 'uci', method: 'set', params: [ 'config', 'section', 'values' ], reject: true });
const commit = rpc.declare({ object: 'uci', method: 'commit', params: [ 'config' ], reject: true });
const colors = { blue: _('Blue'), green: _('Green'), orange: _('Orange'), purple: _('Purple'), cyan: _('Cyan') };
const root = document.documentElement;

return view.extend({
	load: () => uci.load('luci'),

	render() {
		const readonly = !L.hasViewPermission();
		let saved = root.dataset.accent, section = uci.get('luci', 'deadsec');
		const choices = E('div', { id: 'accents', role: 'radiogroup', 'aria-label': _('Accent color') }, Object.entries(colors).map(([ value, name ]) =>
			E('label', { 'data-accent': value }, [
				E('input', { type: 'radio', name: 'accent', value, checked: value == saved ? '' : null, disabled: readonly ? '' : null, change: () => pick(value) }),
				name
			])));
		const inputs = [ ...choices.querySelectorAll('input') ];

		const pick = async value => {
			root.dataset.accent = value;
			inputs.forEach(input => input.disabled = true);
			try {
				await (section ? set('luci', 'deadsec', { accent: value }) : add('luci', 'theme', 'deadsec', { accent: value }));
				section = true;
				await commit('luci');
				saved = value;
			}
			catch (err) {
				root.dataset.accent = saved;
				ui.addNotification(null, E('p', {}, [ _('The color was not saved: %s').format(err.message) ]), 'error');
			}
			inputs.forEach(input => {
				input.disabled = false;
				input.checked = input.value == saved;
			});
			inputs.find(input => input.checked).focus();
		};

		return E('div', { class: 'cbi-section' }, [
			E('h3', {}, [ _('Accent color') ]),
			E('p', { class: 'cbi-section-descr' }, [ _('Give each router its own color to tell them apart. It is saved on this router right away and used in every browser.') ]),
			choices
		]);
	},

	handleSave: null, handleSaveApply: null, handleReset: null
});
