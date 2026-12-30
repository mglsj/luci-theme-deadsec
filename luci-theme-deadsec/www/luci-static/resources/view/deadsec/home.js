'use strict';
'require view';
'require network';
'require rpc';
'require fs';
'require poll';
'require deadsec.devices as devices';

// The first page: is all well, how busy is it, who is connected. Tiles link to the settings behind them.
const board = rpc.declare({ object: 'system', method: 'board' });
const info = rpc.declare({ object: 'system', method: 'info' });
const boardFile = rpc.declare({ object: 'luci-rpc', method: 'getBoardJSON' });
const portState = rpc.declare({ object: 'luci', method: 'getSwconfigPortState', params: [ 'switch' ], expect: { result: [] } });
const leases = rpc.declare({ object: 'luci-rpc', method: 'getDHCPLeases' });
const counters = rpc.declare({ object: 'network.device', method: 'status', params: [ 'name' ], expect: { statistics: {} } });

// Seconds between readings, readings in the graph, readings between full updates and between asking other routers
const EVERY = 3, KEEP = 100, FULL = 10, OTHERS = 3;

const rate = v => v == null ? '–' : '%.1mbit/s'.format(v);
const count = n => n == 1 ? _('1 device') : _('%d devices').format(n);
const quality = s => s >= -60 ? 0 : s >= -70 ? 1 : 2;
const word = [ _('Strong'), _('Good'), _('Weak') ];
const facts = list => E('dl', {}, list.filter(f => f[1]).flatMap(([ name, value ]) => [ E('dt', {}, [ name ]), E('dd', {}, [ value ]) ]));

let slow, now, last, history = [], peers = {};

// Everything that rarely changes
async function readSlow(fresh) {
	if (fresh)
		await network.flushCache();
	const [ wan, lan, nets, usteer, dhcp, b, layout, ports ] = await Promise.all([ network.getNetwork('wan'), network.getNetwork('lan'), network.getWifiNetworks(), devices.load(),
		L.resolveDefault(leases(), {}), board(), L.resolveDefault(boardFile(), {}), L.resolveDefault(portState('switch0'), []) ]);
	const aps = nets.filter(n => n.getMode() == 'ap');
	// An access point has no wan. What it carries for Wi-Fi passes the wired side of its bridge.
	const bridge = lan && lan.getDevice();
	const wired = wan ? wan.getDevice() : bridge && ((bridge.getPorts() || []).find(p => p.getType() != 'wifi') || bridge);
	slow = { wan, lan, aps, usteer, dhcp, b, layout, ports, wired: wired && wired.getName() };
	observe(usteer, b.hostname);
}

// Counters, turned into speeds by comparing with the reading before
async function readFast() {
	const names = [ slow.wired, ...slow.aps.map(n => n.getIfname()) ].filter(n => n);
	const [ i, stat, ...stats ] = await Promise.all([ info(), L.resolveDefault(fs.read('/proc/stat'), ''), ...names.map(n => L.resolveDefault(counters(n), {})) ]);
	const next = { at: performance.now(), i, ...ticks(stat.split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number)), links: Object.fromEntries(names.map((n, k) => [ n, stats[k] ])), speed: {} };

	const secs = last && (next.at - last.at) / 1000;
	// Too close together, the numbers would be wild
	if (last && secs < 1)
		return;
	if (last) {
		if (next.busy > last.busy)
			next.cpu = usage(last, next);
		for (const n of names) {
			const a = last.links[n] || {}, z = next.links[n];
			if (z.rx_bytes >= a.rx_bytes && z.tx_bytes >= a.tx_bytes)
				next.speed[n] = { rx: (z.rx_bytes - a.rx_bytes) * 8 / secs, tx: (z.tx_bytes - a.tx_bytes) * 8 / secs };
		}
		if (next.speed[slow.wired])
			history = history.concat(next.speed[slow.wired]).slice(-KEEP);
	}
	now = last = next;
}

const usage = (a, z) => Math.round(100 * (1 - (z.idle - a.idle) / (z.busy - a.busy)));
const ticks = cpu => ({ busy: cpu.reduce((a, v) => a + v, 0), idle: cpu[3] + cpu[4] });

// Discovery only sees active radios. Keep a wired peer while it answers, and
// allow two minutes for a missing peer to return before forgetting it.
const knownPeers = new Map();
const moves = [];
let previous = new Map(), sampledAt;

