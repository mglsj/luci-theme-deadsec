'use strict';
'require baseclass';
'require network';
'require rpc';

// Wi-Fi devices on every router running usteer, from what usteer already knows.
const call = method => rpc.declare({ object: 'usteer', method: method });
const clients = call('get_clients'), local = call('local_info'), remote = call('remote_info');

return baseclass.extend({
	// Devices sorted by router and name, and the other routers. Null when usteer isn't running.
	load() {
		return Promise.all([ clients(), local(), remote() ].map(p => L.resolveDefault(p, null)).concat(network.getHostHints())).then(([ list, here, there, hints ]) => {
			if (!list || !here)
				return null;

			const nodes = Object.assign({}, there, here);
			const name = ip => hints.getHostnameByIPAddr(ip) || ip;
			const spot = id => {
				const ip = id.includes('#') ? id.split('#')[0] : null;
				const freq = nodes[id] ? nodes[id].freq : 0;
				return {
					router: ip ? name(ip) : _('This router'), remote: ip, ifname: ip ? null : id.replace('hostapd.', ''),
					band: freq > 5900 ? '6 GHz' : freq > 4000 ? '5 GHz' : freq ? '2.4 GHz' : '?',
					ssid: nodes[id] ? nodes[id].ssid : ''
				};
			};
			const rows = [];

			for (const mac in list) {
				const seen = Object.keys(list[mac]).map(id => Object.assign(spot(id), list[mac][id]));
				const on = seen.find(s => s.connected);
				if (on)
					rows.push(Object.assign({}, on, {
						name: hints.getHostnameByMACAddr(mac), mac: mac.toUpperCase(), ip: hints.getIPAddrByMACAddr(mac),
						others: seen.filter(s => !s.connected).sort((a, b) => b.signal - a.signal)
							.map(s => '%s %s: %d dBm'.format(s.router, s.band, s.signal)).join(', ')
					}));
			}
			return {
				list: rows.sort((a, b) => a.router.localeCompare(b.router) || (a.name || '').localeCompare(b.name || '') || a.mac.localeCompare(b.mac)),
				routers: [ ...new Set(Object.keys(there || {}).filter(id => id.includes('#')).map(id => id.split('#')[0])) ].map(ip => ({ ip, name: name(ip) }))
			};
		});
	}
});
