'use strict';
'require view';
'require form';
'require uci';

// Name, password and on/off for each Wi-Fi network. Everything else is on LuCI's own page.
return view.extend({
	load() {
		return uci.load('wireless');
	},

	render() {
		const m = new form.Map('wireless', _('Wi-Fi'),
			_('Devices move between your routers only if the name and password are the same on all of them, so change them on every router.'));

		for (const net of uci.sections('wireless', 'wifi-iface').filter(n => (n.mode || 'ap') == 'ap')) {
			const radio = net.device, band = uci.get('wireless', radio, 'band') || '';
			const s = m.section(form.NamedSection, net['.name'], 'wifi-iface', band.replace(/^(\d)g$/, (_all, n) => (n == 2 ? '2.4' : n) + ' GHz') || radio);

			// Off if either the network or its radio is; turning it on needs both
			const off = id => uci.get('wireless', id, 'disabled') == '1' || uci.get('wireless', radio, 'disabled') == '1';
			const on = s.option(form.Flag, 'disabled', _('On'));
			on.enabled = '0';
			on.disabled = '1';
			on.default = '0';
			on.cfgvalue = id => off(id) ? '1' : '0';
			on.write = on.remove = (id, value) => {
				if (value == '1' && !off(id))
					uci.set('wireless', id, 'disabled', '1');
				else if (value != '1' && off(id)) {
					uci.unset('wireless', id, 'disabled');
					uci.unset('wireless', radio, 'disabled');
				}
			};

			const ssid = s.option(form.Value, 'ssid', _('Name'));
			ssid.datatype = 'maxlength(32)';
			ssid.rmempty = false;

			if (/psk|sae/.test(net.encryption)) {
				const key = s.option(form.Value, 'key', _('Password'), _('At least 8 characters'));
				key.datatype = 'wpakey';
				key.password = true;
				key.rmempty = false;
			}
			else {
				const none = s.option(form.DummyValue, '_security', _('Password'));
				none.cfgvalue = () => (net.encryption || 'none') == 'none' ? _('None: anyone can join. Set one in all Wi-Fi settings.') : _('Managed in all Wi-Fi settings');
			}
		}

		return m.render().then(node => E([], [ node, E('p', {}, [ E('a', { class: 'btn', href: L.url('admin/network/wireless') }, [ _('All Wi-Fi settings') ]) ]) ]));
	}
});