function observe(found, host, at = Date.now()) {
	for (const r of found?.routers || [])
		knownPeers.set(r.ip, { ...r, discovered: at });
	const next = new Map();
	for (const d of found?.list || []) {
		const before = previous.get(d.mac);
		if (before && at - sampledAt < 45000 && (before.remote !== d.remote || before.band !== d.band)) {
			const where = x => [ x.remote ? peers[x.remote]?.data?.name || x.router : host, x.band ].join(' · ');
			moves.unshift({ at, device: called(d), from: where(before), to: where(d) });
			if (moves.length > 20)
				moves.pop();
		}
		next.set(d.mac, d);
	}
	previous = next;
	sampledAt = at;
}

function routersAt(at = Date.now()) {
	for (const [ ip, r ] of knownPeers)
		if (at - Math.max(r.discovered, peers[ip]?.seen || 0) > 120000) {
			knownPeers.delete(ip);
			delete peers[ip];
		}
	return [ ...knownPeers.values() ];
}

const valid = n => Number.isFinite(n) && n >= 0;
function acceptPeer(ip, d, at = Date.now()) {
	if (!d || typeof d.name != 'string' || typeof d.model != 'string' || !valid(d.uptime) || !valid(d.load) ||
		!valid(d.memory?.total) || !d.memory.total || !valid(d.memory.available ?? d.memory.free) ||
		!Array.isArray(d.cpu) || d.cpu.length < 5 || !d.cpu.every(valid) ||
		!Array.isArray(d.radios) || !d.radios.every(r => typeof r?.id == 'string' && valid(r.freq) && valid(r.devices)) ||
		!Array.isArray(d.layout) || !d.layout.every(p => p && (p.role == null || typeof p.role == 'string') && (p.index == null || valid(p.index))) ||
		!Array.isArray(d.ports) || !d.ports.every(p => p && valid(p.port) && (p.speed == null || valid(p.speed))))
		throw new Error('Invalid peer status');

	const was = peers[ip], a = was?.data, secs = (at - was?.seen) / 1000;
	delete d.used;
	delete d.speed;
	if (a && !was.failed && secs >= 1 && secs <= 20 && d.uptime >= a.uptime) {
		const t0 = ticks(a.cpu), t1 = ticks(d.cpu);
		if (t1.busy > t0.busy && t1.idle >= t0.idle && t1.idle - t0.idle <= t1.busy - t0.busy)
			d.used = usage(t0, t1);
		for (const r of d.radios) {
			const old = a.radios.find(x => x.id == r.id);
			if (!old || ![ old.rx, old.tx, r.rx, r.tx ].every(valid) || r.rx < old.rx || r.tx < old.tx)
				continue;
			d.speed ??= { rx: 0, tx: 0 };
			d.speed.rx += (r.rx - old.rx) * 8 / secs;
			d.speed.tx += (r.tx - old.tx) * 8 / secs;
		}
	}
	peers[ip] = { data: d, seen: at };
}

function unavailable(ip) {
	peers[ip] = { seen: peers[ip]?.seen, failed: true };
}

async function readPeers() {
	await Promise.all(routersAt().map(async ({ ip }) => {
		try {
			const response = await fetch('//%s/cgi-bin/deadsec'.format(ip), { signal: AbortSignal.timeout(4000), credentials: 'omit' });
			if (!response.ok)
				throw new Error('Peer unavailable');
			acceptPeer(ip, await response.json());
		}
		catch (e) {
			unavailable(ip);
		}
	}));
}

function lastSeen(ip) {
	const p = peers[ip];
	if (!p?.seen)
		return p?.failed ? _('Unavailable') : _('Checking…');
	const seconds = Math.max(0, Math.floor((Date.now() - p.seen) / 1000));
	const age = seconds < 60 ? _('%ds ago').format(seconds) : _('%dm ago').format(Math.floor(seconds / 60));
	return (p.failed || seconds > 20 ? _('Stale') : _('Online')) + ' · ' + _('Last seen %s').format(age);
}

function roamingHistory() {
	return E('section', { class: 'cbi-section roams' }, [
		E('h3', {}, [ icon('route'), _('Roaming history') ]),
		E('p', {}, [ _('Last 20 changes observed while this dashboard is open. Checked every 30 seconds.') ]),
		...moves.map(m => E('div', {}, [
			E('time', {}, [ new Date(m.at).toLocaleTimeString() ]), E('b', {}, [ m.device ]),
			E('span', {}, [ m.from ]), E('strong', {}, [ '→ ' + m.to ])
		])),
		moves.length ? '' : E('small', {}, [ _('No router or band changes observed yet.') ])
	]);
}

