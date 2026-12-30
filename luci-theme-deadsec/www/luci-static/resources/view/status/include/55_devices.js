'use strict';
'require baseclass';
'require deadsec.devices as devices';

return baseclass.extend({
	title: _('Wi-Fi devices on all routers'),

	load() {
		return devices.load();
	},

	render(found) {
		if (!found)
			return null;

		const heads = [ _('Name'), _('MAC address'), _('IPv4 address'), _('Router'), _('Network'), _('Signal'), _('Also heard by') ];
		const rows = found.list.map(d => [ d.name || '-', d.mac, d.ip || '-', d.router, '%s (%s)'.format(d.band, d.ssid), '%d dBm'.format(d.signal), d.others || '-' ]);
		return E('table', { class: 'table' }, [
			E('tr', { class: 'tr table-titles' }, heads.map(h => E('th', { class: 'th' }, [ h ]))),
			...(rows.length ? rows.map(r => E('tr', { class: 'tr' }, r.map((c, i) => E('td', { class: 'td', 'data-title': heads[i] }, [ c ])))) :
				[ E('tr', { class: 'tr placeholder' }, [ E('td', { class: 'td' }, [ E('em', {}, [ _('No devices connected') ]) ]) ]) ])
		]);
	}
});