// The graph starts at one minute wide and grows to its full length
const span = () => Math.max(20, history.length);

function graph(top) {
	const width = span();
	const line = key => history.map((p, k) => (width - history.length + k) + ',' + (40 - 38 * p[key] / top).toFixed(1)).join(' ');
	const box = E('div', { class: 'graph' });
	box.innerHTML = '<svg viewBox="0 0 %d 40" preserveAspectRatio="none" aria-hidden="true">%s</svg>'.format(width - 1, history.length > 1
		? '<polygon points="%d,40 %s %d,40"/><polyline points="%s"/><polyline class="up" points="%s"/>'.format(width - history.length, line('rx'), width - 1, line('rx'), line('tx')) : '');
	return box;
}

// Parts of a whole, as [size, colour class]
const bar = parts => E('div', { class: 'bar' }, parts.filter(p => p[0] > 0).map(([ size, style ]) => E('span', { class: style, style: 'flex-grow:' + size })));

const icon = name => E('i', { class: 'i-' + name });

const tile = (pic, title, url, value, note, foot) => E('a', { class: 'tile', href: url }, [
	icon(pic), E('span', {}, [ title ]), E('b', {}, [ value ]), E('small', {}, [ note ]), foot
]);

const called = d => d.name || d.ip || d.mac;

// A radio transmits downloads, whereas the uplink receives them.
const flow = (down, up) => 'flow' + (down > 0 ? ' download' : '') + (up > 0 ? ' upload' : '');
const branch = (box, index, speed) => E('li', {}, [
	box, E('span', { class: flow(speed?.tx, speed?.rx), style: '--branch:' + index, 'aria-hidden': 'true' })
]);

// A box on the map, with the devices connected there, strongest first
const SHOWN = 6;
const node = (pic, title, note, style, devices = []) => E('div', { class: 'node ' + (style || '') }, [
	icon(pic), E('b', {}, [ title ]), E('small', {}, [ note ]),
	...devices.toSorted((a, b) => b.signal - a.signal).slice(0, SHOWN).map(d => E('p', {}, [ E('span', {}, [ called(d) ]), E('span', { class: [ 'good', 'good', 'weak' ][quality(d.signal)] }, [ String(d.signal) ]) ])),
	devices.length > SHOWN ? E('p', {}, [ _('and %d more').format(devices.length - SHOWN) ]) : ''
]);

// LuCI's own port section stays empty on routers with a swconfig switch, like both of these
function portList(layout, states) {
	const seen = {};
	return states.length ? layout.filter(p => p.role).map(p => {
		seen[p.role] = (seen[p.role] || 0) + 1;
		// The last one: the C6's switch also lists the devices behind each port, which LuCI takes for ports without a link
		const s = states.findLast(x => x.port == p.num) || {};
		return { role: p.role, n: p.index || seen[p.role], link: s.link, speed: s.speed };
	}).sort((a, b) => a.role.localeCompare(b.role) || a.n - b.n).map(p => ({ ...p, name: p.role.toUpperCase() + (seen[p.role] > 1 ? ' ' + p.n : '') })) : [];
}

function portBoxes(boxes) {
	return boxes.length ? E('section', { class: 'cbi-section' }, [
		E('h3', {}, [ icon('port'), _('Network ports') ]),
		E('div', { class: 'ports' }, boxes.map(p => E('div', { class: 'ifacebox' }, [
			E('div', { class: 'ifacebox-head' }, [ E('b', {}, [ p.name ]) ]),
			E('div', { class: 'ifacebox-body' }, [
				E('img', { src: L.resource('icons/port_%s.svg').format(p.link ? 'up' : 'down'), alt: '' }), E('br'),
				!p.link ? _('Not connected') : !p.speed ? _('Connected') : p.speed >= 1000 ? p.speed / 1000 + ' Gbit/s' : p.speed + ' Mbit/s'
			])
		])))
	]) : '';
}

// The same six tiles for another router, linking to its own pages
function peer({ ip, name }) {
	const p = peers[ip], d = p?.data && Date.now() - p.seen <= 20000 ? p.data : null, open = '//%s/cgi-bin/luci/admin/'.format(ip);
	const status = E('div', { class: 'seen' + (d ? ' fresh' : '') }, [ lastSeen(ip) ]);
	const head = E('h3', {}, [ icon('router'), d ? d.name : name, E('small', {}, [ d ? '%s, %s'.format(d.model, _('on for %t').format(d.uptime)) : ip ]), E('a', { class: 'btn', href: '//%s/'.format(ip) }, [ _('Open') ]) ]);
	if (!d)
		return E('section', { class: 'cbi-section peer' }, [ head, status, p?.failed ? E('p', {}, [ _('Status unavailable. Retrying automatically.') ]) : '' ]);

	const free = Math.round((d.memory.available ?? d.memory.free) * 100 / d.memory.total), s = d.speed || {};
	const all = portList(d.layout, d.ports), used = all.filter(p => p.link);
	return E('section', { class: 'cbi-section peer' }, [ head, status, E('div', { class: 'tiles' }, [
		tile('traffic', _('Wi-Fi traffic'), open + 'home', '↓ ' + rate(s.tx), '↑ ' + rate(s.rx), ''),
		tile('cpu', _('Processor'), open + 'status/processes', d.used == null ? '–' : d.used + '%', _('Load %s').format((d.load / 65536).toFixed(2)), bar([ [ d.used ], [ 100 - (d.used || 0), 'rest' ] ])),
		tile('memory', _('Memory'), open + 'status/overview', _('%d%% free').format(free), _('%s of %s').format('%.0mB'.format(d.memory.available ?? d.memory.free), '%.0mB'.format(d.memory.total)), bar([ [ 100 - free ], [ free, 'rest' ] ])),
		...d.radios.sort((a, b) => b.freq - a.freq).map(r => tile('wifi', r.freq > 5900 ? '6 GHz' : r.freq > 4000 ? '5 GHz' : '2.4 GHz', open + 'network/wifi', count(r.devices),
			_('Channel %s').format(r.freq > 5900 ? (r.freq - 5950) / 5 : r.freq > 4000 ? (r.freq - 5000) / 5 : (r.freq - 2407) / 5), '')),
		all.length ? tile('port', _('Network ports'), open + 'home', _('%d of %d in use').format(used.length, all.length), used.map(p => p.name).join(', ') || _('Not connected'), bar(all.map(p => [ 1, p.link ? 'good' : 'rest' ]))) : ''
	]) ]);
}

function device(d) {
	const q = d.signal == null ? null : quality(d.signal);
	return E('details', { 'data-mac': d.mac }, [
		E('summary', {}, [
			E('b', {}, [ called(d) ]),
			E('span', {}, [ d.router ? '%s, %s'.format(d.router, d.band) : _('Cable, or left recently') ]),
			q == null ? '' : E('span', { class: 'label ' + (q > 1 ? 'warning' : 'success') }, [ word[q] ])
		]),
		facts([ [ _('Address'), d.ip ], [ _('MAC address'), d.mac ], [ _('Network'), d.ssid ], [ _('Signal'), d.signal != null && d.signal + ' dBm' ], [ _('Also heard by'), d.others ] ])
	]);
}

function draw() {
	const { wan, lan, aps, usteer, dhcp, b, layout, ports, wired } = slow, { i, cpu, speed } = now;
	const list = usteer ? usteer.list : [], routers = routersAt();
	const m = i.memory, free = m.available || m.free, freePart = Math.round(free * 100 / m.total);
	const up = !wan || wan.isUp(), gateway = lan && lan.getGatewayAddr(), link = speed[wired] || {};
	const on = aps.filter(n => n.isUp() && !n.isDisabled());
	const weakest = list.reduce((a, d) => !a || d.signal < a.signal ? d : a, null);
	const levels = [ 0, 0, 0 ];
	list.forEach(d => levels[quality(d.signal)]++);

	const trouble = !up ? _('The internet is down') : !on.length ? _('Wi-Fi is off') : freePart < 10 ? _('Memory is almost full') : null;
	const advice = !up ? (wan.getErrors() || [ _('Check the cable from your provider, then the connection settings.') ]).join(' ') : '';

	// Leases of devices that aren't on Wi-Fi: only the main router has any
	const known = new Set(list.map(d => d.mac));
	const rest = usteer ? (dhcp.dhcp_leases || []).filter(l => l.macaddr && !known.has(l.macaddr.toUpperCase())).map(l => ({ name: l.hostname, mac: l.macaddr.toUpperCase(), ip: l.ipaddr })) : [];

	const band = n => ({ '2g': '2.4 GHz', '5g': '5 GHz', '6g': '6 GHz' })[n.ubus('dev', 'config', 'band')] || n.getWifiDeviceName();
	const users = n => list.filter(d => d.ifname == n.getIfname());
	const at = r => list.filter(d => d.remote == r.ip);
	const others = routers.filter(r => r.ip != gateway);
	const main = routers.find(r => r.ip == gateway);
	const top = Math.max(1e5, ...history.flatMap(p => [ p.rx, p.tx ]));

	return E('div', { id: 'home' }, [
		E('div', { class: 'health ' + (trouble ? 'bad' : 'good') }, [
			E('div', { class: 'signal-art', 'aria-hidden': 'true' }, [ E('div', { class: 'skull' }) ]),
			E('div', {}, [
				E('strong', {}, [ icon(trouble ? 'trouble' : 'ok'), _('System status') ]),
				E('h2', {}, [ trouble || _('Network online') ]),
				E('p', {}, [ advice || '%s  //  %s'.format(b.model, _('Uptime %t').format(i.uptime)) ])
			])
		]),

		E('div', { class: 'tiles' }, [
			tile('traffic', wan ? _('Internet') : _('Traffic'), wan ? L.url('admin/network/network') : L.url('admin/status/realtime/bandwidth'), up ? '↓ ' + rate(link.rx) : _('Not connected'), up ? '↑ ' + rate(link.tx) : _('Connection settings'), graph(top)),
			tile('cpu', _('Processor'), L.url('admin/status/processes'), cpu == null ? '–' : cpu + '%', _('Load %s').format((i.load[0] / 65536).toFixed(2)), bar([ [ cpu ], [ 100 - (cpu || 0), 'rest' ] ])),
			tile('memory', _('Memory'), L.url('admin/status/overview'), _('%d%% free').format(freePart), _('%s of %s').format('%.0mB'.format(free), '%.0mB'.format(m.total)), bar([ [ 100 - freePart ], [ freePart, 'rest' ] ])),
			tile('wifi', _('Wi-Fi'), L.url('admin/network/wifi'), count(list.length), [ ...new Set(on.map(n => n.getActiveSSID())) ].join(', ') || _('Off'), bar([ [ list.filter(d => !d.remote).length, 'mine' ], [ list.filter(d => d.remote).length, 'other' ], [ list.length ? 0 : 1, 'rest' ] ])),
			tile('signal', _('Weakest signal'), L.url('admin/network/usteer'), weakest ? weakest.signal + ' dBm' : '–', weakest ? called(weakest) : _('No devices connected'), bar([ [ levels[0], 'good' ], [ levels[1], 'fair' ], [ levels[2], 'weak' ], [ list.length ? 0 : 1, 'rest' ] ])),
			tile('storage', _('Storage'), L.url('admin/status/overview'), _('%s free').format('%.1mB'.format(i.root.avail * 1024)), _('%d%% used').format(Math.round(i.root.used * 100 / i.root.total)), bar([ [ i.root.used ], [ i.root.avail, 'rest' ] ]))
		]),

		E('section', { class: 'cbi-section' }, [
			E('h3', {}, [ icon('net'), _('Network map') ]),
			E('div', { class: 'path' }, [
				wan ? node('globe', _('Internet'), up ? _('%s, for %t').format(wan.getIPAddr(), wan.getUptime()) : _('Not connected'), up ? '' : 'down')
					: E(gateway ? 'a' : 'div', gateway ? { href: '//%s/'.format(gateway) } : {}, [ node('router', main ? main.name : _('Main router'), [ gateway, main ? lastSeen(main.ip) : '' ].filter(x => x).join(', '), '', main ? at(main) : []) ]),
				E('div', { class: 'wire ' + flow(up && link.rx, up && link.tx) }, [ E('span', {}, [ '↓ ' + rate(link.rx) ]), E('span', {}, [ '↑ ' + rate(link.tx) ]) ]),
				node('router', b.hostname, [ lan && lan.getIPAddr(), _('this router') ].filter(x => x).join(', '), 'here'),
				E('ul', {}, [
					...aps.map((n, index) => {
						const live = on.includes(n);
						return branch(node('wifi', live ? band(n) : _('%s Wi-Fi').format(band(n)), live ? count(users(n).length) : _('Off'), live ? '' : 'down', users(n)), index, live && speed[n.getIfname()]);
					}),
					...others.map((r, index) => {
						const p = peers[r.ip], data = Date.now() - p?.seen <= 20000 && p.data;
						return branch(E('a', { href: '//%s/'.format(r.ip) }, [ node('router', p?.data?.name || r.name, lastSeen(r.ip), '', at(r)) ]), aps.length + index, data?.speed);
					})
				])
			])
		]),

		E('div', { class: 'live' }, [
			E('section', { class: 'cbi-section' }, [
				E('h3', {}, [ icon('traffic'), wan ? _('Internet traffic') : _('Traffic through this router'), E('small', {}, [ _('last %d min, up to %s').format(Math.round(EVERY * span() / 60), rate(top)) ]) ]),
				E('p', { class: 'key' }, [ E('span', {}, [ _('Download'), ' ', E('b', {}, [ rate(link.rx) ]) ]), E('span', { class: 'up' }, [ _('Upload'), ' ', E('b', {}, [ rate(link.tx) ]) ]) ]),
				graph(top)
			]),
			...aps.map(n => {
				const s = speed[n.getIfname()] || {}, live = on.includes(n), power = n.ubus('net', 'iwinfo', 'txpower');
				return E('section', { class: 'cbi-section' }, [
					E('h3', {}, [ icon('wifi'), band(n), E('span', { class: 'label ' + (live ? 'success' : '') }, [ live ? _('On') : _('Off') ]) ]),
					E('p', { class: 'big nowrap' }, [ live ? _('Channel %s').format(n.getChannel()) : _('Off'), ' ', E('small', {}, [ ((n.ubus('net', 'iwinfo', 'htmode') || '').match(/\d+/) || [ '' ])[0].replace(/(.+)/, '$1 MHz') ]) ]),
					// To devices is what the radio sends
					facts([ [ _('Devices'), live && String(users(n).length) ], [ _('Download'), live && rate(s.tx) ], [ _('Upload'), live && rate(s.rx) ], [ _('Power'), live && power && power + ' dBm' ] ]),
					E('a', { class: 'btn', href: L.url('admin/network/wifi') }, [ _('Settings') ])
				]);
			})
		]),

		portBoxes(portList(((layout.switch || {}).switch0 || {}).ports || [], ports)),

		...routers.map(peer),
		roamingHistory(),

		E('section', { class: 'cbi-section devices' }, [
			E('h3', {}, [ icon('devices'), _('Devices') ]),
			...list.concat(rest).map(device),
			!usteer ? E('p', {}, [ _('The list needs the usteer service, which isn’t running.') ]) : list.length || rest.length ? '' : E('p', {}, [ _('No devices connected') ])
		])
	]);
}

// Change only what differs, so focus, selections and scrolling survive an update
function sync(a, z) {
	if (a.nodeName != z.nodeName)
		return a.replaceWith(z);
	if (a.nodeType != 1) {
		if (a.data != z.data)
			a.data = z.data;
		return;
	}
	for (const { name, value } of z.attributes)
		if (a.getAttribute(name) != value)
			a.setAttribute(name, value);
	for (const { name } of [ ...a.attributes ])
		if (!z.hasAttribute(name))
			a.removeAttribute(name);
	const old = [ ...a.childNodes ], next = [ ...z.childNodes ];
	next.forEach((n, k) => old[k] ? sync(old[k], n) : a.append(n));
	old.slice(next.length).forEach(n => n.remove());
}

return view.extend({
	async load() {
		await readSlow();
		await readFast();
	},

	render() {
		const page = draw();
		let turn = 0;
		readPeers();
		poll.add(async () => {
			// The first reading after a hidden time renews everything, or the other router would seem gone
			if (document.hidden) {
				turn = -1;
				return;
			}
			if (++turn % FULL == 0)
				await readSlow(true);
			// Not waited for: a router that doesn't answer mustn't hold up the rest
			if (turn % OTHERS == 0)
				readPeers();
			await readFast();
			const next = draw();
			for (const d of page.querySelectorAll('details[open]'))
				next.querySelector('[data-mac="%s"]'.format(d.dataset.mac))?.setAttribute('open', '');
			sync(page, next);
		}, EVERY);
		return page;
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});
